"""Contratto, sorgenti e formato dati di FC-02."""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from string import Formatter

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "datasets/config-v1.json"
SOURCES = ROOT / "datasets/families"
SCHEMA = ROOT / "schemas/functiongemma-v1.json"
BRIDGE = Path(__file__).with_name("functiongemma.mjs")
REGRESSION = ROOT / "datasets/regression-fc01.jsonl"
SPLITS = ("train", "validation", "test")
LANGUAGES = ("it", "en")
POSITIVE = {"direct", "colloquial", "classroom", "contrast", "reversed", "typo"}
NEGATIVE = {"ambiguous", "incomplete", "out_of_range", "theory", "unsupported", "multiple", "negation", "off_topic"}


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Chiave JSON duplicata: {key}")
        result[key] = value
    return result


def invalid_constant(value):
    raise ValueError(f"Costante JSON non ammessa: {value}")


def parse_json(value):
    return json.loads(value, object_pairs_hook=unique_keys, parse_constant=invalid_constant)


def read_json(path):
    return parse_json(path.read_text(encoding="utf-8"))


def read_jsonl(path):
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            rows.append(parse_json(line))
        except ValueError as exc:
            raise ValueError(f"{path.name}:{number}: {exc}") from exc
    return rows


def json_bytes(data, *, indent=None):
    return (json.dumps(data, ensure_ascii=False, allow_nan=False, indent=indent,
                       separators=(",", ":") if indent is None else None) + "\n").encode("utf-8")


def jsonl_bytes(rows):
    return b"".join(json_bytes(row) for row in rows)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def checksum(path):
    return sha256(path.read_bytes())


def node(command, payload=None):
    proc = subprocess.run(
        ["node", str(BRIDGE), command], input=payload, capture_output=True, check=True,
    )
    return proc.stdout


def contract():
    if SCHEMA.read_bytes() != node("schema"):
        raise ValueError("Schema fuori sincronia con FUNCTION_GEMMA_PRESETS")
    return read_json(SCHEMA)


def definitions(schema):
    return {item["function"]["name"]: item["function"]["parameters"] for item in schema["tools"]}


def normalize(text):
    text = unicodedata.normalize("NFKD", text.casefold())
    text = "".join(char for char in text if not unicodedata.combining(char))
    # Il segno meno cambia il significato di un numero.
    text = re.sub(r"(?<!\w)[−-](?=\d)", " meno ", text)
    return " ".join(re.findall(r"[^\W_]+", text, flags=re.UNICODE))


@dataclass(frozen=True)
class Form:
    family: str
    language: str
    action: str
    category: str
    text: str
    option: str
    index: int

    @property
    def fields(self):
        return {key for _, key, _, _ in Formatter().parse(self.text) if key is not None}

    @property
    def provenance(self):
        return f"curated:{self.index:02d}"


def read_forms(split):
    path = SOURCES / f"{split}.txt"
    forms, contexts, families = [], {language: [] for language in LANGUAGES}, set()
    header = None
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line or line.startswith("#"):
            continue
        if line.startswith("+"):
            language, context = line[1:].split("|", 1)
            contexts[language].append(context)
        elif line.startswith("@"):
            header = line[1:].split("|", 4)
            if len(header) != 5:
                raise ValueError(f"{path.name}:{number}: intestazione incompleta")
            family, language, action, category, option = header
            if (not re.fullmatch(r"[a-z][a-z0-9-]*", family) or family in families
                    or language not in LANGUAGES or category not in (NEGATIVE if action == "-" else POSITIVE)
                    or (action == "-" and not option)):
                raise ValueError(f"{path.name}:{number}: famiglia non valida o duplicata")
            families.add(family)
            index = 0
        elif header:
            index += 1
            forms.append(Form(family, language, action, category, line, option, index))
        else:
            raise ValueError(f"{path.name}:{number}: formulazione senza famiglia")
    if families != {form.family for form in forms}:
        raise ValueError(f"{path.name}: famiglia senza formulazioni")
    return forms, contexts


def quotas(size, config, names):
    negatives = (size * config["negative_percent"] + 50) // 100
    english = (size * config["english_percent"] + 50) // 100
    en_negatives = (english * config["negative_percent"] + 50) // 100
    positives, extra = divmod(size - negatives, len(names))
    en_positives, en_extra = divmod(english - en_negatives, len(names))
    counts = {("it", "-"): negatives - en_negatives, ("en", "-"): en_negatives}
    for index, name in enumerate(names):
        english_count = en_positives + (index < en_extra)
        counts["en", name] = english_count
        counts["it", name] = positives + (index < extra) - english_count
    return counts


def validate_config(config):
    expected = {"dataset_version", "seed", "split_sizes", "negative_percent", "english_percent",
                "max_per_form", "full_coverage", "max_context_tokens", "max_new_tokens", "tokenizer_sha256"}
    if type(config) is not dict or set(config) != expected:
        raise ValueError("Chiavi di configurazione non valide")
    if (config["dataset_version"] != "1" or type(config["seed"]) is not int
            or type(config["full_coverage"]) is not bool
            or not isinstance(config["tokenizer_sha256"], str)
            or not re.fullmatch(r"[0-9a-f]{64}", config["tokenizer_sha256"])):
        raise ValueError("Versione, seed, copertura o hash tokenizer non validi")
    sizes = config["split_sizes"]
    if (type(sizes) is not dict or set(sizes) != set(SPLITS)
            or any(type(size) is not int or size < 1 for size in sizes.values())):
        raise ValueError("Dimensioni split non valide")
    for key, low, high in [
        ("negative_percent", 0, 100), ("english_percent", 0, 100),
        ("max_per_form", 1, 20), ("max_new_tokens", 1, 2048), ("max_context_tokens", 1, 32768),
    ]:
        if type(config[key]) is not int or not low <= config[key] <= high:
            raise ValueError(f"Intervallo di configurazione non valido: {key}")
    if config["max_new_tokens"] >= config["max_context_tokens"]:
        raise ValueError("Finestra di contesto insufficiente")
