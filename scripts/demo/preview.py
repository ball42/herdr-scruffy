#!/usr/bin/env python3
"""Joins three shots of the staged kit (stage.py --preview), each in another
scene, into the gallery picture: left, middle and right slices split by two
diagonal cuts with a thin light seam. Every pixel of UI is a real shot.

  python3 -I scripts/demo/preview.py herdr/preview.png LEFT.png MIDDLE.png RIGHT.png

Writes a palette PNG of at most 400 KB with no metadata (tests/gallery.test.js,
tests/scrub.test.js). Needs Pillow."""
import io
import sys

from PIL import Image, ImageDraw

SIZE = (1600, 1000)
LIMIT = 400 * 1024
# Each cut as fractions of the width at the top and at the bottom; it leans
# right at the top. Chosen against the real shots so no cut runs through the
# rail's expanded card or a tile's permission prompt.
CUTS = [(0.40, 0.30), (0.72, 0.62)]
SEAM = 3
SEAM_FILL = (255, 255, 255, 153)


def cuts(w, h):
    """Each cut's x at the top and at the bottom, left to right."""
    return [(round(top * w), round(bottom * w)) for top, bottom in CUTS]


def compose(shots, size=SIZE):
    w, h = size
    out = shots[0].convert("RGB").resize(size, Image.LANCZOS)
    lines = cuts(w, h)
    for shot, (top, bottom) in zip(shots[1:], lines):
        layer = shot.convert("RGB").resize(size, Image.LANCZOS)
        mask = Image.new("L", size, 0)
        ImageDraw.Draw(mask).polygon([(top, 0), (w, 0), (w, h), (bottom, h)], fill=255)
        out.paste(layer, (0, 0), mask)
    seams = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(seams)
    for top, bottom in lines:
        draw.line([(top, 0), (bottom, h)], fill=SEAM_FILL, width=SEAM)
    return Image.alpha_composite(out.convert("RGBA"), seams).convert("RGB")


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
