"""Verifica il runtime e scarica una revisione immutabile del modello originale."""
from __future__ import annotations

import argparse
from importlib.metadata import version
import json
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen

from dataset import ROOT, checksum, json_bytes, read_json
from evaluate import atomic_write

BASE_MODEL = "google/functiongemma-270m-it"
PINNED_RUNTIME = ("torch", "transformers", "peft", "accelerate", "tokenizers", "huggingface-hub")


def environment_versions(names=PINNED_RUNTIME):
    return {name: version(name) for name in names}


def precision_for(torch, device, requested):
    if device == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA non disponibile. Seleziona un runtime NVIDIA e ripeti il controllo.")
    bf16 = device == "cuda" and torch.cuda.is_bf16_supported(including_emulation=False)
    if requested == "auto":
        return ("bf16" if bf16 else "fp16") if device == "cuda" else "fp32"
    if device == "cpu" and requested != "fp32":
        raise ValueError("Il profilo CPU usa fp32.")
    if requested == "bf16" and not bf16:
        raise ValueError("La GPU non supporta BF16 nativamente. Scegli auto, fp16 o fp32.")
    return requested


def install_node(bin_dir):
    """Fornisce un Node locale se il runtime Colab non ne espone uno adatto."""
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise ValueError("Il fallback Node è per Linux x86_64. Installa Node 18 o successivo nel runtime.")
    release = "node-v22.17.0-linux-x64"
    archive = release + ".tar.xz"
    digest = "325c0f1261e0c61bcae369a1274028e9cfb7ab7949c05512c5b1e630f7e80e12"
    bin_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".node-", dir=bin_dir) as temporary:
        path = Path(temporary) / archive
        with urlopen(f"https://nodejs.org/dist/v22.17.0/{archive}", timeout=60) as response, path.open("wb") as file:
            shutil.copyfileobj(response, file)
        if checksum(path) != digest:
            raise ValueError("SHA-256 del binario Node ufficiale diverso dal riferimento.")
        binary = Path(temporary) / "node"
        with tarfile.open(path) as tar:
            member = tar.getmember(f"{release}/bin/node")
            if not member.isfile():
                raise ValueError("Eseguibile Node mancante nell’archivio ufficiale.")
            with tar.extractfile(member) as source, binary.open("wb") as file:
                shutil.copyfileobj(source, file)
        binary.chmod(0o755)
        binary.replace(bin_dir / "node")
    print("Node.js 22.17.0 locale installato nel runtime.")


def check_runtime(profile, device, directory):
    import torch

    if profile == "export" and device != "cpu":
        raise ValueError("Il profilo di esportazione usa CPU.")
    files = [ROOT / "requirements-colab.txt"]
    if profile == "export":
        files.append(ROOT / "requirements-export.txt")
    pins = {}
    for file in files:
        for line in file.read_text().splitlines():
            if "==" in line and not line.startswith("#"):
                name, pinned = line.split("==", 1)
                pins[name] = pinned
    installed = environment_versions(pins)
    mismatches = [f"{name} {installed[name]} (atteso {pin})"
                  for name, pin in pins.items() if installed[name].split("+")[0] != pin]
    if mismatches:
        raise ValueError("Dipendenze fuori dal profilo verificato: " + ", ".join(mismatches))
    subprocess.run([sys.executable, "-m", "pip", "check"], check=True)
    node = subprocess.check_output(["node", "--version"], text=True).strip()
    if int(node.lstrip("v").split(".", 1)[0]) < 18:
        raise ValueError("Serve Node 18 o successivo per il parser del Playground.")
    print("Node", node)
    print(f"Python {sys.version.split()[0]} · disco libero {shutil.disk_usage(directory).free / 2**30:.1f} GiB")
    print(json.dumps(installed, indent=2))
    if device == "cuda":
        selected = precision_for(torch, "cuda", "auto")
        if shutil.which("nvidia-smi"):
            subprocess.run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total,memory.free",
                            "--format=csv"], check=True)
        if (torch.ones(1, device="cuda") + 1).item() != 2:
            raise ValueError("Il test minimo CUDA non è riuscito.")
        free, total = torch.cuda.mem_get_info()
        print(f"{torch.cuda.get_device_name(0)} · CUDA PyTorch {torch.version.cuda} · "
              f"VRAM libera {free / 2**30:.2f} / {total / 2**30:.2f} GiB · precisione auto {selected}")
    elif profile == "export":
        import onnx
        import onnxruntime
        print(f"ONNX {onnx.__version__} · ONNX Runtime {onnxruntime.__version__} · CPU")
    else:
        print("Profilo di collaudo PyTorch su CPU")


def fetch_model(output, requested_revision):
    from huggingface_hub import HfApi, snapshot_download
    from huggingface_hub.errors import HfHubHTTPError

    if requested_revision and not re.fullmatch(r"[a-f0-9]{40}", requested_revision):
        raise ValueError("La revisione del modello, se indicata, deve essere un commit completo.")
    if output.exists():
        previous = read_json(output)
        if previous.get("model") != BASE_MODEL or (
            requested_revision and previous.get("revision") != requested_revision
        ):
            raise ValueError("Manifest modello già esistente con una revisione diversa.")
        requested_revision = previous["revision"]
    try:
        resolved = requested_revision or HfApi().model_info(BASE_MODEL).sha
        if not resolved or not re.fullmatch(r"[a-f0-9]{40}", resolved):
            raise ValueError("Hugging Face non ha restituito un commit valido.")
        snapshot_download(
            BASE_MODEL, revision=resolved,
            allow_patterns=["*.safetensors", "*.safetensors.index.json", "*.json", "*.model", "*.jinja"],
        )
    except HfHubHTTPError as exc:
        status = exc.response.status_code if exc.response is not None else None
        if status in {401, 403, 404}:
            raise ValueError(
                f"Accesso a {BASE_MODEL} non riuscito (HTTP {status}). Accetta i termini Gemma, "
                "controlla la revisione e usa un token Hugging Face di sola lettura."
            ) from None
        raise ValueError(f"Download Hugging Face non riuscito (HTTP {status}).") from None
    output.parent.mkdir(parents=True, exist_ok=True)
    atomic_write(output, json_bytes({"model": BASE_MODEL, "revision": resolved}, indent=2))
    print(f"Modello in cache: {BASE_MODEL} @ {resolved}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("check")
    check.add_argument("--profile", choices=("training", "export"), default="training")
    check.add_argument("--device", choices=("cpu", "cuda"), default="cuda")
    check.add_argument("--disk", type=Path, default=Path.cwd())
    download_node = sub.add_parser("install-node")
    download_node.add_argument("--bin", type=Path, required=True)
    fetch = sub.add_parser("fetch-model")
    fetch.add_argument("--revision")
    fetch.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    try:
        if args.command == "check":
            check_runtime(args.profile, args.device, args.disk)
        elif args.command == "install-node":
            install_node(args.bin)
        else:
            fetch_model(args.out, args.revision)
    except (ValueError, KeyError, OSError, ImportError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
