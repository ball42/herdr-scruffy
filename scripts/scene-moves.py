#!/usr/bin/env python3
"""Measures how the update dialog's header reads while its picture moves
(herdr/mods/kit-update/motion.js), and writes scripts/scene-moves.json, which
tests/kit-update-motion.test.js holds to the numbers. For every scene, night and
day, it draws the header at 17 places along the move, with the fade that
kit-update/main.js draws, and takes the lowest contrast of three words over the
patches under them: the title, the version before and the version after. Run by
hand after a scene picture, a theme's colours or a move changes, then commit the
output:  python3 -I scripts/scene-moves.py   (needs Pillow and node)"""
import hashlib
import json
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
STEPS = 16
FADE_TOP, FADE_END = 20, 132  # main.js's

NODE = """
const { REST, HERO, endOf } = await import(process.argv[1] + "/herdr/mods/kit-update/motion.js");
const { SCENES } = await import(process.argv[1] + "/herdr/mods/herdr-signals/scenes.js");
console.log(JSON.stringify({ REST, HERO, scenes: Object.entries(SCENES).map(([key, s]) => ({ key, walls: s.walls, theme: s.theme, end: endOf(key) })) }));
"""

# Where each word is in the header, and the size of the patches it is read over: about a letter.
WORDS = {
    "title": ("foreground", (26, 67, 86, 81), 7),
    "from": ("muted", (26, 94, 170, 126), 16),
    "to": ("foreground", (200, 94, 420, 126), 16),
}


def rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def light(c):
    lin = [v / 255 / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = max(light(a), light(b)), min(light(a), light(b))
    return (hi + 0.05) / (lo + 0.05)


def header(im, place, rest, hero, ground):
    """The header's picture with the fade over it, at one place of the move."""
    s = im.width / place["width"]
    box = (-place["left"] * s, -place["top"] * s, (rest["width"] - place["left"]) * s, (hero - place["top"]) * s)
    shown = im.resize((rest["width"], hero), Image.BOX, box=box)
    fade = Image.new("L", (1, hero))
    for y in range(hero):
        fade.putpixel((0, y), round(255 * min(1, max(0, (y + 0.5 - FADE_TOP) / (FADE_END - FADE_TOP)))))
    return Image.composite(Image.new("RGB", shown.size, tuple(ground)), shown, fade.resize(shown.size))


def least(shown, ink, box, cell):
    area = shown.crop(box)
    cols, rows = area.width // cell, area.height // cell
    small = area.crop((0, 0, cols * cell, rows * cell)).resize((cols, rows), Image.BOX)
    return min(contrast(ink, small.getpixel((x, y))) for x in range(cols) for y in range(rows))


def main():
    out = subprocess.run(["node", "--input-type=module", "-e", NODE, str(ROOT)], capture_output=True, text=True, check=True)
    facts = json.loads(out.stdout)
    rest, hero = facts["REST"], facts["HERO"]
    panels = json.loads((ROOT / "tests/fixtures/theme-panels.json").read_text())
    table = {}
    for scene in facts["scenes"]:
        for mode in ("dark", "light"):
            path = ROOT / "herdr" / scene["walls"][mode]
            theme = panels[scene["theme"][mode]]
            im = Image.open(path).convert("RGB")
            im = im.resize((im.width // 2, im.height // 2), Image.BOX)
            seen = {word: [] for word in WORDS}
            for i in range(STEPS + 1):
                place = {k: rest[k] + (scene["end"][k] - rest[k]) * i / STEPS for k in rest}
                shown = header(im, place, rest, hero, rgb(theme["background"]))
                for word, (ink, box, cell) in WORDS.items():
                    seen[word].append(least(shown, rgb(theme[ink]), box, cell))
            table[f"{scene['key']} {mode}"] = {
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "end": scene["end"],
                "rest": {w: round(v[0], 2) for w, v in seen.items()}, "least": {w: round(min(v), 2) for w, v in seen.items()},
            }
    lines = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in table.items())
    (ROOT / "scripts/scene-moves.json").write_text("{\n" + lines + "\n}\n")


main()
