"""Verifica lo schema, il parser, il tokenizer e l'indipendenza degli split FC-02."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from pathlib import Path
import re
import subprocess

from audit import audit, diversity
from dataset import (
    LANGUAGES, NEGATIVE, POSITIVE, REGRESSION, SPLITS, checksum, contract, definitions, json_bytes,
    jsonl_bytes, node, normalize, parse_json, quotas, read_forms, read_json, read_jsonl, validate_config,
)
from generate_dataset import coverage_requirements, frozen_record, generate, integers, manifest

MAX_SAFE_INTEGER = 2**53 - 1
ROW_KEYS = {"id", "question", "expected", "language", "category", "family_id", "provenance", "schema_version"}
MARKERS = {
    "<eos>": 1, "<bos>": 2, "<start_function_declaration>": 46, "<end_function_declaration>": 47,
    "<start_function_call>": 48, "<end_function_call>": 49, "<start_function_response>": 50,
    "<end_function_response>": 51, "<escape>": 52, "<start_of_turn>": 105, "<end_of_turn>": 106,
}
STOP = {1, 50, 106}


def plain_text(text):
    return isinstance(text, str) and text and text == text.strip() and text.isprintable()


def check_row(row, tools, version):
    if type(row) is not dict or set(row) not in (ROW_KEYS, ROW_KEYS | {"target_text"}):
        raise ValueError("Campi di riga mancanti o sconosciuti")
    for key in ("id", "family_id", "provenance"):
        if not plain_text(row[key]) or not re.fullmatch(r"[a-z0-9][a-z0-9:-]*", row[key]):
            raise ValueError(f"{key} non valido")
    if row["schema_version"] != version or row["language"] not in LANGUAGES or not plain_text(row["question"]):
        raise ValueError("Versione, lingua o domanda non valida")
    expected = row["expected"]
    if type(expected) is not dict:
        raise ValueError("expected deve essere un oggetto")
    if expected.get("kind") == "no-call":
        if set(expected) != {"kind"} or not plain_text(row.get("target_text")) or row["category"] not in NEGATIVE:
            raise ValueError("Target senza chiamata o categoria incoerente")
        return
    if (expected.get("kind") != "call" or set(expected) != {"kind", "name", "arguments"}
            or "target_text" in row or row["category"] not in POSITIVE):
        raise ValueError("Target di chiamata o categoria incoerente")
    name = expected["name"]
    if not isinstance(name, str) or name not in tools or type(expected["arguments"]) is not dict:
        raise ValueError("Funzione sconosciuta o argomenti non validi")
    args = expected["arguments"]
    parameters = tools[name]
    if not set(parameters["required"]) <= args.keys() <= parameters["properties"].keys():
        raise ValueError("Argomenti obbligatori mancanti o argomenti extra")
    for key, value in args.items():
        spec = parameters["properties"][key]
        type_ = spec["type"]
        if type_ == "integer":
            if type(value) is not int or abs(value) > MAX_SAFE_INTEGER:
                raise ValueError(f"{key}: atteso intero esatto")
            if value < spec.get("minimum", -MAX_SAFE_INTEGER) or value > spec.get("maximum", MAX_SAFE_INTEGER):
                raise ValueError(f"{key}: fuori intervallo")
        elif type_ == "string":
            if type(value) is not str or ("enum" in spec and value not in spec["enum"]):
                raise ValueError(f"{key}: atteso valore testuale ammesso")
        else:
            raise ValueError(f"{key}: tipo di schema non gestito {type_}")


def verify_native(rows):
    results = parse_json(node("verify", json_bytes(rows)))
    if len(results) != len(rows):
        raise ValueError("Il parser JS ha restituito un numero inatteso di risultati")
    errors = [f"{result['id']}: {result['error']}" for result in results if "error" in result]
    if errors:
        raise ValueError("Verifica del parser JS fallita:\n" + "\n".join(errors))
    return results


def check_tokens(rows, rendered, config, tokenizer_path, generation_config_path):
    try:
        from tokenizers import Tokenizer, __version__
    except ImportError as exc:
        raise ValueError("Usa l'ambiente di verifica con tokenizers o --structure-only") from exc
    if checksum(tokenizer_path) != config["tokenizer_sha256"]:
        raise ValueError("SHA-256 del tokenizer diverso dal riferimento configurato")
    generation = read_json(generation_config_path)
    eos = generation.get("eos_token_id")
    if type(eos) is not list or sorted(eos) != sorted(STOP):
        raise ValueError("Stop non compatibili con il Playground")
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    for marker, identifier in MARKERS.items():
        if tokenizer.encode(marker, add_special_tokens=False).ids != [identifier]:
            raise ValueError(f"ID del marcatore incompatibile: {marker}")
    prompts = [item["prompt"] for item in rendered]
    targets = [item["target"] for item in rendered]
    encoded_prompts = tokenizer.encode_batch(prompts, add_special_tokens=False)
    encoded_full = tokenizer.encode_batch([p + t for p, t in zip(prompts, targets)], add_special_tokens=False)
    per_id = {}
    for row, item, prompt, whole in zip(rows, rendered, encoded_prompts, encoded_full):
        prefix, sequence = prompt.ids, whole.ids
        output = sequence[len(prefix):]
        if (sequence[:len(prefix)] != prefix or prefix[0] != 2 or prefix.count(2) != 1
                or not output or output[-1] != item["stop"] or STOP.intersection(output[:-1])):
            raise ValueError(f"{row['id']}: prefisso, BOS o stop non coerente")
        decoded = tokenizer.decode(output, skip_special_tokens=False)
        if decoded != item["target"]:
            raise ValueError(f"{row['id']}: il target non sopravvive alla decodifica esatta")
        if (len(output) > config["max_new_tokens"]
                or len(prefix) + config["max_new_tokens"] > config["max_context_tokens"]):
            raise ValueError(f"{row['id']}: target o contesto oltre il limite")
        per_id[row["id"]] = {"prompt": len(prefix), "target": len(output), "sequence": len(sequence)}
    return per_id, {
        "status": "verified", "library": f"tokenizers {__version__}",
        "tokenizer_sha256": checksum(tokenizer_path),
        "generation_config_sha256": checksum(generation_config_path), "eos_token_ids": eos,
    }


def distribution(rows):
    parameters = defaultdict(Counter)
    labels = Counter()
    plane_pairs = Counter()
    for row in rows:
        expected = row["expected"]
        name = expected.get("name", "no-call")
        labels[name] += 1
        if expected["kind"] == "call":
            for key, value in expected["arguments"].items():
                parameters[f"{name}.{key}"][str(value)] += 1
            if name == "showBitPlane":
                args = expected["arguments"]
                plane_pairs[f"{args['channel']}/{args['bit']}"] += 1
    return {
        "count": len(rows), "function": dict(sorted(labels.items())),
        "category": dict(sorted(Counter(row["category"] for row in rows).items())),
        "language": dict(sorted(Counter(row["language"] for row in rows).items())),
        "family": dict(sorted(Counter(row["family_id"] for row in rows).items())),
        "parameter": {key: dict(sorted(counter.items())) for key, counter in sorted(parameters.items())},
        "rgb_bit_pairs": dict(sorted(plane_pairs.items())),
    }


def check_distribution(rows, tools, config, split):
    actual = Counter((row["language"], row["expected"].get("name", "-")) for row in rows)
    wanted = quotas(config["split_sizes"][split], config, tools)
    if actual != Counter(wanted):
        raise ValueError(f"{split}: distribuzione diversa dalle quote configurate")
    if config["full_coverage"]:
        by_function = defaultdict(list)
        for row in rows:
            expected = row["expected"]
            if expected["kind"] == "call":
                by_function[expected["name"]].append(expected["arguments"])
        for name in tools:
            for args in coverage_requirements(name, tools):
                if args not in by_function[name]:
                    raise ValueError(f"{split}: manca la copertura di {name} {args}")


def counts_range(rows, token_counts):
    if not token_counts:
        return None
    return {key: {"min": min(token_counts[row["id"]][key] for row in rows),
                  "max": max(token_counts[row["id"]][key] for row in rows)}
            for key in ("prompt", "target", "sequence")}


def validate_rows(data, schema, config, *, tokenizer_path=None, generation_config_path=None):
    validate_config(config)
    tools = definitions(schema)
    all_rows = []
    ids, phrases, families, contexts = set(), {}, {}, {}
    plane_notations = {}
    regression = read_jsonl(REGRESSION)
    for split, rows in {"regression": regression, **data}.items():
        if split != "regression":
            forms, context_sets = read_forms(split)
            contexts[split] = [context for group in context_sets.values() for context in group]
            registered = {(form.family, form.provenance): form for form in forms}
            plane_notations[split] = {key: Counter() for key in ("index", "weight", "acronym", "sign")}
        for row in rows:
            try:
                check_row(row, tools, schema["schema_version"])
            except (TypeError, ValueError) as exc:
                locator = row.get("id", "?") if isinstance(row, dict) else "?"
                raise ValueError(f"{split}/{locator}: {exc}") from exc
            identifier, family = row["id"], row["family_id"]
            question = normalize(row["question"])
            if identifier in ids or question in phrases or families.get(family, split) != split:
                raise ValueError(f"{split}/{identifier}: ID, domanda o famiglia duplicata ({phrases.get(question)})")
            if split != "regression":
                source = registered.get((family, row["provenance"]))
                if (source is None or source.language != row["language"] or source.category != row["category"]
                        or source.action != row["expected"].get("name", "-")
                        or (source.action == "-" and source.option != row["target_text"])):
                    raise ValueError(f"{split}/{identifier}: riga incoerente con la sorgente dichiarata")
                if source.action == "showBitPlane":
                    bit = row["expected"]["arguments"]["bit"]
                    for slot, notation, value in (("bit", "index", bit), ("weight", "weight", 2**bit),
                                                   ("acronym", "acronym", bit), ("sign", "sign", bit)):
                        if slot in source.fields:
                            plane_notations[split][notation][str(value)] += 1
            ids.add(identifier)
            phrases[question] = identifier
            families[family] = split
        if split != "regression":
            check_distribution(rows, tools, config, split)
        all_rows.extend(rows)
    if config["full_coverage"] and "train" in data:
        bit_range = integers(tools["showBitPlane"]["properties"]["bit"])
        for notation, wanted in (("index", {str(bit) for bit in bit_range}),
                                 ("weight", {str(2**bit) for bit in bit_range})):
            if set(plane_notations["train"][notation]) != wanted:
                raise ValueError(f"train: copertura linguistica incompleta per {notation}")
    rendered = verify_native(all_rows)
    token_counts, token_report = {}, {"status": "not_run"}
    if tokenizer_path and generation_config_path:
        token_counts, token_report = check_tokens(all_rows, rendered, config, tokenizer_path, generation_config_path)
    similarity = audit(data, contexts)
    return {
        "splits": {split: {**distribution(rows), **diversity(rows, contexts[split]),
                           "plane_notations": plane_notations[split],
                           "tokens": counts_range(rows, token_counts)} for split, rows in data.items()},
        "audit": similarity, "tokenizer": token_report, "regression_count": len(regression),
        "parser_verified": len(rendered),
    }


def assert_audit(report):
    collisions = [pair for result in report["audit"].values() for pair in result["flagged_pairs"]]
    if collisions:
        examples = ", ".join("/".join(pair["ids"]) for pair in collisions[:8])
        raise ValueError(f"Audit: {len(collisions)} quasi duplicati tra split ({examples})")


def validate_bundle(directory, schema, *, tokenizer_path=None, generation_config_path=None):
    recorded = read_json(directory / "manifest.json")
    config = recorded["config"]
    frozen = recorded.get("frozen_test")
    test_files = [(directory / name).is_file() for name in ("test.jsonl", "test-v1.lock.json")]
    if (frozen is not None and not all(test_files)) or (frozen is None and any(test_files)):
        raise ValueError("Manifest e file del test congelato incoerenti")
    splits = SPLITS if frozen is not None else SPLITS[:2]
    data = {split: read_jsonl(directory / f"{split}.jsonl") for split in splits}
    if frozen is not None and (frozen != frozen_record(config, schema, data)
                               or frozen != read_json(directory / "test-v1.lock.json")):
        raise ValueError("Lock del test non corrispondente")
    if recorded != manifest(config, data, frozen):
        raise ValueError("Manifest o checksum incoerenti")
    for split in splits:
        if checksum(directory / f"{split}.jsonl") != recorded["splits"][split]["sha256"]:
            raise ValueError(f"{split}: byte del JSONL non canonici o modificati")
    report = validate_rows(
        data, schema, config, tokenizer_path=tokenizer_path, generation_config_path=generation_config_path,
    )
    regenerated = generate(config, schema, splits)
    if any(jsonl_bytes(data[split]) != jsonl_bytes(regenerated[split]) for split in splits):
        raise ValueError("Riproduzione a partire dalle sorgenti fallita")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path)
    parser.add_argument("--generation-config", type=Path)
    parser.add_argument("--structure-only", action="store_true")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    if args.structure_only:
        if args.tokenizer or args.generation_config:
            parser.error("--structure-only non usa file del tokenizer")
    elif not (args.tokenizer and args.generation_config):
        parser.error("Indica tokenizer e configurazione di generazione oppure --structure-only")
    try:
        report = validate_bundle(
            args.data, contract(), tokenizer_path=args.tokenizer, generation_config_path=args.generation_config,
        )
        if args.report:
            args.report.write_bytes(json_bytes(report, indent=2))
        assert_audit(report)
        print(f"Parser JS: {report['parser_verified']} esempi. Tokenizer: {report['tokenizer']['status']}. Audit superato.")
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
