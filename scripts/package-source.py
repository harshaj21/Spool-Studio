"""Build the reviewer source archive. --full also includes model weights and WASM."""
import argparse
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--full", action="store_true")
args = parser.parse_args()
target = args.output.resolve()
target.parent.mkdir(parents=True, exist_ok=True)
roots = ["src", "public", "scripts", "design", "drizzle", "package.json", "local-server.mjs", "README.md", ".gitignore"]
with ZipFile(target, "w", compression=ZIP_DEFLATED, compresslevel=5) as archive:
    archive.writestr("Spool-Studio/.openai/hosting.json", json.dumps({"d1":"DB"}, indent=2))
    for name in roots:
        entry = root / name
        paths = entry.rglob("*") if entry.is_dir() else [entry]
        for path in sorted(paths):
            if not path.is_file() or path.resolve() == target: continue
            relative = path.relative_to(root)
            if relative.as_posix() == "public/spool-studio-source.zip" and not args.full: continue
            if not args.full and "whisper-5332fcc3" in relative.parts: continue
            archive.write(path, "Spool-Studio/" + relative.as_posix())
