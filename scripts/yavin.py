#!/usr/bin/env python3
"""Yavin 4: stepped temples over a misty jungle, under an orange gas giant.

    python3 scripts/yavin.py [--day] OUT.jpg [W H]

The viewer floats above the canopy. The ground is one height field, height(x, z);
crowns stand on it row by row, far to near, with mist lying in the hollows
between them, and the temples are stepped solids built of courses of stone.
Night and day share the layout and the side the light comes from: the giant's
glow by night, a warm sun by day. Drawn at double size and scaled down. Seeded,
Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "yavin.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.49 * H
EYE = 25.0                        # the viewer's height over the canopy's level
GX, GY, GR = 0.215 * W, HZ - 0.115 * W, 0.235 * W      # the giant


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


GRID = random.Random(77).randbytes(65536)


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


# ---- Light and colour. The light comes from the left, where the giant hangs.
LX, LY, LZ = -0.80, 0.58, 0.06
if DAY:
    SKY = [(0.0, rgb("#5f9aa8")), (0.45, rgb("#9cc2bd")), (0.82, rgb("#dcdcbc")), (1.0, rgb("#ecdcb0"))]
    AIR, WARM = rgb("#cfd6bd"), rgb("#ecd9ae")
    LEAF_DARK, LEAF, TIP = rgb("#1d3a26"), rgb("#7f9f50"), rgb("#dedc8e")
    LEAF_B, LEAF_C = rgb("#5f8f5a"), rgb("#a9a552")
    STONE_DARK, STONE, MOSS = rgb("#55584f"), rgb("#f0dcae"), rgb("#7d8f4c")
    BANDS = [rgb(c) for c in ("#b9825a", "#d9ab7c", "#efd3a8", "#c99566", "#f3e0c0", "#d3a27a")]
    HOLE = rgb("#2c2a26")
    SHADE = 0.62
else:
    SKY = [(0.0, rgb("#05070f")), (0.45, rgb("#0d1122")), (0.82, rgb("#221c30")), (1.0, rgb("#3a2732"))]
    AIR, WARM = rgb("#222a3c"), rgb("#6a3f2e")
    LEAF_DARK, LEAF, TIP = rgb("#05090d"), rgb("#2b4437"), rgb("#b0703a")
    LEAF_B, LEAF_C = rgb("#264a42"), rgb("#4a4a30")
    STONE_DARK, STONE, MOSS = rgb("#0d1018"), rgb("#9a6c4c"), rgb("#33452f")
    BANDS = [rgb(c) for c in ("#7a3818", "#b85e28", "#e08c48", "#9a4a20", "#f0aa66", "#c46a30")]
    HOLE = rgb("#07080c")
    SHADE = 0.5
LEAF_SOFT, HORIZON = rgb("#547554"), rgb("#c6cdb4")     # the leaves' shade and the low sky behind the rail by day
THICK = 0.0046                           # how fast distance fades into the air

# (x, z, turn in degrees, half width, height over the canopy, tiers, seed)
TEMPLES = [(22.0, 138.0, 38, 23.0, 46.0, 7, 5), (-78.0, 300.0, 41, 30.0, 62.0, 8, 17), (236.0, 430.0, 34, 34.0, 66.0, 7, 29), (-8.0, 640.0, 44, 36.0, 72.0, 7, 41)]
FAR = 900.0


def haze(z):
    return 0.94 * (1 - math.exp(-max(0, z - 62) * THICK))


def air(sx):
    """The haze's colour across the picture, warmer under the giant."""
    return lerp(AIR, WARM, 0.85 * math.exp(-((sx - GX) / (0.30 * W)) ** 2))


def aside(sx):
    """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it by day."""
    return smooth(0.62 * W, 0.77 * W, sx) if DAY else 0.0


def height(x, z):
    """The top of the canopy's ground: near hollows, then long ridges rising behind."""
    h = 46 * (fbm(x * 0.0105 + 4, z * 0.0125 + 9, 2) - 0.52) * smooth(45, 120, z)
    for tx, tz, _, half, _, _, _ in TEMPLES:              # level ground round the temples
        h *= 1 - 0.85 * math.exp(-((x - tx) / (2 * half)) ** 2 - ((z - tz) / (2 * half)) ** 2)
    h += 46 * smooth(300, 820, z) * fbm(x * 0.0048 + 2, z * 0.006 + 5, 3) ** 1.5
    return h - 4 * smooth(90, 40, z)


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def shade(x, z):
    """Direct light on the canopy: 1 in the open, less under a cloud or in a temple's shadow."""
    lit = 1 - 0.55 * smooth(0.50, 0.63, fbm(x * 0.012 + 21, z * 0.010 + 8, 2)) * smooth(60, 120, z)
    for tx, tz, _, half, tall, _, _ in TEMPLES:
        run = x - tx
        if 0 < run < tall * 1.5:
            wide = half * 1.15 * (1 - run / (tall * 1.5)) + 2
            lit = min(lit, smooth(wide * 0.8, wide * 1.25, abs(z - tz)))
    return lit


def sky():
    """The sky: thin high cloud, and stars by night."""
    w = 1200
    h = max(2, round(w * H / W))
    im = Image.new("RGB", (w, h))
    px = im.load()
    hz = HZ / H * h
    cloud, under = (rgb("#fbf2da"), rgb("#b5c2bb")) if DAY else (rgb("#8a5a44"), rgb("#10131f"))
    for j in range(h):
        up = max(0.012, (hz - j) / h)
        row = ramp(SKY, min(1, j / hz))
        for i in range(w):
            near = math.exp(-((i / w - GX / W) / 0.34) ** 2) * smooth(0.45, 0.0, up)
            base = lerp(row, WARM, 0.55 * near)
            calm = aside(i / w * W)
            base = lerp(base, HORIZON, 0.8 * calm * smooth(0.45, 0.85, j / hz))
            px[i, j] = base
            if j >= hz:
                continue
            x, y = (i / w - 0.5) * 0.62 / (up + 0.09), 0.42 / (up + 0.09)
            dd = fbm(x * 2.0 + 15, y * 3.6 + 2, 5)
            a = smooth(0.50, 0.70, dd) * smooth(0.0, 0.10, up)
            if a > 0:
                lit = 0.55 + 3.2 * (dd - fbm(x * 2.0 + 15 - 0.15, y * 3.6 + 2.05, 4))
                px[i, j] = lerp(base, lerp(under, cloud, lit), a * (0.62 if DAY else 0.34) * (1 - 0.4 * calm))
    im = im.resize((W, H), Image.BICUBIC)
    if DAY:
        return im
    r = random.Random(4)
    stars = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(stars)
    for _ in range(1500):
        x, y, a = r.random() * W, r.random() ** 1.3 * HZ * 0.92, r.uniform(1.2, 3.4) * S
        d.ellipse([x - a, y - a, x + a, y + a], fill=int(r.uniform(40, 180) * (1 - 0.55 * math.exp(-((x / W - 0.50) / 0.2) ** 2))))
    return Image.composite(Image.new("RGB", (W, H), rgb("#e8e4f2")), im, stars)


def giant(img):
    """The gas giant: bands stirred along their edges, one storm, and its night side to the right."""
    n = 900
    im = Image.new("RGB", (n, n))
    px = im.load()
    mask = Image.new("L", (n, n), 0)
    mx = mask.load()
    tilt = -0.17
    ct, st = math.cos(tilt), math.sin(tilt)
    for j in range(n):
        for i in range(n):
            x, y = (i + 0.5) / n * 2 - 1, 1 - (j + 0.5) / n * 2
            q = x * x + y * y
            if q > 1.02:
                continue
            q = min(q, 0.9999)
            nz = math.sqrt(1 - q)
            u, v = x * ct - y * st, x * st + y * ct
            lat, lon = math.asin(max(-1, min(1, v))), math.atan2(u, nz)
            sx, sy = (lon - 0.35) / 0.20, (lat + 0.36) / 0.085      # the storm
            eye = math.exp(-(sx * sx + sy * sy))
            stir = 0.075 * (fbm(lon * 3.2 + 7, lat * 11 + 3, 3) - 0.5) + 0.05 * eye * math.sin(math.atan2(sy, sx) + 3 * (sx * sx + sy * sy))
            b = lat + stir
            t = 0.66 * noise(b * 8.5 + 40, 1.5) + 0.34 * noise(b * 25 + 11, 4.5)
            t += 0.16 * (fbm(lon * 2.2 + 30, b * 34, 2) - 0.5)
            k = max(0.0, min(4.999, (t - 0.16) / 0.70 * 5))
            col = lerp(BANDS[int(k)], BANDS[int(k) + 1], k - int(k))
            col = lerp(col, BANDS[0], 0.55 * eye)
            lam = max(0.0, -0.56 * x + 0.30 * y + 0.77 * nz)
            if DAY:
                px[i, j] = lerp(ramp(SKY, 0.5), col, 0.50 + 0.50 * smooth(0.0, 0.75, lam))
                mx[i, j] = int(255 * (0.20 + 0.48 * smooth(-0.02, 0.75, lam)))
            else:
                glow = smooth(0.0, 0.85, lam)
                px[i, j] = lerp(rgb("#0c0a14"), lerp(col, rgb("#ff9a50"), 0.35 * smooth(0.45, 0.05, nz)), 0.04 + 0.86 * glow)
                mx[i, j] = 255
    box = (int(GX - GR), int(GY - GR))
    size = (int(2 * GR), int(2 * GR))
    edge = Image.new("L", size, 0)
    ImageDraw.Draw(edge).ellipse([3 * S, 3 * S, size[0] - 3 * S, size[1] - 3 * S], fill=255)
    edge = edge.filter(ImageFilter.GaussianBlur(2.2 * S))
    halo = Image.new("L", (W // 8, H // 8), 0)
    ImageDraw.Draw(halo).ellipse([(GX - GR * 1.10) / 8, (GY - GR * 1.06) / 8, (GX + GR * 0.96) / 8, (GY + GR * 1.06) / 8], fill=70 if DAY else 84)
    halo = halo.filter(ImageFilter.GaussianBlur(GR * 0.11 / 8)).resize((W, H), Image.BICUBIC)
    img = Image.composite(Image.new("RGB", (W, H), WARM if DAY else rgb("#a8562c")), img, halo)
    img.paste(im.resize(size, Image.BICUBIC), box, ImageChops.multiply(edge, mask.resize(size, Image.BICUBIC)))
    return img


def crown(d, x, z, r, key):
    """One tree's crown: lobes of leaves on a dome, lit from the left."""
    rr = random.Random(key)
    h = height(x, z) + rr.uniform(-1.2, 1.2) + (rr.uniform(1.5, 3.2) if rr.random() < 0.06 else 0)
    cx, cy = project(x, h, z)
    p = F * r / z
    if cx + p * 1.3 < 0 or cx - p * 1.3 > W or cy - p * 1.2 > H:
        return
    f, sky_col = haze(z), air(cx)
    lit = shade(x, z)
    kind = rr.random()
    leaf = lerp(LEAF, LEAF_B if kind < 0.55 else LEAF_C, rr.uniform(0.2, 1.0) if kind < 0.8 else 0)
    tone = rr.uniform(0.82, 1.14)
    flat = rr.uniform(0.62, 0.86)
    count = 22 if p > 130 * S else 14 if p > 45 * S else 7 if p > 18 * S else 3
    dark = lerp(LEAF_DARK, LEAF_SOFT, 0.85 * aside(cx))
    deep = lerp(dark, sky_col, f)
    d.ellipse([cx - p * 0.80, cy - p * flat * 0.6, cx + p * 0.80, cy + p * 0.66], fill=deep)
    lobes = []
    for k in range(count):
        a, q = k * 2.399 + rr.uniform(-0.3, 0.3), math.sqrt((k + 0.5) / count) * 0.98
        u, w = q * math.cos(a), q * math.sin(a)            # across, and toward the viewer
        v = math.sqrt(max(0.0, 1 - q * q))
        lobes.append((w, u, v, rr.uniform(0.26, 0.46) * (1.25 if count < 8 else 1)))
    lobes.sort(key=lambda o: o[0] * 0.8 - o[2] * 0.35)
    size = max(2.2 * S, min(11 * S, p * 0.040))
    for w, u, v, lr in lobes:
        lx, ly = cx + u * p * 0.80, cy - (v * flat - 0.72 * w) * p * 0.72
        lp = lr * p
        d.ellipse([lx - lp, ly - lp * 0.80, lx + lp, ly + lp * 0.95], fill=lerp(lerp(dark, leaf, (0.10 + 0.34 * v + 0.16 * max(0.0, -u)) * tone), sky_col, f))
        for _ in range(max(3, int(1.5 * (lp / size) ** 2))):
            a, q = rr.uniform(0, 6.2832), math.sqrt(rr.random())
            ex, ey = q * math.cos(a), q * math.sin(a)
            ez = math.sqrt(1 - q * q)
            lam = (0.62 * ex + 0.5 * u) * LX + (0.62 * ey + 0.62 * v + 0.16) * LY - (0.5 * ez + 0.4 * w) * LZ
            t = (0.10 + 0.16 * v + 1.05 * max(0.0, lam) * (1 - SHADE * (1 - lit))) * tone + rr.uniform(-0.06, 0.06)
            col = lerp(dark, leaf, t * 1.25)
            if t > 0.52:
                col = lerp(col, TIP, (t - 0.52) * (1.0 if DAY else 0.62) * (0.35 + 0.65 * lit))
            col = lerp(col, sky_col, f)
            qx, qy = lx + ex * lp, ly - ey * lp * 0.82
            s1, s2, turn = size * rr.uniform(0.9, 1.7), size * rr.uniform(0.45, 0.80), rr.uniform(-1.5, 1.5) + 0.5 * ex
            c, s = math.cos(turn), math.sin(turn)
            d.polygon([(qx - c * s1, qy - s * s1), (qx - c * s1 * 0.2 - s * s2, qy - s * s1 * 0.2 + c * s2), (qx + c * s1 * 0.5 - s * s2 * 0.8, qy + s * s1 * 0.5 + c * s2 * 0.8),
                       (qx + c * s1, qy + s * s1), (qx + c * s1 * 0.5 + s * s2 * 0.8, qy + s * s1 * 0.5 - c * s2 * 0.8), (qx - c * s1 * 0.2 + s * s2, qy - s * s1 * 0.2 - c * s2)], fill=col)


def mist(img, z, much):
    """Mist lying at one distance: full in the hollows, thinning up the slopes."""
    w, h = W // 24, H // 24
    m = Image.new("L", (w, h), 0)
    px = m.load()
    tint = Image.new("RGB", (w, h))
    tx = tint.load()
    for i in range(w):
        sx = i * 24
        x = (sx - CX) * z / F
        top = -2.5 + 20 * (fbm(x * 0.014 + z * 0.02, z * 0.03, 3) - 0.5)
        col = lerp(air(sx), (255, 255, 250) if DAY else rgb("#66708c"), 0.42 if DAY else 0.26)
        for j in range(h):
            wy = EYE + (HZ - j * 24) * z / F
            if wy > top + 13 or wy < top - 40:
                a = 0
            else:
                a = smooth(top + 13, top - 5, wy) * smooth(top - 40, top - 14, wy)
            px[i, j] = int(255 * much * a * (0.55 + 0.9 * fbm(x * 0.030 + 3 * z, wy * 0.10, 2)) * 0.8) if a else 0
            tx[i, j] = col
    return Image.composite(tint.resize((W, H), Image.BICUBIC), img, m.filter(ImageFilter.GaussianBlur(2)).resize((W, H), Image.BICUBIC))


def temple(img, x, z, turn, half, tall, tiers, seed):
    """A stepped temple: square tiers of coursed stone, a stair up the near face, a shrine on top."""
    d = ImageDraw.Draw(img)
    a = math.radians(turn)
    ca, sa = math.cos(a), math.sin(a)
    f = haze(z)
    foot = height(x, z) - 14
    unit = (tall + 14) / (tiers + 0.9)
    rr = random.Random(seed)

    def spot(u, v, y):
        """A point of the temple: u along the near face, v into it, y up."""
        return project(x + u * ca + v * sa, foot + y, z - u * sa + v * ca)

    def face(side, hw, y0, y1, step):
        """One wall of a tier, course by course: side 0 is the near face, 1 the right-hand one."""
        n = (-sa, -ca) if side == 0 else (ca, -sa)
        lam = max(0.0, n[0] * LX + n[1] * LZ)
        rows = max(2, int(round((y1 - y0) / 1.35)))
        cols = max(3, int(hw * 2 / 2.6))
        for r in range(rows):
            ya, yb = y0 + (y1 - y0) * r / rows, y0 + (y1 - y0) * (r + 1) / rows
            lip = r == rows - 1
            out = 0.35 if lip else 0.0
            shift = 0.5 * (r % 2)
            for c in range(-1, cols + 1):
                ua, ub = max(-1, (c + shift) / cols * 2 - 1), min(1, (c + 1 + shift) / cols * 2 - 1)
                if ub <= ua:
                    continue
                ha = hw + out
                q = [(ua * ha, -ha), (ub * ha, -ha)] if side == 0 else [(ha, ua * ha), (ha, ub * ha)]
                g = noise(c * 3.7 + seed * 5 + side * 31, r * 2.3 + step * 7.1)
                stain = fbm(c * 0.5 + seed + side * 9, (y0 + ya) * 0.10, 2)
                t = (0.10 + 1.55 * lam if DAY else 0.06 + 1.25 * lam) + 0.20 * (g - 0.5) - 0.34 * smooth(0.45, 0.75, stain) + (0.14 if lip else 0) - (0.16 if r == rows - 2 else 0)
                col = lerp(STONE_DARK, STONE, t)
                wet = smooth(0.50, 0.72, fbm(c * 0.45 + seed * 3, step * 2.1 + r * 0.5 + side * 5, 2)) * (0.85 if r < 2 or lip else 0.45)
                col = lerp(col, lerp(LEAF_DARK, MOSS, 0.35 + 0.8 * lam), wet)
                p = [spot(*q[0], ya), spot(*q[1], ya), spot(*q[1], yb), spot(*q[0], yb)]
                d.polygon(p, fill=lerp(col, air(p[0][0]), f))
                if F / z * 1.35 > 14 * S:
                    d.line([p[3], p[0], p[1]], fill=lerp(lerp(col, STONE_DARK, 0.55), air(p[0][0]), f), width=max(1, int(F / z * 0.07)))

    lights = []
    for k in range(tiers + 1):
        shrine = k == tiers
        hw = half * (1 - k / (tiers + 0.35)) if not shrine else half * 0.13
        y0, y1 = k * unit, (k + 1) * unit if not shrine else (k + 0.9) * unit
        face(1, hw, y0, y1, k)
        face(0, hw, y0, y1, k)
        if not shrine:                                    # the stair: narrow courses between two low walls
            w = half * 0.15
            steps = max(5, int(unit / 0.55))
            lam = max(0.0, -sa * LX - ca * LZ)
            for s in range(steps):
                ya, yb = y0 + (y1 - y0) * s / steps, y0 + (y1 - y0) * (s + 1) / steps
                out = hw + 2.6 * (1 - s / steps)
                for e, g in ((0.0, 0.30), (0.62, 0.62)):
                    yc = ya + (yb - ya) * e
                    yd = yb if e else ya + (yb - ya) * 0.62
                    col = lerp(STONE_DARK, STONE, g * (0.30 + 1.7 * lam) + 0.16 * (noise(s * 1.7 + k * 5, seed) - 0.5))
                    q = [spot(-w, -out, yc), spot(w, -out, yc), spot(w, -out, yd), spot(-w, -out, yd)]
                    d.polygon(q, fill=lerp(col, air(q[0][0]), f))
            q = [spot(w, -hw, y0), spot(w, -hw - 2.6, y0), spot(w, -hw, y1)]
            d.polygon(q, fill=lerp(lerp(STONE_DARK, STONE, 0.10), air(q[0][0]), f))
        if foot + y1 < EYE - 0.5:
            q = [spot(-hw, -hw, y1), spot(hw, -hw, y1), spot(hw, hw, y1), spot(-hw, hw, y1)]
            d.polygon(q, fill=lerp(lerp(LEAF_DARK, MOSS, 0.9), air(q[0][0]), f))
        doors = [(0.0, 0.46, 0.62)] if shrine else [(u, 0.07, 0.42) for u in (-0.62, 0.62)] if k in (2, 4) else []
        for u, dw, dh in doors:
            wide = dw * hw if shrine else 1.0
            v = -hw - 0.05
            q = [spot(u * hw - wide, v, y0 + 0.1), spot(u * hw + wide, v, y0 + 0.1), spot(u * hw + wide * 0.8, v, y0 + unit * dh), spot(u * hw - wide * 0.8, v, y0 + unit * dh)]
            on = not DAY and (shrine or rr.random() < 0.6)
            d.polygon(q, fill=lerp(rgb("#e0954a") if on else HOLE, air(q[0][0]), f * (0.5 if on else 1)))
            if on:
                lights.append((sum(p[0] for p in q) / 4, sum(p[1] for p in q) / 4, F / z * (5.5 if shrine else 3.2)))
    for lx, ly, lr in lights:
        box = [int(lx - 3 * lr), int(ly - 3 * lr), int(lx + 3 * lr), int(ly + 3 * lr)]
        n = max(4, (box[2] - box[0]) // 4)
        m = Image.new("L", (n, n), 0)
        ImageDraw.Draw(m).ellipse([n * 0.33, n * 0.33, n * 0.67, n * 0.67], fill=120)
        m = m.filter(ImageFilter.GaussianBlur(n * 0.10)).resize((box[2] - box[0], box[3] - box[1]), Image.BICUBIC)
        img.paste(Image.new("RGB", m.size, rgb("#e0954a")), (box[0], box[1]), m.point(lambda v: int(v * 0.62)))


img = giant(sky())
if DAY:                                   # a few birds crossing, high up
    flock, d = random.Random(9), ImageDraw.Draw(img)
    for k in range(9):
        bx, by = (0.445 + 0.012 * k + flock.uniform(-0.006, 0.006)) * W, HZ - (0.165 - 0.004 * abs(k - 3) * 2 + flock.uniform(-0.004, 0.004)) * W
        s, up = flock.uniform(16, 26) * S, flock.uniform(0.2, 0.6)
        d.line([(bx - s, by - s * up), (bx - s * 0.4, by - s * up * 0.9), (bx, by), (bx + s * 0.4, by - s * up), (bx + s, by - s * up * 0.7)], fill=rgb("#6f7f78"), width=max(1, int(4 * S)), joint="curve")
near = F * EYE / (H - HZ) * 0.66          # how near the bottom edge of the picture looks
todo = sorted(TEMPLES, key=lambda t: -t[1])
banks = [(760, 0.85), (610, 0.85), (500, 0.85), (410, 0.85), (340, 0.85), (285, 0.85), (240, 0.85), (200, 0.80), (168, 0.75), (140, 0.66), (116, 0.55), (96, 0.40), (80, 0.28)]
z, row = FAR, 0
while z > near:
    while todo and z < todo[0][1]:
        temple(img, *todo.pop(0))
    while banks and z < banks[0][0]:
        img = mist(img, *banks.pop(0))
    d = ImageDraw.Draw(img)
    gap = max(5.4, z * 0.021)
    reach = int(0.5 * W / F * z / gap) + 3
    floor = []
    for c in range(0, 121):
        x = (c / 120 - 0.5) * 1.02 * W / F * z
        floor.append(project(x, height(x, z) - 1.5, z))
    for (xa, ya), (xb, yb) in zip(floor, floor[1:]):
        d.polygon([(xa, ya), (xb, yb), (xb, yb + F * 9 / z), (xa, ya + F * 9 / z)], fill=lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(xa)), air(xa), haze(z)))
    for i in sorted(range(-reach, reach + 1), key=lambda i: (i * 7919 + row * 31) % 97):
        key = (i + 4000) * 10007 + row
        jig = random.Random(key)
        x = (i + jig.uniform(-0.35, 0.35) + 0.5 * (row % 2)) * gap
        zz = z * (1 + jig.uniform(-0.012, 0.012))
        if any(abs(x - t[0]) < t[3] * 1.15 and abs(zz - t[1]) < t[3] * 1.15 for t in TEMPLES):
            continue
        crown(d, x, zz, gap * (jig.uniform(0.58, 0.84) if jig.random() < 0.86 else jig.uniform(0.95, 1.20)), key + 1)
    z -= max(4.4, z * 0.026)
    row += 1
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)
