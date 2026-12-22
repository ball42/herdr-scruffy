#!/usr/bin/env python3
"""Draws the gallery picture, herdr/preview.png: one scene full size, the
headline, the strip's count, one large needs-you card, four framed scenes and
the name with its line, so it still reads at the gallery card's 400 px.

  python3 -I scripts/demo/preview.py            herdr/preview.png, and its record
  python3 -I scripts/demo/preview.py OUT.png    a drawing elsewhere, no record
  python3 -I scripts/demo/preview.py --facts    what it would draw from, as JSON

The scenes' names, pictures, colours and number come from the kit's own
scenes.js and look.js. The record, preview.json beside this script, holds them
and the picture's hash, so tests/preview.test.js fails when a scene is added or
changed and the picture isn't drawn again. The Claude on the card is made up.

The picture is a palette PNG of at most 400 KB with no metadata. Needs node,
Pillow, and a Mac: the type is the system font, found by name."""
import hashlib
import io
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERDR = os.path.join(ROOT, "herdr")
PICTURE = os.path.join(HERDR, "preview.png")
RECORD = os.path.join(ROOT, "scripts", "demo", "preview.json")

W, H = 1600, 1000
LIMIT = 400 * 1024
FULL = "tatooine"
FRAMED = ["endor", "hoth", "coruscant", "bespin"]
# The rail's own rows for the card's question (tests/preview.test.js draws them with the rail and compares).
QUESTION = "Allow npm test -- radar?"
ANSWERS = [["1", "Yes"], ["2", "Yes, and don't ask again for npm test commands"], ["3", "Deny…"]]

TEXT, MUTED = "#e6edf3", "#9aa4b0"

# look.js imports Herdr's own modules, which node lacks, so its tones are read
# from its text: one object literal that names nothing else.
READ_KIT = """
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const mods = join(process.argv[1], "mods");
const { SCENES } = await import(pathToFileURL(join(mods, "herdr-signals/scenes.js")));
const tones = /^export const TONES = (\\{[^]*?^\\});/m.exec(readFileSync(join(mods, "kit-rail/look.js"), "utf8"));
if (!tones) throw new Error("no TONES in kit-rail/look.js");
const TONES = new Function("return " + tones[1])();
console.log(JSON.stringify(Object.entries(SCENES).map(([key, s]) => ({
  key, label: s.label, wall: s.walls.dark, day: s.walls.light, needs: s.needs.dark,
  // Only the full-size scene's card and count are drawn in these.
  ...(key === process.argv[2] ? { panel: s.panel.dark, badge: TONES[key].dark.badge, opus: TONES[key].dark.models.opus } : {}),
}))));
"""


def facts():
    """What the picture is drawn from: the count line, the card's answers, and each shown scene's tones and picture."""
    r = subprocess.run(["node", "--input-type=module", "-e", READ_KIT, HERDR, FULL], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit("preview.py: can't read the kit's scenes: " + r.stderr.strip())
    kit = {s.pop("key"): s for s in json.loads(r.stdout)}
    missing = [w for s in kit.values() for w in (s["wall"], s.pop("day")) if not os.path.exists(os.path.join(HERDR, w))]
    if missing:
        raise SystemExit("preview.py: no " + ", ".join(missing))
    scenes = {key: kit[key] for key in [FULL] + FRAMED}
    for s in scenes.values():
        with open(os.path.join(HERDR, s["wall"]), "rb") as f:
            s["sha256"] = hashlib.sha256(f.read()).hexdigest()
    return {"count": f"{len(kit)} scenes, day and night", "answers": ANSWERS, "scenes": scenes}


def font(size, weight):
    f = ImageFont.truetype("SFNS.ttf", int(size))
    f.set_variation_by_name(weight)
    return f


def rgba(colour, alpha):
    return ImageColor.getrgb(colour) + (alpha,)


def wall(scene, size, focus=(0.5, 0.5)):
    with Image.open(os.path.join(HERDR, scene["wall"])) as im:
        return ImageOps.fit(im.convert("RGB"), size, Image.LANCZOS, centering=focus).convert("RGBA")


def hand(px):
    im = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((10, 6), "✋", font=ImageFont.truetype("Apple Color Emoji.ttc", 160), embedded_color=True)
    return im.crop(im.getbbox()).resize((px, px), Image.LANCZOS)


def rounded(size, r):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=255)
    return m


def shadow(base, box, r, blur, alpha, drop):
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle((x0, y0 + drop, x1, y1 + drop), r, fill=(0, 0, 0, alpha))
    base.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur)))


def scrim(base, top, bottom):
    """Darkens the scene from `top` to `bottom` (alpha), so the type reads on it."""
    layer = Image.new("RGBA", base.size, (0, 0, 0, 255))
    layer.putalpha(Image.linear_gradient("L").resize(base.size).point(lambda v: int(top + (bottom - top) * v / 255)))
    base.alpha_composite(layer)


def headline(base, x, y, size):
    f = font(size, "Heavy")
    lines = [(y, "Never miss the agent"), (y + size * 1.08, "that needs you.")]
    under = Image.new("RGBA", base.size, (0, 0, 0, 0))
    for ly, line in lines:
        ImageDraw.Draw(under).text((x, ly + 4), line, font=f, fill=(0, 0, 0, 200))
    base.alpha_composite(under.filter(ImageFilter.GaussianBlur(10)))
    for ly, line in lines:
        ImageDraw.Draw(base).text((x, ly), line, font=f, fill=TEXT)


def signature(base, x, y):
    """The layout's name and its line, under the card."""
    d = ImageDraw.Draw(base)
    d.text((x, y), "scruffy", font=font(76, "Heavy"), fill=TEXT, anchor="ls")
    d.text((x, y + 54), "The nerf Herdr for your agents", font=font(38, "Semibold"), fill=TEXT, anchor="ls")


def strip_count(base, x, y, s):
    """The strip's count, as the kit draws it: the hand and NEEDS YOU on the scene's badge."""
    d = ImageDraw.Draw(base)
    f, text, h, hp = font(44, "Bold"), "1 NEEDS YOU", 84, 52
    left, top, right, bottom = d.textbbox((0, 0), text, font=f)
    w = right - left + hp + 70
    shadow(base, (x, y, x + w, y + h), h // 2, blur=18, alpha=140, drop=8)
    d.rounded_rectangle((x, y, x + w, y + h), h // 2, fill=s["badge"], outline=s["needs"], width=3)
    base.alpha_composite(hand(hp), (x + 24, y + (h - hp) // 2))
    d.text((x + 24 + hp + 14 - left, y + (h - (bottom - top)) / 2 - top), text, font=f, fill=s["needs"])
    d.text((x + w + 22, y + h / 2), "4 working  ·  ✓ 2 done", font=font(34, "Medium"), fill=TEXT, anchor="lm")


def pill(base, x, y, text, f, ink, padx, pady, fill):
    """A filled pill."""
    d = ImageDraw.Draw(base)
    left, top, right, bottom = d.textbbox((0, 0), text, font=f)
    w, h = right - left + 2 * padx, bottom - top + 2 * pady
    d.rounded_rectangle((x, y, x + w, y + h), h // 2, fill=fill)
    d.text((x + padx - left, y + pady - top), text, font=f, fill=ink)


ANSWER_SIZE = 32  # the largest at which the longest answer fits its row


def answer_row(base, box, key, label, size, weight):
    """One answer as the rail lists it: a row the card's width, its number, then its words."""
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle(box, 12, fill=(255, 255, 255, 26), outline=(255, 255, 255, 70), width=2)
    base.alpha_composite(layer)
    d, mid = ImageDraw.Draw(base), (y0 + y1) / 2
    d.text((x0 + 14, mid), key, font=font(size, "Semibold"), fill=MUTED, anchor="lm")
    words = font(size, weight)
    if x0 + 44 + d.textlength(label, font=words) > x1 - 10:
        raise SystemExit(f"preview.py: the answer doesn't fit its row: {label}")
    d.text((x0 + 44, mid), label, font=words, fill=TEXT, anchor="lm")


def needs_card(base, box, s, k):
    """One rail card, expanded, at scale `k`: the hand, the name, the ask and the answers, on the kit's glass."""
    x0, y0, x1, y1 = box
    r = int(26 * k)
    shadow(base, box, r, blur=int(34 * k), alpha=170, drop=14)
    glass = base.crop(box).filter(ImageFilter.GaussianBlur(18))
    glass.alpha_composite(Image.new("RGBA", glass.size, rgba(s["panel"], 222)))
    base.paste(glass, (x0, y0), rounded(glass.size, r))
    d = ImageDraw.Draw(base)
    d.rounded_rectangle(box, r, outline=s["needs"], width=int(6 * k))
    hp = int(64 * k)
    left, beside = x0 + 34 * k, x0 + (34 + hp + 22) * k
    base.alpha_composite(hand(hp), (int(left), int(y0 + 30 * k)))
    d.text((beside, y0 + 28 * k), "radar overlay", font=font(56 * k, "Semibold"), fill=TEXT)
    pill(base, x1 - int(205 * k), y0 + int(38 * k), "Opus 5.5", font(26 * k, "Semibold"), s["opus"]["ink"],
         int(16 * k), int(8 * k), fill=s["opus"]["fill"])
    d.text((beside, y0 + 96 * k), "NEEDS YOU · waiting 2m", font=font(30 * k, "Bold"), fill=s["needs"])
    d.text((left, y0 + 156 * k), "PERMISSION · Bash", font=font(26 * k, "Semibold"), fill=MUTED)
    d.text((left, y0 + 190 * k), QUESTION, font=font(48 * k, "Semibold"), fill=TEXT)
    y, h = y0 + 268 * k, 58 * k
    for i, (key, label) in enumerate(ANSWERS):
        answer_row(base, (int(left), int(y), int(x1 - 30 * k), int(y + h)), key, label, ANSWER_SIZE, "Bold" if i == 0 else "Semibold")
        y += h + 9 * k


def framed(base, x, y, size, s):
    """A scene's own picture, edged in its needs-you colour, with its name."""
    w, h = size
    shadow(base, (x, y, x + w, y + h), 18, blur=16, alpha=150, drop=8)
    base.paste(wall(s, size), (x, y), rounded(size, 18))
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((x, y, x + w - 1, y + h - 1), 18, outline=s["needs"], width=3)
    f, x, y, th, dot = font(25, "Semibold"), x + 12, y + h - 60, 43, 12
    left, top, right, bottom = d.textbbox((0, 0), s["label"], font=f)
    d.rounded_rectangle((x, y, x + right - left + dot + 43, y + th), th // 2, fill=(10, 12, 18, 170))
    d.ellipse((x + 16, y + th / 2 - dot / 2, x + 16 + dot, y + th / 2 + dot / 2), fill=s["needs"])
    d.text((x + 16 + dot + 10 - left, y + (th - (bottom - top)) / 2 - top), s["label"], font=f, fill=TEXT)


def draw(drawn):
    scenes = drawn["scenes"]
    s = scenes[FULL]
    base = wall(s, (W, H), (0.5, 0.45))
    scrim(base, 30, 120)
    headline(base, 90, 46, 84)
    strip_count(base, 90, 252, s)
    needs_card(base, (90, 362, 900, 794), s, 0.9)
    signature(base, 90, 890)
    w, h, gap = 300, 172, 20
    x, y = W - 70 - 2 * w - gap, H - 56 - 2 * h - gap
    for i, key in enumerate(FRAMED):
        framed(base, x + i % 2 * (w + gap), y + i // 2 * (h + gap), (w, h), scenes[key])
    ImageDraw.Draw(base).text((W - 70, y - 212), drawn["count"], font=font(34, "Semibold"), fill=TEXT, anchor="rs")
    return base


def png(img):
    """The picture's bytes, in as many colours as fit the limit."""
    for colours in (256, 192, 128, 96):
        buf = io.BytesIO()
        q = img.convert("RGB").quantize(colours, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        q.save(buf, "PNG", optimize=True)
        if buf.tell() <= LIMIT:
            return buf.getvalue()
    raise SystemExit(f"preview.png is {buf.tell()} bytes, over {LIMIT}")


def main(argv):
    if argv == ["--facts"]:
        print(json.dumps(facts()))
        return
    if len(argv) > 1 or any(a.startswith("-") for a in argv):
        raise SystemExit("usage: preview.py [OUT.png | --facts]")
    global Image, ImageColor, ImageDraw, ImageFilter, ImageFont, ImageOps
    from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont, ImageOps
    drawn = facts()
    try:
        data = png(draw(drawn))
    except OSError as e:
        raise SystemExit(f"preview.py: can't draw ({e}); it needs macOS's system fonts")
    with open(argv[0] if argv else PICTURE, "wb") as f:
        f.write(data)
    if not argv:
        with open(RECORD, "w") as f:
            json.dump({"picture": hashlib.sha256(data).hexdigest(), "drawn": drawn}, f, indent=2)
            f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1:])
