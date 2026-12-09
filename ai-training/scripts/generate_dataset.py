"""Generazione deterministica da famiglie assegnate a monte agli split."""
from __future__ import annotations

import argparse
import random
import subprocess
from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import product
from pathlib import Path

from dataset import (
    CONFIG, REGRESSION, SCHEMA, SOURCES, SPLITS, checksum, contract, definitions, json_bytes,
    jsonl_bytes, normalize, quotas, read_forms, read_json, read_jsonl, sha256, validate_config,
)

COLORS = {
    "it": {"R": "rosso", "G": "verde", "B": "blu"},
    "en": {"R": "red", "G": "green", "B": "blue"},
}
TOPICS = {
    "it": {
        "LSB": ("LSB", "bit meno significativi"),
        "MSB": ("MSB", "bit più significativi"),
        "RGB": ("RGB", "componenti rosso verde e blu"),
        "UTF8": ("UTF-8", "UTF8", "UTF 8", "UTF‑8", "codifica Unicode UTF-8"),
    },
    "en": {
        "LSB": ("LSB", "least significant bits"),
        "MSB": ("MSB", "most significant bits"),
        "RGB": ("RGB", "the red, green and blue channels"),
        "UTF8": ("UTF-8", "UTF8", "UTF 8", "Unicode in UTF-8"),
    },
}
COORDINATES = (0, 1, 2, 4, 7, 9, 12, 16, 23, 30, 42, 63, 85, 127)
SIGN_FIELDS = {"acronym", "sign", "opposite"}


@dataclass(frozen=True)
class Candidate:
    text: str
    key: str
    args: tuple

    @classmethod
    def from_text(cls, text, args):
        return cls(text, normalize(text), tuple(args.items()))


def integers(property_):
    return range(property_["minimum"], property_["maximum"] + 1)


def substitutions(form, tools):
    if form.action in ("-", "getRemainingCapacity"):
        yield {}, {}
        return
    try:
        properties = tools[form.action]["properties"]
    except KeyError as exc:
        raise ValueError(f"{form.family}: azione sconosciuta {form.action}") from exc
    if form.action == "decimalToBinary":
        for value in integers(properties["value"]):
            yield {"value": value}, {"value": value}
        return
    if form.action == "startExercise":
        for topic in properties["topic"]["enum"]:
            aliases = TOPICS[form.language][topic]
            for alias in aliases[1:]:
                yield {"topic": aliases[0], "alias": alias}, {"topic": topic}
        return
    channels = properties["channel"]["enum"]
    for index, channel in enumerate(channels):
        colors = COLORS[form.language]
        other = channels[(index + 1) % len(channels)]
        values = {"channel": channel, "color": colors[channel], "other": colors[other]}
        args = {"channel": channel}
        if form.action == "showBitPlane":
            bits = (0, 7) if form.fields & SIGN_FIELDS else integers(properties["bit"])
            for bit in bits:
                acronym = "LSB" if bit == 0 else "MSB"
                signs = ("meno", "più") if form.language == "it" else ("least", "most")
                position = int(bit != 0)
                yield dict(values, bit=bit, weight=2**bit, acronym=acronym,
                           sign=signs[position], opposite=signs[1 - position]), dict(args, bit=bit)
        elif form.action == "getPixelChannel":
            for x, y in product(COORDINATES, repeat=2):
                yield dict(values, x=x, y=y), dict(args, x=x, y=y)
        elif form.action == "explainChannelDifference":
            yield values, args
        else:
            raise ValueError(f"Funzione senza ricetta di generazione: {form.action}")


def candidates(form, contexts, randomizer):
    options = []
    observed = set()
    with_context = not form.fields or form.action == "explainChannelDifference"
    for values, args in substitutions(form, randomizer.tools):
        try:
            text = form.text.format_map(values)
        except KeyError as exc:
            raise ValueError(f"{form.family}: segnaposto non valido {exc}") from exc
        variants = [text]
        # Le cornici discorsive sono riservate ai testi senza slot e ai canali
        # della spiegazione, per cui esistono solo tre variazioni numeriche/RGB.
        if with_context:
            variants.extend(f"{context} {text}" for context in contexts[form.language])
        for variant in variants:
            candidate = Candidate.from_text(variant, args)
            if candidate.key not in observed:
                observed.add(candidate.key)
                options.append(candidate)
    randomizer.rng.shuffle(options)
    # Conserva la prima scelta per ciascuna formulazione senza cornice.
    prefixes = tuple(context + " " for context in contexts[form.language])
    options.sort(key=lambda candidate: candidate.text.startswith(prefixes))
    return options


def coverage_requirements(action, tools):
    properties = tools.get(action, {}).get("properties", {})
    if action == "showBitPlane":
        return [{"channel": channel, "bit": bit} for channel, bit in
                product(properties["channel"]["enum"], integers(properties["bit"]))]
    if action == "getPixelChannel":
        return [
            {"channel": "R", "x": 0, "y": 2},
            {"channel": "G", "x": 2, "y": 0},
            {"channel": "B", "x": 0, "y": 0},
        ]
    if action == "decimalToBinary":
        return [{"value": properties["value"][key]} for key in ("minimum", "maximum")]
    if action == "explainChannelDifference":
        return [{"channel": channel} for channel in properties["channel"]["enum"]]
    if action == "startExercise":
        return [{"topic": topic} for topic in properties["topic"]["enum"]]
    return []


class Selection:
    def __init__(self, split, config, schema, excluded):
        self.split = split
        self.schema = schema
        self.tools = definitions(schema)
        self.rng = random.Random(f"{config['seed']}:{split}")
        self.cap = config["max_per_form"]
        self.full_coverage = config["full_coverage"]
        self.excluded = set(excluded)

    def select_group(self, key, forms, contexts, count):
        language, action = key
        self.rng.shuffle(forms)
        pool = {form: candidates(form, contexts, self) for form in forms}
        used, values, fields, categories = Counter(), Counter(), Counter(), Counter()
        selected = []

        def accept(form, candidate):
            self.excluded.add(candidate.key)
            selected.append((form, candidate))
            used[form] += 1
            values[candidate.args] += 1
            fields.update(candidate.args)
            categories[form.category] += 1

        def available(form):
            if used[form] < self.cap:
                return (candidate for candidate in pool[form] if candidate.key not in self.excluded)
            return ()

        def reserve(args, *, sources=None):
            signature = tuple(args.items())
            if sources is None and values[signature]:
                return
            shortlist = sorted(forms if sources is None else sources, key=lambda form: used[form])
            for form in shortlist:
                for candidate in available(form):
                    if dict(candidate.args) == args:
                        accept(form, candidate)
                        return
            raise ValueError(f"{self.split}/{action}: copertura mancante per {args}")

        if self.full_coverage and language == "it":
            reserved = {
                "panel": [{"channel": channel, "bit": bit}
                          for channel, bit in product(("R", "G"), (0, 7))],
                "swap": [{"channel": "G", "x": 4, "y": 12}, {"channel": "G", "x": 12, "y": 4}],
            }
            for form in forms:
                if form.index == 1 and form.option in reserved:
                    for arguments in reserved[form.option]:
                        reserve(arguments, sources=[form])
            if self.split == "train" and action == "showBitPlane":
                properties = self.tools[action]["properties"]
                channels = properties["channel"]["enum"]
                bits = integers(properties["bit"])
                for notation in ("bit", "weight"):
                    sources = [form for form in forms if notation in form.fields]
                    for index, bit in enumerate(bits):
                        reserve({"channel": channels[index % len(channels)], "bit": bit}, sources=sources)
            for args in coverage_requirements(action, self.tools):
                reserve(args)
        if len(selected) > count:
            raise ValueError(f"{self.split}/{action}: quota insufficiente per la copertura obbligatoria")

        def variety(candidate):
            return values[candidate.args], sum(fields[item] for item in candidate.args)

        while len(selected) < count:
            chosen = False
            for form in sorted(forms, key=lambda form: (used[form], categories[form.category])):
                candidate = min(available(form), key=variety, default=None)
                if candidate is not None:
                    accept(form, candidate)
                    chosen = True
                    break
            if not chosen:
                raise ValueError(f"{self.split}/{action}/{language}: {len(selected)}/{count}; servono altre formulazioni")
        return selected

    def generate(self, forms, contexts, size, config):
        groups = defaultdict(list)
        for form in forms:
            groups[form.language, form.action].append(form)
        selected = []
        for key, count in quotas(size, config, self.tools).items():
            if count:
                selected.extend(self.select_group(key, groups[key], contexts, count))
        self.rng.shuffle(selected)
        return [self.row(index, form, candidate) for index, (form, candidate) in enumerate(selected, 1)]

    def row(self, index, form, candidate):
        expected = {"kind": "no-call"} if form.action == "-" else {
            "kind": "call", "name": form.action, "arguments": dict(candidate.args),
        }
        row = {
            "id": f"{self.split}-{index:04d}", "question": candidate.text, "expected": expected,
            "language": form.language, "category": form.category, "family_id": form.family,
            "provenance": form.provenance, "schema_version": self.schema["schema_version"],
        }
        if form.action == "-":
            row["target_text"] = form.option
        return row


def generate(config, schema, splits=SPLITS):
    validate_config(config)
    result = {}
    seen = {normalize(row["question"]) for row in read_jsonl(REGRESSION)}
    families = set()
    for split in splits:
        forms, contexts = read_forms(split)
        current = {form.family for form in forms}
        if families & current:
            raise ValueError(f"Famiglie in più split: {sorted(families & current)}")
        families.update(current)
        # Soltanto i casi storici sono esclusi a monte. L'audit tra split è
        # indipendente dalla generazione e non influenza le estrazioni.
        selector = Selection(split, config, schema, seen)
        result[split] = selector.generate(forms, contexts, config["split_sizes"][split], config)
    return result


def frozen_record(config, schema, data):
    return {
        "dataset_version": config["dataset_version"], "split": "test", "seed": config["seed"],
        "test_count": len(data["test"]), "test_sha256": sha256(jsonl_bytes(data["test"])),
        "schema_sha256": sha256(json_bytes(schema, indent=2)),
        "test_source_sha256": checksum(SOURCES / "test.txt"),
        "test_generation": {key: config[key] for key in
                            ("english_percent", "negative_percent", "max_per_form", "full_coverage")},
    }


def manifest(config, data, frozen):
    return {
        "dataset_version": config["dataset_version"], "config": config,
        "schema_sha256": checksum(SCHEMA),
        "sources_sha256": {split: checksum(SOURCES / f"{split}.txt") for split in data},
        "splits": {split: {"count": len(rows), "sha256": sha256(jsonl_bytes(rows))}
                   for split, rows in data.items()},
        "regression": {"count": len(read_jsonl(REGRESSION)), "sha256": checksum(REGRESSION)},
        "frozen_test": frozen,
    }


def write_bundle(out, config, schema, data):
    frozen = frozen_record(config, schema, data) if "test" in data else None
    lock, existing = out / "test-v1.lock.json", out / "test.jsonl"
    if frozen is None and (lock.exists() or existing.exists()):
        raise ValueError("Usa una directory distinta per il solo sviluppo")
    if frozen:
        if not lock.exists() or frozen != read_json(lock):
            raise ValueError(f"Congelamento assente o diverso: {lock}. Il test esistente è protetto.")
        if existing.exists() and checksum(existing) != frozen["test_sha256"]:
            raise ValueError(f"Hash del test esistente errato: {existing}")
    out.mkdir(parents=True, exist_ok=True)
    for split, rows in data.items():
        path = out / f"{split}.jsonl"
        if split != "test" or not path.exists():
            path.write_bytes(jsonl_bytes(rows))
    (out / "manifest.json").write_bytes(json_bytes(manifest(config, data, frozen), indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--development", action="store_true", help="Genera soltanto train e validation")
    args = parser.parse_args()
    try:
        config, schema = read_json(args.config), contract()
        splits = SPLITS[:2] if args.development else SPLITS
        data = generate(config, schema, splits)
        write_bundle(args.out, config, schema, data)
        print(", ".join(f"{split}={len(rows)}" for split, rows in data.items()))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
