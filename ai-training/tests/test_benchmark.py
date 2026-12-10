from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
import sys

TRAINING = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TRAINING / "scripts"))

from benchmark_pytorch import source_options
from dataset import json_bytes, read_json, read_jsonl
from evaluate import BUNDLE, Bridge, compare, load_cases, perform


class FixtureBackend:
    def __init__(self, args, bridge, protocol, max_context):
        self.count = 0
        self.metadata = {
            "backend": "pytorch", "name": args.name,
            "tokenizer": {"encoding_sha256": "fixture"}, "environment": {"device": "cpu"},
        }

    def generate(self, prompt, bridge):
        self.count += 1
        return {
            "prompt": prompt, "raw": "<eos>", "stopId": 1, "inputIds": [2, 105], "outputIds": [1],
            "timing": {"total_ms": 3, "generation_ms": 2, "first_token_ms": 1},
        }


class InterruptedBackend(FixtureBackend):
    def generate(self, prompt, bridge):
        if self.count == 2:
            raise KeyboardInterrupt
        return super().generate(prompt, bridge)


class LoadFailure(FixtureBackend):
    def __init__(self, *args):
        raise ValueError("Caricamento non riuscito nella fixture")


class BenchmarkTests(unittest.TestCase):
    def config(self, path, **changes):
        settings = {"out": path, "dataset": BUNDLE, "split": "validation", "mode": "smoke",
                    "seed": 20261209, "name": "fixture"}
        return SimpleNamespace(**(settings | changes))

    def silent(self, *args, **kwargs):
        pass

    def test_complete_plan_and_exports(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "smoke"
            self.assertEqual(perform(self.config(path), FixtureBackend, self.silent), 0)
            rows = read_jsonl(path / "results.jsonl")
            summary = read_json(path / "summary.json")
            manifest = read_json(path / "manifest.json")
            self.assertEqual([row["id"] for row in rows], manifest["case_ids"])
            self.assertEqual(summary["recorded"], 12)
            self.assertEqual(manifest["state"], "complete")
            self.assertEqual(manifest["protocol"]["max_new_tokens"], 64)
            self.assertEqual(manifest["protocol"]["eos_token_ids"], [1, 50, 106])
            self.assertEqual(rows[0]["output_ids"], [1])
            self.assertEqual(rows[0]["raw"], "<eos>")
            self.assertEqual(manifest["dataset"]["split"], "validation")
            self.assertEqual((path / "results.csv").read_text().count("\n"), 13)
            for row in rows:
                self.assertEqual(row["prompt"].count("<start_function_declaration>"), 6)

    def test_interruption_exports_completed_rows(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "partial"
            self.assertEqual(perform(self.config(path), InterruptedBackend, self.silent), 130)
            self.assertEqual(read_json(path / "manifest.json")["state"], "interrupted")
            self.assertEqual(read_json(path / "summary.json")["unmeasured"], 10)
            self.assertEqual(len(read_jsonl(path / "results.jsonl")), 2)
            self.assertTrue((path / "results.csv").is_file())

    def test_preflight_failure_reports_without_inventing_results(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "failed"
            self.assertEqual(perform(self.config(path), LoadFailure, self.silent), 1)
            manifest = read_json(path / "manifest.json")
            self.assertEqual(manifest["fatal_error"]["type"], "ValueError")
            self.assertEqual(read_json(path / "summary.json")["recorded"], 0)

    def test_comparison_requires_same_tokenizer_and_plan(self):
        with tempfile.TemporaryDirectory() as temp:
            left, right = Path(temp) / "original", Path(temp) / "specialized"
            for path in (left, right):
                perform(self.config(path), FixtureBackend, self.silent)
            both = compare(left, right)
            self.assertEqual(both["delta_specialized_minus_original"]["accuracy"], 0)
            manifest_file = right / "manifest.json"
            manifest = read_json(manifest_file)
            manifest["runtime"]["tokenizer"]["encoding_sha256"] = "different"
            manifest_file.write_bytes(json_bytes(manifest))
            with self.assertRaisesRegex(ValueError, "tokenizer"):
                compare(left, right)
            manifest["runtime"]["tokenizer"]["encoding_sha256"] = "fixture"
            manifest["case_ids"].reverse()
            manifest_file.write_bytes(json_bytes(manifest))
            with self.assertRaisesRegex(ValueError, "case_ids"):
                compare(left, right)

    def test_dataset_sha_and_full_selection(self):
        with Bridge() as bridge:
            plan, dataset = load_cases(bridge, BUNDLE, "validation", "full")
            self.assertEqual(len(plan["cases"]), dataset["count"])
            self.assertEqual(dataset["count"], 200)
            with tempfile.TemporaryDirectory() as temp:
                bad = Path(temp)
                (bad / "manifest.json").write_bytes((BUNDLE / "manifest.json").read_bytes())
                (bad / "validation.jsonl").write_text("{}\n")
                with self.assertRaisesRegex(ValueError, "Checksum"):
                    load_cases(bridge, bad, "validation", "smoke")

    def test_source_pins_hub_revisions(self):
        with self.assertRaisesRegex(ValueError, "commit completo"):
            source_options("google/functiongemma-270m-it", "main")
        (_, options) = source_options("google/functiongemma-270m-it", "a" * 40)
        self.assertEqual(options["revision"], "a" * 40)
        with tempfile.TemporaryDirectory() as temp:
            self.assertEqual(source_options(temp, None)[1], {"local_files_only": True})


if __name__ == "__main__":
    unittest.main()
