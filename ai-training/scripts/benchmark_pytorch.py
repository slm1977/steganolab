"""Backend PyTorch per il protocollo FC-02."""
from __future__ import annotations

import hashlib
from inspect import signature
from pathlib import Path
import re
from time import perf_counter

from dataset import sha256
from validate_dataset import MARKERS


def elapsed(start):
    return (perf_counter() - start) * 1000


def source_options(location, revision):
    path = Path(location)
    if path.is_dir():
        if revision is not None:
            raise ValueError(f"Una directory locale non usa --revision: {location}")
        return str(path.resolve()), {"local_files_only": True}
    if not revision or not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError(f"Per un modello Hub serve il commit completo (40 cifre esadecimali): {location}")
    return location, {"revision": revision}


def source_identity(location, options):
    revision = options.get("revision")
    if revision:
        return {"source": location, "revision": revision}
    path = Path(location)
    artifacts = {}
    extensions = {".safetensors", ".bin", ".json", ".model", ".jinja"}
    for item in sorted(path.rglob("*")):
        if not item.is_file() or item.suffix not in extensions:
            continue
        digest = hashlib.sha256()
        with item.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        artifacts[item.relative_to(path).as_posix()] = digest.hexdigest()
    return {"source": path.name, "revision": None, "file_sha256": artifacts}


class FirstToken:
    def __init__(self, start):
        self.start = start
        self.prompt_seen = False
        self.milliseconds = None

    def put(self, _):
        if not self.prompt_seen:
            self.prompt_seen = True
        elif self.milliseconds is None:
            self.milliseconds = elapsed(self.start)

    def end(self):
        pass


class PyTorchBackend:
    def __init__(self, args, bridge, protocol, max_context):
        try:
            import torch
            import transformers
            from transformers import AutoModelForCausalLM, AutoTokenizer
        except ImportError as exc:
            raise ValueError("Il backend PyTorch richiede torch e transformers nell'ambiente di inferenza") from exc

        self.torch = torch
        self.protocol = protocol
        self.max_context = max_context
        self.device = torch.device(args.device)
        self.autocast_dtype = None
        if args.device == "cuda" and not torch.cuda.is_available():
            raise ValueError("CUDA non disponibile nel runtime remoto")
        bf16 = args.device == "cuda" and torch.cuda.is_bf16_supported(including_emulation=False)
        default_dtype = ("bf16" if bf16 else "fp16") if args.device == "cuda" else "fp32"
        dtype = default_dtype if args.dtype == "auto" else args.dtype
        if args.device == "cpu" and dtype != "fp32":
            raise ValueError("Il profilo CPU usa fp32")
        if dtype == "bf16" and not bf16:
            raise ValueError("Il runtime CUDA non supporta BF16 nativamente")

        model_id, model_options = source_options(args.model, args.revision)
        tokenizer_id, tokenizer_options = (source_options(args.tokenizer, args.tokenizer_revision)
                                           if args.tokenizer else (model_id, model_options))
        torch.manual_seed(args.seed)
        if args.device == "cuda":
            torch.cuda.manual_seed_all(args.seed)
        start = perf_counter()
        self.tokenizer = AutoTokenizer.from_pretrained(tokenizer_id, use_fast=True, **tokenizer_options)
        if not self.tokenizer.is_fast:
            raise ValueError("Serve un tokenizer fast, verificabile via fingerprint del backend")
        encodings = {marker: self.tokenizer.encode(marker, add_special_tokens=False) for marker in MARKERS}
        precision = {"fp32": torch.float32, "fp16": torch.float16, "bf16": torch.bfloat16}[dtype]
        self.model = AutoModelForCausalLM.from_pretrained(model_id, torch_dtype=precision, **model_options)
        if self.model.config.is_encoder_decoder:
            raise ValueError("Il benchmark richiede un modello causale decoder-only")
        self.generation_options = (
            {"use_model_defaults": False} if "use_model_defaults" in signature(self.model.generate).parameters else {}
        )
        stop_ids = self.model.generation_config.eos_token_id
        bridge.call("tokens", {"encodings": encodings, "eosIds": stop_ids})
        if self.tokenizer.pad_token_id != 0:
            raise ValueError("Il PAD del tokenizer non corrisponde al formato FunctionGemma")

        self.adapter = None
        if args.adapter:
            try:
                from peft import PeftModel, __version__
            except ImportError as exc:
                raise ValueError("Caricare un adattatore LoRA richiede peft") from exc
            adapter_id, adapter_options = source_options(args.adapter, args.adapter_revision)
            self.model = PeftModel.from_pretrained(self.model, adapter_id, is_trainable=False, **adapter_options)
            self.adapter = {**source_identity(adapter_id, adapter_options), "peft": __version__}
        self.model.eval().to(self.device)
        self.synchronize()
        self.load_ms = elapsed(start)
        self.configure_generation()
        self.metadata = {
            "backend": "pytorch", "name": args.name, "model": source_identity(model_id, model_options),
            "adapter": self.adapter, "tokenizer": {
                "source": tokenizer_id if tokenizer_options.get("revision") else Path(tokenizer_id).name,
                "revision": tokenizer_options.get("revision"),
                "encoding_sha256": sha256(self.tokenizer.backend_tokenizer.to_str().encode()),
            },
            "environment": {
                "device": args.device, "dtype": dtype, "torch": torch.__version__,
                "transformers": transformers.__version__, "torch_threads": torch.get_num_threads(),
                "cuda": torch.version.cuda if args.device == "cuda" else None,
                "gpu": torch.cuda.get_device_name(self.device) if args.device == "cuda" else None,
            },
            "load_ms": self.load_ms,
            "context_limit": self.max_context,
        }

    def configure_generation(self):
        from transformers import GenerationConfig

        self.max_context = min(self.max_context, getattr(self.model.config, "max_position_embeddings", self.max_context))
        # Configurazione esplicita per evitare penalità, campionamento o stop
        # ereditati dai checkpoint confrontati.
        self.generation = GenerationConfig(
            do_sample=False, num_beams=1, use_cache=True, max_new_tokens=self.protocol["max_new_tokens"],
            eos_token_id=self.protocol["eos_token_ids"], bos_token_id=2, pad_token_id=0,
        )

    @classmethod
    def from_loaded(cls, model, tokenizer, protocol, max_context, metadata, autocast_dtype=None):
        """Riusa il modello già allocato durante la validation del training."""
        import torch

        obj = cls.__new__(cls)
        obj.torch, obj.model, obj.tokenizer = torch, model, tokenizer
        obj.protocol, obj.max_context, obj.metadata = protocol, max_context, metadata
        obj.device = next(model.parameters()).device
        generate = model.get_base_model().generate if hasattr(model, "get_base_model") else model.generate
        obj.generation_options = {"use_model_defaults": False} if "use_model_defaults" in signature(generate).parameters else {}
        obj.autocast_dtype = autocast_dtype
        obj.configure_generation()
        return obj

    def synchronize(self):
        if self.device.type == "cuda":
            self.torch.cuda.synchronize(self.device)

    def generate(self, prompt, bridge):
        start = perf_counter()
        state = {"prompt": prompt}
        phase = "tokenizzazione"
        first_token = None
        generation_ms = None
        try:
            inputs = self.tokenizer(prompt, add_special_tokens=False, truncation=False, return_tensors="pt")
            input_ids = inputs.input_ids[0].tolist()
            state["inputIds"] = input_ids
            if (not input_ids or input_ids[0] != 2 or input_ids.count(2) != 1
                    or len(input_ids) + self.protocol["max_new_tokens"] > self.max_context):
                raise ValueError("BOS o finestra di contesto incompatibili")
            inputs = inputs.to(self.device)
            self.synchronize()
            phase = "inferenza"
            started_generation = perf_counter()
            first_token = FirstToken(start)
            with self.torch.inference_mode(), self.torch.autocast(
                self.device.type, dtype=self.autocast_dtype, enabled=self.autocast_dtype is not None,
            ):
                generated = self.model.generate(
                    **inputs, generation_config=self.generation, streamer=first_token, **self.generation_options,
                )
            self.synchronize()
            generation_ms = elapsed(started_generation)
            phase = "decodifica"
            sequence = generated[0].tolist()
            state["returnedSequence"] = sequence
            if sequence[:len(input_ids)] == input_ids:
                new_ids = sequence[len(input_ids):]
                state.update(outputIds=new_ids, raw=self.tokenizer.decode(
                    new_ids, skip_special_tokens=False, clean_up_tokenization_spaces=False,
                ))
            phase = "protocollo"
            sliced = bridge.call("sequence", {"inputIds": input_ids, "sequence": sequence})
            state.update(outputIds=sliced["ids"], stopId=sliced["stopId"], reachedLimit=sliced["reachedLimit"])
            del state["returnedSequence"]
        except Exception as exc:
            state["error"] = {"phase": phase, "type": type(exc).__name__, "message": str(exc)}
        state["timing"] = {
            "total_ms": elapsed(start), "generation_ms": generation_ms,
            "first_token_ms": first_token.milliseconds if first_token else None,
        }
        return state
