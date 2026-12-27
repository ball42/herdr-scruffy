#!/usr/bin/env python3
"""Lothal: a farm among stone towers on a grass plain, by night or by day.

    python3 scripts/lothal.py [--day] OUT.jpg [W H]

The plain is one height field, height(x, z), drawn far to near; the towers and
the farm's domes are turned solids standing on it, throwing real shadows, and
the grass is blades combed by one wind. Night and day share the layout and the
side the light comes from. Drawn at double size and scaled down. Seeded, Pillow
only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "lothal.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.55 * H
EYE = 2.0                         # the viewer's height over the plain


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


def fbm(x, y, octaves):
    total, k, norm = 0, 1, 0
    for _ in range(octaves):
        total += k * noise(x, y)
        norm += k
        x, y, k = x * 2.07 + 13.7, y * 2.07 + 5.1, k * 0.5
    return total / norm


# ---- Light and colour. The sun and the moon both stand to the left.
LX, LY, LZ = -0.80, 0.46, 0.38
if DAY:
    SKY = [(0.0, rgb("#5f8fb4")), (0.45, rgb("#9dbac4")), (0.80, rgb("#e0d3b0")), (1.0, rgb("#ecd9ae"))]
    AIR, SUN = rgb("#dccfae"), rgb("#fff0c8")
    CLOUD, CLOUD_DARK = rgb("#fdf3dc"), rgb("#a9b3ba")
    GRASS, GRASS_DARK, TIP = rgb("#d3ae58"), rgb("#5d5026"), rgb("#fbe6a4")
    GREEN = rgb("#93985a")
    STONE, STONE_DARK = rgb("#dcc9a2"), rgb("#6f6657")
    WALL, WALL_DARK = rgb("#f3e6cc"), rgb("#8b7f6e")
    DUST, DUST_DARK = rgb("#d6b98a"), rgb("#8f7648")
    THICK, SHADE = 0.0075, 0.66
else:
    SKY = [(0.0, rgb("#070b18")), (0.45, rgb("#111c34")), (0.80, rgb("#22365a")), (1.0, rgb("#2c456b"))]
    AIR, SUN = rgb("#263d60"), rgb("#c4d6f2")
    CLOUD, CLOUD_DARK = rgb("#7088b4"), rgb("#0d1628")
    GRASS, GRASS_DARK, TIP = rgb("#34465f"), rgb("#070c18"), rgb("#8199b8")
    GREEN = rgb("#28404f")
    STONE, STONE_DARK = rgb("#6a7c97"), rgb("#0f1727")
    WALL, WALL_DARK = rgb("#8497b2"), rgb("#162136")
    DUST, DUST_DARK = rgb("#566883"), rgb("#141d2e")
    THICK, SHADE = 0.0075, 0.70

GRASS_SOFT, LOW_SKY = rgb("#86763f"), rgb("#d3c7a4")       # the grass's shade and the low sky behind the rail by day

# (x, z, height, foot radius, seed)
TOWERS = [(-25.0, 41.0, 21.0, 3.1, 3), (-25.5, 55.0, 15.0, 2.9, 11), (31.0, 52.0, 20.0, 3.2, 23), (37.0, 80.0, 35.0, 4.8, 31),
          (-52.0, 170.0, 30.0, 6.0, 43), (-69.0, 270.0, 33.0, 7.5, 59), (44.0, 310.0, 40.0, 8.5, 61), (112.0, 150.0, 25.0, 5.5, 71)]
FARM = (6.9, 25.0)


def haze(z):
    return 1 - math.exp(-max(0, z - 12) * THICK)


def aside(sx):
    """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it by day."""
    return smooth(0.62 * W, 0.77 * W, sx) if DAY else 0.0


def path(z):
    """The middle of the track that runs from the viewer to the farm."""
    return -2.9 + 9.2 * smooth(3.5, 25, z) + 0.45 * math.sin(z * 0.55)


def height(x, z):
    h = 2.3 * (noise(x * 0.035 + 9, z * 0.05 + 3) - 0.5) * smooth(9, 45, z)
    h += 0.75 * math.exp(-((x - FARM[0]) / 7.5) ** 2 - ((z - FARM[1]) / 6.5) ** 2)
    h += 22 * smooth(250, 420, z) * fbm(x * 0.006 + 4, z * 0.004, 3) ** 1.6
    return h


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def taper(t):
    """A tower's width up its height: a flared foot, a long waist, a worn cap."""
    return (0.40 + 0.60 * (1 - t) ** 1.25) * (1 + 0.30 * math.exp(-t * 14)) * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.90) / 0.10) ** 2.4))


def shade(x, z):
    """How much direct light reaches the ground: 1 in the open, 0 in a tower's shadow or a cloud's."""
    lit = 1 - 0.60 * smooth(0.50, 0.62, fbm(x * 0.028 + 2, z * 0.021 + 8, 2)) * smooth(10, 30, z)
    flat = LX * LX + LZ * LZ
    for tx, tz, tall, r, _ in TOWERS[:4]:
        t = ((tx - x) * LX + (tz - z) * LZ) / flat
        if 0 < t < tall / LY:
            off = math.hypot(tx - x - t * LX, tz - z - t * LZ)
            w = r * taper(t * LY / tall)
            lit = min(lit, smooth(w * 0.75, w * 1.2 + 0.05 * t, off))
    off = math.hypot(x - FARM[0] - 3.2, (z - FARM[1] - 0.8) * 1.6)
    return min(lit, smooth(2.0, 4.4, off))


def sky():
    """The sky: one layer of cloud receding to the horizon, lit from the left."""
    w = 1512
    h = max(2, round(w * H / W))
    im = Image.new("RGB", (w, h))
    px = im.load()
    hz = HZ / H * h
    for j in range(h):
        base = ramp(SKY, min(1, j / hz))
        up = max(0.012, (hz - j) / h)
        far = smooth(0.02, 0.16, up)
        for i in range(w):
            calm = aside(i / w * W)
            back = lerp(base, LOW_SKY, 0.85 * calm * smooth(0.40, 0.80, j / hz))
            px[i, j] = back
            if j >= hz:
                continue
            x, y = (i / w - 0.5) * 0.62 / (up + 0.10), 0.42 / (up + 0.10)
            cover = 0.22 * (noise(x * 1.1 + 3, y * 1.2) - 0.55)
            d = fbm(x * 3.1 + 5, y * 4.4, 6) + cover
            a = smooth(0.50, 0.63, d)
            if a <= 0:
                continue
            lit = 0.62 + 3.6 * (d - fbm(x * 3.1 + 5 - 0.18, y * 4.4 + 0.06, 5) - cover)
            body = lerp(CLOUD_DARK, CLOUD, lit - 0.35 * smooth(0.66, 0.85, d))
            px[i, j] = lerp(back, lerp(SKY[-1][1], body, 0.35 + 0.65 * far), a * (1 - 0.55 * calm) * (0.80 if DAY else 0.60))
    im = im.resize((W, H), Image.BICUBIC)
    r = random.Random(4)
    if DAY:
        m = Image.new("L", (W, H), 0)
        ImageDraw.Draw(m).ellipse([-0.42 * W, HZ - 0.40 * W, 0.34 * W, HZ + 0.36 * W], fill=120)
        return Image.composite(Image.new("RGB", (W, H), SUN), im, m.resize((W // 16, H // 16)).filter(ImageFilter.GaussianBlur(W / 16 * 0.07)).resize((W, H), Image.BICUBIC))
    stars = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(stars)
    for _ in range(1300):
        x, y, a = r.random() * W, r.random() ** 1.3 * HZ * 0.93, r.uniform(1.2, 3.6) * S
        d.ellipse([x - a, y - a, x + a, y + a], fill=int(r.uniform(40, 190) * (1 - 0.5 * math.exp(-((x / W - 0.47) / 0.24) ** 2))))
    clear = im.convert("L").resize((W // 8, H // 8)).point(lambda v: max(0, 255 - max(0, v - 34) * 6)).resize((W, H), Image.BICUBIC)
    im = Image.composite(Image.new("RGB", (W, H), rgb("#dfe8fa")), im, ImageChops.multiply(stars, clear))
    mx, my, mr = 0.040 * W, 0.13 * H, 84 * S
    glow = Image.new("L", (W // 8, H // 8), 0)
    ImageDraw.Draw(glow).ellipse([(mx - 5 * mr) / 8, (my - 5 * mr) / 8, (mx + 5 * mr) / 8, (my + 5 * mr) / 8], fill=92)
    im = Image.composite(Image.new("RGB", (W, H), rgb("#9db4da")), im, glow.filter(ImageFilter.GaussianBlur(3.4 * mr / 8)).resize((W, H), Image.BICUBIC))
    disc = Image.new("L", (W, H), 0)
    ImageDraw.Draw(disc).ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=235)
    face = Image.new("RGB", (W, H), rgb("#e6ecf6"))
    fd = ImageDraw.Draw(face)
    for _ in range(26):
        a, q, b = r.uniform(0, 6.3), r.random() ** 0.5 * mr, r.uniform(0.06, 0.26) * mr
        fd.ellipse([mx + math.cos(a) * q - b, my + math.sin(a) * q - b, mx + math.cos(a) * q + b, my + math.sin(a) * q + b], fill=rgb("#dbe3f0"))
    return Image.composite(face, im, disc.filter(ImageFilter.GaussianBlur(2 * S)))


def turned(d, x, z, rings, light, dark, seed, strata=0.0, crack=0.0):
    """A solid turned about its upright axis through (height, radius) rings, lit from the left."""
    f = haze(z)
    big = max(q[1] for q in rings) * F / z
    cols = max(8, min(120, int(big * 2 / (12 * S))))
    vs = [math.sin((c / cols - 0.5) * math.pi) for c in range(cols + 1)]
    prev = None
    for k, (h, r) in enumerate(rings):
        line = []
        for v in vs:
            a = math.asin(v)
            out = r * (1 + strata * (noise(h * 1.1 + seed, 3) - 0.5) + strata * 0.8 * (noise(h * 3.3 + seed, a * 0.5 + 7) - 0.5) + crack * (noise(a * 3.4 + seed, h * 0.10) - 0.5))
            line.append(project(x + out * v, h, z))
        if prev:
            h0, r0 = rings[k - 1]
            rise = h - h0
            slope = math.atan2(r0 - r, rise) if rise else math.pi / 2
            ny, nr = math.sin(slope), math.cos(slope)
            for c in range(cols):
                v = (vs[c] + vs[c + 1]) / 2
                a = math.asin(v)
                lam = max(0.0, nr * v * LX + ny * LY - nr * math.cos(a) * LZ)
                t = 0.16 + 0.22 * (0.5 - 0.5 * v) + (1.35 if strata else 0.95) * lam
                if strata:
                    t += 0.34 * (noise(h * 2.4 + seed, a * 0.35) - 0.5) + 0.20 * (noise(h * 7 + seed, a * 1.2) - 0.5)
                    t += 0.30 * (noise(a * 7 + seed, h * 0.22) - 0.5) * (0.4 + lam)
                col = lerp(lerp(dark, light, t), AIR, f)
                d.polygon([prev[c], prev[c + 1], line[c + 1], line[c]], fill=col, outline=col)
        prev = line


def tower(d, x, z, tall, r, seed):
    base = height(x, z) - 0.6
    n = max(24, min(150, int(tall * F / z / (14 * S))))
    ups = [k / n for k in range(n)] + [0.985, 0.993, 0.998, 1.0]
    turned(d, x, z, [(base + (tall + 0.6) * t, max(0.01, r * taper(t))) for t in sorted(ups)], STONE, STONE_DARK, seed * 1.7, 0.085, 0.30)


def dome(d, x, z, r, wall, seed):
    """A plastered farm dome: a short wall and a round roof with a lip between them."""
    b = height(*FARM) - 0.25
    rings = [(b, r), (b + wall, r), (b + wall + 0.02, r * 1.05), (b + wall + 0.12, r * 1.05)]
    rings += [(b + wall + 0.12 + r * 0.80 * math.sin(t * math.pi / 28), max(0.01, r * math.cos(t * math.pi / 28))) for t in range(15)]
    turned(d, x, z, rings, WALL, WALL_DARK, seed)


def opening(d, x, z, w, tall, up, col):
    """A round-topped door or window on a wall facing the viewer."""
    b = height(*FARM) - 0.25 + up
    (x0, y1), (x1, y0) = project(x - w / 2, b, z), project(x + w / 2, b + tall, z)
    d.rounded_rectangle([x0, y0, x1, y1], radius=(x1 - x0) * 0.48, fill=col)


def farm(img):
    d = ImageDraw.Draw(img)
    x, z = FARM
    b = height(x, z)
    dark = lerp(WALL_DARK, rgb("#1c1712") if DAY else rgb("#070b13"), 0.72)
    mx, my = project(x + 4.3, b - 0.2, z + 1.5)      # the wind vane's mast
    _, top = project(x + 4.3, b + 5.4, z + 1.5)
    pole = lerp(WALL_DARK, dark, 0.5)
    d.polygon([(mx - 13 * S, my), (mx + 13 * S, my), (mx + 5 * S, top), (mx - 5 * S, top)], fill=pole)
    for k in range(3):
        a = 0.25 + k * 2 * math.pi / 3
        ex, ey = mx + math.cos(a) * 205 * S, top + math.sin(a) * 205 * S
        px, py = -math.sin(a) * 17 * S, math.cos(a) * 17 * S
        hx, hy = mx + math.cos(a) * 50 * S, top + math.sin(a) * 50 * S
        d.polygon([(mx, top), (hx + px, hy + py), (ex, ey), (hx - px * 0.2, hy - py * 0.2)], fill=lerp(pole, WALL, 0.45 if math.cos(a) < 0 else 0.15))
    d.ellipse([mx - 20 * S, top - 20 * S, mx + 20 * S, top + 20 * S], fill=pole)
    dome(d, x + 1.9, z + 1.4, 1.35, 0.75, 5)
    dome(d, x - 2.1, z + 0.8, 1.15, 0.65, 6)
    dome(d, x, z, 1.75, 1.05, 7)
    front = z - 1.7
    opening(d, x - 0.15, front, 0.62, 1.15, 0.12, dark)
    opening(d, x - 2.15, z - 0.4, 0.34, 0.34, 0.45, dark)
    opening(d, x + 2.2, z + 0.1, 0.36, 0.36, 0.50, dark)
    if DAY:
        opening(d, x + 0.95, front, 0.36, 0.36, 0.66, dark)
        return img
    wx, wy = project(x + 0.95, b + 0.6, front)
    for rad, a in ((330, 46), (120, 84)):
        m = Image.new("L", (W, H), 0)
        ImageDraw.Draw(m).ellipse([wx - rad * S, wy - rad * S, wx + rad * S, wy + rad * S], fill=a)
        img = Image.composite(Image.new("RGB", (W, H), rgb("#e8a850")), img, m.filter(ImageFilter.GaussianBlur(rad * 0.42 * S)))
    opening(ImageDraw.Draw(img), x + 0.95, front, 0.36, 0.36, 0.66, rgb("#f2c06a"))
    return img


def wind(x, z):
    """The wind's passing swells in the grass, -1 to 1."""
    return 2 * fbm(x * 0.16 + z * 0.10 + 30, z * 0.42 - x * 0.05, 3) - 1


def meadow(x, z):
    """The grass's own colour, greener in the hollows."""
    return lerp(GRASS, GREEN, 0.55 * smooth(0.44, 0.66, fbm(x * 0.045 + 50, z * 0.06, 2)))


def soil(x, z, slope_x, slope_z):
    """The ground's colour at a place, by its slope, with the track worn into it."""
    lam = max(0.0, (slope_x * LX + LY + slope_z * LZ) / math.sqrt(1 + slope_x * slope_x + slope_z * slope_z))
    lit = shade(x, z)
    t = (0.25 + 0.95 * lam) * (1 - SHADE * (1 - lit)) + 0.30 * wind(x, z) * smooth(260, 60, z)
    col = lerp(lerp(GRASS_DARK, GRASS_SOFT, 0.6 * aside(CX + F * x / z)), meadow(x, z), t)
    on = smooth(0.62, 0.42, abs(x - path(z))) if z < FARM[1] - 1.5 else 0
    if on:
        rut = smooth(0.12, 0.03, abs(abs(x - path(z)) - 0.26))
        col = lerp(col, lerp(DUST_DARK, DUST, (0.35 + 0.8 * lam) * (1 - SHADE * (1 - lit)) - 0.28 * rut + 0.5 * (noise(x * 9, z * 5) - 0.5)), on)
    return lerp(col, AIR, haze(z))


def track(d, z0, z1):
    """The track between two distances, over the plain, in patches too small to see."""
    z = z0
    while z > z1:
        zn = z * 0.9975
        cols = max(24, int(1.4 * F / z / (5 * S)))
        far, near = ([(path(q) + 1.4 * (c / cols - 0.5)) for c in range(cols + 1)] for q in (z, zn))
        back, front = [height(x, z) for x in far], [height(x, zn) for x in near]
        for c in range(cols):
            run = near[c + 1] - near[c]
            col = soil(near[c], zn, -(front[c + 1] - front[c]) / run, -(back[c] - height(far[c], zn)) / (z - zn))
            d.polygon([project(far[c], back[c], z), project(far[c + 1], back[c + 1], z), project(near[c + 1], front[c + 1], zn),
                       project(near[c], front[c], zn)], fill=col, outline=col)
        z = zn


def ground(d, z0, z1):
    """The plain between two distances, as lit patches."""
    cols, z, prev = (460, z0, None) if z0 < 30 else (230, z0, None)
    while z > z1:
        line = []
        for c in range(cols + 1):
            x = (c / cols - 0.5) * 1.66 * z
            line.append((x, height(x, z)))
        if prev:
            for c in range(cols):
                (xa, ha), (xb, hb), (xc, hc), (xe, he) = prev[0][c], prev[0][c + 1], line[c + 1], line[c]
                run = (xc - xe) or 1
                col = soil(xe, z, -(hc - he) / run, -(ha - he) / (prev[1] - z))
                d.polygon([project(xa, ha, prev[1]), project(xb, hb, prev[1]), project(xc, hc, z), project(xe, he, z)], fill=col, outline=col)
        prev = (line, z)
        z *= 0.972 if z > 60 else 0.984 if z > 30 else 0.992


def grass(d, z0, z1, r):
    """Blades, row by row toward the viewer, leaning with the wind."""
    z = z0
    while z > z1:
        n = int(800 + 1100 * smooth(26, 5, z))
        f = haze(z)
        near = smooth(16, 4, z)
        for k in range(n):
            x = ((k + r.random()) / n - 0.5) * 1.70 * z
            zz = z * r.uniform(0.985, 1.015)
            tall, way, tone, bend = r.uniform(0.22, 0.52), r.uniform(-0.12, 0.12), r.random(), r.random()
            away = abs(x - path(zz))
            if zz < FARM[1] - 1.2 and away < 0.46 + 0.16 * tone:
                if not (away < 0.11 and tone < 0.5):
                    continue
                tall *= 0.35
            if abs(x - FARM[0]) < 4.0 and abs(zz - FARM[1]) < 2.4:
                tall *= 0.4
            w = wind(x, zz)
            lean = (0.30 + 0.45 * w) * tall + way * 0.5
            b = height(x, zz)
            sx, sy = project(x, b - 0.05, zz)
            if sx < -120 * S or sx > W + 120 * S:
                continue
            tx, ty = project(x + lean, b + tall * (1 - 0.25 * abs(w)), zz)
            mx, my = project(x + lean * 0.35, b + tall * 0.55, zz)
            t = (0.22 + 0.62 * tone + 0.55 * w) * (1 - SHADE * (1 - shade(x, zz)))
            calm = aside(sx)
            col = lerp(lerp(GRASS_DARK, GRASS_SOFT, 0.6 * calm), meadow(x, zz), t)
            if tone > 0.72:
                col = lerp(col, TIP, 0.55 * (1 - 0.2 * calm) * t)
            col = lerp(col, AIR, f)
            u = max(1.6 * S, F / zz * 0.0042 * (0.7 + bend))
            d.polygon([(sx - u, sy), (mx - u * 0.8, my), (tx, ty), (mx + u * 0.8, my), (sx + u, sy)], fill=col)
            if near and bend > 0.88:       # an ear on the tallest, nodding with the wind
                ux, uy = project(x + lean * 1.30, b + tall * (1.24 - 0.25 * abs(w)), zz)
                qx, qy = (tx + ux) / 2, (ty + uy) / 2
                q = u * (0.9 + 0.8 * near)
                d.polygon([(tx - q * 0.5, ty), (qx - q, qy), (ux, uy), (qx + q * 0.8, qy + q * 0.4), (tx + q * 0.5, ty)], fill=lerp(col, TIP, 0.45 * (1 - 0.2 * calm) * t))
        z *= 0.9835


img = sky()
d = ImageDraw.Draw(img)
stops = sorted(TOWERS, key=lambda t: -t[1])
z = 460.0
for x, tz, tall, r, seed in stops:
    ground(d, z, tz)
    tower(d, x, tz, tall, r, seed)
    z = tz * 1.03
ground(d, z, FARM[1] + 2)
blades = random.Random(15)
grass(d, 66, FARM[1] + 1.2, blades)
img = farm(img)
d = ImageDraw.Draw(img)
foot = F * EYE / (H - HZ)         # how near the bottom edge of the picture looks
ground(d, FARM[1] - 1.6, min(2.6, foot * 0.8))
track(d, FARM[1] - 1.6, min(2.6, foot * 0.8))
grass(d, FARM[1] - 1.5, min(3.0, foot * 0.8), blades)
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)

