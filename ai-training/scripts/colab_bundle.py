"""Crea un pacchetto sorgente FC-02 per l’apertura in Colab prima della pubblicazione Git."""
from __future__ import annotations

import argparse
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from dataset import ROOT, json_bytes, sha256

# L'elenco esplicito esclude cartelle utente, cache, checkpoint e credenziali.
ROOT_FILES = ("LICENSE", "ai-functiongemma.mjs", "docs/ai/FUNCTION_GEMMA_FINE_TUNING_TASK.md")
TRAINING_FILES = (
    "README.md", "train-config.json", "requirements-colab.txt", "requirements-export.txt",
    "schemas/functiongemma-v1.json", "datasets/v1/manifest.json", "datasets/v1/test-v1.lock.json",
    "datasets/v1/train.jsonl", "datasets/v1/validation.jsonl", "datasets/v1/test.jsonl",
    "datasets/regression-fc01.jsonl", "datasets/config-v1.json", "datasets/families/train.txt",
    "datasets/families/validation.txt", "datasets/families/test.txt",
    "reports/FASE_B.md", "reports/FASE_C.md", "reports/FASE_D.md", "reports/dataset-v1.json",
    "benchmark/protocol.mjs", "benchmark/metrics.mjs", "benchmark/node-bridge.mjs",
    "scripts/dataset.py", "scripts/functiongemma.mjs", "scripts/audit.py", "scripts/generate_dataset.py",
    "scripts/validate_dataset.py", "scripts/benchmark_pytorch.py", "scripts/evaluate.py",
    "scripts/training_env.py", "scripts/prepare_training.py", "scripts/training_io.py", "scripts/train.py",
    "scripts/export_onnx.py", "notebooks/fine_tuning.ipynb", "notebooks/export_onnx.ipynb",
)


def make_bundle(path):
    workspace = ROOT.parent
    names = sorted((*ROOT_FILES, *(f"ai-training/{name}" for name in TRAINING_FILES)))
    contents = {name: (workspace / name).read_bytes() for name in names}
    git = subprocess.run(["git", "rev-parse", "HEAD"], cwd=workspace, capture_output=True, text=True)
    contents["fc02-source.json"] = json_bytes({
        "format": 1, "base_commit": git.stdout.strip() if git.returncode == 0 else None,
        "files_sha256": {name: sha256(data) for name, data in contents.items()},
    }, indent=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as file, ZipFile(file, "w") as archive:
        for name, data in sorted(contents.items()):
            # Timestamp e permessi fissi per rigenerare gli stessi byte.
            entry = ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            entry.external_attr = 0o644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(f"{path} · {sha256(path.read_bytes())}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    make_bundle(parser.parse_args().out)
