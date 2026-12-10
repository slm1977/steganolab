"""Prepara train e validation con il formato FunctionGemma del Playground."""
from __future__ import annotations

import argparse
from pathlib import Path
import subprocess

from benchmark_pytorch import source_identity, source_options
from dataset import SCHEMA, checksum, contract, definitions, json_bytes, jsonl_bytes, parse_json, read_json, sha256
from evaluate import BUNDLE, Bridge, PROTOCOL_SOURCES, atomic_write
from training_env import BASE_MODEL
from validate_dataset import MARKERS, STOP, check_row, verify_native

TRAIN_SPLITS = ("train", "validation")
IGNORE = -100


def fingerprint(tokenizer):
    return sha256(tokenizer.backend_tokenizer.to_str().encode())


def read_training_rows(bundle, schema):
    manifest = read_json(bundle / "manifest.json")
    lock = read_json(bundle / "test-v1.lock.json")
    with Bridge() as bridge:
        test = bridge.call("reference", {"manifest": manifest, "lock": lock, "split": "test"})
    if checksum(bundle / "test.jsonl") != test["sha256"]:
        raise ValueError("Hash del test congelato diverso dal lock.")
    if manifest["schema_sha256"] != checksum(SCHEMA):
        raise ValueError("Schema del dataset diverso dai preset attivi.")
    tools = definitions(schema)
    result = {}
    for split in TRAIN_SPLITS:
        expected = manifest["splits"][split]
        raw = (bundle / f"{split}.jsonl").read_bytes()
        if sha256(raw) != expected["sha256"]:
            raise ValueError(f"Hash di {split} diverso dal manifest.")
        rows = [parse_json(line) for line in raw.decode().splitlines()]
        if len(rows) != expected["count"] or len({row["id"] for row in rows}) != len(rows):
            raise ValueError(f"Conteggio o ID incoerenti per {split}.")
        for row in rows:
            check_row(row, tools, schema["schema_version"])
        result[split] = rows
    return manifest, result


def make_example(row, item, prefix, sequence, decoded_target, spec):
    boundary = len(prefix)
    target = sequence[boundary:]
    label = row["id"]
    if not prefix or prefix[0] != 2 or prefix.count(2) != 1 or sequence[:boundary] != prefix:
        raise ValueError(f"{label}: BOS o confine prompt/risposta divergente.")
    if not target or target[-1] != item["stop"] or STOP.intersection(target[:-1]) or 2 in target:
        raise ValueError(f"{label}: terminatore del target non coerente.")
    if decoded_target != item["target"]:
        raise ValueError(f"{label}: decodifica del target non identica alla risposta nativa.")
    if len(target) > spec["max_new_tokens"] or boundary + spec["max_new_tokens"] > spec["context"]:
        raise ValueError(f"{label}: esempio oltre il limite di generazione o del modello.")
    if spec["max_length"] and len(sequence) > spec["max_length"]:
        raise ValueError(f"{label}: {len(sequence)} token superano --max-length {spec['max_length']}.")
    return {"id": label, "input_ids": sequence, "labels": [IGNORE] * boundary + target,
            "prompt_length": boundary, "stop": item["stop"]}


def official_template_preview(tokenizer, row, item, tools):
    prompt = item["prompt"]
    developer = prompt.split("<start_of_turn>developer\n", 1)[1].split("<start_function_declaration>", 1)[0]
    messages = [{"role": "developer", "content": developer}, {"role": "user", "content": row["question"]}]
    expected = row["expected"]
    final = {"role": "assistant", "content": row.get("target_text", "")}
    if expected["kind"] == "call":
        final["tool_calls"] = [{"type": "function", "function": {
            "name": expected["name"], "arguments": expected["arguments"],
        }}]
    try:
        official = tokenizer.apply_chat_template(messages, tools=tools, tokenize=False, add_generation_prompt=True)
        official_full = tokenizer.apply_chat_template([*messages, final], tools=tools, tokenize=False)
        return {
            "available": True, "prompt_equal": official == prompt,
            "prompt_tokens_equal": tokenizer.encode(official, add_special_tokens=False) ==
                                   tokenizer.encode(prompt, add_special_tokens=False),
            "full_text_equal": official_full == prompt + item["target"],
            "official_prompt_sha256": sha256(official.encode()),
            "official_full_sha256": sha256(official_full.encode()),
        }
    except Exception as exc:
        return {"available": False, "reason": f"{type(exc).__name__}: {exc}"}


def prepare(bundle, location, revision, maximum, output):
    from transformers import AutoConfig, AutoTokenizer, GenerationConfig

    if output.exists():
        raise ValueError("Indica una directory nuova per i dati preparati.")
    model, options = source_options(location, revision)
    schema = contract()
    manifest, splits = read_training_rows(bundle, schema)
    tokenizer = AutoTokenizer.from_pretrained(model, use_fast=True, **options)
    if not tokenizer.is_fast or tokenizer.pad_token_id != 0:
        raise ValueError("Serve il tokenizer fast FunctionGemma con PAD=0.")
    config = AutoConfig.from_pretrained(model, **options)
    if config.is_encoder_decoder:
        raise ValueError("Serve un modello causale decoder-only.")
    eos = GenerationConfig.from_pretrained(model, **options).eos_token_id
    dataset_config = manifest["config"]
    spec = {"context": min(dataset_config["max_context_tokens"], config.max_position_embeddings),
            "max_new_tokens": dataset_config["max_new_tokens"], "max_length": maximum}
    prepared, previews = {}, []
    with Bridge() as bridge:
        markers = {key: tokenizer.encode(key, add_special_tokens=False) for key in MARKERS}
        bridge.call("tokens", {"encodings": markers, "eosIds": eos})
        for split, rows in splits.items():
            items = verify_native(rows)
            plan = bridge.call("plan", {"rows": rows, "mode": "full"})
            if plan["protocol"]["max_new_tokens"] != spec["max_new_tokens"]:
                raise ValueError("Il limite di generazione del dataset diverge dal benchmark.")
            if any(item["prompt"] != case["prompt"] for item, case in zip(items, plan["cases"])):
                raise ValueError("I prompt di addestramento divergono dal benchmark.")
            prompts = [item["prompt"] for item in items]
            whole = [item["prompt"] + item["target"] for item in items]
            prefixes = tokenizer(prompts, add_special_tokens=False, truncation=False).input_ids
            sequences = tokenizer(whole, add_special_tokens=False, truncation=False).input_ids
            decoded = tokenizer.batch_decode(
                [sequence[len(prefix):] for prefix, sequence in zip(prefixes, sequences)],
                skip_special_tokens=False, clean_up_tokenization_spaces=False,
            )
            prepared[split] = examples = [
                make_example(row, item, prefix, sequence, text, spec)
                for row, item, prefix, sequence, text in zip(rows, items, prefixes, sequences, decoded)
            ]
            if split == "train":
                for kind in ("call", "no-call"):
                    index = next(i for i, row in enumerate(rows) if row["expected"]["kind"] == kind)
                    row, item, example = rows[index], items[index], examples[index]
                    edge = example["prompt_length"]
                    previews.append({
                        "kind": kind, "question": row["question"], "prompt": item["prompt"], "target": item["target"],
                        "masked_prompt_tokens": edge,
                        "boundary": [{"id": token, "label": loss, "token": text} for token, loss, text in zip(
                            example["input_ids"][edge - 4:], example["labels"][edge - 4:],
                            tokenizer.convert_ids_to_tokens(example["input_ids"][edge - 4:]),
                        )],
                        "official_template": official_template_preview(tokenizer, row, item, schema["tools"]),
                    })
    longest = max(len(row["input_ids"]) for rows in prepared.values() for row in rows)
    max_length = maximum or min(spec["context"], (longest + 7) // 8 * 8)
    if max_length > spec["context"]:
        raise ValueError("--max-length supera la finestra del modello.")
    output.mkdir(parents=True, exist_ok=False)
    report = {
        "format": 1, "dataset": str(bundle.resolve()), "model": source_identity(model, options),
        "tokenizer_sha256": fingerprint(tokenizer), "eos_token_ids": eos, "pad_token_id": 0,
        "schema_sha256": manifest["schema_sha256"], "test_sha256": manifest["frozen_test"]["test_sha256"],
        "protocol_sources": {path.name: checksum(path) for path in PROTOCOL_SOURCES},
        "max_length": max_length, "splits": {},
    }
    for split, rows in prepared.items():
        data = jsonl_bytes(rows)
        report["splits"][split] = {
            "count": len(rows), "source_sha256": manifest["splits"][split]["sha256"], "sha256": sha256(data),
            "max_sequence_tokens": max(len(item["input_ids"]) for item in rows),
            "max_target_tokens": max(len(item["input_ids"]) - item["prompt_length"] for item in rows),
        }
        atomic_write(output / f"{split}.jsonl", data)
    atomic_write(output / "preview.json", json_bytes(previews, indent=2))
    atomic_write(output / "manifest.json", json_bytes(report, indent=2))
    print(f"Preparati {len(prepared['train'])} train e {len(prepared['validation'])} validation. "
          f"Sequenza massima misurata: {longest}. Limite adottato: {max_length}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=BUNDLE)
    parser.add_argument("--model", default=BASE_MODEL)
    parser.add_argument("--revision")
    parser.add_argument("--max-length", type=int, default=0, help="0 misura la distribuzione e sceglie il limite")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.max_length < 0:
        parser.error("--max-length deve essere positivo o 0")
    try:
        prepare(args.dataset, args.model, args.revision, args.max_length, args.out)
    except (ValueError, KeyError, OSError, ImportError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
