#!/usr/bin/env python3
"""Checks that each scene script draws one picture whatever its size: renders every
picture at 1512x982, half the default, and compares it with the one in
herdr/backgrounds, which the script drew at 3024x1964. Both are averaged down to
patches 16 of the default's pixels wide, so resampling and grain drop out and a thing
drawn somewhere else shows. Writes what it measured to scripts/scene-sizes.json with the
script's and the picture's sha256, which tests/scene-sizes.test.js holds to LIMIT, so a
script or a picture that changes has to be measured again.

    python3 -I scripts/scene-sizes.py [scene ...]        measure (no names: all of them)
    python3 -I scripts/scene-sizes.py --compare A B      print how far two pictures differ
    python3 -I scripts/scene-sizes.py --exact scene ...  the script draws the committed picture byte for byte

It runs two scripts at a time. A scene's name is its script's. Needs Pillow."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
WALLS = ROOT / "herdr/backgrounds"
RECORD = ROOT / "scripts/scene-sizes.json"
SMALL = ("1512", "982")
GRID = (189, 123)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def pictures():
    """[script name, picture name] for every scene, night and day, by the picture's own name."""
    scenes = (ROOT / "herdr/mods/herdr-signals/scenes.js").read_text()
    names = sorted(set(re.findall(r'"backgrounds/([\w.-]+\.jpg)"', scenes)))
    return [(n.removesuffix(".jpg").removesuffix("-day"), n) for n in names]


def differ(a, b):
    """How far apart two pictures are: the worst patch, and the share of patches over 12, in levels of 255."""
    a, b = (Image.open(p).convert("RGB").resize(GRID, Image.BOX) for p in (a, b))
    worst = [max(p) for p in ImageChops.difference(a, b).get_flattened_data()]
    return {"worst": max(worst), "moved": round(100 * sum(v > 12 for v in worst) / len(worst), 2)}


def draw(script, name, out, size=()):
    day = ["--day"] if name.endswith("-day.jpg") else []
    subprocess.run([sys.executable, "-I", "-B", str(ROOT / f"scripts/{script}.py"), *day, str(out), *size],
                   check=True, stdout=subprocess.DEVNULL)


def main(argv):
    if argv[:1] == ["--compare"] and len(argv) == 3:
        return print(json.dumps(differ(*argv[1:])))
    exact = argv[:1] == ["--exact"]
    want = argv[1:] if exact else argv
    jobs = [j for j in pictures() if not want or j[0] in want]
    unknown = set(want) - {s for s, _ in jobs}
    if unknown:
        sys.exit(f"no scene script for {', '.join(sorted(unknown))}")
    with tempfile.TemporaryDirectory() as tmp:
        def one(job):
            script, name = job
            out = Path(tmp) / name
            draw(script, name, out, () if exact else SMALL)
            if exact:
                return name, out.read_bytes() == (WALLS / name).read_bytes()
            return name, {**differ(out, WALLS / name), "script": sha(ROOT / f"scripts/{script}.py"), "picture": sha(WALLS / name)}
        with ThreadPoolExecutor(2) as pool:
            got = {}
            for name, r in pool.map(one, jobs):
                got[name] = r
                print(name, ("the same bytes" if r else "DIFFERENT") if exact else f"worst {r['worst']}, moved {r['moved']}%", flush=True)
    if exact:
        sys.exit(0 if all(got.values()) else 1)
    known = json.loads(RECORD.read_text()) if RECORD.exists() else {}
    RECORD.write_text(json.dumps({**known, **got}, indent=2, sort_keys=True) + "\n")


main(sys.argv[1:])
