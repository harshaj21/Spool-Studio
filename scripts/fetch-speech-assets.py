#!/usr/bin/env python3
"""Materialize the pinned, same-origin assets for Spool Studio's speech worker.

Run with Python 3 and curl, from any directory. Uses no Hugging Face credentials.
"""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

MODEL_REV = "5332fcc35e32a33b86612b9a57a89be7906102b1"
TRANSFORMERS_VERSION = "2.17.2"
MODEL = f"https://huggingface.co/Xenova/whisper-tiny/resolve/{MODEL_REV}/"
DIST = f"https://cdn.jsdelivr.net/npm/@xenova/transformers@{TRANSFORMERS_VERSION}/dist/"
BUNDLE = f"whisper-{MODEL_REV[:8]}"
PART_SIZE = 6 * 1024 * 1024
METADATA = ["config.json", "generation_config.json", "tokenizer.json",
            "tokenizer_config.json", "preprocessor_config.json"]
ONNX_DIGESTS = {
    "encoder_model_quantized.onnx": "fd9d995b9dcb0520f0dbf6cf68651af639fc385f594d9d876e69ca2802dc438e",
    "decoder_model_merged_quantized.onnx": "6c0c125986b007d2e3734bec84c18bda0152071b90b87fadac6d7764499927a0",
}

def fetch(job):
    name, url, output, expected, split = job
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        target = Path(tmp) / "download"
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "240",
                        "--output", str(target), url], check=True)
        raw = target.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if expected and digest != expected:
        raise ValueError(f"Checksum mismatch for {name}")
    if not split:
        output.write_bytes(raw)
        print(f"{name} ({len(raw):,} bytes)", flush=True)
        return None
    parts = []
    for start in range(0, len(raw), PART_SIZE):
        part = f"{output.name}.{start // PART_SIZE:02d}"
        (output.parent / part).write_bytes(raw[start:start + PART_SIZE])
        parts.append(part)
    print(f"{name} ({len(raw):,} bytes, {len(parts)} parts)", flush=True)
    return name, {"bytes": len(raw), "sha256": digest, "parts": parts}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[1] / "public/studio")
    public = parser.parse_args().output.resolve()
    folder = public / BUNDLE
    directory = folder / "models/whisper-tiny"
    jobs = [(name, MODEL + name, directory / name, None, False) for name in METADATA]
    for name, digest in ONNX_DIGESTS.items():
        path = "models/whisper-tiny/onnx/" + name
        jobs.append((path, MODEL + "onnx/" + name + "?download=true",
                     folder / path, digest, True))
    wasm_name = "ort-wasm-simd.wasm"
    jobs += [("runtime/" + wasm_name, DIST + wasm_name, folder / "runtime" / wasm_name, "9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865", True),
             ("transformers.min.js", DIST + "transformers.min.js", public / "transformers.min.js", "bcf7cf304e51f470ed59409622b9d6ffbad80dfcf5baf6a40c919e4b9c4ff812", False)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        manifest = dict(entry for entry in pool.map(fetch, jobs) if entry)
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Prepared model assets at {folder}", flush=True)

if __name__ == "__main__":
    main()
