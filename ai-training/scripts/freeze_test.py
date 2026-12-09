"""Congela una prima edizione dopo la convalida completa, in una directory nuova."""
import argparse
from pathlib import Path
import subprocess

from dataset import CONFIG, contract, json_bytes, read_json
from generate_dataset import frozen_record, generate, write_bundle
from validate_dataset import assert_audit, validate_rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path, required=True)
    parser.add_argument("--generation-config", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.out.exists():
            raise ValueError(f"Indica una directory nuova: {args.out}")
        config, schema = read_json(args.config), contract()
        data = generate(config, schema)
        report = validate_rows(
            data, schema, config, tokenizer_path=args.tokenizer, generation_config_path=args.generation_config,
        )
        assert_audit(report)
        frozen = frozen_record(config, schema, data)
        args.out.mkdir(parents=True)
        with (args.out / "test-v1.lock.json").open("xb") as lock:
            lock.write(json_bytes(frozen, indent=2))
        write_bundle(args.out, config, schema, data)
        print(f"Test congelato: {frozen['test_count']} esempi, SHA-256 {frozen['test_sha256']}")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
