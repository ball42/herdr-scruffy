#!/usr/bin/env python3
"""Joins three shots of the staged kit (stage.py --preview), each in another
scene, into the gallery picture: left, middle and right slices split by two
diagonal cuts, each blended softly from one scene into the next. Every pixel of UI is a real shot.

  python3 -I scripts/demo/preview.py herdr/preview.png LEFT.png MIDDLE.png RIGHT.png

Writes a palette PNG of at most 400 KB with no metadata (tests/gallery.test.js,
tests/scrub.test.js). Needs Pillow."""
import io
import sys

from PIL import Image, ImageDraw, ImageFilter

WIDTH = 1600
LIMIT = 400 * 1024
# Each cut as fractions of the width at the top and at the bottom; it leans
# right at the top. Chosen against the real shots so no cut runs through the
# rail's expanded card or a tile's permission prompt.
CUTS = [(0.40, 0.30), (0.72, 0.62)]
# How soft each cut is: the blur radius, in output pixels, of its mask.
FEATHER = 6


def cuts(w, h):
    """Each cut's x at the top and at the bottom, left to right."""
    return [(round(top * w), round(bottom * w)) for top, bottom in CUTS]


def compose(shots, width=WIDTH):
    """1600 wide, as tall as the left shot's shape gives; the others are scaled to that."""
    w0, h0 = shots[0].size
    size = (width, round(width * h0 / w0))
    w, h = size
    out = shots[0].convert("RGB").resize(size, Image.LANCZOS)
    lines = cuts(w, h)
    pad = FEATHER * 3
    for shot, (top, bottom) in zip(shots[1:], lines):
        layer = shot.convert("RGB").resize(size, Image.LANCZOS)
        # Drawn on a padded canvas so the blur doesn't fade the picture's own edges.
        mask = Image.new("L", (w + 2 * pad, h + 2 * pad), 0)
        slope = (top - bottom) / h
        ImageDraw.Draw(mask).polygon([(top + pad + slope * pad, 0), (w + 2 * pad, 0), (w + 2 * pad, h + 2 * pad),
                                      (bottom + pad - slope * pad, h + 2 * pad)], fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(FEATHER)).crop((pad, pad, pad + w, pad + h))
        out.paste(layer, (0, 0), mask)
    return out


def save(img, path, limit=LIMIT):
    n = 0
    for colours in (256, 192, 128):
        q = img.convert("RGB").quantize(colours, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        buf = io.BytesIO()
        q.save(buf, "PNG", optimize=True)
        n = buf.tell()
        if n <= limit:
            with open(path, "wb") as f:
                f.write(buf.getvalue())
            return n
    raise SystemExit(f"preview.png is {n} bytes, over {limit}")


def main(argv):
    if len(argv) != 4:
        raise SystemExit("usage: preview.py OUT.png LEFT.png MIDDLE.png RIGHT.png")
    out, *paths = argv
    save(compose([Image.open(p) for p in paths]), out)


if __name__ == "__main__":
    main(sys.argv[1:])
