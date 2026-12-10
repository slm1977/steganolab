"""Contratti dei batch, checkpoint e report locali di FC-02."""
from __future__ import annotations

import hashlib
import math
from pathlib import Path
import re
import shutil
import tempfile

from dataset import ROOT, SCHEMA, checksum, json_bytes, parse_json, read_json, read_jsonl, sha256
from evaluate import PROTOCOL_SOURCES, atomic_write
from prepare_training import IGNORE, TRAIN_SPLITS

DEFAULT_CONFIG = ROOT / "train-config.json"
CHECKPOINT_MARK = "fc02-checkpoint.json"
CHECKPOINT_FILES = {"adapter_config.json", "adapter_model.safetensors", "trainer_state.json",
                    "optimizer.pt", "scheduler.pt", "rng_state.pth"}


def validate_config(config):
    if not isinstance(config, dict) or set(config) != set(read_json(DEFAULT_CONFIG)):
        raise ValueError("Chiavi della configurazione LoRA non valide.")
    positive = ("rank", "alpha", "epochs", "batch_size", "gradient_accumulation", "logging_steps",
                "checkpoint_steps", "smoke_steps", "smoke_train_examples", "smoke_validation_examples")
    for key in (*positive, "seed"):
        if type(config[key]) is not int or config[key] < (0 if key == "seed" else 1):
            raise ValueError(f"{key} deve essere un intero valido.")
    for key in ("learning_rate", "max_grad_norm", "warmup_ratio", "dropout"):
        value = config[key]
        if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
            raise ValueError(f"{key} non valido.")
        if key in {"warmup_ratio", "dropout"} and value >= 1:
            raise ValueError(f"{key} deve essere minore di 1.")
        if key in {"learning_rate", "max_grad_norm"} and value == 0:
            raise ValueError(f"{key} deve essere maggiore di 0.")
    modules = config["target_modules"]
    if (type(modules) is not list or not modules or any(not isinstance(item, str) or not re.fullmatch(r"[a-z][a-z0-9_]*", item)
                                                     for item in modules) or len(modules) != len(set(modules))):
        raise ValueError("target_modules deve contenere nomi distinti di proiezioni lineari.")
    if config["precision"] not in ("auto", "fp32", "fp16", "bf16") or type(config["gradient_checkpointing"]) is not bool:
        raise ValueError("Precisione o gradient checkpointing non validi.")
    if config["optimizer"] not in ("adamw_torch", "adamw_torch_fused"):
        raise ValueError("Optimizer non supportato.")
    if config["scheduler"] not in ("linear", "cosine", "constant"):
        raise ValueError("Scheduler non supportato.")
    return config


def load_prepared(prepared):
    manifest = read_json(prepared / "manifest.json")
    expected = {path.name: checksum(path) for path in PROTOCOL_SOURCES}
    if (manifest["format"] != 1 or manifest["protocol_sources"] != expected
            or manifest["schema_sha256"] != checksum(SCHEMA)):
        raise ValueError("Snapshot dei dati preparati incompatibile con schema o protocollo correnti.")
    rows = {}
    for split in TRAIN_SPLITS:
        description = manifest["splits"][split]
        raw = (prepared / f"{split}.jsonl").read_bytes()
        if sha256(raw) != description["sha256"]:
            raise ValueError(f"Dati preparati di {split} modificati.")
        rows[split] = [parse_json(line) for line in raw.decode().splitlines()]
        if len(rows[split]) != description["count"]:
            raise ValueError(f"Conteggio preparato di {split} non corrispondente.")
    return manifest, rows


def smoke_subset(rows, limit):
    # Il campione breve include un target testuale e uno con chiamata.
    seen = set()
    selected = []
    for row in rows:
        kind = row["stop"]
        if kind not in seen:
            selected.append(row)
            seen.add(kind)
    if len(selected) > limit:
        raise ValueError("Lo smoke richiede spazio per un target di ogni tipo.")
    chosen = {row["id"] for row in selected}
    return (selected + [row for row in rows if row["id"] not in chosen])[:limit]


class CausalCollator:
    def __init__(self, maximum, pad=0):
        self.maximum = maximum
        self.pad = pad

    def __call__(self, rows):
        import torch

        size = max(len(row["input_ids"]) for row in rows)
        if size > self.maximum:
            raise ValueError("Batch più lungo della finestra preparata.")
        length = min(self.maximum, (size + 7) // 8 * 8)
        inputs, labels, attention = [], [], []
        for row in rows:
            length_row = len(row["input_ids"])
            cut = row["prompt_length"]
            if (not 0 < cut < length_row or len(row["labels"]) != length_row
                    or row["labels"][:cut] != [IGNORE] * cut or row["labels"][cut:] != row["input_ids"][cut:]
                    or row["labels"][-1] != row["stop"]):
                raise ValueError(f"Maschera SFT incompatibile: {row['id']}.")
            padding = length - length_row
            inputs.append(row["input_ids"] + [self.pad] * padding)
            labels.append(row["labels"] + [IGNORE] * padding)
            attention.append([1] * length_row + [0] * padding)
        return {"input_ids": torch.tensor(inputs), "labels": torch.tensor(labels),
                "attention_mask": torch.tensor(attention)}


def append_log(path, entry):
    with path.open("ab") as stream:
        stream.write(json_bytes(entry))


def seal_checkpoint(path, identity, epoch, validation_due, eval_loss):
    files = {item.name: checksum(item) for item in sorted(path.iterdir()) if item.is_file()
             and not item.name.startswith("fc02-checkpoint.")}
    if not CHECKPOINT_FILES <= files.keys():
        raise ValueError(f"Checkpoint incompleto: {path.name}. File mancanti: {sorted(CHECKPOINT_FILES - files.keys())}")
    atomic_write(path / CHECKPOINT_MARK, json_bytes({
        "signature": identity, "epoch": epoch, "validation_due": validation_due,
        "eval_loss": eval_loss, "files": files,
    }, indent=2))


def verify_checkpoint(path, identity):
    if not re.fullmatch(r"checkpoint-\d+", path.name):
        raise ValueError(f"Nome checkpoint inatteso: {path.name}.")
    data = read_json(path / CHECKPOINT_MARK)
    if data["signature"] != identity or not CHECKPOINT_FILES <= data["files"].keys():
        raise ValueError(f"Checkpoint non coerente con questa configurazione: {path.name}.")
    for name, digest in data["files"].items():
        if Path(name).name != name or checksum(path / name) != digest:
            raise ValueError(f"SHA-256 del checkpoint non coerente: {path.name}/{name}.")
    state = read_json(path / "trainer_state.json")
    if state["global_step"] != int(path.name.split("-")[-1]):
        raise ValueError(f"Passo di training incoerente: {path.name}.")
    return data


def complete_checkpoints(folder):
    return sorted(
        (path for path in folder.glob("checkpoint-*") if re.fullmatch(r"checkpoint-\d+", path.name)
         and (path / CHECKPOINT_MARK).is_file()),
        key=lambda path: int(path.name.split("-")[-1]),
    )


def adapter_hash(model, adapter_name="default"):
    from peft import get_peft_model_state_dict
    import torch

    digest = hashlib.sha256()
    for name, tensor in sorted(get_peft_model_state_dict(model, adapter_name=adapter_name).items()):
        digest.update(name.encode())
        digest.update(tensor.detach().cpu().contiguous().view(torch.uint8).numpy().tobytes())
    return digest.hexdigest()


def select_best(directory, identity):
    choices = []
    for checkpoint in complete_checkpoints(directory / "checkpoints"):
        reports = sorted((directory / "validation" / checkpoint.name).glob("attempt-*/summary.json"), reverse=True)
        for report in reports:
            manifest = read_json(report.with_name("manifest.json"))
            summary = read_json(report)["overall"]
            if manifest["state"] != "complete" or summary["runtime_errors"]:
                continue
            exact, false = summary["exact_match"]["value"], summary["false_activation"]["value"]
            if exact is None or false is None:
                continue
            metadata = read_json(checkpoint / CHECKPOINT_MARK)
            loss = metadata["eval_loss"]
            key = (-exact, false, loss if loss is not None else math.inf, int(checkpoint.name.split("-")[-1]))
            choices.append((key, checkpoint, report))
            break
    if not choices:
        raise ValueError("Nessuna valutazione semantica completa per selezionare un checkpoint.")
    _, chosen, report = min(choices)
    verify_checkpoint(chosen, identity)
    return chosen, report


def publish_selection(directory, checkpoint, report, tokenizer, model, identity):
    target = directory / "selected"
    data = {"signature": identity, "checkpoint": checkpoint.name,
            "validation_summary": str(report.relative_to(directory)),
            "adapter_sha256": checksum(checkpoint / "adapter_model.safetensors")}
    if target.exists():
        if (read_json(target / "selection.json") != data
                or checksum(target / "adapter" / "adapter_model.safetensors") != data["adapter_sha256"]):
            raise ValueError("La selezione salvata appartiene a un altro checkpoint.")
        return
    with tempfile.TemporaryDirectory(prefix=".selected-", dir=directory) as tmp:
        staged = Path(tmp) / "selected"
        adapter = staged / "adapter"
        adapter.mkdir(parents=True)
        for name in ("adapter_config.json", "adapter_model.safetensors"):
            shutil.copyfile(checkpoint / name, adapter / name)
        files = staged / "tokenizer"
        tokenizer.save_pretrained(files)
        model.config.save_pretrained(files)
        model.generation_config.save_pretrained(files)
        atomic_write(staged / "selection.json", json_bytes(data, indent=2))
        staged.rename(target)


def plot_history(directory):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axis = plt.subplots(figsize=(8, 4))
    events = read_jsonl(directory / "metrics.jsonl")
    for key, label in (("loss", "Training"), ("eval_loss", "Validation")):
        values = {event["step"]: event[key] for event in events if key in event and math.isfinite(event[key])}
        if values:
            points = sorted(values.items())
            axis.plot(*zip(*points), marker=".", label=label)
    axis.set(xlabel="Aggiornamento dell’ottimizzatore", ylabel="Loss sui token della risposta")
    if axis.has_data():
        axis.legend()
    fig.tight_layout()
    fig.savefig(directory / "loss.png", dpi=140)
    plt.close(fig)
