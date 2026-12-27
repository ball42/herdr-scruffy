#!/usr/bin/env python3
"""Scarif: a chain of atolls from the air, with the tower and the shield's arc, by night or by day.

    python3 scripts/scarif.py [--day] OUT.jpg [W H]

The sea floor is one height field: ring reefs with a lagoon inside, jungle islands and deep
water between. Water colour, sand and surf all come from it, seen from 300 m up, and the trees,
causeways and landing pads stand on it. Night and day share the layout and the side the light
comes from. Drawn at double size and scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "scarif.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.30 * H
EYE = 300.0                       # the viewer's height over the sea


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


# ---- Light and colour. Both scenes are lit from the left.
LX, LY, LZ = -0.70, 0.60, -0.38
if DAY:
    SKY = [(0.0, rgb("#3f86c4")), (0.5, rgb("#7fb9dc")), (0.85, rgb("#bfdfe6")), (1.0, rgb("#dcebe4"))]
    AIR = rgb("#b4d6e0")
    CLOUD, CLOUD_DARK = rgb("#fffdf6"), rgb("#a6c0d2")
    SEA = [(0.0, rgb("#d8eeda")), (0.02, rgb("#a9e3d3")), (0.07, rgb("#62cdc6")), (0.15, rgb("#35adb9")), (0.34, rgb("#2581a6")), (1.0, rgb("#1c5d8e"))]
    SAND, WET = rgb("#f3e3bd"), rgb("#cdbb92")
    CORAL, FOAM, GLINT = rgb("#4c8a7c"), rgb("#f8fdfa"), rgb("#dff3f2")
    LEAF, LEAF_DARK, TIP = rgb("#6fa04a"), rgb("#1a4630"), rgb("#cfdc86")
    DECK, DECK_DARK = rgb("#d9d8cf"), rgb("#66736f")
    TOWER, TOWER_DARK = rgb("#e4e6e0"), rgb("#7c93a2")
    ARC = rgb("#ffffff")
else:
    SKY = [(0.0, rgb("#040818")), (0.5, rgb("#0a1633")), (0.85, rgb("#152a52")), (1.0, rgb("#203c66"))]
    AIR = rgb("#182f54")
    CLOUD, CLOUD_DARK = rgb("#546f9e"), rgb("#0a1430")
    SEA = [(0.0, rgb("#5f9aa4")), (0.02, rgb("#3b838f")), (0.07, rgb("#1f626f")), (0.15, rgb("#124658")), (0.34, rgb("#0c2c48")), (1.0, rgb("#081c38"))]
    SAND, WET = rgb("#6d7a90"), rgb("#465870")
    CORAL, FOAM, GLINT = rgb("#123a44"), rgb("#9fbbd6"), rgb("#8fb0d4")
    LEAF, LEAF_DARK, TIP = rgb("#24474a"), rgb("#040d16"), rgb("#6a8f9a")
    DECK, DECK_DARK = rgb("#73839c"), rgb("#10192c")
    TOWER, TOWER_DARK = rgb("#4c5f82"), rgb("#0f1c36")
    ARC = rgb("#8fd0ff")
LEAF_SOFT, LOW_SKY = rgb("#45714e"), rgb("#aed0d8")       # the leaves' shade and the low sky behind the rail by day
LAMP = rgb("#f2b768")
THICK = 0.00017                          # how fast distance fades into the air
MX, MY, MR = 0.085 * W, 0.274 * H, 74 * S                # the moon, just up, below the app's sidebar names
if DAY:
    MX, MY = 0.095 * W, 0.185 * H                        # where the sun's glitter on the sea points
GLOW = []                                                # lamps, for the light round them

# Ring reefs: middle, radius, width of the reef, seed. Islands: middle, half width, half depth, height, seed.
RINGS = [(60, 930, 330, 46, 3), (-1080, 2050, 430, 70, 9), (1250, 2350, 470, 80, 17), (-250, 3500, 560, 110, 23), (-2900, 4400, 800, 170, 31), (3300, 4700, 800, 170, 40), (-620, 330, 260, 40, 52), (640, 250, 250, 40, 61)]
ISLES = [(-80, 650, 175, 92, 44, 1), (345, 905, 78, 74, 26, 2), (40, 1262, 84, 50, 20, 3), (-232, 1105, 58, 46, 15, 4), (262, 1190, 46, 34, 10, 5),
         (-1330, 1780, 190, 110, 60, 6), (-900, 2440, 170, 90, 40, 7), (-1480, 2150, 90, 80, 26, 8), (1020, 1950, 150, 90, 46, 9), (1600, 2560, 190, 110, 70, 10), (1180, 2810, 130, 70, 30, 11),
         (-560, 3120, 170, 100, 50, 12), (150, 3900, 260, 130, 80, 13), (-3300, 3900, 420, 200, 130, 14), (-2500, 5000, 420, 200, 120, 15), (3000, 4100, 380, 180, 120, 16), (1290, 5050, 640, 260, 70, 17),
         (-420, 470, 95, 70, 24, 18), (455, 480, 100, 80, 26, 19), (-150, 235, 70, 34, 14, 20)]
TOWERS = (1290.0, 5000.0)


def haze(z):
    return 1 - math.exp(-z * THICK)


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def aside(sx):
    """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it by day."""
    return smooth(0.62 * W, 0.77 * W, sx) if DAY else 0.0


def light(nx, ny, nz):
    return max(0.0, nx * LX + ny * LY + nz * LZ)


def near(z0, z1):
    """The reefs and islands that matter between two distances."""
    return ([r for r in RINGS if r[1] - r[2] * 1.9 < z1 and r[1] + r[2] * 1.9 > z0],
            [i for i in ISLES if i[1] - i[3] * 3.8 < z1 and i[1] + i[3] * 3.8 > z0])


def floor(x, z, rings, isles):
    """The sea floor or the land at a point, in metres over the water, and whether it's a reef's seaward side."""
    h, sea = -60.0, 1
    for cx, cz, rad, wide, seed in rings:
        dx, dz = x - cx, z - cz
        d = math.hypot(dx, dz) + 1e-6
        if d > rad * 1.9:
            continue
        ca, sa = dx / d, dz / d
        t = d - rad * (1 + 0.5 * (noise(ca * 1.6 + seed, sa * 1.6 + 5) - 0.5) + 0.12 * (noise(ca * 6 + seed, sa * 6 + 9) - 0.5))
        crest = 8.5 * (noise(ca * 3.4 + seed * 1.7, sa * 3.4 + 2) - 0.66)
        if t < 0:
            v = crest - (crest + 8.5) * smooth(0.1 * wide, 2.2 * wide, -t)
        else:
            v = crest - 60 * smooth(0, 2.6 * wide, t) ** 1.4
        if v > h:
            h, sea = v, int(t > -0.1 * wide)
    for cx, cz, rx, rz, top, seed in isles:
        dx, dz = (x - cx) / rx, (z - cz) / rz
        q = math.hypot(dx, dz) + 1e-6
        if q > 3.8:                                        # past the widest shelf, so it never ends in a step
            continue
        q /= 1 + 0.55 * (noise(dx / q * 1.5 + seed * 3.1, dz / q * 1.5 + 4) - 0.5) + 0.18 * (noise(dx / q * 5 + seed, dz / q * 5) - 0.5)
        if q < 1:
            v = 9 * min(1 - q, 0.3) + top * smooth(0.95, 0.30, q) * (0.10 + 1.25 * smooth(0.15, 0.85, fbm(x / rx * 1.7 + seed * 2.3, z / rz * 1.5 + 3, 3)))
        else:
            v = -9 * (q - 1) - 50 * smooth(1.5, 2.6, q)
        h = max(h, v)
    if -30 < h < 6:
        h += 3.4 * (fbm(x * 0.022 + 3, z * 0.022 + 8, 4) - 0.5) * smooth(-30, -4, h)
    return h, sea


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
            back = lerp(base, LOW_SKY, 0.85 * calm * smooth(0.55, 0.90, j / hz))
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
            px[i, j] = lerp(back, lerp(CLOUD_DARK, CLOUD, lit - 0.25 * smooth(0.64, 0.82, dd)), a * (1 - 0.55 * calm) * ((0.90 if DAY else 0.55) * smooth(0.0, 0.10, up) + 0.05))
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


def shield(img):
    """The shield's arc across the sky, brightest near its top."""
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    rise, wide, thick = 0.245 * H, 0.74 * W, (2.2 if DAY else 2.6) * S
    for k in range(500):
        a, b = math.pi * k / 500, math.pi * (k + 1) / 500
        p = [(0.60 * W - (wide + s) * math.cos(t), HZ - (rise + s) * math.sin(t)) for t, s in ((a, thick), (b, thick), (b, -thick), (a, -thick))]
        d.polygon(p, fill=int((125 if DAY else 225) * math.sin(a) ** 1.2))
    for spread, much in ((10, 0.30), (46, 0.20)) if DAY else ((9, 0.46), (60, 0.30)):
        band = Image.new("L", (max(1, W // 8), max(1, H // 8)), 0)
        pts = [((0.60 * W - wide * math.cos(math.pi * k / 200)) / 8, (HZ - rise * math.sin(math.pi * k / 200)) / 8) for k in range(201)]
        ImageDraw.Draw(band).line(pts, fill=255, width=max(1, int(spread * 2.2 * S / 8 + 0.5)))
        band = band.filter(ImageFilter.GaussianBlur(spread * 1.1 * S / 8)).resize((W, H), Image.BICUBIC)
        img = Image.composite(Image.new("RGB", (W, H), ARC), img, band.point(lambda v: int(v * much)))
    return Image.composite(Image.new("RGB", (W, H), ARC), img, m)


def sea(img):
    """The water, sand and land cover from the floor's height, with surf, coral, cloud shadow and glitter."""
    w = 3024
    top = int(HZ)
    n = max(2, round((H - top) * w / W))
    im = Image.new("RGB", (w, n))
    px = im.load()
    mx, mz = (MX - CX) / F, (HZ - MY) / F                  # where the light's reflection falls
    for j in range(n):
        dy = (j + 0.5) / n * (H - top) / F
        z = EYE / dy
        step = z * dy * 0.02
        rings, isles = near(z - step, z + step)
        f = haze(z)
        fine = smooth(5000, 900, z)
        for i in range(w):
            u = ((i + 0.5) / w * W - CX) / F
            calm = aside((i + 0.5) / w * W)                # shoaler water and less surf, wet sand for dry
            x = u * z
            h, out = floor(x, z, rings, isles)
            if h > 0:
                c = lerp(WET, SAND, (h / 0.7 + 0.3 * (noise(x * 0.15, z * 0.15) - 0.5)) * (1 - 0.5 * calm))
                c = lerp(c, FOAM, 0.5 * (1 - 0.6 * calm) * smooth(0.16, 0.0, h))
                c = lerp(c, lerp(LEAF_DARK, LEAF, 0.15 + 0.4 * (noise(x * 0.08, z * 0.08) - 0.3)), smooth(1.15, 1.75, h + 0.5 * (noise(x * 0.5, z * 0.5) - 0.5)))
            else:
                c = ramp(SEA, max(-h / 60 * (1 - 0.70 * calm), 0.05 * calm))
                if h > -12:
                    mott = smooth(0.50, 0.66, fbm(x * 0.045 + 50, z * 0.045 + 20, 4)) * smooth(0, -1.6, h) * smooth(-12, -6, h)
                    c = lerp(c, CORAL, 0.50 * mott)
                swell = fbm(x * 0.012 + 0.006 * z, z * 0.05, 4) - 0.5
                c = lerp(c, GLINT if swell > 0 else SEA[-1][1], (0.30 if swell > 0 else 0.45) * abs(swell) * fine)
                gx, gy = (u - mx) / (0.17 if DAY else 0.10), (dy - mz) / (0.22 if DAY else 0.17)
                gl = math.exp(-gx * gx - gy * gy) * smooth(0.44, 0.74, fbm(x * 0.10, z * 0.16, 3))
                c = lerp(c, FOAM, (0.55 if DAY else 0.60) * gl)
                if out and h > -7:
                    surf = math.exp(-((h + 1.6) / 1.1) ** 2) * smooth(0.34, 0.60, fbm(x * 0.055 + 9, z * 0.055, 4))
                    c = lerp(c, FOAM, 0.92 * (1 - 0.6 * calm) * surf)
                elif h > -0.25:
                    c = lerp(c, FOAM, 0.5 * (1 - 0.6 * calm) * smooth(-0.25, 0.0, h))
            if -4 < h <= 1.5 and isles and floor(x - 11, z - 4, rings, isles)[0] > 2.0:      # under the trees' shade
                c = lerp(c, LEAF_DARK, 0.42)
            shade = smooth(0.52, 0.66, fbm(x * 0.0016 + 4, z * 0.0011 + 9, 4))
            c = lerp(c, SEA[-1][1], (0.34 if DAY else 0.25) * (1 - 0.6 * calm) * shade)
            px[i, j] = lerp(c, AIR, f)
    img.paste(im.resize((W, H - top), Image.BICUBIC), (0, top))
    d = ImageDraw.Draw(img)
    r0 = random.Random(8)
    for k in range(5200):                                  # ripples: short lenses, larger toward the viewer
        row = (k + r0.random()) / 5200
        y, x = top + 4 * S + (H - top) * row ** 1.2, r0.random() * W
        size = 0.10 + 0.9 * (y - top) / (0.7 * W * 0.65)
        here = img.getpixel((int(min(W - 1, x)), int(min(H - 1, y))))
        if here[2] < here[1] + (2 if DAY else 4):
            continue
        long, tall = r0.uniform(12, 46) * S * size, r0.uniform(1.0, 3.2) * S * size
        g = r0.uniform(0.04, 0.22)
        tilt = r0.uniform(-0.4, 0.1) * tall
        d.polygon([(x - long, y + tilt), (x, y - tall), (x + long, y - tilt), (x, y + tall * 0.6)], fill=lerp(here, GLINT if r0.random() < 0.65 else SEA[-1][1], g))
    return img


def tower(d):
    """The tower on its far island: a tapered shaft with fins, a broad ring near its head and a dish on top."""
    x, z = TOWERS
    f = haze(z) * (0.80 if DAY else 0.62)

    def band(y0, y1, w0, w1, tint=0.0):
        for k in range(14):
            a, b = -1 + 2 * k / 14, -1 + 2 * (k + 1) / 14
            m = (a + b) / 2
            lit = light(m, 0.2, -math.sqrt(max(0, 1 - m * m))) * 1.1 + tint
            d.polygon([project(x + a * w0, y0, z), project(x + b * w0 + 1, y0, z), project(x + b * w1 + 1, y1, z), project(x + a * w1, y1, z)], fill=lerp(lerp(TOWER_DARK, TOWER, lit), AIR, f))

    band(20, 90, 190, 150, -0.1)
    band(90, 110, 160, 160, 0.1)
    for side in (-1, 1):
        d.polygon([project(x + side * 150, 100, z), project(x + side * 40, 100, z), project(x + side * 34, 560, z)], fill=lerp(lerp(TOWER_DARK, TOWER, 0.55 if side < 0 else 0.1), AIR, f))
    for y0, y1, w0, w1 in ((100, 420, 78, 56), (420, 440, 64, 64), (440, 760, 54, 42), (760, 778, 52, 52), (778, 960, 42, 40)):
        band(y0, y1, w0, w1)
    band(960, 985, 60, 150, -0.15)
    band(985, 1012, 156, 156, 0.12)
    band(1012, 1050, 110, 70, -0.05)
    band(1050, 1085, 40, 34)
    band(1085, 1110, 30, 84, 0.1)
    d.line([project(x, 1110, z), project(x, 1215, z)], fill=lerp(TOWER, AIR, f), width=max(1, int(4 * S)))
    if not DAY:
        r0 = random.Random(5)
        for _ in range(230):
            y = r0.uniform(120, 1040)
            half = 48 if y < 960 else 130
            px, py = project(x + r0.uniform(-0.85, 0.85) * half * (1.25 - 0.4 * y / 960 if y < 960 else 1), y, z)
            s = r0.uniform(1.0, 2.0) * S
            d.rectangle([px - s, py - s, px + s, py + s], fill=lerp(LAMP, AIR, r0.uniform(0.1, 0.6)))
        for k in range(26):
            px, py = project(x - 150 + 300 * k / 25, 998, z)
            d.rectangle([px - 1.6 * S, py - 1.4 * S, px + 1.6 * S, py + 1.4 * S], fill=LAMP)
        px, py = project(x, 1215, z)
        GLOW.append((px, py, 26 * S))


def bush(d, cx, cy, p, z, key):
    """One tree or shrub, p its width on the picture: lobes of leaves lit from the left."""
    rr = random.Random(key)
    f = haze(z)
    tone = rr.uniform(0.55, 1.15)
    warm = rr.uniform(-0.10, 0.22)
    dark = lerp(LEAF_DARK, LEAF_SOFT, aside(cx))
    d.ellipse([cx - p * 1.1, cy - p * 0.55, cx + p * 1.1, cy + p * 1.25], fill=lerp(dark, AIR, f))
    size = max(2.2 * S, min(9 * S, p * 0.06))
    for _ in range(int(min(420, 2.3 * (p / size) ** 2))):
        a, q = rr.uniform(0, 6.2832), math.sqrt(rr.random())
        ex, ey = q * math.cos(a), q * math.sin(a)
        bump = 0.35 * (noise(ex * 3.1 + key % 97, ey * 3.1) - 0.5)
        t = (0.16 + 0.95 * light(0.9 * ex, 0.75 * ey + 0.25, -math.sqrt(1 - q * q) * 0.8) + bump) * tone + rr.uniform(-0.07, 0.07)
        col = lerp(dark, lerp(LEAF, TIP if warm > 0 else dark, abs(warm)), t * 1.2)
        if t > 0.62:
            col = lerp(col, TIP, (t - 0.62) * 1.0)
        qx, qy, s = cx + ex * p, cy - ey * p * 0.78, size * rr.uniform(0.7, 1.4)
        d.polygon([(qx - s, qy), (qx - s * 0.1, qy - s * 0.7), (qx + s, qy + s * 0.15), (qx, qy + s * 0.7)], fill=lerp(col, AIR, f))


def palm(d, x, h, z, tall, key):
    """A palm at the beach, its trunk leaning over the water."""
    rr = random.Random(key)
    u, f = F / z, haze(z)
    lean = rr.uniform(-0.45, 0.45) * tall
    bx, by = project(x, h, z)
    tx, ty = bx + lean * u, by - tall * u * 0.82
    d.line([(bx, by), (bx + lean * u * 0.35, by - tall * u * 0.45), (tx, ty)], fill=lerp(lerp(LEAF_DARK, SAND, 0.4), AIR, f), width=max(1, int(0.55 * u)))
    for k in range(9):
        a = 6.2832 * (k + rr.random() * 0.6) / 9
        ex, ey = math.cos(a) * tall * 0.46 * u, (math.sin(a) * 0.26 + 0.10) * tall * u
        mx, my = tx + ex * 0.55, ty + ey * 0.4 - 0.10 * tall * u
        nx, ny = 0.07 * tall * u * -math.sin(a), 0.07 * tall * u
        col = lerp(lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(bx)), LEAF, 0.45 + 0.5 * light(math.cos(a), 0.6, math.sin(a)) + rr.uniform(-0.1, 0.15)), AIR, f)
        d.polygon([(tx, ty), (mx - nx, my - ny), (tx + ex, ty + ey), (mx + nx, my + ny)], fill=col)


def pad(d, x, z, rad, h, seed):
    """A round landing pad on piles, with a low block at its edge and lamps round it."""
    f = haze(z)
    ring = [(x + rad * math.cos(k * math.pi / 24), z + rad * math.sin(k * math.pi / 24)) for k in range(48)]
    for k in range(10):
        a = 2 * math.pi * k / 10
        ax, az = x + rad * 0.8 * math.cos(a), z + rad * 0.8 * math.sin(a)
        d.line([project(ax, h, az), project(ax, 0, az)], fill=lerp(DECK_DARK, AIR, f), width=max(1, int(1.1 * F / z)))
    for k in range(48):                                    # the rim's thickness
        (ax, az), (bx, bz) = ring[k], ring[(k + 1) % 48]
        if az + bz < 2 * z:
            lit = 0.2 + 0.7 * light((ax - x) / rad, 0, (az - z) / rad)
            d.polygon([project(ax, h, az), project(bx, h, bz), project(bx, h - 2.6, bz), project(ax, h - 2.6, az)], fill=lerp(lerp(DECK_DARK, DECK, lit), AIR, f))
    for k, (size, tone) in enumerate(((1, 0.82), (0.90, 0.64), (0.86, 0.90), (0.50, 0.70), (0.46, 0.88))):
        d.polygon([project(x + (a - x) * size, h, z + (b - z) * size) for a, b in ring], fill=lerp(lerp(DECK_DARK, DECK, tone), AIR, f))
    for k in range(12 if not DAY else 0):
        a = 2 * math.pi * (k + 0.5) / 12
        px, py = project(x + rad * 0.95 * math.cos(a), h + 0.6, z + rad * 0.95 * math.sin(a))
        s = 0.42 * F / z
        d.ellipse([px - s, py - s * 0.8, px + s, py + s * 0.8], fill=LAMP)
        GLOW.append((px, py, 7 * s))


def block(d, x, z, h, w, dep, tall):
    """A low flat-roofed building."""
    f = haze(z)
    x0, x1, z0, z1 = x - w / 2, x + w / 2, z - dep / 2, z + dep / 2
    top = h + tall
    side = x0 if x0 > 0 else x1
    if x0 > 0 or x1 < 0:
        d.polygon([project(side, h, z0), project(side, h, z1), project(side, top, z1), project(side, top, z0)], fill=lerp(lerp(DECK_DARK, DECK, 0.85 if x0 > 0 else 0.1), AIR, f))
    d.polygon([project(x0, h, z0), project(x1, h, z0), project(x1, top, z0), project(x0, top, z0)], fill=lerp(lerp(DECK_DARK, DECK, 0.42), AIR, f))
    d.polygon([project(x0, top, z0), project(x1, top, z0), project(x1, top, z1), project(x0, top, z1)], fill=lerp(lerp(DECK_DARK, DECK, 0.95), AIR, f))
    n = max(2, int(w / 3.5))
    for k in range(n):
        a = x0 + w * (k + 0.25) / n
        q = [project(a, h + tall * 0.35, z0), project(a + w / n * 0.5, h + tall * 0.35, z0), project(a + w / n * 0.5, h + tall * 0.72, z0), project(a, h + tall * 0.72, z0)]
        lit = not DAY and (k * 7 + int(x)) % 3 > 0
        d.polygon(q, fill=LAMP if lit else lerp(DECK_DARK, AIR, f))
        if lit:
            GLOW.append(((q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, 2.4 * F / z))


def way(d, a, b, h=5.0, wide=5.0):
    """One short length of causeway from a to b, on a pair of piles."""
    (ax, az), (bx, bz) = a, b
    long = math.hypot(bx - ax, bz - az) or 1
    nx, nz = -(bz - az) / long * wide / 2, (bx - ax) / long * wide / 2
    f = haze((az + bz) / 2)
    shade = lerp(lerp(SEA[-1][1], DECK_DARK, 0.4), AIR, f)
    for s in (-1, 1):
        d.line([project(ax + s * nx, h, az + s * nz), project(ax + s * nx, 0, az + s * nz)], fill=shade, width=max(1, int(0.8 * F / az)))
    s = 1 if nz < 0 else -1                                # the edge toward the viewer
    d.polygon([project(ax + s * nx, h, az + s * nz), project(bx + s * nx, h, bz + s * nz), project(bx + s * nx, h - 1.6, bz + s * nz), project(ax + s * nx, h - 1.6, az + s * nz)], fill=lerp(lerp(DECK_DARK, DECK, 0.25), AIR, f))
    d.polygon([project(ax + nx, h, az + nz), project(bx + nx, h, bz + nz), project(bx - nx, h, bz - nz), project(ax - nx, h, az - nz)], fill=lerp(lerp(DECK_DARK, DECK, 0.9), AIR, f))


def shades(img):
    """The causeways' and pads' shadows on the water."""
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    for (ax, az), (bx, bz) in WAYS:
        long = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / long * 2.5, (bx - ax) / long * 2.5
        d.polygon([project(px + 6, 0, pz + 2) for px, pz in ((ax + nx, az + nz), (bx + nx, bz + nz), (bx - nx, bz - nz), (ax - nx, az - nz))], fill=110)
    for x, z, rad, h, _ in PADS:
        d.polygon([project(x + h + rad * math.cos(k * math.pi / 24), 0, z + 3 + rad * math.sin(k * math.pi / 24)) for k in range(48)], fill=120)
    return Image.composite(Image.new("RGB", (W, H), SEA[-1][1]), img, m.filter(ImageFilter.GaussianBlur(2 * S)))


PADS = [(92, 800, 26, 8, 1), (205, 985, 20, 8, 2), (-95, 900, 22, 8, 3), (-205, 985, 15, 7, 4), (1130, 2130, 42, 12, 5), (-1150, 1960, 40, 12, 6)]
WAYS = [((45, 705), (92, 800)), ((92, 800), (205, 985)), ((205, 985), (300, 935)), ((92, 800), (-95, 900)), ((-95, 900), (-205, 985)), ((-205, 985), (-228, 1080)), ((205, 985), (255, 1170)),
        ((1060, 2000), (1130, 2130)), ((1130, 2130), (1500, 2480)), ((-1250, 1840), (-1150, 1960)), ((-1150, 1960), (-960, 2360))]
BLOCKS = [(70, 712, 5, 26, 14, 9), (22, 700, 6, 18, 12, 7), (322, 915, 5, 22, 14, 8), (-226, 1092, 4, 16, 10, 7), (262, 1178, 4, 16, 10, 7), (1040, 1985, 6, 50, 24, 16), (-1270, 1825, 6, 46, 24, 15)]


def land(d):
    """Everything that stands on the islands and the water, far to near."""
    r0 = random.Random(17)
    things = []
    plots = [(cx, cz, rx, rz, 0.0, 1.3) for cx, cz, rx, rz, _, _ in ISLES] + [(cx, cz, rad, rad, 0.70, 1.36) for cx, cz, rad, _, _ in RINGS]
    for cx, cz, rx, rz, inner, outer in plots:
        rings, isles = near(cz - rz * outer, cz + rz * outer)
        gap = max(5.0, cz * 0.0044)                       # trees stand further apart, and larger, in the distance
        for _ in range(int(3.1416 * rx * rz * (outer ** 2 - inner ** 2) / gap ** 2 * 1.9)):
            a, q = r0.uniform(0, 6.2832), math.sqrt(r0.uniform(inner ** 2, outer ** 2))
            x, z = cx + rx * q * math.cos(a), cz + rz * q * math.sin(a)
            if z < 150 or inner and any(math.hypot((x - i[0]) / i[2], (z - i[1]) / i[3]) < 1.3 for i in isles):
                continue
            h = floor(x, z, rings, isles)[0]
            if any(abs(x - b[0]) < b[3] * 0.62 and -12 < b[1] - z < b[4] * 0.8 + 4 or abs(x - b[0]) < b[3] * 0.6 and 0 <= b[1] - z < 16 for b in BLOCKS):
                continue
            size = gap * r0.uniform(0.42, 0.80) * (1.75 if r0.random() < 0.10 else 1) * (0.55 + 0.45 * smooth(1.5, 5, h))
            key = r0.randrange(1 << 20)
            if h > 1.6:
                things.append((z, 0, "bush", x, h, size, key))
            elif 0.7 < h and cz < 1500 and r0.random() < 0.55:
                things.append((z, 0, "palm", x, h, r0.uniform(9, 14), key))
    for a, b in WAYS:
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 9))
        for k in range(n):
            p, q = [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in (k, k + 1)]
            things.append((max(p[1], q[1]), 1, "way", p, q) if p[1] >= q[1] else (max(p[1], q[1]), 1, "way", q, p))
    things += [(p[1], 2, "pad", *p) for p in PADS] + [(b[1], 2, "block", *b) for b in BLOCKS]
    for t in sorted(things, key=lambda t: (-t[0], t[1])):
        z, kind = t[0], t[2]
        if kind == "bush":
            px, py = project(t[3], t[4] + t[5] * 0.4, z)
            p = t[5] * F / z
            if -p < px < W + p and py < H + p:
                bush(d, px, py, p, z, t[6])
        elif kind == "palm":
            palm(d, t[3], t[4], z, t[5], t[6])
        elif kind == "way":
            way(d, t[3], t[4])
        elif kind == "pad":
            pad(d, *t[3:])
        else:
            x, bz, h, w, dep, tall = t[3:]
            block(d, x, bz, h, w, dep, tall)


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


img = shield(sky())
img = shades(sea(img))
d = ImageDraw.Draw(img)
tower(d)
land(d)
img = lamps(img)
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)
