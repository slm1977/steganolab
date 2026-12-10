"""Supervised fine-tuning LoRA di FunctionGemma, con validazione e ripresa."""
from __future__ import annotations

import argparse
import fcntl
import math
from pathlib import Path
import subprocess
import sys
from time import perf_counter
from types import SimpleNamespace

from benchmark_pytorch import PyTorchBackend, source_identity, source_options
from dataset import ROOT, checksum, json_bytes, jsonl_bytes, read_json, sha256
from evaluate import Bridge, atomic_write, load_cases, now, perform
from prepare_training import fingerprint
from training_env import BASE_MODEL, environment_versions, precision_for
from training_io import (
    DEFAULT_CONFIG, CausalCollator, adapter_hash, append_log, complete_checkpoints, load_prepared,
    plot_history, publish_selection, seal_checkpoint, select_best, smoke_subset, validate_config, verify_checkpoint,
)
from validate_dataset import MARKERS


def check_baseline(folder, model, prepared, bundle, seed):
    report = read_json(folder / "manifest.json")
    overall = read_json(folder / "summary.json")["overall"]
    with Bridge() as bridge:
        plan, dataset = load_cases(bridge, bundle, "validation", "full")
    runtime = report.get("runtime") or {}
    if (report["state"] != "complete" or report["mode"] != "full" or report["dataset"] != dataset
            or report["recorded"] != len(plan["cases"]) or report["case_ids"] != [case["row"]["id"] for case in plan["cases"]]
            or report["seed"] != seed
            or report["prompts_sha256"] != sha256(jsonl_bytes([case["prompt"] for case in plan["cases"]]))
            or report["schema_sha256"] != prepared["schema_sha256"]
            or report["protocol_sources"] != prepared["protocol_sources"] or report["protocol"] != plan["protocol"]
            or runtime.get("model") != model or runtime.get("adapter") is not None
            or runtime.get("tokenizer", {}).get("encoding_sha256") != prepared["tokenizer_sha256"]
            or overall["runtime_errors"] != 0):
        raise ValueError("Serve la baseline originale completa su validation, con stesso modello, tokenizer e protocollo.")
    return {"manifest_sha256": checksum(folder / "manifest.json"), "summary_sha256": checksum(folder / "summary.json")}


def profile(args, config, prepared, model, precision):
    return {
        "config": config, "prepared": checksum(args.prepared / "manifest.json"), "model": model,
        "tokenizer_sha256": prepared["tokenizer_sha256"], "schema_sha256": prepared["schema_sha256"],
        "test_sha256": prepared["test_sha256"], "precision": precision, "device": args.device,
        "libraries": environment_versions(), "code_sha256": {
            name: checksum(ROOT / "scripts" / name) for name in
            ("train.py", "training_io.py", "prepare_training.py", "benchmark_pytorch.py", "training_env.py")
        },
    }


def check_smoke(folder, expected):
    smoke = read_json(folder / "manifest.json")
    if smoke["state"] != "complete" or smoke["mode"] != "smoke" or smoke["profile"] != expected:
        raise ValueError("Serve uno smoke completato con gli stessi dati, modello, configurazione e runtime.")
    check = smoke["smoke_checks"]
    if not all(check.get(key) for key in ("finite_loss", "nonzero_gradients", "updated_adapter", "reloaded_adapter")):
        raise ValueError("Lo smoke non ha superato tutti i controlli.")
    return checksum(folder / "manifest.json")


def open_run(directory, signature, resume):
    manifest_path = directory / "manifest.json"
    if not resume:
        directory.mkdir(parents=True, exist_ok=False)
        return None
    prior = read_json(manifest_path)
    if prior["signature"] != signature or prior["mode"] != "full":
        raise ValueError("Ripresa incompatibile con modello, dati, configurazione, baseline o software del run.")
    if prior["state"] == "complete":
        raise ValueError("Questo run è già completo.")
    checkpoints = complete_checkpoints(directory / "checkpoints")
    if resume == "latest":
        if not checkpoints:
            raise ValueError("Nessun checkpoint completo: avvia un nuovo run in una directory distinta.")
        chosen = checkpoints[-1]
    else:
        chosen = Path(resume).resolve()
        if chosen.parent != (directory / "checkpoints").resolve():
            raise ValueError("Il checkpoint deve appartenere alla directory del run da riprendere.")
    verify_checkpoint(chosen, signature)
    return chosen


def benchmark_checkpoint(run, checkpoint, model, tokenizer, torch, bundle, prepared, precision, seed):
    folder = run / "validation" / checkpoint.name
    folder.mkdir(parents=True, exist_ok=True)
    for artifact in sorted(folder.glob("attempt-*/summary.json"), reverse=True):
        if (read_json(artifact.with_name("manifest.json"))["state"] == "complete"
                and read_json(artifact)["overall"]["runtime_errors"] == 0):
            return
    index = 1 + max((int(path.name.split("-")[-1]) for path in folder.glob("attempt-[0-9][0-9][0-9]")), default=0)
    options = SimpleNamespace(dataset=bundle, split="validation", mode="full", seed=seed,
                              out=folder / f"attempt-{index:03d}")
    metadata = {
        "backend": "pytorch", "name": checkpoint.name, "model": prepared["model"],
        "adapter": {"revision": None, "checkpoint": checkpoint.name,
                    "sha256": checksum(checkpoint / "adapter_model.safetensors")},
        "tokenizer": {"encoding_sha256": prepared["tokenizer_sha256"]},
        "environment": {"device": next(model.parameters()).device.type, "dtype": precision,
                        "precision_mode": "training_autocast"},
    }
    active = model.training
    autocast = {"fp16": torch.float16, "bf16": torch.bfloat16}.get(precision)
    print(f"Validazione semantica di {checkpoint.name} sullo split validation.", flush=True)
    try:
        model.eval()
        status = perform(
            options, backend_factory=lambda _, bridge, protocol, length: PyTorchBackend.from_loaded(
                model, tokenizer, protocol, length, metadata, autocast,
            ),
        )
    finally:
        model.train(active)
    if status == 130:
        raise KeyboardInterrupt
    if status:
        raise ValueError(f"Benchmark del checkpoint fallito: {options.out}.")
    overall = read_json(options.out / "summary.json")["overall"]
    if overall["runtime_errors"]:
        raise ValueError(f"Validazione con errori di inferenza: {options.out}.")
    append_log(run / "metrics.jsonl", {
        "step": int(checkpoint.name.split("-")[-1]), "semantic_exact_match": overall["exact_match"],
        "false_activation": overall["false_activation"], "formal_validity": overall["formal_validity"],
    })
    print(f"{checkpoint.name}: exact match {overall['exact_match']['numerator']}/"
          f"{overall['exact_match']['denominator']}; false attivazioni "
          f"{overall['false_activation']['numerator']}/{overall['false_activation']['denominator']}.", flush=True)


def training_callbacks(args, config, signature, validate_epoch, resume_path):
    import torch
    from transformers import TrainerCallback

    class Monitor(TrainerCallback):
        started = None
        due = False
        eval_loss = None
        nonzero_gradients = False
        finite_loss = False
        steps = 0

        def on_train_begin(self, arguments, state, control, model, **kwargs):
            if arguments.device.type == "cuda":
                torch.cuda.reset_peak_memory_stats()
            if resume_path:
                checkpoint = verify_checkpoint(resume_path, signature)
                if checkpoint["validation_due"]:
                    validate_epoch(resume_path, model)

        def on_step_begin(self, arguments, state, control, **kwargs):
            self.started = perf_counter()

        def on_pre_optimizer_step(self, arguments, state, control, model, **kwargs):
            if args.mode != "smoke":
                return
            grads = [param.grad for param in model.parameters() if param.requires_grad and param.grad is not None]
            norms = torch.stack([grad.detach().float().norm() for grad in grads]).cpu() if grads else torch.empty(0)
            if not torch.isfinite(norms).all():
                raise ValueError("Gradiente LoRA non finito nello smoke.")
            self.nonzero_gradients |= bool(norms.gt(0).any())

        def on_step_end(self, arguments, state, control, **kwargs):
            # La lettura della memoria riguarda il processo corrente, non la GPU intera.
            memory = {}
            if arguments.device.type == "cuda":
                torch.cuda.synchronize()
                memory = {"gpu_allocated_mb": torch.cuda.memory_allocated() / 2**20,
                          "gpu_peak_allocated_mb": torch.cuda.max_memory_allocated() / 2**20,
                          "gpu_peak_reserved_mb": torch.cuda.max_memory_reserved() / 2**20}
            self.steps += 1
            elapsed_ms = (perf_counter() - self.started) * 1000
            append_log(args.out / "steps.jsonl", {
                "step": state.global_step, "epoch": state.epoch, "step_ms": elapsed_ms, **memory,
            })
            if args.mode == "smoke" or state.global_step % config["logging_steps"] == 0:
                vram = (f" · VRAM picco allocato {memory['gpu_peak_allocated_mb']:.0f} MiB" if memory else "")
                print(f"Step {state.global_step} · {elapsed_ms:.0f} ms{vram}", flush=True)
            if args.mode == "full" and state.global_step % config["checkpoint_steps"] == 0:
                if not math.isclose(state.epoch, round(state.epoch), abs_tol=1e-8):
                    control.should_save = True

        def on_epoch_end(self, arguments, state, control, **kwargs):
            self.due = args.mode == "full"

        def on_log(self, arguments, state, control, logs=None, **kwargs):
            entry = {"step": state.global_step, **(logs or {})}
            for key, value in entry.items():
                if isinstance(value, float) and not math.isfinite(value):
                    raise ValueError(f"Metrica non finita: {key}, step {state.global_step}.")
            self.finite_loss |= "loss" in entry and math.isfinite(entry["loss"])
            if "eval_loss" in entry:
                self.eval_loss = entry["eval_loss"]
            append_log(args.out / "metrics.jsonl", entry)

        def on_save(self, arguments, state, control, model, **kwargs):
            checkpoint = Path(arguments.output_dir) / f"checkpoint-{state.global_step}"
            seal_checkpoint(checkpoint, signature, state.epoch, self.due, self.eval_loss if self.due else None)
            if self.due:
                validate_epoch(checkpoint, model)
            self.due = False

    return Monitor()


def configure_trainer(args, config, prepared, rows, model, tokenizer, monitor, precision):
    from transformers import Trainer, TrainingArguments

    smoke = args.mode == "smoke"
    kwargs = {
        "output_dir": str(args.out / "checkpoints"), "use_cpu": args.device == "cpu",
        "num_train_epochs": config["epochs"], "max_steps": config["smoke_steps"] if smoke else -1,
        "per_device_train_batch_size": config["batch_size"], "per_device_eval_batch_size": config["batch_size"],
        "gradient_accumulation_steps": config["gradient_accumulation"],
        "learning_rate": config["learning_rate"], "max_grad_norm": config["max_grad_norm"],
        "optim": config["optimizer"], "lr_scheduler_type": config["scheduler"], "warmup_ratio": config["warmup_ratio"],
        "bf16": precision == "bf16", "fp16": precision == "fp16",
        "gradient_checkpointing": config["gradient_checkpointing"],
        "gradient_checkpointing_kwargs": {"use_reentrant": False},
        "eval_strategy": "steps" if smoke else "epoch", "save_strategy": "steps" if smoke else "epoch",
        "eval_steps": config["smoke_steps"], "save_steps": config["smoke_steps"],
        "logging_steps": 1 if smoke else config["logging_steps"], "logging_first_step": True,
        "logging_nan_inf_filter": False, "prediction_loss_only": True, "remove_unused_columns": False,
        "label_names": ["labels"],
        "seed": config["seed"], "data_seed": config["seed"], "dataloader_pin_memory": args.device == "cuda",
        "report_to": [], "push_to_hub": False, "save_safetensors": True, "disable_tqdm": True,
    }
    return Trainer(
        model=model, args=TrainingArguments(**kwargs), processing_class=tokenizer,
        train_dataset=rows["train"], eval_dataset=rows["validation"], callbacks=[monitor],
        data_collator=CausalCollator(prepared["max_length"], prepared["pad_token_id"]),
    )


def run_training(args):
    import torch
    from peft import LoraConfig, TaskType, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer, set_seed

    config = validate_config(read_json(args.config))
    prepared, rows = load_prepared(args.prepared)
    bundle = args.dataset or Path(prepared["dataset"])
    location, options = source_options(args.model, args.revision)
    model_reference = source_identity(location, options)
    if model_reference != prepared["model"]:
        raise ValueError("Il checkpoint base è diverso da quello usato per preparare i dati.")
    release = read_json(bundle / "manifest.json")
    if (any(prepared["splits"][split]["source_sha256"] != release["splits"][split]["sha256"]
            for split in ("train", "validation"))
            or checksum(bundle / "test.jsonl") != prepared["test_sha256"]):
        raise ValueError("Il dataset di partenza diverge da quello preparato.")
    resolved = precision_for(torch, args.device, config["precision"])
    if args.device == "cuda" and torch.cuda.device_count() != 1:
        raise ValueError("Esporre una singola GPU al processo di training.")
    if args.device == "cpu" and args.mode == "full":
        raise ValueError("Il run completo richiede una GPU CUDA.")
    details = profile(args, config, prepared, model_reference, resolved)
    signature = {"profile": details, "mode": args.mode}
    if args.mode == "full":
        signature["baseline"] = check_baseline(args.baseline, model_reference, prepared, bundle, config["seed"])
        signature["smoke_sha256"] = check_smoke(args.smoke_report, details)
    else:
        rows = {split: smoke_subset(items, config[f"smoke_{split}_examples"]) for split, items in rows.items()}
    incoming = open_run(args.out, signature, args.resume)
    report = {"state": "running", "started_at": now(), "mode": args.mode, "profile": details,
              "signature": signature, "resumed_from": incoming.name if incoming else None,
              "training_examples": {split: len(items) for split, items in rows.items()},
              "effective_batch_per_gpu": config["batch_size"] * config["gradient_accumulation"]}
    manifest_file = args.out / "manifest.json"
    atomic_write(manifest_file, json_bytes(report, indent=2))
    code = 0
    started = perf_counter()
    try:
        set_seed(config["seed"])
        tokenizer = AutoTokenizer.from_pretrained(location, use_fast=True, **options)
        if not tokenizer.is_fast or fingerprint(tokenizer) != prepared["tokenizer_sha256"] or tokenizer.pad_token_id != 0:
            raise ValueError("Il tokenizer del training non corrisponde al manifest dei dati.")
        # Base in fp32 e autocast controllato da Trainer. PEFT allena solo gli adattatori.
        base = AutoModelForCausalLM.from_pretrained(location, dtype=torch.float32, **options)
        with Bridge() as bridge:
            encodings = {marker: tokenizer.encode(marker, add_special_tokens=False) for marker in MARKERS}
            bridge.call("tokens", {"encodings": encodings, "eosIds": base.generation_config.eos_token_id})
        linear = {name.rsplit(".", 1)[-1] for name, module in base.named_modules() if isinstance(module, torch.nn.Linear)}
        missing = set(config["target_modules"]) - linear
        if base.config.model_type != "gemma3_text" or missing:
            raise ValueError(f"Atteso Gemma 3 testuale con proiezioni LoRA complete. Moduli mancanti: {sorted(missing)}.")
        if getattr(base.config, "max_position_embeddings", 0) < prepared["max_length"]:
            raise ValueError("Finestra del modello minore del limite preparato.")
        base.config.use_cache = False
        model = get_peft_model(base, LoraConfig(
            task_type=TaskType.CAUSAL_LM, r=config["rank"], lora_alpha=config["alpha"],
            lora_dropout=config["dropout"], target_modules=config["target_modules"], bias="none",
        ))
        trainable, total = model.get_nb_trainable_parameters()
        if not (0 < trainable < total) or any(
            param.requires_grad and ".lora_" not in name for name, param in model.named_parameters()
        ):
            raise ValueError("L’insieme dei parametri addestrabili non è limitato a LoRA.")
        print(f"Parametri LoRA: {trainable:,}/{total:,}; precisione {resolved}.", flush=True)
        report.update(trainable_parameters=trainable, total_parameters=total)
        initial = adapter_hash(model) if args.mode == "smoke" else None
        monitor = training_callbacks(
            args, config, signature, lambda path, current: benchmark_checkpoint(
                args.out, path, current, tokenizer, torch, bundle, prepared, resolved, config["seed"],
            ), incoming,
        )
        trainer = configure_trainer(args, config, prepared, rows, model, tokenizer, monitor, resolved)
        result = trainer.train(resume_from_checkpoint=str(incoming) if incoming else None)
        report["global_step"] = result.global_step
        if args.mode == "smoke":
            path = args.out / "checkpoints" / f"checkpoint-{result.global_step}"
            verify_checkpoint(path, signature)
            current = adapter_hash(model)
            model.load_adapter(str(path), adapter_name="smoke_reload", is_trainable=False)
            reloaded = adapter_hash(model, "smoke_reload") == current
            model.delete_adapter("smoke_reload")
            report["smoke_checks"] = {
                "finite_loss": monitor.finite_loss and math.isfinite(result.training_loss) and
                               monitor.eval_loss is not None and math.isfinite(monitor.eval_loss),
                "nonzero_gradients": monitor.nonzero_gradients, "updated_adapter": current != initial,
                "reloaded_adapter": reloaded, "optimizer_steps": monitor.steps,
            }
            if not all(report["smoke_checks"].values()):
                raise ValueError("Almeno una verifica dello smoke LoRA non è riuscita.")
        else:
            chosen, summary = select_best(args.out, signature)
            model.config.use_cache = True
            publish_selection(args.out, chosen, summary, tokenizer, model, signature)
            report["selected_checkpoint"] = chosen.name
        plot_history(args.out)
        report["state"] = "complete"
    except KeyboardInterrupt:
        report["state"] = "interrupted"
        code = 130
    except Exception as exc:
        report["state"] = "failed"
        report["error"] = {"type": type(exc).__name__, "message": str(exc)}
        if isinstance(exc, torch.cuda.OutOfMemoryError):
            print("VRAM esaurita. Riduci il microbatch o abilita il gradient checkpointing e prova un nuovo smoke.", file=sys.stderr)
        print(f"Training fermato: {exc}", file=sys.stderr, flush=True)
        code = 1
    report.update(finished_at=now(), elapsed_seconds=perf_counter() - started)
    atomic_write(manifest_file, json_bytes(report, indent=2))
    print(f"{report['state']}: {args.out}", flush=True)
    return code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=BASE_MODEL)
    parser.add_argument("--revision")
    parser.add_argument("--dataset", type=Path, help="Override del percorso del dataset canonico dopo un trasferimento")
    parser.add_argument("--prepared", type=Path, required=True)
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--device", choices=("cuda", "cpu"), default="cuda")
    parser.add_argument("--mode", choices=("smoke", "full"), default="smoke")
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--smoke-report", type=Path)
    parser.add_argument("--resume", help="latest o percorso di un checkpoint del run")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.mode == "full" and not (args.baseline and args.smoke_report):
        parser.error("--mode full richiede --baseline e --smoke-report")
    if args.mode == "smoke" and args.resume:
        parser.error("Per ripetere lo smoke indica una nuova directory di output")
    try:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.with_name(f".{args.out.name}.lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise ValueError("Un altro processo sta già usando la directory del run.") from exc
            return run_training(args)
    except (ValueError, KeyError, OSError, ImportError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    sys.exit(main())
