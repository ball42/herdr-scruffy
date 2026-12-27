#!/usr/bin/env python3
"""Naboo: a domed city on a green headland over a lake, by night or by day.

    python3 scripts/naboo.py [--day] OUT.jpg [W H]

The headland is a rock wall bent round half an ellipse, with waterfalls running
out from under the city into the lake. The city is turned solids and plain halls
set on rising ground behind its edge, and the lake mirrors the finished picture
through broken ripples. Night and day share the layout and the side the light
comes from. Drawn at double size and scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "naboo.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.60 * H
EYE = 5.0                         # the viewer's height over the lake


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


GRID = random.Random(53).randbytes(65536)


def noise(x, y):
    """Smooth value noise, 0 to 1."""
    i, j = math.floor(x), math.floor(y)
    u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = (i & 255) + ((j & 255) << 8), (i & 255) + (((j + 1) & 255) << 8)
    c, d = ((i + 1) & 255) + ((j & 255) << 8), ((i + 1) & 255) + (((j + 1) & 255) << 8)
    top = GRID[a] + (GRID[c] - GRID[a]) * u
    return (top + (GRID[b] + (GRID[d] - GRID[b]) * u - top) * v) / 255


def fbm(x, y, octaves):
    total, k, norm = 0, 1, 0
    for _ in range(octaves):
        total += k * noise(x, y)
        norm += k
        x, y, k = x * 2.07 + 13.7, y * 2.07 + 5.1, k * 0.5
    return total / norm


# ---- Light and colour. Both scenes are lit from the left, a little behind the viewer: the moon in
# the picture is further round than its light, so the city's face isn't in shadow.
LX, LY, LZ = -0.74, 0.50, -0.45
if DAY:
    SKY = [(0.0, rgb("#4f8cc0")), (0.5, rgb("#94bfd8")), (0.85, rgb("#d3e2e0")), (1.0, rgb("#e6e8d8"))]
    AIR = rgb("#c3d6dc")
    CLOUD, CLOUD_DARK = rgb("#fffaf0"), rgb("#a9bccb")
    STONE, STONE_DARK = rgb("#f6e6c4"), rgb("#8d8678")
    COPPER, COPPER_DARK = rgb("#8cc4a2"), rgb("#2f6258")
    GOLD, GOLD_DARK = rgb("#f2d27c"), rgb("#8a6a34")
    ROCK, ROCK_DARK = rgb("#b9a888"), rgb("#3f463c")
    LEAF, LEAF_DARK, TIP = rgb("#7fa24c"), rgb("#1f4029"), rgb("#d6d98a")
    FALL, FALL_DARK, MIST = rgb("#fbfdfb"), rgb("#a4c2c8"), rgb("#eef4f1")
    DEEP, SHALLOW, GLINT = rgb("#2f6f86"), rgb("#8fbfc4"), rgb("#e6f1ee")
    HILL = [rgb("#a9c3cf"), rgb("#8fb0b8"), rgb("#6f9a94")]
    HOLE = rgb("#5f5a52")
else:
    SKY = [(0.0, rgb("#050917")), (0.5, rgb("#0d1834")), (0.85, rgb("#1b2d54")), (1.0, rgb("#27406a"))]
    AIR = rgb("#1c2f55")
    CLOUD, CLOUD_DARK = rgb("#5a73a2"), rgb("#0c1530")
    STONE, STONE_DARK = rgb("#8293b4"), rgb("#141c34")
    COPPER, COPPER_DARK = rgb("#4d7f88"), rgb("#0c1c2c")
    GOLD, GOLD_DARK = rgb("#a89a78"), rgb("#2a2830")
    ROCK, ROCK_DARK = rgb("#47536c"), rgb("#070c18")
    LEAF, LEAF_DARK, TIP = rgb("#2c4a4a"), rgb("#050c16"), rgb("#6d8c96")
    FALL, FALL_DARK, MIST = rgb("#a9bedd"), rgb("#2a3c5e"), rgb("#5a7098")
    DEEP, SHALLOW, GLINT = rgb("#081227"), rgb("#1a2e52"), rgb("#8ea6cc")
    HILL = [rgb("#182a4c"), rgb("#122140"), rgb("#0c1830")]
    HOLE = rgb("#0b1122")
LOW_SKY = rgb("#a9c6d2")                 # the sky over the hills behind the rail by day
LAMP = rgb("#f0b865")
THICK = 0.00085                          # how fast distance fades into the air
MX, MY, MR = 0.085 * W, 0.37 * H, 78 * S                 # the moon, below the app's sidebar names
HEAD = (18.0, 418.0, 222.0, 122.0)                      # the headland: its middle, half width and depth
GLOW = []                                                # lit windows, for the light round them


def haze(z):
    return 1 - math.exp(-z * THICK)


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def aside(sx):
    """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it by day."""
    return smooth(0.62 * W, 0.77 * W, sx) if DAY else 0.0


def light(nx, ny, nz):
    return max(0.0, nx * LX + ny * LY + nz * LZ)


def sky():
    """The sky: heaped cloud receding to the hills; stars and a moon by night."""
    w = 1512
    h = max(2, round(w * H / W))
    im = Image.new("RGB", (w, h))
    px = im.load()
    hz = HZ / H * h
    for j in range(h):
        base = ramp(SKY, min(1, j / hz))
        up = max(0.012, (hz - j) / h)
        for i in range(w):
            calm = aside(i / w * W)
            back = lerp(base, LOW_SKY, 0.85 * calm * smooth(0.05, 0.65, j / hz))
            px[i, j] = back
            if j >= hz:
                continue
            x, y = (i / w - 0.5) * 0.62 / (up + 0.16), 0.42 / (up + 0.16)
            big = 0.30 * (noise(x * 1.3 + 8, y * 1.9 + 4) - 0.56)
            dd = fbm(x * 2.6 + 31, y * 4.6 + 6, 6) + big
            a = smooth(0.50, 0.60, dd)
            if a <= 0:
                continue
            lit = 0.60 + 3.4 * (dd - fbm(x * 2.6 + 31 - 0.16, y * 4.6 + 6.10, 5) - big)
            px[i, j] = lerp(back, lerp(CLOUD_DARK, CLOUD, lit - 0.25 * smooth(0.64, 0.82, dd)), a * (1 - 0.65 * calm) * ((0.90 if DAY else 0.55) * smooth(0.0, 0.10, up) + 0.05))
    im = im.resize((W, H), Image.BICUBIC)
    if DAY:
        return im
    r = random.Random(4)
    stars = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(stars)
    for _ in range(1500):
        x, y, a = r.random() * W, r.random() ** 1.2 * HZ * 0.92, r.uniform(1.2, 3.4) * S
        d.ellipse([x - a, y - a, x + a, y + a], fill=int(r.uniform(40, 185) * (1 - 0.5 * math.exp(-((x / W - 0.47) / 0.24) ** 2))))
    clear = im.convert("L").resize((W // 8, H // 8)).point(lambda v: max(0, 255 - max(0, v - 36) * 6)).resize((W, H), Image.BICUBIC)
    im = Image.composite(Image.new("RGB", (W, H), rgb("#dfe8fa")), im, ImageChops.multiply(stars, clear))
    glow = Image.new("L", (W // 8, H // 8), 0)
    ImageDraw.Draw(glow).ellipse([(MX - 5 * MR) / 8, (MY - 5 * MR) / 8, (MX + 5 * MR) / 8, (MY + 5 * MR) / 8], fill=92)
    im = Image.composite(Image.new("RGB", (W, H), rgb("#9db4da")), im, glow.filter(ImageFilter.GaussianBlur(3.4 * MR / 8)).resize((W, H), Image.BICUBIC))
    disc = Image.new("L", (W, H), 0)
    ImageDraw.Draw(disc).ellipse([MX - MR, MY - MR, MX + MR, MY + MR], fill=235)
    face = Image.new("RGB", (W, H), rgb("#e8eef8"))
    fd = ImageDraw.Draw(face)
    for _ in range(26):
        a, q, b = r.uniform(0, 6.3), r.random() ** 0.5 * MR, r.uniform(0.06, 0.26) * MR
        fd.ellipse([MX + math.cos(a) * q - b, MY + math.sin(a) * q - b, MX + math.cos(a) * q + b, MY + math.sin(a) * q + b], fill=rgb("#d9e2f0"))
    return Image.composite(face, im, disc.filter(ImageFilter.GaussianBlur(2 * S)))


def hills(d):
    """Three ranges across the far shore, each nearer one darker and more wooded."""
    for k, (z, tall, col) in enumerate(((5200, 620, HILL[0]), (3300, 290, HILL[1]), (1900, 96, HILL[2]))):
        n, rows = 900, 44
        foot = HZ + F * EYE / z
        wide = W / F

        def spot(i, j):
            x = (i / n - 0.5) * wide
            u = x * (5.2 + 2.4 * k) + 11.3 * k + 2
            h = tall * (0.25 + 1.0 * fbm(u, k * 3.7, 5)) * (0.72 + 0.5 * smooth(-0.1, 0.75, x) + 0.35 * smooth(-0.30, -0.8, x))
            return project(x * z, h * (1 - j / rows) ** 0.9, z)

        line = [spot(i, 0) for i in range(n + 1)]
        for j in range(rows):
            below = [spot(i, j + 1) for i in range(n + 1)]
            for i in range(n):
                u, v = i / n * (34 + 16 * k), j * 0.124
                fold = fbm(u + 3 + v * 0.8, v + k * 5, 3) - fbm(u + 3.45 + v * 0.8, v + k * 5, 3)      # spurs lit on their left
                c = lerp(col, lerp(col, CLOUD if DAY else GLINT, 0.42), 0.20 + 2.6 * fold)
                c = lerp(c, HILL[2], 0.25 * smooth(0.5, 0.7, fbm(u * 2, v * 2 + 8, 2)))
                c = lerp(c, AIR, 0.55 * (j / rows) ** 1.5)
                d.polygon([line[i], line[i + 1], below[i + 1], below[i]], fill=c, outline=c)
            line = below
        d.rectangle([0, foot, W, H], fill=lerp(SHALLOW, AIR, 0.5))


def woods(d):
    """The wooded shore the headland runs out from, on the right, and a low point of land to the left."""
    r0 = random.Random(17)
    trees = []
    for k in range(1900):
        z = 470 + 430 * r0.random() ** 1.3
        x = r0.uniform(90, 0.52 * W / F * z)
        trees.append((z, x, (16 + 62 * fbm(x * 0.009, z * 0.007, 2)) * smooth(60, 240, x) * smooth(468, 690, z + 30 * noise(x * 0.03, 2)) + 1))
    for k in range(420):
        z = r0.uniform(1000, 1150)
        x = r0.uniform(-0.52 * W / F * z, -330)
        trees.append((z, x, 30 * smooth(-330, -640, x) * (0.5 + fbm(x * 0.01, 4, 2)) * smooth(1000, 1120, z) + 2))
    for k, (z, x, h) in enumerate(sorted(trees, reverse=True)):
        px, py = project(x, h + 3, z)
        size = r0.uniform(4.5, 8.5) * (1.45 if z > 950 else 1)
        c = lerp(LEAF_DARK, AIR, haze(z))
        d.polygon([(px - size * F / z, py), (px + size * F / z, py), (px + size * F / z, HZ + F * EYE / z), (px - size * F / z, HZ + F * EYE / z)], fill=c)
        bush(d, px, py, size * F / z, z, 5000 + k)


def solid(d, x, z, rings, ribs=0, seed=0):
    """A solid turned about its upright axis through (height, radius, light, dark) rings."""
    f = haze(z)
    big = max(q[1] for q in rings) * F / z
    cols = max(8, min(96, int(big * 2 / (9 * S))))
    vs = [math.sin((c / cols - 0.5) * math.pi) for c in range(cols + 1)]
    prev = None
    for k, (h, r, lit, dark) in enumerate(rings):
        line = [project(x + r * v, h, z) for v in vs]
        if prev:
            h0, r0 = rings[k - 1][:2]
            rise = h - h0
            slope = math.atan2(r0 - r, rise) if rise else math.pi / 2
            ny, nr = math.sin(slope), math.cos(slope)
            for c in range(cols):
                v = (vs[c] + vs[c + 1]) / 2
                a = math.asin(v)
                t = 0.08 + 1.12 * light(nr * v, ny, -nr * math.cos(a)) + 0.10 * (noise(h * 0.9 + seed, a * 3 + seed) - 0.5)
                if ribs:                                    # patina running down the copper
                    t += 0.20 * (noise(a * 9 + seed * 7, h * 0.12) - 0.5)
                    t -= 0.20 * max(0.0, math.cos(a * ribs)) ** 8
                col = lerp(lerp(dark, lit, t), AIR, f)
                d.polygon([prev[c], prev[c + 1], line[c + 1], line[c]], fill=col, outline=col)
        prev = line


def window(d, pts, z, on, size):
    d.polygon(pts, fill=lerp(LAMP if on else HOLE, AIR, haze(z) * (0.4 if on else 1)))
    if on:
        GLOW.append((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), size))


def arch(x, w, h0, h1, z):
    """A round-headed opening, w its half width."""
    top = h1 - abs(w)
    return [project(x - w, h0, z), project(x - w, top, z)] + [project(x - w * math.cos(t * math.pi / 6), top + (h1 - top) * math.sin(t * math.pi / 6), z) for t in range(1, 6)] + [project(x + w, top, z), project(x + w, h0, z)]


def rounds(d, x, z, r, h0, h1, n, w, r0, lit):
    """Windows round a drum, a share of them lit."""
    for k in range(-n // 2, n // 2 + 1):
        a = (k + 0.5) * 2 * math.pi / n
        if abs(a) < 1.35:
            zz = z - r * math.cos(a)
            window(d, arch(x + r * math.sin(a) * zz / z, w * math.cos(a), h0, h1, zz), z, not DAY and r0.random() < lit, F / z * (h1 - h0) * 1.5)


def rotunda(d, x, z, base, r, wall, seed):
    """A domed hall: plinth, windowed drum, cornice, ribbed copper dome, lantern and spire."""
    r0 = random.Random(seed)
    st, cu, au = (STONE, STONE_DARK), (COPPER, COPPER_DARK), (GOLD, GOLD_DARK)
    top = base + wall
    solid(d, x, z, [(base - 14, r * 1.12, *st), (base + wall * 0.16, r * 1.12, *st), (base + wall * 0.17, r, *st), (top - wall * 0.10, r, *st), (top - wall * 0.08, r * 1.07, *st), (top, r * 1.07, *st), (top, r * 0.94, *st)], seed=seed)
    rows = max(1, int(wall * 0.72 / 7.5))
    for q in range(rows):
        y0 = base + wall * 0.20 + q * wall * 0.68 / rows
        rounds(d, x, z, r, y0, y0 + wall * 0.68 / rows * 0.70, max(10, int(r * 1.5)), 1.15 + r * 0.02, r0, 0.4)
    high = r * 0.96
    drum = [(top + high * 0.05, r * 0.94, *cu)]
    drum += [(top + high * 0.05 + high * math.sin(t * math.pi / 36), r * 0.94 * math.cos(t * math.pi / 36), *cu) for t in range(17)]
    solid(d, x, z, drum, ribs=max(10, int(r * 0.9) // 2 * 2), seed=seed)
    tip, lr = top + high * 1.04, r * 0.15
    solid(d, x, z, [(tip - 1, lr, *st), (tip + r * 0.24, lr, *st), (tip + r * 0.25, lr * 1.25, *st), (tip + r * 0.28, lr * 1.25, *st), (tip + r * 0.29, lr, *cu), (tip + r * 0.40, lr * 0.6, *cu), (tip + r * 0.46, lr * 0.16, *au), (tip + r * 0.95, 0.02, *au)])


def spire(d, x, z, base, r, tall, seed):
    """A slim round tower under a small copper cap."""
    r0 = random.Random(seed)
    st, cu, au = (STONE, STONE_DARK), (COPPER, COPPER_DARK), (GOLD, GOLD_DARK)
    top = base + tall
    solid(d, x, z, [(base - 14, r * 1.1, *st), (base + tall * 0.6, r, *st), (base + tall * 0.61, r * 1.18, *st), (base + tall * 0.64, r * 1.18, *st), (base + tall * 0.65, r * 0.86, *st), (top, r * 0.84, *st), (top + 0.3, r * 1.12, *st), (top + 1.2, r * 1.12, *st)]
          + [(top + 1.2 + r * 1.5 * math.sin(t * math.pi / 20), r * math.cos(t * math.pi / 20), *cu) for t in range(9)] + [(top + 1.2 + r * 1.7, r * 0.12, *au), (top + 1.2 + r * 3.0, 0.02, *au)], seed=seed)
    for q in range(int(tall / 9)):
        shaft = r if 7.6 + q * 9 < tall * 0.62 else r * 0.84         # it narrows above the collar
        rounds(d, x, z, shaft * 0.96, base + 4 + q * 9, base + 7.6 + q * 9, 8, 0.7, r0, 0.30)


def hall(d, x, z, base, w, dep, tall, seed, roof=True):
    """A plain hall: arcaded front, one side in view, a low copper roof or a flat one."""
    r0 = random.Random(seed)
    f = haze(z)
    x0, x1 = x - w / 2, x + w / 2
    front, side = 0.16 + 0.95 * light(0, 0, -1) + 0.12 * (seed % 7 / 6 - 0.5), 0.12 + 1.10 * (light(1, 0, 0) if x < 0 else light(-1, 0, 0))
    top = base + tall
    edge = x1 if x < 0 else x0
    d.polygon([project(edge, base - 16, z), project(edge, base - 16, z + dep), project(edge, top, z + dep), project(edge, top, z)], fill=lerp(lerp(STONE_DARK, STONE, side), AIR, f))
    tones = max(1, int(w / 7))
    for k in range(tones):
        a, b = x0 + w * k / tones, x0 + w * (k + 1) / tones
        d.polygon([project(a, base - 16, z), project(b, base - 16, z), project(b, top, z), project(a, top, z)], fill=lerp(lerp(STONE_DARK, STONE, front + 0.10 * (noise(a * 0.3 + seed, seed) - 0.5)), AIR, f))
    bays, floors = max(2, int(w / 4.6)), max(1, int(tall / 8.5))
    for q in range(floors):
        y0 = base + 1.2 + q * tall / floors
        y1 = y0 + tall / floors * (0.66 if q else 0.72)
        for k in range(bays):
            window(d, arch(x0 + w * (k + 0.5) / bays, w / bays * 0.27, y0, y1, z), z, not DAY and r0.random() < 0.34, F / z * (y1 - y0) * 1.3)
        yc = base + (q + 1) * tall / floors
        d.polygon([project(x0 - 0.5, yc - 0.9, z), project(x1 + 0.5, yc - 0.9, z), project(x1 + 0.5, yc, z), project(x0 - 0.5, yc, z)], fill=lerp(lerp(STONE_DARK, STONE, front + 0.22), AIR, f))
    if roof:
        hip = min(w * 0.28, 9)
        lam = 0.20 + 0.95 * light(0, 0.80, -0.6)
        d.polygon([project(x0 - 0.6, top, z), project(x1 + 0.6, top, z), project(x1 - hip, top + hip * 0.62, z + dep * 0.5), project(x0 + hip, top + hip * 0.62, z + dep * 0.5)], fill=lerp(lerp(COPPER_DARK, COPPER, lam), AIR, f))
    else:
        for k in range(int(w / 1.5) + 1):
            bx = x0 + k * 1.5
            d.polygon([project(bx - 0.25, top, z), project(bx + 0.25, top, z), project(bx + 0.25, top + 1.6, z), project(bx - 0.25, top + 1.6, z)], fill=lerp(lerp(STONE_DARK, STONE, front), AIR, f))
        d.polygon([project(x0, top + 1.5, z), project(x1, top + 1.5, z), project(x1, top + 2.1, z), project(x0, top + 2.1, z)], fill=lerp(lerp(STONE_DARK, STONE, front + 0.2), AIR, f))


def bush(d, cx, cy, p, z, key):
    """One tree or shrub, p its width on the picture: lobes of leaves lit from the left."""
    rr = random.Random(key)
    f = haze(z)
    tone = rr.uniform(0.75, 1.15)
    d.ellipse([cx - p * 0.8, cy - p * 0.55, cx + p * 0.8, cy + p * 0.6], fill=lerp(LEAF_DARK, AIR, f))
    size = max(2.2 * S, min(9 * S, p * 0.06))
    for _ in range(int(min(420, 2.3 * (p / size) ** 2))):
        a, q = rr.uniform(0, 6.2832), math.sqrt(rr.random())
        ex, ey = q * math.cos(a), q * math.sin(a)
        bump = 0.35 * (noise(ex * 3.1 + key % 97, ey * 3.1) - 0.5)
        t = (0.16 + 0.95 * light(0.9 * ex, 0.75 * ey + 0.25, -math.sqrt(1 - q * q) * 0.8) + bump) * tone + rr.uniform(-0.07, 0.07)
        col = lerp(LEAF_DARK, LEAF, t * 1.2)
        if t > 0.62:
            col = lerp(col, TIP, (t - 0.62) * 1.4)
        qx, qy, s = cx + ex * p, cy - ey * p * 0.78, size * rr.uniform(0.7, 1.4)
        d.polygon([(qx - s, qy), (qx - s * 0.1, qy - s * 0.7), (qx + s, qy + s * 0.15), (qx, qy + s * 0.7)], fill=lerp(col, AIR, f))


def rim(a):
    """The headland's edge at angle a, pi at the left and 0 at the right: its place and the height of its top."""
    hx, hz, hw, hd = HEAD
    return hx + hw * math.cos(a), hz - hd * math.sin(a), (36 + 27 * noise(a * 2.3 + 5.2, 1) + 7 * noise(a * 9, 5)) * (0.30 + 0.70 * smooth(0, 0.55, math.pi - a)) * (0.62 + 0.38 * smooth(0.35, 1.0, a))


def rock(a, t):
    """A point of the rock wall: t is 0 at the lake and 1 at the edge."""
    x, z, top = rim(a)
    h = t * top
    out = 15 * (fbm(a * 5.0 + 3, h * 0.030, 3) - 0.5) + 6 * (fbm(a * 24 + 9, h * 0.10 + 7, 3) - 0.5) + 10 * (1 - t) ** 2.2
    out += 2.6 * math.sin(h * 0.55 + 5 * noise(a * 6, 2)) * noise(a * 9 + 4, h * 0.05)
    return x + out * math.cos(a), h - 1.5, z - out * math.sin(a)


# The falls: angle along the edge, width, and how far down from the edge each one starts.
FALLS = [(2.56, 4.5, 0.16), (2.33, 10.0, 0.06), (2.12, 4.0, 0.30), (1.90, 15.0, 0.05), (1.70, 5.0, 0.24), (1.50, 8.0, 0.09), (1.31, 12.0, 0.06), (1.13, 4.0, 0.28), (0.93, 7.0, 0.10)]


def headland(d):
    """The rock wall, lit by its own relief, green on its ledges and dark behind the falls."""
    cols, rows = 1500, 210
    grid = [[rock(math.pi * (1 - c / cols), r / rows) for c in range(cols + 1)] for r in range(rows + 1)]
    for c in sorted(range(cols), key=lambda c: -grid[0][c][2]):
        a = math.pi * (1 - (c + 0.5) / cols)
        wet = max(math.exp(-((a - fa) * 205 / (w * 0.9)) ** 2) for fa, w, _ in FALLS)
        for r in range(rows):
            p, q, s, u = grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]
            e, g = [q[i] - p[i] for i in range(3)], [u[i] - p[i] for i in range(3)]
            nx, ny, nz = g[1] * e[2] - g[2] * e[1], g[2] * e[0] - g[0] * e[2], g[0] * e[1] - g[1] * e[0]
            m = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            if nz > 0:
                nx, ny, nz = -nx, -ny, -nz
            nx, ny, nz = nx / m, ny / m, nz / m
            t = 0.10 + 1.0 * light(nx, ny, nz) + 0.34 * (fbm(a * 34 + 3, r * 0.10, 4) - 0.5) + 0.22 * (fbm(a * 14 + 2 * noise(a * 5, r * 0.02), r * 0.42, 3) - 0.5)
            col = lerp(ROCK_DARK, ROCK, t * (1 - 0.55 * wet))
            green = smooth(0.44, 0.62, fbm(a * 11 + 20, r * 0.030, 5) + 0.30 * max(0.0, ny) + 0.16 * smooth(0.7, 1, r / rows) - 0.25 * wet)
            col = lerp(col, lerp(LEAF_DARK, LEAF, t * 1.1 + 0.42 * (fbm(a * 210, r * 0.45, 2) - 0.5)), green * 0.9)
            col = lerp(col, AIR, haze(p[2]))
            d.polygon([project(*p), project(*q), project(*s), project(*u)], fill=col, outline=col)


def falls(img):
    """Strands of falling water; gives back the mist they raise, to lay over the finished lake."""
    r0 = random.Random(21)
    d = ImageDraw.Draw(img)
    cloud = Image.new("L", (W // 8, H // 8), 0)
    cd = ImageDraw.Draw(cloud)
    for fa, w, start in FALLS:
        x, z = rim(fa)[:2]
        body = []                                         # the sheet behind the strands, worn at its sides
        for s in range(25):
            ph = rock(fa, (1 - start) * (0.97 - 0.97 * s / 24))[1]
            half = w * 0.5 * (1 + 0.45 * (s / 24) ** 1.6)
            q = z - 4.0 - 7.0 * math.sqrt(s / 24)
            left = x - half * (0.80 + 0.30 * noise(s * 0.8 + fa * 31, 2))
            right = x + half * (0.80 + 0.30 * noise(s * 0.8 + fa * 31, 9))
            body.append((project(left, ph, q), project(right, ph, q)))
        for (la, ra), (lb, rb) in zip(body, body[1:]):
            d.polygon([la, ra, rb, lb], fill=lerp(lerp(FALL_DARK, ROCK_DARK, 0.22), AIR, haze(z) * 0.6))
        n = max(14, int(w * F / z / (1.7 * S)))
        for k in sorted(range(n), key=lambda k: r0.random()):
            u = (k + 0.5) / n * 2 - 1
            thick = r0.uniform(0.45, 1.0) * (1 - 0.45 * u * u)
            end = r0.uniform(0.0, 0.06) + 0.25 * r0.random() ** 5
            t0 = 1 - start - 0.10 * abs(u) ** 3 * r0.random() + 0.05 * (noise(u * 4 + fa * 13, 6) - 0.5)
            pts = []
            for s in range(15):
                t = t0 + (end - t0) * s / 14
                ph = rock(fa, max(0.0, t))[1]
                px = x + u * w * 0.5 * (1 + 0.55 * (s / 14) ** 1.6) + 0.14 * w * (noise(k * 0.08 + fa * 9, s * 0.28) - 0.5) * (s / 14)
                pts.append(project(px, ph, z - 4.0 - 7.0 * math.sqrt(s / 14)))
            side = 0.5 + 0.5 * light(-u * 0.9, 0.1, -0.6)
            col = lerp(FALL_DARK, FALL, side * thick + 0.25 * (noise(k * 0.7 + fa * 50, 3) - 0.4))
            wide = max(1, int((1.2 + 3.4 * r0.random() ** 2) * S * 1.4))
            for s in range(14):
                if r0.random() < 0.16 + 0.30 * abs(u) ** 3:         # the rock showing through
                    continue
                d.line([pts[s], pts[s + 1]], fill=lerp(lerp(col, FALL, 0.30 * noise(k * 1.3, s * 0.9 + fa * 9)), AIR, haze(z) * 0.6), width=wide)
        bx, by = project(x, 0, z - 12)
        for _ in range(26):
            rr = r0.uniform(0.4, 1.2) * (w + 4) * F / z
            ox, oy = r0.gauss(0, 0.85) * (w + 4) * F / z, (r0.uniform(-1.1, 0.0) * w - 1) * F / z
            cd.ellipse([(bx + ox - rr) / 8, (by + oy - rr * 0.50) / 8, (bx + ox + rr) / 8, (by + oy + rr * 0.40) / 8], fill=int(r0.uniform(90, 190)))
    cloud = cloud.filter(ImageFilter.GaussianBlur(5 * S)).resize((W, H), Image.BICUBIC)
    return cloud.point(lambda v: int(v * (0.95 if DAY else 0.66)))


def ground(x, z):
    """How high the city's ground stands behind the edge."""
    hx, hz, hw, hd = HEAD
    inside = 1 - math.sqrt(((x - hx) / hw) ** 2 + ((z - hz) / hd) ** 2)
    return 46 + 46 * smooth(0.0, 0.62, inside) - 14 * smooth(60, 170, x)


def city(d):
    """The city, far to near: the great dome, lesser ones, towers, and halls between them."""
    r0 = random.Random(31)
    works = [(424, "dome", -52, 29, 30, 1), (452, "spire", 6, 5.0, 74, 2), (404, "dome", 34, 16, 25, 4), (412, "dome", -122, 15, 20, 5), (440, "dome", 88, 19, 22, 12),
             (380, "spire", 64, 3.4, 38, 6), (374, "dome", -84, 8.5, 17, 7), (368, "dome", -8, 9.5, 16, 8), (392, "spire", -150, 3.2, 30, 9), (372, "dome", 112, 9, 13, 10), (350, "dome", -40, 7, 12, 11),
             (398, "spire", 138, 3.2, 26, 13), (356, "dome", 62, 6.5, 11, 14)]
    for z in (470, 452, 436, 420, 406, 392, 378, 365, 352, 341, 331):
        hx, hz, hw, hd = HEAD
        reach = hw * math.sqrt(max(0.0, 1 - min(1, abs(z - hz) / hd) ** 2)) * 0.90
        x = hx - reach
        while x < min(hx + reach, 146):
            w = r0.uniform(13, 26)
            near = smooth(425, 335, z)
            works.append((z + r0.uniform(-3, 3), "hall", x + w / 2, w, r0.uniform(11, 21) * (1 - 0.35 * near), r0.randrange(1 << 20)))
            x += w + r0.uniform(-2, 7)
    for z, kind, x, size, tall, seed in sorted(works, reverse=True):
        base = ground(x, z)
        if kind == "dome":
            rotunda(d, x, z, base, size, tall, seed)
        elif kind == "spire":
            spire(d, x, z, base, size, tall, seed)
        else:
            hall(d, x, z, base - 2, size, 10, tall, seed, roof=seed % 3 > 0)
        if kind == "hall" and seed % 2:                    # a garden tree or two against the wall
            for k in range(1 + seed % 3):
                tx = x + ((seed >> (k * 3)) % 100 / 100 - 0.5) * size
                p = (2.6 + (seed >> k) % 5 * 0.5) * F / z
                px, py = project(tx, base + 1.0, z - 5)
                bush(d, px, py, p, z, seed + k)


def edge(d):
    """Trees and shrubs along the headland's edge, and trailing down it."""
    r0 = random.Random(63)
    spots = []
    for k in range(330):
        a = math.pi * (k + r0.random()) / 330
        drop = 0 if r0.random() < 0.62 else r0.random() ** 1.6 * 0.5
        if drop and any(abs(a - fa) * 205 < w for fa, w, _ in FALLS):
            continue
        x, h, z = rock(a, 1 - drop)
        spots.append((z, x, h, r0.uniform(1.7, 4.2) * (1 if drop else r0.uniform(1, 1.45)), k))
    for z, x, h, size, k in sorted(spots, reverse=True):
        px, py = project(x, h + size * 0.3, z - 1)
        if any(abs(x - rim(fa)[0]) < w * 0.5 + size and h > rim(fa)[2] * (1 - s) - 3 and s < 0.12 for fa, w, s in FALLS):
            size *= 0.55                                   # low growth only, where the water comes over
        bush(d, px, py, size * F / z, z, 900 + k)


def lamps(img):
    """The light round the lit windows."""
    if not GLOW:
        return img
    for spread, much, blur in ((1.6, 46, 1.6), (4.0, 6, 8.0)):
        m = Image.new("L", (W // 4, H // 4), 0)
        d = ImageDraw.Draw(m)
        for x, y, s in GLOW:
            s *= spread / 4
            d.ellipse([x / 4 - s * 0.5, y / 4 - s * 0.5, x / 4 + s * 0.5, y / 4 + s * 0.5], fill=much)
        img = Image.composite(Image.new("RGB", (W, H), LAMP), img, m.filter(ImageFilter.GaussianBlur(blur * 4 * S)).resize((W, H), Image.BICUBIC))
    return img


def lake(img):
    """The lake: the picture above the shore turned over and broken by ripples, over its own colour."""
    shore = int(HZ + F * EYE / 330)
    deep = H - shore
    flip = img.crop((0, max(0, shore - deep), W, shore)).transpose(Image.FLIP_TOP_BOTTOM)
    if flip.height < deep:
        tall = Image.new("RGB", (W, deep), SKY[0][1])
        tall.paste(flip, (0, 0))
        flip = tall
    far = Image.new("L", (1, 64))
    for j in range(64):
        far.putpixel((0, j), int(255 * smooth(0.10, 0.45, j / 63)))
    soft = flip.resize((W // 4, deep // 4), Image.BOX).filter(ImageFilter.GaussianBlur(7 * S)).resize((W, deep), Image.BICUBIC)
    flip = Image.composite(soft, flip.filter(ImageFilter.GaussianBlur(6 * S)), far.resize((W, deep), Image.BICUBIC))
    cw = W // 84
    mesh, y = [], 0
    edges = []
    while y < deep:                                        # rows thicken toward the viewer
        edges.append(y)
        y += max(2, int((y + F * EYE / 330) * 0.022))
    edges.append(deep)

    def bend(x, row):
        z = F * EYE / (row + F * EYE / 330)
        wx = (x - CX) * z / F
        n1 = fbm(wx * 0.30 + 7, z * 1.15, 3) - 0.5
        n2 = fbm(wx * 0.55 + 40, z * 2.1 + 9, 2) - 0.5
        k = smooth(0, 0.30 * deep, row)
        return min(W - 1, max(0, x + (10 + 70 * k) * S * n2 * 2)), min(deep - 1, max(0, row + (12 + 190 * k) * S * n1))

    for ya, yb in zip(edges, edges[1:]):
        for c in range(0, W, cw):
            xb = min(W, c + cw)
            q = [bend(c, ya), bend(c, yb), bend(xb, yb), bend(xb, ya)]
            mesh.append(((c, ya, xb, yb), tuple(v for p in q for v in p)))
    water = flip.transform((W, deep), Image.MESH, mesh, Image.BILINEAR)
    own = Image.new("RGB", (1, 256))
    keep = Image.new("L", (1, 256))
    for j in range(256):
        own.putpixel((0, j), lerp(SHALLOW, DEEP, (j / 255) ** 0.55))
        keep.putpixel((0, j), int(255 * (0.20 + 0.50 * smooth(0, 1, j / 255))))
    water = Image.composite(own.resize((W, deep), Image.BICUBIC), water, keep.resize((W, deep), Image.BICUBIC))
    d = ImageDraw.Draw(water)
    r0 = random.Random(8)
    for k in range(3400):                                  # ripples: thin lenses, longer and wider apart near the viewer
        row = deep * (k + r0.random()) / 3400
        row = deep * (row / deep) ** 1.35
        size = (row + F * EYE / 330) / deep
        x, long, tall = r0.uniform(-0.05, 1.05) * W, r0.uniform(60, 420) * S * (0.10 + size), r0.uniform(1.6, 8.5) * S * (0.16 + size)
        g = noise(x / W * 5 + 3, row / deep * 7)
        up = r0.random() < 0.55
        here = water.getpixel((int(min(W - 1, max(0, x))), int(min(deep - 1, row))))
        tone = lerp(here, GLINT if up else DEEP, (0.04 + 0.30 * g * g) if up else 0.05 + 0.18 * (1 - g))
        d.polygon([(x - long, row), (x - long * 0.3, row - tall), (x + long * 0.4, row - tall * 0.8), (x + long, row), (x + long * 0.3, row + tall * 0.7), (x - long * 0.4, row + tall)], fill=tone)
    if not DAY:                                            # the moon's path
        for k in range(900):
            row = deep * (k / 900) ** 1.2
            size = (row + F * EYE / 330) / deep
            x = MX + r0.gauss(0, 1) * (30 + 190 * size) * S
            long, tall = r0.uniform(14, 90) * S * (0.2 + size), r0.uniform(1.5, 5) * S * (0.3 + size)
            d.polygon([(x - long, row), (x, row - tall), (x + long, row), (x, row + tall)], fill=lerp(DEEP, rgb("#b4c8ea"), r0.uniform(0.35, 0.85)))
    img.paste(water, (0, shore))
    return img


def boats(img):
    """Two covered boats crossing, each with its reflection."""
    d = ImageDraw.Draw(img)
    for x, z, long, way, cloth in ((-30.0, 118.0, 9.0, 1, "#b4513f"), (46.0, 176.0, 8.0, -1, "#c99a3c")):
        u, (bx, by) = F / z, project(x, 0, z)
        hull, sail = lerp(rgb("#5a3f2c"), rgb("#0a0f1e"), 0 if DAY else 0.72), lerp(rgb(cloth), rgb("#141c34"), 0 if DAY else 0.66)
        for flip in (-1, 1):                               # the reflection first
            def at(a, b):
                return bx + a * way * u, by - b * u * (-0.8 if flip < 0 else 1)
            dim = 0.55 if flip < 0 else 0
            here = img.getpixel((int(min(W - 1, max(0, bx))), int(min(H - 1, by + 1.5 * u))))
            body = [at(-long / 2, 1.5), at(-long * 0.40, 0.45), at(-long * 0.25, 0), at(long * 0.28, 0), at(long * 0.44, 0.6), at(long * 0.56, 2.1), at(long * 0.40, 1.0), at(long * 0.2, 0.85), at(-long * 0.3, 0.85)]
            d.polygon(body, fill=lerp(hull, here, dim))
            d.polygon([at(-long * 0.22, 2.3), at(long * 0.16, 2.3), at(long * 0.12, 3.0), at(-long * 0.03, 3.35), at(-long * 0.18, 3.0)], fill=lerp(sail, here, dim))
            for p in (-0.20, 0.14):
                d.line([at(long * p, 0.8), at(long * p, 2.35)], fill=lerp(hull, here, dim), width=max(1, int(0.14 * u)))
            if not DAY:
                lx, ly = at(long * 0.50, 2.4)
                d.ellipse([lx - 0.2 * u, ly - 0.2 * u, lx + 0.2 * u, ly + 0.2 * u], fill=lerp(LAMP, here, dim))
    return img


img = sky()
d = ImageDraw.Draw(img)
hills(d)
woods(d)
city(d)
headland(d)
edge(d)
spray = falls(img)
img = lake(lamps(img))
img = boats(Image.composite(Image.new("RGB", (W, H), MIST), img, spray))
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)
