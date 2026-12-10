import ast
import copy
from pathlib import Path
import tempfile
import unittest
import sys

TRAINING = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TRAINING / "scripts"))

from dataset import json_bytes, read_json
from prepare_training import make_example
from train import check_smoke, open_run
from training_io import (
    CHECKPOINT_FILES, DEFAULT_CONFIG, CausalCollator, seal_checkpoint, select_best, smoke_subset,
    validate_config, verify_checkpoint,
)


class TrainingTests(unittest.TestCase):
    def example(self, kind="call"):
        stop = 50 if kind == "call" else 106
        prefix = [2, 105, 300, 106, 105]
        response = [400, 49, 50] if kind == "call" else [401, 106]
        item = {"stop": stop, "target": "target"}
        spec = {"context": 1024, "max_new_tokens": 64, "max_length": 0}
        return prefix, response, item, spec

    def build(self, kind="call"):
        prefix, response, item, spec = self.example(kind)
        return make_example({"id": kind}, item, prefix, prefix + response, "target", spec)

    def test_mask_excludes_prompt_and_includes_stop_for_both_roles(self):
        for kind, stop in (("call", 50), ("no-call", 106)):
            row = self.build(kind)
            boundary = row["prompt_length"]
            self.assertEqual(row["labels"][:boundary], [-100] * boundary)
            self.assertEqual(row["labels"][boundary:], row["input_ids"][boundary:])
            self.assertEqual(row["labels"][-1], stop)

    def test_rejects_bad_token_boundary_and_early_stop(self):
        prefix, response, item, spec = self.example()
        for sequence in ([2, 2, *prefix[2:], *response], prefix + [106, 50], prefix + response[:-1]):
            with self.assertRaises(ValueError):
                make_example({"id": "bad"}, item, prefix, sequence, "target", spec)
        with self.assertRaisesRegex(ValueError, "decodifica"):
            make_example({"id": "bad"}, item, prefix, prefix + response, "altro", spec)

    def test_prepared_data_never_truncates(self):
        prefix, response, item, spec = self.example()
        with self.assertRaisesRegex(ValueError, "max-length"):
            make_example({"id": "long"}, item, prefix, prefix + response, "target", dict(spec, max_length=7))
        with self.assertRaisesRegex(ValueError, "generazione"):
            make_example({"id": "long"}, item, prefix, prefix + response, "target", dict(spec, context=16))

    def test_collator_includes_attention_and_ignores_padding(self):
        try:
            import torch  # noqa: F401
        except ImportError:
            self.skipTest("PyTorch assente nell’ambiente dei test")
        first, second = self.build(), self.build("no-call")
        batch = CausalCollator(32)([first, second])
        self.assertEqual(batch["input_ids"][1, -1].item(), 0)
        self.assertEqual(batch["attention_mask"][1, -1].item(), 0)
        self.assertEqual(batch["labels"][1, -1].item(), -100)
        self.assertEqual(batch["labels"][1, -2].item(), 106)
        self.assertEqual(batch["labels"][0, -1].item(), 50)
        invalid = copy.deepcopy(first)
        invalid["labels"][0] = 2
        with self.assertRaisesRegex(ValueError, "Maschera SFT"):
            CausalCollator(32)([invalid])

    def test_config_and_smoke_keep_both_target_kinds(self):
        config = read_json(DEFAULT_CONFIG)
        self.assertEqual(validate_config(config)["gradient_accumulation"], 8)
        with self.assertRaises(ValueError):
            validate_config(dict(config, rank=True))
        with self.assertRaises(ValueError):
            validate_config(dict(config, dropout=1.5))
        result = smoke_subset([self.build(), self.build("no-call")], 2)
        self.assertEqual({row["stop"] for row in result}, {50, 106})

    def checkpoint(self, folder, step):
        path = folder / f"checkpoint-{step}"
        path.mkdir(parents=True)
        for name in CHECKPOINT_FILES:
            (path / name).write_bytes(json_bytes({"global_step": step}))
        return path

    def test_resume_ignores_unsealed_checkpoint_and_checks_contents(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            signature = {"prepared": "fixture"}
            (directory / "manifest.json").write_bytes(json_bytes({
                "signature": signature, "state": "interrupted", "mode": "full",
            }))
            good = self.checkpoint(directory / "checkpoints", 50)
            seal_checkpoint(good, signature, 0.25, False, None)
            self.checkpoint(directory / "checkpoints", 100)
            self.assertEqual(open_run(directory, signature, "latest"), good)
            with self.assertRaisesRegex(ValueError, "configurazione"):
                open_run(directory, {"prepared": "different"}, "latest")
            (good / "optimizer.pt").write_bytes(b"partial")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                verify_checkpoint(good, signature)

    def test_checkpoint_selection_uses_validation_semantic_metrics_before_loss(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            identity = {"id": 1}
            for step, exact, false, loss in ((100, 0.7, 0.0, 0.1), (200, 0.8, 0.2, 0.3), (300, 0.8, 0.1, 0.4)):
                checkpoint = self.checkpoint(directory / "checkpoints", step)
                seal_checkpoint(checkpoint, identity, step // 100, True, loss)
                attempt = directory / "validation" / checkpoint.name / "attempt-001"
                attempt.mkdir(parents=True)
                (attempt / "manifest.json").write_bytes(json_bytes({"state": "complete"}))
                (attempt / "summary.json").write_bytes(json_bytes({"overall": {
                    "runtime_errors": 0, "exact_match": {"value": exact}, "false_activation": {"value": false},
                }}))
            chosen, _ = select_best(directory, identity)
            self.assertEqual(chosen.name, "checkpoint-300")

    def test_smoke_manifest_requires_all_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            (path / "manifest.json").write_bytes(json_bytes({
                "state": "complete", "mode": "smoke", "profile": {"run": True},
                "smoke_checks": {"finite_loss": True, "nonzero_gradients": True, "reloaded_adapter": True},
            }))
            with self.assertRaisesRegex(ValueError, "tutti i controlli"):
                check_smoke(path, {"run": True})

    def test_notebooks_contain_only_guided_entry_points(self):
        for name in ("fine_tuning.ipynb", "export_onnx.ipynb"):
            notebook = read_json(TRAINING / "notebooks" / name)
            self.assertEqual(notebook["nbformat"], 4)
            self.assertEqual(len({cell["id"] for cell in notebook["cells"]}), len(notebook["cells"]))
            blocks = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
            for cell in blocks:
                ast.parse("".join(cell["source"]))
                self.assertIsNone(cell["execution_count"])
                self.assertEqual(cell["outputs"], [])
            code = "".join("".join(cell["source"]) for cell in blocks)
            self.assertNotIn("Trainer(", code)
            self.assertNotIn("get_peft_model(", code)
            self.assertNotIn("--heldout", code)
            self.assertIn("run_script(", code)
            if name == "fine_tuning.ipynb":
                self.assertIn("AVVIA_RUN_COMPLETO = False", code)
            else:
                self.assertIn("ESEGUI_ONNX_FP32 = False", code)


if __name__ == "__main__":
    unittest.main()
