"""Render an original sinkhole-city wallpaper: at night, from a ledge part-way
down inside a round sinkhole whose wall wraps from one edge of the picture to
the other. The city is carved into the rock in curved tiers of lit galleries,
with halls hanging down between them like stalactites and landing platforms
reaching out on brackets of rock. Moonlight comes over the left rim and falls
on the right wall; mist lies in the bottom.

The wall is drawn flat, unrolled (angle across, height down), then wrapped on
to the inside of a cylinder; ledges and platforms are projected over it in the
same perspective.

With --day the viewpoint changes: up on the plateau at noon, looking over
wind-carved sandstone to more sinkhole mouths cut into the plain, rock
pinnacles and a pale sky.

Usage: python3 scripts/utapau.py [--day] OUT.jpg [WIDTH HEIGHT]
Needs Pillow.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

DAY = "--day" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--day"]
W, H = (int(ARGS[1]), int(ARGS[2])) if len(ARGS) > 2 else (3024, 1964)
OUT = ARGS[0]
S = W / 3024


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def ramp(stops, t):
    t = max(0.0, min(1.0, t)) * (len(stops) - 1)
    i = min(int(t), len(stops) - 2)
    return lerp(rgb(stops[i]), rgb(stops[i + 1]), t - i)


def solid(c):
    return Image.new("RGB", (W, H), c)


def mask_poly(pts, blur=0):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m


def rough_line(rng, x0, x1, base, amps, step=8):
    """A ragged edge from x0 to x1: base plus a few sine octaves and jitter."""
    ph = [rng.uniform(0, 6) for _ in amps]
    pts = []
    x = x0
    while x <= x1 + step:
        y = base + sum(a * math.sin(x / (W * f) + p) for (a, f), p in zip(amps, ph)) + rng.uniform(-1, 1) * S
        pts.append((x, y))
        x += step * S
    return pts


def grain(img, k):
    noise = Image.effect_noise((W, H), 40).convert("RGB")
    return Image.blend(img, ImageChops.overlay(img, noise), k / 30)


def noise(rng, size, cells):
    """Smooth value noise: seeded random grids (across, down, weight) scaled up and averaged."""
    acc, tot = None, 0
    for nx, ny, k in cells:
        g = Image.frombytes("L", (nx, ny), rng.randbytes(nx * ny)).resize(size, Image.BICUBIC)
        tot += k
        acc = g if acc is None else Image.blend(acc, g, k / tot)
    return ImageOps.autocontrast(acc, 1)


# ---- Day: the plateau at noon, sinkhole mouths in the plain. Runs and
# exits before the night code below.
def day():
    rng = random.Random(7)
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    HZ = H * 0.36
    for y in range(int(HZ) + 2):
        d.line([(0, y), (W, y)], fill=ramp(["#8fb0c8", "#bcccd2", "#e2dccb"], (y / HZ) ** 1.3))
    # Far mesas on the horizon, hazed toward the sky.
    for col, base, amp in [("#c9bfa8", HZ, 26), ("#bba98a", HZ + 8 * S, 16)]:
        pts = rough_line(rng, 0, W, base - amp * S * 2, [(amp * S, 0.05), (amp * 0.5 * S, 0.013)])
        for _ in range(3):  # flat-topped mesas: lift a few spans
            c0 = rng.uniform(0.05, 0.85) * W
            c1 = c0 + rng.uniform(0.06, 0.16) * W
            pts = [(x, y - 40 * S if c0 < x < c1 else y) for x, y in pts]
        img.paste(rgb(col), mask=mask_poly(pts + [(W, base + 4 * S), (0, base + 4 * S)], 1.5 * S))
    d = ImageDraw.Draw(img)
    # The plain: warm sandstone with long wind-scoured streaks.
    for y in range(int(HZ), H):
        d.line([(0, y), (W, y)], fill=ramp(["#b8a27c", "#c6b08a", "#bea67e"], (y - HZ) / (H - HZ)))
    streak = Image.new("L", (W, H), 0)
    sd = ImageDraw.Draw(streak)
    for _ in range(int(500 * S) + 200):
        y = HZ + (rng.random() ** 1.6) * (H - HZ)
        t = (y - HZ) / (H - HZ)
        x = rng.uniform(-0.1, 1.0) * W
        sd.line([(x, y), (x + rng.uniform(0.05, 0.3) * W * (0.3 + t), y + rng.uniform(-2, 2) * S)], fill=rng.randint(30, 90), width=max(1, int((1 + 5 * t) * S)))
    img = Image.composite(solid(rgb("#a8906a")), img, streak.filter(ImageFilter.GaussianBlur(2.5 * S)))

    def mouth(img, cx, cy, rx, ry):
        """A sinkhole mouth at a low angle: a pale lip, the far wall lit and
        banded down into the dark, the near rim overhanging in shadow, and a
        few landing platforms catching the sun."""
        lip = Image.new("L", (W, H), 0)
        ImageDraw.Draw(lip).ellipse([cx - rx * 1.12, cy - ry * 1.25, cx + rx * 1.12, cy + ry * 1.15], fill=255)
        img = Image.composite(solid(rgb("#e6d6b4")), img, lip.filter(ImageFilter.GaussianBlur(ry * 0.12)).point(lambda v: int(v * 0.8)))
        hole = Image.new("L", (W, H), 0)
        ImageDraw.Draw(hole).ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
        wall = Image.new("RGB", (W, H))
        wd = ImageDraw.Draw(wall)
        for i in range(int(ry * 2)):
            t = i / (ry * 2)
            band = 0.5 + 0.5 * math.sin(i / max(1.0, ry * 0.09))
            wd.line([(cx - rx, cy - ry + i), (cx + rx, cy - ry + i)], fill=lerp(lerp(rgb("#c49a68"), rgb("#9a7650"), band * 0.4), rgb("#2c2016"), t ** 0.9))
        img = Image.composite(wall, img, hole.filter(ImageFilter.GaussianBlur(1.2 * S)))
        near = Image.new("L", (W, H), 0)
        ImageDraw.Draw(near).ellipse([cx - rx * 1.02, cy - ry * 0.15, cx + rx * 1.02, cy + ry * 1.5], fill=255)
        near = ImageChops.multiply(near, hole)
        img = Image.composite(solid(rgb("#1c140e")), img, near.filter(ImageFilter.GaussianBlur(ry * 0.08)).point(lambda v: int(v * 0.85)))
        dd = ImageDraw.Draw(img)
        for _ in range(int(3 + rx / (120 * S))):
            px = cx + rng.uniform(-0.65, 0.65) * rx
            py = cy - ry * rng.uniform(0.25, 0.85)
            pw = rx * rng.uniform(0.05, 0.11)
            dd.polygon([(px - pw * 0.5, py), (px + pw * 0.5, py), (px + pw * 0.15, py + pw * 0.35), (px - pw * 0.15, py + pw * 0.35)], fill=rgb("#6e5a44"))
            dd.ellipse([px - pw, py - pw * 0.16, px + pw, py + pw * 0.16], fill=rgb("#d8ccb2"))
            dd.ellipse([px - pw * 0.8, py - pw * 0.16, px + pw * 0.6, py + pw * 0.06], fill=rgb("#f0e8d6"))
        return img

    # Mouths far to near; each nearer one draws over the plain in front.
    for cx, cy, rx in [(0.80, 0.42, 0.06), (0.22, 0.45, 0.09), (0.56, 0.55, 0.16), (0.12, 0.8, 0.22)]:
        img = mouth(img, W * cx, H * cy, W * rx, W * rx * (0.17 + 0.2 * (cy - 0.36)))
    # Rock pinnacles: wind-cut columns, lit on the left, a shadow to the right.
    for px, base, ph, pw in [(0.40, 0.47, 0.17, 0.018), (0.43, 0.46, 0.11, 0.012), (0.93, 0.66, 0.32, 0.03), (0.86, 0.6, 0.18, 0.016)]:
        x, b, h, w = W * px, H * base, H * ph, W * pw
        sh = Image.new("L", (W, H), 0)
        ImageDraw.Draw(sh).ellipse([x - w * 0.6, b - h * 0.02, x + w * 4, b + h * 0.06], fill=110)
        img = Image.composite(solid(rgb("#7a6244")), img, sh.filter(ImageFilter.GaussianBlur(6 * S)))
        pts = [(x - w, b), (x - w * 0.7, b - h * 0.55), (x - w * 1.05, b - h * 0.8), (x - w * 0.55, b - h), (x + w * 0.6, b - h * 0.97), (x + w * 0.9, b - h * 0.7), (x + w * 0.65, b - h * 0.4), (x + w, b)]
        img.paste(rgb("#9a7c58"), mask=mask_poly(pts, 1 * S))
        lit = [(x - w, b), (x - w * 0.7, b - h * 0.55), (x - w * 1.05, b - h * 0.8), (x - w * 0.55, b - h), (x - w * 0.05, b - h * 0.98), (x - w * 0.15, b)]
        img.paste(rgb("#dcc49a"), mask=mask_poly(lit, 1 * S))
    vig = Image.new("L", (W, H), 255)
    ImageDraw.Draw(vig).ellipse([-W * 0.12, -H * 0.2, W * 1.12, H * 1.15], fill=0)
    img = Image.composite(solid((60, 46, 30)), img, vig.filter(ImageFilter.GaussianBlur(260 * S)).point(lambda v: int(v * 0.3)))
    grain(img, 3).save(OUT, quality=90)
    print(OUT)


if DAY:
    day()
    sys.exit(0)

# ---- Night: inside the ring.
rng = random.Random(33)
# The sinkhole is a cylinder of radius 1. The viewer stands inside it, C back
# from its axis, at height 0. A wall point is (th, h): its angle off straight
# ahead and its height. Everything below is placed in those terms.
C, F, HZ = 0.75, 0.427 * W, 0.45 * H
T = 0.46 * W                      # texture pixels per unit of wall
TH, TOP, BOT = 1.56, 0.95, -1.95  # the wall drawn: angles -TH..TH, heights
TW_, TH_ = int(2 * TH * T), int((TOP - BOT) * T)

def tx(th): return (th + TH) * T
def ty(h): return (TOP - h) * T
def project(th, h, r=1.0):
    z = C + r * math.cos(th)
    return W / 2 + F * r * math.sin(th) / z, HZ - F * h / z
def scale(th, r=1.0): return F / (C + r * math.cos(th))

# ---- The wall, unrolled.
size = (TW_, TH_)
def bedded():
    """Beds of rock: uneven layers, each with a broken lower lip, a lit upper edge and a shadow under it."""
    im = Image.new("L", size, 128); b = ImageDraw.Draw(im)
    y = -20 * S
    while y < TH_:
        step = rng.choice([7, 11, 16, 24, 40, 60]) * rng.uniform(0.7, 1.3) * S
        v = rng.randint(96, 158); ph = [rng.uniform(0, 6) for _ in range(3)]; pts = []; off = 0; x = 0
        while x <= TW_ + 12 * S:
            if rng.random() < 0.10: off = rng.uniform(-0.35, 0.35) * step
            pts.append((x, y + off + 9 * S * math.sin(x / (430 * S) + ph[0]) + 4 * S * math.sin(x / (120 * S) + ph[1]) + rng.uniform(-1.2, 1.2) * S))
            x += rng.uniform(6, 22) * S
        b.polygon(pts + [(TW_, TH_), (0, TH_)], fill=v)
        b.line([(a, c - 2 * S) for a, c in pts], fill=max(0, v - 62), width=max(1, int(rng.uniform(2, 5) * S)))
        b.line([(a, c + 2 * S) for a, c in pts], fill=min(255, v + 34), width=max(1, int(2.2 * S)))
        y += step
    for _ in range(170):  # cracks down through the beds
        x, y0 = rng.uniform(0, TW_), rng.uniform(0, TH_); L = rng.uniform(40, 260) * S; p = []
        for i in range(12):
            p.append((x, y0 + L * i / 11)); x += rng.uniform(-7, 7) * S
        b.line(p, fill=rng.randint(40, 85), width=max(1, int(rng.uniform(1.5, 4) * S)))
    return im.filter(ImageFilter.GaussianBlur(0.9 * S))
height = noise(rng, size, [(22, 4, 6), (48, 12, 3), (26, 26, 2)])
k = int(26 * S)
bulk = ImageChops.subtract(height, ImageChops.offset(height, -k, -k // 2), 0.5, 128).filter(ImageFilter.GaussianBlur(5 * S))
grit = noise(rng, size, [(900, 700, 1), (420, 260, 1)])
tone = Image.blend(Image.blend(bedded(), bulk, 0.48), grit, 0.13)
tone = tone.point(lambda v: max(0, min(255, int((v - 128) * 1.25 + 124))))
dark = ImageOps.colorize(tone, "#05070c", "#3b465e", "#161c2a")
moonlit = ImageOps.colorize(tone, "#1a2334", "#d4deec", "#6d7c96")
warm = ImageOps.colorize(tone, "#1c0e06", "#e7a45a", "#844f22")

def rim(th):
    return 0.70 + 0.035 * math.sin(th * 3.1 + 1) + 0.016 * math.sin(th * 11 + 2) + 0.008 * math.sin(th * 37)
rim_pts = []
jit = random.Random(5); step = 0
for i in range(900):
    th = -TH + 2 * TH * i / 899
    if jit.random() < 0.05: step = jit.uniform(-0.03, 0.012)
    rim_pts.append((th, rim(th) + step + jit.uniform(-0.0025, 0.0025)))
alpha = Image.new("L", size, 0)
ImageDraw.Draw(alpha).polygon([(tx(a), ty(b)) for a, b in rim_pts] + [(TW_, TH_), (0, TH_)], fill=255)

# Moonlight comes over the left rim, so it reaches down the right wall: the
# rim's shadow on a cylinder falls as the chord across it.
MOON, RISE = -1.78, math.tan(math.radians(31))
lit = Image.new("L", size, 0)
edge_pts = []
for i in range(400):
    th = -TH + 2 * TH * i / 399
    reach = 2 * math.cos(th - MOON - math.pi) * RISE
    edge_pts.append((tx(th), ty(rim(th) - max(0, reach) + 0.02 * math.sin(th * 23) * (reach > 0) + 0.012 * math.sin(th * 51))))
ImageDraw.Draw(lit).polygon(edge_pts + [(TW_, 0), (0, 0)], fill=255)
lit = lit.filter(ImageFilter.GaussianBlur(6 * S))
face = Image.new("L", (64, 1))
for i in range(64):
    th = -TH + 2 * TH * i / 63
    face.putpixel((i, 0), int(255 * max(0.0, min(1.0, 0.15 + 0.95 * math.cos(th - MOON - math.pi)))))
lit = ImageChops.multiply(lit, face.resize(size, Image.BICUBIC))

# ---- The city, carved in: galleries on tiers, with rock left between runs.
recess = Image.new("L", size, 0); rd = ImageDraw.Draw(recess)     # cut into the rock
shade = Image.new("L", size, 0); sd = ImageDraw.Draw(shade)       # shadow cast on it
paint = Image.new("RGB", size, (0, 0, 0)); pd = ImageDraw.Draw(paint)
pmask = Image.new("L", size, 0); pm = ImageDraw.Draw(pmask)       # lit windows
glow = Image.new("L", size, 0); gd = ImageDraw.Draw(glow)
shelves = []
AMBER = ["#7a3d12", "#c8741f", "#ffb347", "#ffd38a", "#ffe9c0"]

def opening(x0, y0, x1, y1, arch, v):
    """A lit doorway or window: the light pools low, and the jamb on one side is in shade."""
    w, hh = x1 - x0, y1 - y0
    r = min(w / 2, hh / 2) if arch else 0
    if arch: pm.pieslice([x0, y0, x1, y0 + 2 * r], 180, 360, fill=255)
    pm.rectangle([x0, y0 + r, x1, y1], fill=255)
    n = max(1, min(48, int(hh / max(1, 1.6 * S))))
    for i in range(n):
        pd.rectangle([x0 - 1, y0 + hh * i / n, x1 + 1, y0 + hh * (i + 1) / n + 1], fill=ramp(AMBER, v * (0.30 + 0.85 * (i + 0.5) / n)))
    if w > 9 * S:
        pd.rectangle([x0 - 1, y0, x0 + w * 0.13, y1], fill=ramp(AMBER, v * 0.18))
        if rng.random() < 0.16:  # someone standing in the light
            c = x0 + w * rng.uniform(0.35, 0.75); q = min(w * 0.055, hh * 0.05); t = hh * rng.uniform(0.30, 0.38); ink = ramp(AMBER, v * 0.10)
            pd.polygon([(c - q * 0.7, y1 - t * 0.8), (c + q * 0.7, y1 - t * 0.8), (c + q * 1.3, y1), (c - q * 1.3, y1)], fill=ink)
            pd.ellipse([c - q * 0.75, y1 - t, c + q * 0.75, y1 - t * 0.74], fill=ink)
    gd.rectangle([x0 - 2 * S, y0 + hh * 0.3, x1 + 2 * S, y1 + 6 * S], fill=int(50 + 190 * v))

def density(th, h):
    a = 0.5 + 0.28 * math.sin(th * 4.3 + h * 5 + 0.6) + 0.22 * math.sin(th * 9.1 - h * 8 + 2)
    return a - 0.5 * max(0, h - 0.30) / 0.3

def gallery(th0, th1, floor, gh, style):
    """A cave cut back into the rock: a level floor, a rough roof that comes down at both ends."""
    x0, x1, y1 = tx(th0), tx(th1), ty(floor); L = x1 - x0; gp = gh * T
    roof = []; n = max(8, int(L / (16 * S))); bump = 0
    for i in range(n + 1):
        t = i / n; bump = bump * 0.7 + rng.uniform(-0.05, 0.05)
        roof.append((x0 + L * t, y1 - gp * (math.sin(math.pi * min(1, max(0, t))) ** 0.30 * 0.93 + bump)))
    rd.polygon([(x0, y1)] + roof + [(x1, y1)], fill=245)
    sd.polygon([(x0, y1), (x1, y1), (x1 - 0.1 * gp, y1 + gp * 0.6), (x0 + 0.25 * gp, y1 + gp * 0.7)], fill=200)
    x = x0 + gp * 0.45; end = x1 - gp * 0.4
    mood = rng.choice([0.28, 0.42, 0.55, 0.7, 0.9]); left = rng.randint(3, 9)
    while x < end:
        left -= 1
        if left < 0:  # a pier of rock, then another hall with its own light
            left = rng.randint(2, 9); mood = rng.choice([0.2, 0.42, 0.55, 0.75, 0.95]); style = rng.choice(["arcade", "slits", "slits", "ribbon"])
            p = gp * rng.uniform(0.25, 0.9); a = x + gp * 0.1; L2, R2 = [], []
            for i in range(9):
                f = 0.24 * abs(i / 8 - 0.42) ** 1.6 * gp
                L2.append((a - f + rng.uniform(-2.5, 2.5) * S, y1 - gp * 1.08 * i / 8)); R2.append((a + p + f + rng.uniform(-2.5, 2.5) * S, y1 - gp * 1.08 * i / 8))
            rd.polygon(L2 + R2[::-1], fill=0); x += p + gp * 0.35
        if style == "arcade":
            w = gp * rng.uniform(0.24, 0.40); gap = w * rng.uniform(0.35, 0.6); top = rng.uniform(0.30, 0.38); low = 0
        elif style == "slits":
            w = gp * rng.uniform(0.07, 0.12); gap = w * rng.uniform(0.9, 1.6); top = rng.uniform(0.30, 0.38); low = 0.16
            if rng.random() < 0.16: gap += gp * 0.5
        else:
            w = gp * rng.uniform(0.35, 0.9); gap = gp * 0.06; top = 0.48; low = 0.2
        if x + w > end: break
        if rng.random() < 0.80:
            v = max(0.10, min(1, mood * rng.uniform(0.5, 1.25)))
            opening(x, y1 - gp * (1 - top), x + w, y1 - gp * low, style != "ribbon", v)
        x += w + gap
    shelves.append((th0 - 0.015, th1 + 0.015, floor, rng.uniform(0.018, 0.055)))

floor = 0.50
while floor > -1.85:
    th = -TH + rng.uniform(0, 0.1); gh = rng.uniform(0.070, 0.112)
    while th < TH:
        run = rng.uniform(0.16, 0.62)
        if density(th + run / 2, floor) > 0.33 or rng.random() < 0.08:
            gallery(th, min(TH, th + run), floor + rng.uniform(-0.006, 0.006), gh * rng.uniform(0.86, 1.08), rng.choice(["arcade", "arcade", "slits", "slits", "ribbon"]))
            th += run + rng.uniform(0.025, 0.06)
        else:
            th += rng.uniform(0.06, 0.2)
    floor -= gh * 0.5 + rng.uniform(0.095, 0.14)

# Hanging halls: rock left standing as the tiers were cut, flared where it
# leaves a ledge and tapering to a point several tiers down.
towers = Image.new("RGB", size, (0, 0, 0)); tmask = Image.new("L", size, 0)
halls = []
def tower(th, h0, h1, hw):
    cx = tx(th); y0, y1 = ty(h0), ty(h1)
    n = 60; prof = []
    ph = rng.uniform(0, 6)
    for i in range(n + 1):
        t = i / n
        w = hw * (0.80 + 0.75 * (1 - min(1, t / 0.13)) ** 2 + 0.16 * math.sin(min(1, t / 0.7) * math.pi)) * max(0.02, 1 - t ** 2.6) ** 0.9 * (1 + 0.045 * math.sin(t * 17 + ph))
        prof.append((y0 + (y1 - y0) * t, w * T))
    halls.append((th, h0, h1, [w / T for _, w in prof]))
    poly = [(cx - w, y) for y, w in prof] + [(cx + w, y) for y, w in reversed(prof)]
    sd.polygon([(x - 0.35 * hw * T, y + 0.25 * hw * T) for x, y in poly], fill=215)
    ImageDraw.Draw(tmask).polygon(poly, fill=255)
    ImageDraw.Draw(recess).polygon(poly, fill=0)
    ImageDraw.Draw(pmask).polygon(poly, fill=0)
    td = ImageDraw.Draw(towers)
    for (ya, wa), (yb, wb) in zip(prof, prof[1:]):
        for j in range(56):
            u = -1 + 2 * j / 56; l = max(0, math.cos((u + 0.38) * 1.25)) ** 1.3 * 0.95 + 0.04
            rib = 0.80 if j % 7 == 0 else 1.06 if j % 7 == 1 else 1
            v = int(225 * l * rib * (0.8 + 0.2 * (ya - y0) / (y1 - y0)))
            td.polygon([(cx + wa * u, ya), (cx + wa * (u + 0.037), ya), (cx + wb * (u + 0.037), yb + 1), (cx + wb * u, yb + 1)], fill=(v, v, v))
    shelves.append((th - hw * 1.75, th + hw * 1.75, h0, 0.045))
    y = y0 + (y1 - y0) * 0.13
    while y < y0 + (y1 - y0) * 0.86:
        t = (y - y0) / (y1 - y0); w = prof[int(t * n)][1]
        wh = 0.020 * T * rng.uniform(0.8, 1.3)
        td.line([(cx - w, y + wh * 1.5), (cx + w, y + wh * 1.5)], fill=(50, 50, 50), width=max(1, int(3 * S)))
        c = max(2, int(w / (11 * S))); mood = rng.choice([0, 0.3, 0.5, 0.75, 1])
        if not mood: y += wh * 3; continue
        for j in range(c):
            u = -0.8 + 1.6 * (j + 0.5) / c
            if rng.random() < 0.66:
                ww = 3.1 * S * math.sqrt(max(0.1, 1 - u * u))
                opening(cx + w * u - ww, y, cx + w * u + ww, y + wh, True, mood * rng.uniform(0.6, 1.1))
        y += wh * rng.uniform(2.0, 3.4)
for th, h0, h1, hw in [(-1.23, 0.30, -0.62, 0.085), (-1.04, -0.06, -0.62, 0.045), (-0.74, 0.12, -0.50, 0.060), (-0.36, -0.03, -0.42, 0.036),
                       (0.14, -0.22, -0.66, 0.040), (0.52, 0.18, -0.46, 0.055), (0.93, 0.02, -0.72, 0.070), (1.10, 0.36, -0.16, 0.050), (1.33, 0.06, -0.85, 0.085)]:
    tower(th, h0, h1, hw)

PLATFORMS = [(0.20, -0.44, 0.065, 0.03), (-0.42, -0.56, 0.08, 0.03), (0.66, -0.60, 0.11, 0.05), (-0.86, -0.30, 0.13, 0.05), (1.05, -0.20, 0.13, 0.05)]
for th, h, rad, out in PLATFORMS:  # each one's shadow, thrown down and to the right
    sd.ellipse([tx(th - rad * 0.9 + 0.05), ty(h - 0.05), tx(th + rad * 1.25 + 0.05), ty(h - 0.05 - rad * 1.5)], fill=235)

# ---- Light the unrolled wall.
def spread(m, r): return m.filter(ImageFilter.GaussianBlur(r * S))
wall = Image.composite(moonlit, dark, lit)
tg = ImageOps.grayscale(towers)
tl = ImageChops.multiply(ImageChops.add(tg, Image.new("L", size, 18)), tone.point(lambda v: 150 + int(v * 0.32)))
tow = Image.composite(ImageOps.colorize(tl, "#0e1420", "#dbe4f0", "#5c6b85"), ImageOps.colorize(tl, "#030509", "#56617a", "#1b2231"), lit)
sh = ImageChops.subtract(spread(shade, 12), tmask)
wall = Image.composite(Image.new("RGB", size, (6, 8, 13)), wall, sh.point(lambda v: int(v * 0.72)))
wall.paste(tow, mask=tmask.filter(ImageFilter.GaussianBlur(0.8 * S)))
near_glow = spread(glow, 16); wide = spread(glow, 70)
wall = Image.composite(warm, wall, ImageChops.add(near_glow.point(lambda v: int(v * 0.80)), wide.point(lambda v: int(v * 0.62))))
inner = ImageChops.multiply(recess.filter(ImageFilter.GaussianBlur(1.5 * S)), ImageChops.invert(tmask))
rec = Image.composite(Image.new("RGB", size, rgb("#6b3d18")), Image.new("RGB", size, rgb("#090b11")), near_glow.point(lambda v: int(v * 0.55)))
wall = Image.composite(rec, wall, inner)
wall = Image.composite(paint, wall, pmask.filter(ImageFilter.GaussianBlur(0.7 * S)))

# ---- Wrap it: within one screen column the wall is linear in height, so each
# strip is one exact quad.
def mesh(im, k):
    out = []; n = 378
    def src(x):
        a = math.atan((x - W / 2) / F); th = a + math.asin(C * math.sin(a))
        z = C + math.cos(th)
        return tx(th) * k, (TOP - HZ * z / F) * T * k, (TOP - (HZ - H) * z / F) * T * k
    for i in range(n):
        x0, x1 = round(W * i / n), round(W * (i + 1) / n)
        (u0, a0, b0), (u1, a1, b1) = src(x0), src(x1)
        out.append(((x0, 0, x1, H), (u0, a0, u0, b0, u1, b1, u1, a1)))
    return im.transform((W, H), Image.MESH, out, Image.BICUBIC)
def wrap(im):
    """Full texture near the edges, a half-size one for the far wall, so small windows don't alias."""
    half = im.resize((TW_ // 2, TH_ // 2), Image.LANCZOS)
    m = Image.new("L", (64, 1))
    for i in range(64): m.putpixel((i, 0), int(255 * max(0, min(1, (abs(i - 31.5) / 31.5 - 0.45) / 0.3))))
    return Image.composite(mesh(im, 1), mesh(half, 0.5), m.resize((W, H), Image.BICUBIC))

img = Image.new("RGB", (W, H)); d = ImageDraw.Draw(img)
for y in range(H): d.line([(0, y), (W, y)], fill=ramp(["#060915", "#101a33", "#2b3a5c"], y / (H * 0.24)))
for _ in range(900):
    x, y = rng.random() * W, rng.random() * H * 0.3; v = rng.random() ** 3; r = (0.6 + 1.5 * v) * S
    d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((70, 80, 110), (235, 240, 255), v))
img = Image.composite(wrap(wall), img, wrap(alpha))

# ---- What stands out from the wall, far to near, in the same perspective.
d = ImageDraw.Draw(img)
def is_lit(th, h):
    return h > rim(th) - 2 * max(0, math.cos(th - MOON - math.pi)) * RISE and math.cos(th - MOON - math.pi) > 0.1
def arc(a, b, h, r, n=None):
    n = n or max(3, int((b - a) * 60))
    return [project(a + (b - a) * i / n, h, r) for i in range(n + 1)]
def shelf(a, b, h, dp, cl=False, cr=False):
    li = is_lit((a + b) / 2, h)
    top = rgb("#9aa8c0") if li else rgb("#3a4256"); front = rgb("#5c6a84") if li else rgb("#1b2130"); under = rgb("#07090e")
    n = max(6, int((b - a) * 90)); r = random.Random(int(a * 1e4) ^ int(h * 1e4))
    A = [a + (b - a) * i / n for i in range(n + 1)]
    def taper(t):  # thin out at a free end, stay full where a hall covers it
        lo = 1 if cl else min(1, t / 0.12); hi = 1 if cr else min(1, (1 - t) / 0.12)
        return max(0.0, min(lo, hi)) ** 0.6
    D = [1 - dp * taper(i / n) * r.uniform(0.88, 1.06) for i in range(n + 1)]
    K = [0.014 + r.uniform(-0.003, 0.004) for _ in A]
    back = [project(t, h, 1) for t in A]; frnt = [project(t, h, q) for t, q in zip(A, D)]
    low = [project(t, h - c * (1 if 0 < i < n else 0), q) for i, (t, q, c) in enumerate(zip(A, D, K))]
    if h < 0: d.polygon(back + frnt[::-1], fill=top)
    else: d.polygon(back + low[::-1], fill=under)
    d.polygon(frnt + low[::-1], fill=front)
    d.line(frnt, fill=lerp(top, (255, 196, 120), 0.35), width=max(1, int(1.6 * S)))
def cut(a, b, h):
    """A ledge runs behind the hanging halls: the spans of it left in view."""
    spans = [(a, b)]
    for th, h0, h1, ws in halls:
        if h1 < h < h0 - 0.012:
            w = ws[int((h0 - h) / (h0 - h1) * 60)]; nxt = []
            for p, q in spans:
                if q <= th - w or p >= th + w: nxt.append((p, q)); continue
                if p < th - w: nxt.append((p, th - w))
                if q > th + w: nxt.append((th + w, q))
            spans = nxt
    return spans
for a, b, h, dp in sorted(shelves, key=lambda s: min(abs(s[0]), abs(s[1]))):
    for p, q in cut(max(a, -1.52), min(b, 1.52), h):
        if q - p > 0.035: shelf(p, q, h, dp, p > a + 1e-6, q < b - 1e-6)

def disc(th, r0, h, rad, n=72):
    """Points of a level disc of radius rad centred r0 out from the axis."""
    cx, cz = r0 * math.sin(th), C + r0 * math.cos(th)
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, z = cx + rad * math.cos(t), cz + rad * math.sin(t)
        out.append((W / 2 + F * x / z, HZ - F * h / z))
    return out
def hull(points):
    p = sorted(set(points))
    def half(q):
        o = []
        for a in q:
            while len(o) > 1 and (o[-1][0]-o[-2][0])*(a[1]-o[-2][1]) - (o[-1][1]-o[-2][1])*(a[0]-o[-2][0]) <= 0: o.pop()
            o.append(a)
        return o
    return half(p)[:-1] + half(p[::-1])[:-1]
glows = Image.new("L", (W, H), 0); ggd = ImageDraw.Draw(glows)
def platform(th, h, rad, out):
    """A landing platform reaching out from the wall on a bracket of rock."""
    r0 = 1 - rad - out; li = is_lit(th, h); s = scale(th, r0)
    top = rgb("#a9b6ca") if li else rgb("#8d8078"); side = rgb("#5b6880") if li else rgb("#4a4048"); dk = rgb("#07090e")
    # A bracket of rock left standing under it, narrowing down into the wall.
    for u0, u1, c in ((-0.46, 0.0, 0.75), (0.0, 0.46, 0.25)):
        pts = [project(th + u0 * rad, h - rad * 0.2, r0), project(th + u1 * rad, h - rad * 0.2, r0)]
        for i in range(9):
            t = i / 8; pts.insert(len(pts), project(th + u1 * rad * (1 - t) ** 1.5, h - rad * (0.2 + 1.5 * t), r0 + (1 - r0) * t ** 0.55))
        for i in range(8, -1, -1):
            t = i / 8; pts.append(project(th + u0 * rad * (1 - t) ** 1.5, h - rad * (0.2 + 1.5 * t), r0 + (1 - r0) * t ** 0.55))
        d.polygon(pts, fill=lerp(dk, side, c))
    d.polygon(hull(disc(th, r0, h - 0.016, rad) + disc(th, r0, h - 0.016 - rad * 0.28, rad * 0.5)), fill=dk)
    # The walkway back to the wall.
    w = rad * 0.2
    d.polygon([project(th - w, h, 1), project(th + w, h, 1), project(th + w, h, r0 + rad * 0.8), project(th - w, h, r0 + rad * 0.8)], fill=lerp(top, side, 0.4))
    d.polygon(hull(disc(th, r0, h, rad) + disc(th, r0, h - 0.018, rad)), fill=side)
    if h < 0:
        d.polygon(disc(th, r0, h, rad), fill=top)
        d.polygon(disc(th, r0, h, rad * 0.86), fill=lerp(top, side, 0.16))
        d.polygon(disc(th, r0, h, rad * 0.5), fill=lerp(top, side, 0.42))
        d.polygon(disc(th, r0, h, rad * 0.44), fill=lerp(top, side, 0.22))
        # A watch hut on the walkway side, its window lit.
        q = rad * 0.17; a = project(th - q, h, r0 + rad * 0.62); b = project(th + q, h, r0 + rad * 0.62); t = s * rad * 0.34
        d.rectangle([a[0], a[1] - t, b[0], b[1]], fill=lerp(side, dk, 0.35)); d.rectangle([a[0] - t * 0.12, a[1] - t * 1.12, b[0] + t * 0.12, a[1] - t * 0.92], fill=top)
        d.rectangle([a[0] + t * 0.2, a[1] - t * 0.7, b[0] - t * 0.2, a[1] - t * 0.3], fill=rgb("#ffc670")); ggd.ellipse([a[0] - t, a[1] - t * 1.3, b[0] + t, a[1] + t * 0.8], fill=130)
    for i, (x, y) in enumerate(disc(th, r0, h - 0.004, rad * 0.97, 14)):
        q = s * 0.0042
        d.ellipse([x - q, y - q * 0.8, x + q, y + q * 0.8], fill=rgb("#ffdca0")); ggd.ellipse([x - q * 3, y - q * 3, x + q * 3, y + q * 3], fill=150)

bloom = wrap(wide)
img = Image.composite(Image.new("RGB", (W, H), rgb("#e8923a")), img, bloom.point(lambda v: int(v * 0.20)))

# Distance: the far wall sinks into blue air, and mist lies in the bottom.
hz = Image.new("L", (96, 1))
for i in range(96):
    a = math.atan((i / 95 - 0.5) * W / F); th = a + math.asin(C * math.sin(a)); z = C + math.cos(th)
    hz.putpixel((i, 0), int(255 * 0.44 * max(0, min(1, (z - 1.0) / 0.75)) ** 1.1))
hz = ImageChops.multiply(hz.resize((W, H), Image.BICUBIC), spread(wrap(alpha), 2))
img = Image.composite(Image.new("RGB", (W, H), rgb("#1d2840")), img, hz)
mist = Image.new("L", (1, 128))
for i in range(128): mist.putpixel((0, i), int(255 * max(0, (i / 127 - 0.60) / 0.40) ** 1.5 * 0.85))
puff = noise(rng, (W, H), [(5, 14, 3), (9, 30, 2), (20, 50, 1)]).point(lambda v: 120 + int(v * 0.53))
mist = ImageChops.multiply(mist.resize((W, H), Image.BICUBIC), puff)
img = Image.composite(Image.new("RGB", (W, H), rgb("#4c6280")), img, mist)
d = ImageDraw.Draw(img)
for p in PLATFORMS:
    platform(*p)
img = Image.composite(Image.new("RGB", (W, H), rgb("#ffb347")), img, spread(glows, 9).point(lambda v: int(v * 0.5)))
vig = Image.new("L", (W, H), 255); ImageDraw.Draw(vig).ellipse([-W * 0.14, -H * 0.2, W * 1.14, H * 1.2], fill=0)
img = Image.composite(Image.new("RGB", (W, H)), img, spread(vig, 240).point(lambda v: int(v * 0.45)))
g = Image.frombytes("L", (W, H), rng.randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
img.save(OUT, quality=90)
print(OUT)
