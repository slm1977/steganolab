import copy
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

TRAINING = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TRAINING / "scripts"))

from audit import audit, remove_context, skeleton
from dataset import (
    CONFIG, SCHEMA, checksum, contract, definitions, json_bytes, jsonl_bytes, normalize, parse_json, read_forms, read_json, read_jsonl,
)
from generate_dataset import frozen_record, generate, write_bundle
from validate_dataset import assert_audit, check_row, validate_bundle, validate_rows, verify_native


class DatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = contract()
        cls.tools = definitions(cls.schema)
        cls.config = read_json(CONFIG)
        cls.config["split_sizes"] = {"train": 45, "validation": 25, "test": 25}
        cls.config["full_coverage"] = False
        cls.data = generate(cls.config, cls.schema)

    def positive(self):
        return {
            "id": "sample-01", "question": "Controlla il piano 0 del verde.",
            "expected": {"kind": "call", "name": "showBitPlane", "arguments": {"channel": "G", "bit": 0}},
            "language": "it", "category": "direct", "family_id": "sample", "provenance": "curated:01",
            "schema_version": "1",
        }

    def negative(self):
        return dict(self.positive(), id="sample-02", question="Quale piano?",
                    expected={"kind": "no-call"}, target_text="Indica il bit e il canale RGB.",
                    category="incomplete")

    def test_export_matches_live_presets(self):
        self.assertEqual(self.schema["schema_version"], "1")
        self.assertEqual(len(self.tools), 6)
        self.assertEqual(json_bytes(self.schema, indent=2), SCHEMA.read_bytes())

    def test_deterministic_generation(self):
        again = generate(self.config, self.schema)
        self.assertEqual(jsonl_bytes(again["train"]), jsonl_bytes(self.data["train"]))
        self.assertEqual(again, self.data)
        self.assertEqual([len(rows) for rows in again.values()], [45, 25, 25])

    def test_development_is_independent_of_test_source_and_size(self):
        config = copy.deepcopy(self.config)
        config["split_sizes"]["test"] = 30
        with patch("generate_dataset.read_forms", wraps=read_forms) as forms:
            development = generate(config, self.schema, ("train", "validation"))
        self.assertEqual([call.args[0] for call in forms.call_args_list], ["train", "validation"])
        self.assertEqual(development, {split: self.data[split] for split in development})

    def test_seed_controls_variants(self):
        other = generate(dict(self.config, seed=self.config["seed"] + 1), self.schema)
        self.assertNotEqual(other["train"], self.data["train"])

    def test_true_schema_types_and_ranges(self):
        fixtures = read_json(TRAINING / "tests/fixtures/bad-labels.json")
        for fixture in fixtures:
            with self.subTest(fixture["case"]), self.assertRaisesRegex(ValueError, fixture["error"]):
                check_row(dict(self.positive(), expected=fixture["expected"]), self.tools, "1")

    def test_json_is_strict(self):
        for raw in ('{"x":3,"x":4}', '{"y":NaN}', '{"y":Infinity}', '{"y":-Infinity}', '{"x":01}', ""):
            with self.subTest(raw), self.assertRaises(ValueError):
                parse_json(raw)

    def test_negative_requires_nonempty_text_and_no_call(self):
        row = self.negative()
        check_row(row, self.tools, "1")
        for invalid in (
            dict(row, target_text=" "), dict(row, target_text="Riga 1\nRiga 2"),
            dict(row, category="direct"), dict(row, expected={"kind": "no-call", "arguments": {}}),
            dict(row, language="fr"), dict(row, extra="field"),
        ):
            with self.assertRaises(ValueError):
                check_row(invalid, self.tools, "1")

    def test_call_does_not_accept_target_text(self):
        with self.assertRaisesRegex(ValueError, "incoerente"):
            check_row(dict(self.positive(), target_text="Testo"), self.tools, "1")

    def test_native_targets_use_both_stop_paths(self):
        call, no_call = verify_native([self.positive(), self.negative()])
        self.assertEqual(call["stop"], 50)
        self.assertTrue(call["target"].endswith("<end_function_call><start_function_response>"))
        self.assertIn("bit:0,channel:<escape>G<escape>", call["target"])
        self.assertEqual(no_call["stop"], 106)
        self.assertTrue(no_call["target"].endswith("<end_of_turn>"))
        self.assertTrue(call["prompt"].startswith("<bos><start_of_turn>developer"))
        self.assertEqual(call["prompt"].count("<start_function_declaration>"), 6)

    def test_bridge_rejects_reserved_markers_and_bad_targets(self):
        negatives = [
            dict(self.positive(), question="Test <start_of_turn>"),
            dict(self.negative(), target_text="Test <unused42>"),
            dict(self.negative(), target_text="call:showBitPlane{bit:0}"),
            dict(self.positive(), expected={"kind": "call", "name": "showBitPlane",
                                           "arguments": {"channel": "G", "bit": 9}}),
        ]
        for row in negatives:
            with self.assertRaisesRegex(ValueError, "parser JS"):
                verify_native([row])

    def test_normalization_and_near_duplicate_detection(self):
        self.assertEqual(normalize("  È la posizione UTF‑8? "), normalize("e la posizione UTF-8"))
        self.assertNotEqual(normalize("x = -2"), normalize("x = 2"))
        self.assertEqual(skeleton("Voglio il bit 4 del rosso"), skeleton("Voglio il bit 7 del blu"))
        row = self.positive()
        near = dict(row, id="validation-01", question="Pausa. Controlla il piano 5 del rosso!")
        splits = {"train": [row], "validation": [near]}
        comparison = audit(splits, {"train": [], "validation": ["Pausa."]})
        self.assertEqual(remove_context(near["question"], ["Pausa."]), "Controlla il piano 5 del rosso!")
        self.assertEqual(comparison["train/validation"]["flagged"], 1)
        with self.assertRaisesRegex(ValueError, "quasi duplicati"):
            assert_audit({"audit": comparison})

    def test_write_bundle_refuses_missing_or_wrong_frozen_test(self):
        with tempfile.TemporaryDirectory() as temporary:
            out = Path(temporary)
            with self.assertRaisesRegex(ValueError, "Congelamento"):
                write_bundle(out, self.config, self.schema, self.data)
            (out / "test-v1.lock.json").write_bytes(json_bytes(frozen_record(self.config, self.schema, self.data)))
            write_bundle(out, self.config, self.schema, self.data)
            original = checksum(out / "test.jsonl")
            write_bundle(out, self.config, self.schema, self.data)
            self.assertEqual(checksum(out / "test.jsonl"), original)
            with self.assertRaisesRegex(ValueError, "directory distinta"):
                write_bundle(out, self.config, self.schema, {"train": self.data["train"]})
            test = out / "test.jsonl"
            test.write_bytes(test.read_bytes() + b"\n")
            with self.assertRaisesRegex(ValueError, "Hash del test"):
                write_bundle(out, self.config, self.schema, self.data)
            self.assertNotEqual(checksum(test), original)

    def test_manifest_detects_noncanonical_file_bytes(self):
        with tempfile.TemporaryDirectory() as temporary:
            out = Path(temporary)
            development = {split: self.data[split] for split in ("train", "validation")}
            write_bundle(out, self.config, self.schema, development)
            file = out / "train.jsonl"
            file.write_bytes(file.read_bytes().replace(b"\n", b"\r\n"))
            with self.assertRaisesRegex(ValueError, "byte del JSONL"):
                validate_bundle(out, self.schema)
            (out / "test.jsonl").write_bytes(b"")
            with self.assertRaisesRegex(ValueError, "test congelato incoerenti"):
                validate_bundle(out, self.schema)

    def test_validate_rejects_duplicate_rows_and_cross_split_families(self):
        rows = self.data["train"]
        with self.assertRaisesRegex(ValueError, "duplicata"):
            validate_rows({"train": rows + [rows[0]]}, self.schema, self.config)
        copied = dict(rows[0], id="validation-0001", question="Domanda distinta di esempio.")
        with self.assertRaisesRegex(ValueError, "famiglia duplicata"):
            validate_rows({"train": rows, "validation": [copied]}, self.schema, self.config)

    def test_release_contains_minimal_contrasts(self):
        for split in ("train", "validation", "test"):
            forms, _ = read_forms(split)
            anchors = {form.family: form.option for form in forms if form.option in ("panel", "swap")}
            rows = read_jsonl(TRAINING / "datasets" / "v1" / f"{split}.jsonl")
            contrasts = {"panel": set(), "swap": set()}
            for row in rows:
                if row["provenance"] != "curated:01" or row["family_id"] not in anchors:
                    continue
                args = row["expected"]["arguments"]
                contrasts[anchors[row["family_id"]]].add(tuple(args.values()))
            self.assertTrue({("R", 0), ("R", 7), ("G", 0), ("G", 7)} <= contrasts["panel"])
            self.assertTrue({("G", 4, 12), ("G", 12, 4)} <= contrasts["swap"])

    def test_invalid_configuration_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Intervallo"):
            generate(dict(self.config, english_percent=True), self.schema)
        invalid = dict(self.config, split_sizes={"train": 0, "validation": 25, "test": 25})
        with self.assertRaisesRegex(ValueError, "Dimensioni"):
            generate(invalid, self.schema)


if __name__ == "__main__":
    unittest.main()
