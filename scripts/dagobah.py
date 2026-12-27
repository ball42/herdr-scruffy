#!/usr/bin/env python3
"""Dagobah: the edge of a black pool among giant root-legged trees, by night or by day.

    python3 scripts/dagobah.py [--day] OUT.jpg [W H]

Every tree is tubes in one space (x right, h up from the water, z away), lit
from one side and faded into the air by depth, with mist laid between the ranks.
The water is the same trees drawn upside down, then rippled. Night and day share
the layout. Drawn at double size and scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "dagobah.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.60 * H
EYE = 1.5                         # the viewer's height over the water
TALL = HZ / F > 0.7               # a picture taller than the default, which sees further up into the trees


def rgb(v):
    return tuple(int(v[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(p + (q - p) * t) for p, q in zip(a, b))


def smooth(a, b, v):
    """0 at a to 1 at b, eased; a may be the larger."""
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def ramp(stops, t):
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            return lerp(ca, cb, (t - a) / (b - a))
    return stops[-1][1]


GRID = random.Random(41).randbytes(65536)


def noise(x, y):
    """Smooth value noise, 0 to 1."""
    i, j = math.floor(x), math.floor(y)
    u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = (i & 255) + ((j & 255) << 8), (i & 255) + (((j + 1) & 255) << 8)
    c, d = ((i + 1) & 255) + ((j & 255) << 8), ((i + 1) & 255) + (((j + 1) & 255) << 8)
    top = GRID[a] + (GRID[c] - GRID[a]) * u
    return (top + (GRID[b] + (GRID[d] - GRID[b]) * u - top) * v) / 255


def cloudy(x, y):
    return noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 3) * 0.16


# ---- Light and colour.
if DAY:
    GLOW = (0.30, 0.10)           # where the light comes from, as parts of the picture
    SKY = [(0.0, rgb("#8d9f8b")), (0.35, rgb("#b4c0aa")), (0.60, rgb("#ced4c0")), (1.0, rgb("#ced4c0"))]
    SHINE, REACH = rgb("#f1f0d8"), 0.62
    BARK, BARK_DARK = rgb("#8b8c74"), rgb("#2e3a30")
    MOSS, LEAF, LEAF_DARK = rgb("#7f9656"), rgb("#7d9166"), rgb("#324537")
    WATER, DEEP = 0.30, rgb("#5d6f60")
    THICK = 0.034
else:
    GLOW = (0.300, 0.25)
    SKY = [(0.0, rgb("#08110f")), (0.30, rgb("#10201c")), (0.60, rgb("#264339")), (1.0, rgb("#264339"))]
    SHINE, REACH = rgb("#8fae94"), 0.46
    BARK, BARK_DARK = rgb("#5a7566"), rgb("#050c0a")
    MOSS, LEAF, LEAF_DARK = rgb("#4c6b45"), rgb("#33523f"), rgb("#050d0a")
    WATER, DEEP = 0.46, rgb("#040b0a")
    THICK = 0.030
BARK_SOFT, LEAF_SOFT, DULL = rgb("#5b6757"), rgb("#5f7560"), rgb("#aeb9a3")   # the shade, and the mist, behind the rail by day
AW, AH = 378, max(2, round(378 * H / W))


def aside(sx):
    """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it by day."""
    return smooth(0.62 * W, 0.77 * W, sx) if DAY else 0.0


def air_at(u, v):
    """The lit air behind everything: a gradient, and the glow of the light in it."""
    col = ramp(SKY, v)
    col = lerp(col, DULL, 0.70 * aside(u * W) * smooth(0.10, 0.45, v))
    r = math.hypot(u - GLOW[0], (v - GLOW[1]) * H / W * 1.15)
    g = math.exp(-(r / REACH * 2.1) ** 2) * (0.75 + 0.5 * (cloudy(u * 5 + 3, v * 7) - 0.5))
    return lerp(col, SHINE, (0.80 if DAY else 0.62) * g)


AIR = [[air_at(i / (AW - 1), j / (AH - 1)) for i in range(AW)] for j in range(AH)]


def air(x, y, sign):
    """The air's colour at a place on the picture; a reflection sees the air above."""
    if sign < 0:
        y = 2 * HZ - y
    return AIR[max(0, min(AH - 1, int(y / H * AH)))][max(0, min(AW - 1, int(x / W * AW)))]


def backdrop(sign):
    im = Image.new("RGB", (AW, AH))
    px = im.load()
    for j in range(AH):
        for i in range(AW):
            px[i, j] = air((i + 0.5) / AW * W, (j + 0.5) / AH * H, sign)
    return im.resize((W, H), Image.BICUBIC)


def project(x, h, z, sign):
    return CX + F * x / z, HZ - F * (h * sign - EYE) / z


def haze(z):
    return 1 - math.exp(-max(0, z - 4) * THICK)


LX, LY, LZ = (-0.45, 0.80, 0.42) if DAY else (-0.62, 0.62, 0.20)


def tube(d, pts, sign, seed, merge=None, dark=None, run=0.0):
    """A limb of bark along (x, h, z, radius) points, lit across its width, mossy on top.

    merge is where on a trunk the limb grows from (-1 left to 1 right): its start takes
    the trunk's light. dark is (high, low) heights between which the limb falls into shade.
    run is how far along its bark the limb starts."""
    n = len(pts)
    rows = []
    for k, (x, h, z, r) in enumerate(pts):
        a, b = pts[max(0, k - 1)], pts[min(n - 1, k + 1)]
        tx, th = b[0] - a[0], b[1] - a[1]
        m = math.hypot(tx, th) or 1
        nx, nh = -th / m, tx / m
        if k:
            run += math.hypot(x - pts[k - 1][0], h - pts[k - 1][1])
        rows.append((x, h, z, r, nx, nh, run))
    big = max(p[3] * F / p[2] for p in pts)
    cols = max(4, min(110, int(big * 2 / (7 * S))))
    vs = [math.sin((c / cols - 0.5) * math.pi) for c in range(cols + 1)]
    prev = None
    for x, h, z, r, nx, nh, s in rows:
        line = []
        for v in vs:
            arc = math.asin(v) * r
            rr = r * (1 + 0.16 * (noise(arc * 2.6 + seed, s * 0.8) - 0.5) + 0.10 * (noise(arc * 7 + seed, s * 2.2) - 0.5))
            line.append(project(x + nx * rr * v, max(0, h + nh * rr * v), z, sign))
        if prev and h > -0.4:
            f = haze(z)
            own = 1 if merge is None else smooth(0.0, 0.42, s / rows[-1][6])
            deep = smooth(dark[0], dark[1], h) if dark else 0
            for c in range(cols):
                v = (vs[c] + vs[c + 1]) / 2
                arc = math.asin(v) * r
                ax, ah = nx * v, nh * v
                lam = max(0.0, ax * LX + ah * LY + math.sqrt(1 - v * v) * LZ)
                if own < 1:
                    lam = max(0.0, merge * LX + math.sqrt(1 - merge * merge) * LZ) * (1 - own) + lam * own
                groove = noise(arc * 9 + seed, s * 1.1 + noise(arc * 3, s) * 1.5) * 0.6 + noise(arc * 23 + seed, s * 3.5) * 0.4
                t = 0.06 + 0.95 * lam * (0.45 + 0.9 * groove) + 0.22 * (groove - 0.5)
                shady = lerp(BARK_DARK, BARK_SOFT, 0.8 * aside(line[c][0]))
                col = lerp(shady, BARK, t)
                furry = smooth(0.50, 0.72, noise(arc * 2.2 + seed, s * 0.9 + 20) * 0.7 + noise(arc * 11, s * 7) * 0.22 + 0.28 * ah)
                col = lerp(col, lerp(shady, MOSS, 0.25 + 0.95 * lam), 0.75 * furry * (0.25 + 0.75 * own))
                col = lerp(col, shady, 0.9 * deep)
                p0, p1, q0, q1 = prev[c], prev[c + 1], line[c], line[c + 1]
                if max(p0[0], p1[0], q0[0], q1[0]) < 0 or min(p0[0], p1[0], q0[0], q1[0]) > W or max(p0[1], q0[1]) < -20 or min(p0[1], q0[1]) > H + 20:
                    continue
                col = lerp(col, air((p0[0] + q1[0]) / 2, (p0[1] + q1[1]) / 2, sign), f)
                d.polygon([p0, p1, q1, q0], fill=col, outline=col)
        prev = line


def bend(pts, steps):
    """A smooth run through (x, h, z, r) points."""
    out = []
    for k in range(len(pts) - 1):
        a, b, c, e = pts[max(0, k - 1)], pts[k], pts[k + 1], pts[min(len(pts) - 1, k + 2)]
        for i in range(steps):
            t = i / steps
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t
                                    + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t ** 3) for j in range(4)))
    return out + [pts[-1]]


def moonward(x, y):
    """How far a place on the picture is from the light, in picture widths."""
    return math.hypot(x / W - GLOW[0], (y / H - GLOW[1]) * H / W)


def clump(d, x, h, z, wide, tall, n, sign, r, clear=False):
    """A mass of drooping leaves, lit along its top; those far off, clear, or in a tall picture leave the light showing."""
    f = haze(z)
    open_to = 0.058 if TALL else 0.040 if z > 16 or clear else 0
    leaves = []
    for _ in range(n):
        a, q = r.uniform(0, 2 * math.pi), math.sqrt(r.random())
        leaves.append((math.cos(a) * q, math.sin(a) * q, r.random(), r.uniform(0.6, 1.5), r.uniform(-0.5, 0.5)))
    leaves.sort(key=lambda p: p[1] * 0.6 + p[2] * 0.4)
    for a, b, k, size, lean in leaves:
        cx, cy = project(x + a * wide, h + b * tall * (1 if b > 0 else 0.7), z, sign)
        if not -60 * S < cx < W + 60 * S or not -60 * S < cy < H + 60 * S:
            continue
        if moonward(cx, cy if sign > 0 else 2 * HZ - cy) < open_to * (0.75 + 0.5 * k):
            continue
        u = F / z * (0.105 if z < 30 else 0.14) * size
        lit = 0.12 + 0.62 * smooth(-0.3, 1.0, b - 0.35 * a) * k + 0.20 * k
        col = lerp(lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(cx)), LEAF, lit), air(cx, cy, sign), f)
        dy = u * 1.15 * sign
        d.polygon([(cx - u * 0.22, cy - dy * 0.1), (cx + lean * u * 0.3, cy - dy * 0.5), (cx + u * 0.24, cy), (cx + lean * u * 1.2, cy + dy)], fill=col)


def strand(d, x, h, z, long, sign, r):
    """Hanging moss: a few threads falling from one point, fraying as they go."""
    f = haze(z)
    for _ in range(r.randint(3, 6)):
        dx, l = r.uniform(-0.10, 0.10), long * r.uniform(0.45, 1.0)
        sway, tone = r.uniform(-0.06, 0.06), r.uniform(0.2, 0.75)
        pts = [project(x + dx + sway * math.sin(k * 0.9), h - l * k / 7, z, sign) for k in range(8)]
        if pts[0][0] < -40 or pts[0][0] > W + 40:
            continue
        col = lerp(lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(pts[4][0])), MOSS, tone), air(pts[4][0], pts[4][1], sign), f)
        u = F / z * 0.034
        for k in range(7):
            d.line([pts[k], pts[k + 1]], fill=col, width=max(1, round(u * (1 - k / 8))))


def tree(d, x, z, girth, seed, sign):
    """A giant standing on its roots, with its boughs and what hangs from them."""
    r = random.Random(seed)
    g = girth
    lift = r.uniform(1.7, 2.5) * g          # where the trunk leaves the roots
    top = r.uniform(17.0, 21.0)
    lean, sway = r.uniform(-0.9, 0.9), r.uniform(-0.5, 0.5)
    trunk = bend([(x, lift * 0.750, z, 0.0), (x, lift * 0.754, z, 0.12 * g), (x, lift * 0.768, z, 0.21 * g), (x, lift * 0.80, z, 0.31 * g), (x, lift * 0.94, z, 0.52 * g), (x + 0.1 * sway, lift * 1.25, z, 0.70 * g), (x + 0.5 * sway, lift + 1.8, z, 0.56 * g),
                  (x + 0.3 * sway + 0.3 * lean, lift + 4.2, z, 0.48 * g), (x + lean, top * 0.8, z, 0.46 * g), (x + 1.3 * lean, top, z, 0.28 * g), (x + 1.4 * lean, top + 0.9, z, 0.02)],
                 max(10, min(130, int(1900 / z))))
    roots = []
    count = r.randint(8, 11)
    for k in range(count):
        a = 2 * math.pi * (k + r.uniform(-0.3, 0.3)) / count
        out, high = g * r.uniform(1.9, 3.5), lift * r.uniform(0.85, 1.35)
        ca, sa = math.cos(a), math.sin(a) * 0.8
        knee = r.uniform(0.40, 0.60)
        th = g * r.uniform(0.15, 0.27)
        tip = 0.40 if sa <= 0 else 0.28     # one behind the trunk starts well inside its outline
        roots.append((sa, bend([(x + ca * tip * g, high * 1.75, z + sa * 0.40 * g, 0.0), (x + ca * 0.50 * g, high * 1.35, z + sa * 0.50 * g, th * 0.95),
                                (x + ca * 0.72 * g, high * 1.04, z + sa * 0.72 * g, th * 1.45), (x + ca * out * knee, high * 0.78, z + sa * out * knee, th * 1.15),
                                (x + ca * out * 0.86, high * 0.36, z + sa * out * 0.86, th * 0.85), (x + ca * out, -0.1, z + sa * out, th * 0.75), (x + ca * out * 1.03, -0.5, z + sa * out, th * 0.75)],
                               max(6, min(30, int(260 / z)))), seed + k * 3.7, ca * 0.7))
    roots.sort(key=lambda q: -q[0])
    for sa, pts, s, side in roots:
        if sa > 0:                 # the far side's roots, behind the trunk and in its shade
            tube(d, pts, sign, s, side, (lift * 0.5, lift * 1.5))
    tube(d, trunk, sign, seed, None, (lift * 1.4, lift * 0.95), -0.05 * lift)
    for sa, pts, s, side in roots:
        if sa <= 0:
            tube(d, pts, sign, s, side)
    q = random.Random(seed + 9000)
    for _ in range(9):
        clump(d, x + 1.3 * lean + q.uniform(-1.3, 1.3), top + q.uniform(-0.3, 1.3), z, q.uniform(0.6, 1.2), q.uniform(0.35, 0.7), 210 if z < 30 else 110, sign, q)
    for k in range(r.randint(5, 7)):
        way = -1 if k % 2 else 1
        h0, reach = top * r.uniform(0.66, 0.95), r.uniform(2.2, 5.2)
        tx = min(trunk, key=lambda p: abs(p[1] - h0))[0]
        bough = bend([(tx, h0 - 0.5, z, 0.05 * g), (tx + way * 0.35 * g, h0 - 0.1, z, 0.19 * g), (tx + way * reach * 0.5, h0 + r.uniform(0.3, 0.9), z, 0.11 * g),
                      (tx + way * reach, h0 + r.uniform(-0.3, 0.7), z, 0.0)], 7)
        tube(d, bough, sign, seed + 50 + k)
        for _ in range(r.randint(4, 7)):
            p = bough[r.randrange(3, len(bough))]
            strand(d, p[0], p[1] - 0.05, z, r.uniform(0.8, 3.2), sign, r)
        for _ in range(8):
            p = bough[r.randrange(9, len(bough))]
            clump(d, p[0] + r.uniform(-0.8, 0.8), p[1] + r.uniform(-0.2, 1.0), z, r.uniform(0.5, 1.25), r.uniform(0.3, 0.65), 210 if z < 30 else 110, sign, r)


def far_trees():
    """The ranks: nearest last. (x, z, girth, seed), the middle kept open for the terminal."""
    r = random.Random(12)
    out = []
    for z0, z1, n in ((62, 90, 15), (42, 60, 11), (29, 40, 7)):
        for k in range(n):
            z = r.uniform(z0, z1)
            out.append(((((k + r.uniform(0.15, 0.85)) / n) * 1.24 - 0.62) * z / 0.62, z, r.uniform(0.8, 1.25), r.randrange(1000)))
    out += [(-8.8, 22.0, 1.10, 301), (6.9, 21.0, 1.05, 318), (12.2, 19.0, 1.15, 327), (-4.1, 15.5, 1.00, 344)]
    out += [(5.3, 10.0, 0.92, 352), (-3.15, 5.9, 0.78, 367)]
    return sorted(out, key=lambda t: -t[1])


def roof(d, z, sign):
    """The canopy at one depth, a dense ceiling over the whole swamp, open only round the light."""
    r = random.Random(int(z) * 7)
    n = int(z * 4.2)
    for k in range(n):
        x = ((k + r.uniform(-0.5, 1.5)) / n - 0.5) * 2.0 * z
        sag = 2.4 * (noise(x * 0.16 + z, z) - 0.5)
        h = 15.5 + sag + 5.5 * r.random() ** 1.3
        sx, sy = project(x, h, z, 1)
        if moonward(sx, sy) < 0.062 + 0.03 * r.random():
            continue
        clump(d, x, h, z, r.uniform(1.0, 2.0), r.uniform(0.5, 1.0), 240 if z < 36 else 150, sign, r, True)
        if h < 17 and r.random() < 0.55:
            strand(d, x + r.uniform(-0.8, 0.8), h - 0.4, z, r.uniform(1.0, 4.2), sign, r)


def mist(img, z, depth, strength, seed, sign):
    """A bank of mist lying on the water at one depth."""
    base = project(0, 0, z, sign)[1]
    up = F * depth / z
    w, h = 504, max(2, round(504 * H / W))
    m = Image.new("L", (w, h))
    px = m.load()
    for j in range(h):
        y = j / h * H
        a = (base - y) * sign / up
        if not -0.5 < a < 1.5:
            continue
        bell = smooth(-0.5, 0.08, a) * smooth(1.5, 0.1, a)
        for i in range(w):
            u = i / w
            px[i, j] = int(255 * strength * bell * (0.35 + 0.65 * smooth(0.25, 0.75, cloudy(u * 60 / math.sqrt(z) * 0.5 + seed, a * 1.6 + seed))))
    glow = ImageChops.add(BACK[sign], Image.new("RGB", (W, H), (22, 24, 18) if DAY else (13, 17, 13)))
    return Image.composite(glow, img, m.resize((W, H), Image.BICUBIC))


def world(img, sign):
    """Everything that stands in the water, upright (1) or as its mirror image (-1), drawn over img."""
    if not DAY:                    # the moon, drowned in mist
        mx, my = GLOW[0] * W, GLOW[1] * H if sign > 0 else 2 * HZ - GLOW[1] * H
        disc = Image.new("L", (W, H), 0)
        ImageDraw.Draw(disc).ellipse([mx - 150 * S, my - 150 * S, mx + 150 * S, my + 150 * S], fill=120)
        img = Image.composite(Image.new("RGB", (W, H), rgb("#c3d3b4")), img, disc.filter(ImageFilter.GaussianBlur(9 * S)))
    d = ImageDraw.Draw(img)
    banks = [(95, 11.0, 1.0, 0), (58, 5.0, 0.75, 1), (41, 4.0, 0.70, 2), (28, 2.8, 0.62, 3), (17.5, 1.7, 0.50, 4), (11.5, 0.9, 0.36, 5)]
    hut = [(6.0, 34.0)]
    # The nearest ceilings are over the top of the default picture; a tall one looks up at them.
    roofs = [84, 68, 55, 45, 37, 30, 24, 18.5] + [z for z in (15.5, 13, 11, 9.5, 8, 7) if HZ - F * (13 - EYE) / z > 0]
    for x, z, girth, seed in far_trees():
        while banks and z < banks[0][0]:
            b = banks.pop(0)
            img = mist(img, *b, sign)
            d = ImageDraw.Draw(img)
        while roofs and z < roofs[0]:
            roof(d, roofs.pop(0), sign)
        if hut and z < hut[0][1]:
            img = home(img, *hut.pop(), sign)
            d = ImageDraw.Draw(img)
        tree(d, x, z, girth, seed, sign)
    r = random.Random(77)          # the canopy overhead, close and dark, moss hanging from it
    for k in range(110):
        x, z = (k + r.random()) / 110 * 17 - 8.5, r.uniform(8.5, 11)
        edge = EYE + 0.1 + HZ / F * z          # the picture's top edge, whatever its shape
        mid = math.exp(-((x / z * 0.62 + 0.03) / 0.22) ** 2)
        h = edge - 0.45 + 0.55 * mid + 1.1 * (noise(x * 0.9 + 2, 7) - 0.5) + r.uniform(-0.3, 0.5)
        clump(d, x, h, z, r.uniform(0.5, 1.0), r.uniform(0.3, 0.6), 260, sign, r)
        strand(d, x + r.uniform(-0.4, 0.4), h - 0.1, z, r.uniform(0.5, 2.1), sign, r)
    return img


def home(img, x, z, sign):
    """A mud mound someone lives in, far back among the roots, its round window lit at night."""
    d = ImageDraw.Draw(img)
    tube(d, bend([(x, -0.1, z, 1.9), (x, 0.8, z, 1.75), (x + 0.1, 1.6, z, 1.25), (x + 0.15, 2.1, z, 0.6), (x + 0.15, 2.3, z, 0.02)], 8), sign, 9.5)
    tube(d, bend([(x + 1.0, 1.0, z, 0.2), (x + 1.05, 2.1, z, 0.17), (x + 1.2, 2.7, z, 0.15)], 5), sign, 12.5)
    cx, cy = project(x - 0.35, 1.0, z, sign)
    u = F / z
    if DAY:
        d.ellipse([cx - 0.30 * u, cy - 0.30 * u, cx + 0.30 * u, cy + 0.30 * u], fill=lerp(BARK_DARK, air(cx, cy, sign), haze(z) * 0.8))
        return img
    for rad, a in ((260, 60), (90, 90)):
        m = Image.new("L", (W, H), 0)
        ImageDraw.Draw(m).ellipse([cx - rad * S, cy - rad * S, cx + rad * S, cy + rad * S], fill=a)
        img = Image.composite(Image.new("RGB", (W, H), rgb("#e0a04c")), img, m.filter(ImageFilter.GaussianBlur(rad * 0.45 * S)))
    ImageDraw.Draw(img).ellipse([cx - 0.30 * u, cy - 0.30 * u, cx + 0.30 * u, cy + 0.30 * u], fill=rgb("#f0b860"))
    return img


def pool(img, low):
    """The water: the mirrored world, rippled, sinking to its own dark close in."""
    gx, gy = 150, 190
    top = int(HZ)

    def at(i, j):
        x, y = i / gx * W, top + (j / gy) ** 1.5 * (H - top)
        z = F * EYE / max(1.0, y - HZ)
        wx = (x - CX) * z / F
        near = min(1.0, 6 / z)
        rip = noise(wx * 1.1 + 5, z * 5.5) - 0.5 + 0.6 * (noise(wx * 3.2, z * 13) - 0.5)
        return min(W - 1, max(0, x + 46 * S * rip * near)), min(H - 1, max(top, y + 60 * S * rip * near))
    mesh = []
    for j in range(gy):
        y0, y1 = (int(top + (k / gy) ** 1.5 * (H - top)) for k in (j, j + 1))
        if y1 <= y0:
            continue
        for i in range(gx):
            box = (int(i / gx * W), y0, int((i + 1) / gx * W), y1)
            if box[0] == box[2]:
                continue
            a, b, c, e = at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)
            mesh.append((box, (*a, *b, *c, *e)))
    wet = low.transform((W, H), Image.MESH, mesh, Image.BILINEAR).filter(ImageFilter.GaussianBlur(2.5 * S))
    w, h = 756, max(2, round(756 * H / W))
    sink, glint = Image.new("L", (w, h)), Image.new("L", (w, h))
    sp, gp = sink.load(), glint.load()
    for j in range(h):
        y = (j + 0.5) / h * H
        if y <= HZ + 2:
            continue
        z = F * EYE / (y - HZ)
        for i in range(w):
            wx = ((i + 0.5) / w * W - CX) * z / F
            sp[i, j] = int(255 * WATER * smooth(40, 3.2, z) * (0.75 + 0.5 * noise(wx * 0.5, z * 0.8)))
            sheen = smooth(0.64, 0.80, noise(wx * 0.8 + 30, z * 5) * 0.6 + noise(wx * 2.6, z * 14) * 0.4)
            gp[i, j] = int((62 if DAY else 40) * sheen * smooth(2.0, 5, z) * smooth(60, 12, z))
    wet = Image.composite(Image.new("RGB", (W, H), DEEP), wet, sink.resize((W, H), Image.BICUBIC))
    wet = Image.composite(Image.new("RGB", (W, H), SHINE), wet, glint.resize((W, H), Image.BICUBIC))
    img.paste(wet.crop((0, top, W, H)), (0, top))
    d = ImageDraw.Draw(img)
    r = random.Random(5)
    for _ in range(900):           # lily pads, in rafts, thin in the middle
        z = 3.0 + 13 * r.random() ** 1.5
        wx = r.uniform(-0.84, 0.84) * z
        u = CX + F * wx / z
        tone, size, gap = r.random(), r.uniform(0.07, 0.17), r.uniform(0, 360)
        if noise(wx * 0.75 + 11, z * 0.9 + 4) < 0.60 + 0.12 * math.exp(-((u / W - 0.47) / 0.17) ** 2):
            continue
        y = HZ + F * EYE / z
        a, b = F * size / z, F * size / z * EYE / z * 1.15
        col = lerp(lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(u)), LEAF, 0.35 + 0.6 * tone), air(u, HZ, 1), haze(z) * 0.8)
        d.ellipse([u - a, y - b + 5 * S, u + a, y + b + 5 * S], fill=lerp(col, DEEP, 0.6))
        d.pieslice([u - a, y - b, u + a, y + b], gap + 22, gap + 360, fill=col)
    return img


def shafts(img):
    """Daylight falling through the gaps in the canopy."""
    m = Image.new("L", (W, H), 0)
    r = random.Random(8)
    for k in range(13):
        lay = Image.new("L", (W, H), 0)
        x, wide = W * (-0.02 + 0.075 * k + r.uniform(-0.02, 0.02)), W * r.uniform(0.008, 0.030)
        fall, run = H * r.uniform(0.50, 0.72), W * r.uniform(0.10, 0.16)
        ImageDraw.Draw(lay).polygon([(x, -40), (x + wide, -40), (x + wide * 2.3 + run, fall), (x + run, fall)], fill=int(r.uniform(24, 54) * (1 - 0.5 * smooth(0.6, 0.9, x / W))))
        m = ImageChops.add(m, lay.filter(ImageFilter.GaussianBlur(26 * S)))
    fade = Image.new("L", (1, 64))
    for y in range(64):
        fade.putpixel((0, y), int(255 * smooth(0.74, 0.22, y / 63)))
    m = ImageChops.multiply(m, fade.resize((W, H), Image.BICUBIC))
    return Image.composite(Image.new("RGB", (W, H), SHINE), img, m)


def fireflies(img):
    r = random.Random(19)
    halo, core = Image.new("L", (W, H), 0), Image.new("L", (W, H), 0)
    hd, cd = ImageDraw.Draw(halo), ImageDraw.Draw(core)
    for _ in range(64):
        u, v = r.random(), r.uniform(0.46, 0.80)
        big, dim = r.uniform(0.6, 1.4), 1 - 0.65 * math.exp(-((u - 0.47) / 0.20) ** 2)
        x, y, a = u * W, v * H, 26 * S * big
        hd.ellipse([x - a, y - a, x + a, y + a], fill=int(105 * dim))
        cd.ellipse([x - a * 0.17, y - a * 0.17, x + a * 0.17, y + a * 0.17], fill=int(235 * dim))
    glow = Image.new("RGB", (W, H), rgb("#c8cf62"))
    img = Image.composite(glow, img, halo.filter(ImageFilter.GaussianBlur(13 * S)))
    return Image.composite(Image.new("RGB", (W, H), rgb("#eef0b0")), img, core.filter(ImageFilter.GaussianBlur(1.5 * S)))


BACK = {1: backdrop(1), -1: backdrop(-1)}
img = world(pool(BACK[1].copy(), world(BACK[-1].copy(), -1)), 1)
img = shafts(img) if DAY else fireflies(img)
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)

