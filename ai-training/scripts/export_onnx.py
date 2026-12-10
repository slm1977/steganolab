"""Prepara il merge LoRA e un candidato ONNX FP32 con cache, su CPU."""
from __future__ import annotations

import argparse
from pathlib import Path
import tempfile

from benchmark_pytorch import source_identity, source_options
from dataset import checksum, json_bytes, read_json
from evaluate import Bridge, atomic_write
from prepare_training import fingerprint
from training_env import BASE_MODEL, environment_versions
from validate_dataset import MARKERS


def write_candidate(out, action):
    if out.exists():
        raise ValueError(f"Scegli una nuova directory: {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".fc02-export-", dir=out.parent) as temp:
        stage = Path(temp) / "candidate"
        stage.mkdir()
        action(stage)
        stage.rename(out)


def merge_adapter(selection, location, revision, stage):
    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    record = read_json(selection / "selection.json")
    profile = record["signature"]["profile"]
    adapter = selection / "adapter"
    if checksum(adapter / "adapter_model.safetensors") != record["adapter_sha256"]:
        raise ValueError("Il file dell’adattatore selezionato ha un hash diverso.")
    model, options = source_options(location, revision)
    if source_identity(model, options) != profile["model"]:
        raise ValueError("Il checkpoint base è diverso da quello dell’addestramento.")
    tokenizer = AutoTokenizer.from_pretrained(selection / "tokenizer", use_fast=True, local_files_only=True)
    if not tokenizer.is_fast or fingerprint(tokenizer) != profile["tokenizer_sha256"]:
        raise ValueError("Il tokenizer del checkpoint selezionato è diverso dal riferimento.")
    base = AutoModelForCausalLM.from_pretrained(model, dtype=torch.float32, **options)
    if base.config.model_type != "gemma3_text":
        raise ValueError("Serve l’architettura Gemma 3 testuale.")
    with Bridge() as bridge:
        bridge.call("tokens", {"encodings": {key: tokenizer.encode(key, add_special_tokens=False) for key in MARKERS},
                               "eosIds": base.generation_config.eos_token_id})
        probes = bridge.call("plan", {"rows": [
            {"question": "Apri la vista del bit meno significativo del rosso.", "expected": {"name": "showBitPlane"}},
            {"question": "Vorrei fare un esercizio, poi ti dico il tema.", "expected": {"kind": "no-call"}},
        ], "mode": "full"})["cases"]
    adapted = PeftModel.from_pretrained(base, adapter, is_trainable=False, local_files_only=True).eval()
    inputs = [tokenizer(row["prompt"], add_special_tokens=False, return_tensors="pt") for row in probes]
    with torch.inference_mode():
        expected = [adapted(**item, use_cache=False, logits_to_keep=1).logits.detach().clone() for item in inputs]
        merged = adapted.merge_and_unload(safe_merge=True).eval()
        merged.config.use_cache = True
        maximum_difference = 0.0
        for item, original in zip(inputs, expected):
            actual = merged(**item, use_cache=False, logits_to_keep=1).logits
            torch.testing.assert_close(actual, original, rtol=5e-4, atol=5e-4)
            maximum_difference = max(maximum_difference, (actual - original).abs().max().item())
    merged.save_pretrained(stage, safe_serialization=True)
    tokenizer.save_pretrained(stage)
    atomic_write(stage / "fc02-merge.json", json_bytes({
        "status": "merged_fp32", "probes": len(probes), "max_logit_abs_difference": maximum_difference,
        "base": profile["model"], "adapter_sha256": record["adapter_sha256"],
        "tokenizer_sha256": profile["tokenizer_sha256"], "libraries": environment_versions(),
    }, indent=2))


def export_fp32(merged, stage):
    import onnx
    from optimum.exporters.onnx import main_export

    provenance = read_json(merged / "fc02-merge.json")
    if provenance.get("status") != "merged_fp32":
        raise ValueError("Serve un modello consolidato e verificato da export_onnx.py merge.")
    main_export(
        str(merged.resolve()), stage, task="text-generation-with-past", device="cpu", dtype="fp32",
        local_files_only=True, trust_remote_code=False, do_validation=True,
    )
    graphs = {}
    for graph in sorted(stage.glob("*.onnx")):
        onnx.checker.check_model(str(graph))
        metadata = onnx.load(graph, load_external_data=False)
        graphs[graph.name] = {
            "inputs": [name.name for name in metadata.graph.input],
            "outputs": [name.name for name in metadata.graph.output],
            "opsets": {item.domain: item.version for item in metadata.opset_import},
            "onnx_sha256": checksum(graph),
        }
    if not any(
        any(name.startswith("past_key_values.") for name in item["inputs"])
        and any(name.startswith("present.") for name in item["outputs"])
        for item in graphs.values()
    ):
        raise ValueError("L’export non presenta un decoder con cache KV in ingresso e in uscita.")
    atomic_write(stage / "fc02-onnx.json", json_bytes({
        "status": "candidate_fp32", "task": "text-generation-with-past", "device": "cpu",
        "optimum_validation_requested": True, "merge": provenance, "graphs": graphs,
    }, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    merge = sub.add_parser("merge", help="Consolida e controlla i logits PyTorch del checkpoint selezionato")
    merge.add_argument("--selection", type=Path, required=True)
    merge.add_argument("--model", default=BASE_MODEL)
    merge.add_argument("--revision")
    merge.add_argument("--out", type=Path, required=True)
    export = sub.add_parser("fp32", help="Produce un candidato ONNX con cache, da collaudare in Fase F")
    export.add_argument("--merged", type=Path, required=True)
    export.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "merge":
            write_candidate(args.out, lambda stage: merge_adapter(args.selection, args.model, args.revision, stage))
        else:
            write_candidate(args.out, lambda stage: export_fp32(args.merged, stage))
        print(f"Artefatti salvati in {args.out}")
    except Exception as exc:
        parser.exit(1, f"Export fermato ({type(exc).__name__}): {exc}\n")


if __name__ == "__main__":
    main()
