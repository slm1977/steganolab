"""Benchmark FC-02 con serializer, protocollo e parser JavaScript del Playground."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import platform
import subprocess
import sys

from benchmark_pytorch import PyTorchBackend
from dataset import REGRESSION, ROOT, SCHEMA, checksum, contract, json_bytes, jsonl_bytes, parse_json, read_json, read_jsonl, sha256

BUNDLE = ROOT / "datasets/v1"
JS_BRIDGE = ROOT / "benchmark/node-bridge.mjs"
PROTOCOL_SOURCES = [ROOT.parent / "ai-functiongemma.mjs", ROOT / "benchmark/protocol.mjs",
                    ROOT / "benchmark/metrics.mjs", JS_BRIDGE]
RUNNER_SOURCES = [Path(__file__), Path(__file__).with_name("benchmark_pytorch.py")]
DEFAULT_SEED = 20261209


class Bridge:
    def __enter__(self):
        self.process = subprocess.Popen(
            ["node", str(JS_BRIDGE)], encoding="utf-8", stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            start_new_session=os.name == "posix",
        )
        return self

    def __exit__(self, *_):
        self.process.stdin.close()
        self.process.stdout.close()
        self.process.wait()

    def call(self, command, payload):
        self.process.stdin.write(json_bytes({"command": command, "payload": payload}).decode("utf-8"))
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise ValueError("Il bridge JavaScript si è chiuso senza risposta")
        reply = parse_json(line)
        if "error" in reply:
            raise ValueError(reply["error"])
        return reply["value"]


def load_cases(bridge, bundle, split, mode):
    schema = contract()
    manifest = read_json(bundle / "manifest.json")
    lock = read_json(bundle / "test-v1.lock.json") if split == "test" else None
    if manifest["schema_sha256"] != checksum(SCHEMA):
        raise ValueError("Lo schema del dataset non corrisponde ai preset attivi")
    expected = bridge.call("reference", {"manifest": manifest, "lock": lock, "split": split})
    path = REGRESSION if split == "regression" else bundle / f"{split}.jsonl"
    raw = path.read_bytes()
    if sha256(raw) != expected["sha256"]:
        raise ValueError(f"Checksum errato per {split}")
    rows = [parse_json(line) for line in raw.decode("utf-8").splitlines()]
    if len(rows) != expected["count"] or len({row["id"] for row in rows}) != len(rows):
        raise ValueError(f"Conteggio o ID incoerenti per {split}")
    if any(row["schema_version"] != schema["schema_version"] for row in rows):
        raise ValueError("Versione dello schema incompatibile")
    return bridge.call("plan", {"rows": rows, "mode": mode}), {
        "version": manifest["dataset_version"], "split": split, "sha256": expected["sha256"],
        "count": expected["count"], "seed": manifest["config"]["seed"], "locked_test": lock is not None,
        "max_context_tokens": manifest["config"]["max_context_tokens"],
    }


def atomic_write(path, data):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_bytes(data)
    temporary.replace(path)


def now():
    return datetime.now(timezone.utc).isoformat()


def revision():
    git = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True)
    return git.stdout.strip() if git.returncode == 0 else None


def write_report(directory, rows, manifest):
    with Bridge() as bridge:
        exported = bridge.call("export", {"rows": rows, "planned": len(manifest["case_ids"])})
    atomic_write(directory / "results.jsonl", jsonl_bytes(rows))
    atomic_write(directory / "results.csv", exported["csv"].encode("utf-8"))
    atomic_write(directory / "summary.json", json_bytes(exported["summary"], indent=2))
    atomic_write(directory / "manifest.json", json_bytes(manifest, indent=2))


def perform(args, backend_factory=PyTorchBackend, progress=print):
    with Bridge() as bridge:
        plan, dataset = load_cases(bridge, args.dataset, args.split, args.mode)
    cases = plan["cases"]
    manifest = {
        "report_version": 1, "state": "running", "started_at": now(),
        "protocol": plan["protocol"], "mode": args.mode, "seed": args.seed, "dataset": dataset,
        "schema_sha256": checksum(SCHEMA), "git_revision": revision(),
        "protocol_sources": {path.name: checksum(path) for path in PROTOCOL_SOURCES},
        "runner_sources": {path.name: checksum(path) for path in RUNNER_SOURCES},
        "platform": platform.platform(), "python": platform.python_version(),
        "node": subprocess.check_output(["node", "--version"], text=True).strip(),
        "case_ids": [case["row"]["id"] for case in cases],
        "prompts_sha256": sha256(jsonl_bytes([case["prompt"] for case in cases])),
        "runtime": None,
    }
    directory = args.out
    directory.mkdir(parents=True, exist_ok=False)
    atomic_write(directory / "manifest.json", json_bytes(manifest, indent=2))
    rows = []
    code = 0
    try:
        with (directory / "results.jsonl").open("xb") as stream, Bridge() as bridge:
            progress("Caricamento controllato del modello…", file=sys.stderr, flush=True)
            backend = backend_factory(args, bridge, plan["protocol"], dataset["max_context_tokens"])
            manifest["runtime"] = backend.metadata
            atomic_write(directory / "manifest.json", json_bytes(manifest, indent=2))
            for case in cases:
                detail = backend.generate(case["prompt"], bridge)
                row = bridge.call("record", {"row": case["row"], "detail": detail})
                rows.append(row)
                stream.write(jsonl_bytes([row]))
                stream.flush()
                progress(f"{len(rows)}/{len(cases)}  {row['id']}  {row['outcome']['status']}",
                         file=sys.stderr, flush=True)
            manifest["state"] = "complete"
    except KeyboardInterrupt:
        manifest["state"] = "interrupted"
        code = 130
    except Exception as exc:
        manifest["state"] = "failed"
        manifest["fatal_error"] = {"type": type(exc).__name__, "message": str(exc)}
        progress(f"Benchmark interrotto per errore: {exc}", file=sys.stderr, flush=True)
        code = 1
    manifest.update(finished_at=now(), recorded=len(rows))
    write_report(directory, rows, manifest)
    progress(f"{manifest['state']}: {len(rows)}/{len(cases)} record in {directory}", file=sys.stderr, flush=True)
    return code


def compare(original, specialized):
    keys = ("protocol", "protocol_sources", "case_ids", "prompts_sha256", "schema_sha256", "dataset", "seed")
    manifests = [read_json(path / "manifest.json") for path in (original, specialized)]
    first, second = manifests
    differences = [key for key in keys if first[key] != second[key]]
    for item in manifests:
        if item["state"] != "complete" or item["runtime"]["backend"] != "pytorch":
            raise ValueError("Il confronto richiede due run PyTorch completi")
    tokenizer = "encoding_sha256"
    if first["runtime"]["tokenizer"][tokenizer] != second["runtime"]["tokenizer"][tokenizer]:
        differences.append("tokenizer")
    if differences:
        raise ValueError("Run non confrontabili: " + ", ".join(differences))
    summaries = [read_json(path / "summary.json") for path in (original, specialized)]
    for directory, manifest, summary in zip((original, specialized), manifests, summaries):
        if ([row["id"] for row in read_jsonl(directory / "results.jsonl")] != manifest["case_ids"]
                or summary["recorded"] != len(manifest["case_ids"])):
            raise ValueError("Risultati incompleti o non coerenti con il manifest")
    aggregate = ["accuracy", "exact_match", "function_selection", "formal_validity", "no_call", "false_activation"]
    deltas = {}
    for key in aggregate:
        left, right = (summary["overall"][key]["value"] for summary in summaries)
        deltas[key] = None if left is None or right is None else right - left
    return {
        "dataset": first["dataset"], "case_ids": first["case_ids"], "delta_specialized_minus_original": deltas,
        "original": {"runtime": first["runtime"], "summary": summaries[0]},
        "specialized": {"runtime": second["runtime"], "summary": summaries[1]},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="Esegue inferenza sequenziale con PyTorch")
    run.add_argument("--model", default="google/functiongemma-270m-it")
    run.add_argument("--revision", help="Commit Hub completo del modello")
    run.add_argument("--tokenizer", help="Directory locale o ID Hub del tokenizer comune")
    run.add_argument("--tokenizer-revision")
    run.add_argument("--adapter", help="Adattatore LoRA locale oppure su Hub")
    run.add_argument("--adapter-revision")
    run.add_argument("--name", default="functiongemma")
    run.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
    run.add_argument("--dtype", choices=("auto", "fp32", "bf16", "fp16"), default="auto")
    run.add_argument("--seed", type=int, default=DEFAULT_SEED)
    run.add_argument("--dataset", type=Path, default=BUNDLE)
    run.add_argument("--split", choices=("validation", "regression", "test"), default="validation")
    run.add_argument("--mode", choices=("smoke", "full"), default="smoke")
    run.add_argument("--full-cpu", action="store_true", help="Conferma l'esecuzione di un run completo su CPU")
    run.add_argument("--heldout", action="store_true", help="Conferma il test finale con protocollo già fissato")
    run.add_argument("--out", type=Path, required=True, help="Nuova directory dei risultati")
    comparison = sub.add_parser("compare", help="Confronta due report PyTorch completi e allineati")
    comparison.add_argument("original", type=Path)
    comparison.add_argument("specialized", type=Path)
    comparison.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "compare":
            compared = compare(args.original, args.specialized)
            with args.out.open("xb") as output:
                output.write(json_bytes(compared, indent=2))
            return 0
        if args.mode == "full" and args.device == "cpu" and not args.full_cpu:
            parser.error("Un benchmark completo su CPU richiede --full-cpu")
        if args.split == "test" and (args.mode != "full" or not args.heldout):
            parser.error("Il test congelato richiede --mode full --heldout dopo la scelta della configurazione")
        if (args.tokenizer_revision and not args.tokenizer) or (args.adapter_revision and not args.adapter):
            parser.error("Specifica l'artefatto per la relativa revisione")
        return perform(args)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    sys.exit(main())
