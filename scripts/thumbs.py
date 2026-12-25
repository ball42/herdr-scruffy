#!/usr/bin/env python3
"""Writes 480x270 JPEG thumbnails (quality 80) of every scene picture named in
herdr/mods/herdr-signals/scenes.js, into herdr/backgrounds/thumbs/. The scene
picker (kit-scenes) shows them. It also writes each picture's mean luma (Pillow
"L" at 302x196) and sha256 to herdr/backgrounds/luma.json, which tests/luma.test.js holds
day pictures to (130 to 171, mid-tone), and `under`, the patches a short word
is drawn over (64x32 of the picture's own pixels, averaged) at three places in
their order from darkest to lightest: dark (1 in 100 is darker), mid (the middle
one) and light (1 in 100 is lighter). tests/term-ink.test.js reads terminal
words over them. `rail` is the 1st and 99th percentile luma of the right quarter,
behind the rail's names. Run by hand after a picture changes,
then commit the output:  python3 scripts/thumbs.py   (needs Pillow)"""
import hashlib
import json
import re
from pathlib import Path

from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parent.parent
SIZE = (480, 270)

WORD = (64, 32)


def light(c):
    """How light a colour is, as WCAG contrast measures it."""
    lin = [v / 255 / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def under(img):
    small = img.resize((round(img.width / WORD[0]), round(img.height / WORD[1])), Image.BOX)
    patches = sorted((small.getpixel((x, y)) for y in range(small.height) for x in range(small.width)), key=light)
    at = {"dark": 0.01, "mid": 0.5, "light": 0.99}
    return {k: "#%02x%02x%02x" % patches[int(len(patches) * p)] for k, p in at.items()}


def rail(img):
    hist = img.convert("L").crop((round(img.width * 0.75), 0, img.width, img.height)).histogram()
    out, seen, total = [], 0, sum(hist)
    for v, n in enumerate(hist):
        seen += n
        while len(out) < 2 and seen > total * (0.01, 0.99)[len(out)]:
            out.append(v)
    return out


scenes = (ROOT / "herdr/mods/herdr-signals/scenes.js").read_text()
pictures = sorted(set(re.findall(r'"backgrounds/([\w.-]+\.jpg)"', scenes)))
out = ROOT / "herdr/backgrounds/thumbs"
out.mkdir(exist_ok=True)
luma = {}
for name in pictures:
    img = Image.open(ROOT / "herdr/backgrounds" / name).convert("RGB")
    luma[name] = {
        "luma": round(ImageStat.Stat(img.convert("L").resize((302, 196))).mean[0], 1),
        "rail": rail(img),
        "under": under(img),
        "sha256": hashlib.sha256((ROOT / "herdr/backgrounds" / name).read_bytes()).hexdigest(),
    }
    # Cover-crop to 16:9 so a different source ratio doesn't stretch.
    w, h = img.size
    want = SIZE[0] / SIZE[1]
    if w / h > want:
        nw = round(h * want)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = round(w / want)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    img.resize(SIZE, Image.LANCZOS).save(out / name, "JPEG", quality=80, optimize=True)
    print(f"wrote {out / name}")
(ROOT / "herdr/backgrounds/luma.json").write_text(json.dumps(luma, indent=2, sort_keys=True) + "\n")
print("wrote herdr/backgrounds/luma.json")
