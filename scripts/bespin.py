#!/usr/bin/env python3
"""Bespin: a floating city over a sea of cumulus, at sunset and by day.

    python3 scripts/bespin.py [--day] OUT.jpg [W H]

The cloud sea is one height field, swell(x, z). Billows stand on it row by row,
far to near; each billow is a dome built of many small puffs, and every puff is
lit by its own place on the dome, so the clouds have form at each size. By night
the sun is sinking behind the sea at the left and lights their rims; the city
hangs over the sea on its long stalk. By day the view is from the rail of an open
deck, with cloud towers standing out of the sea. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0]
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX = 0.62 * W, 0.50 * W
HZ = (0.565 if DAY else 0.535) * H
EYE = 25.0                        # the viewer's height over the sea's level
SUN = (0.245 * W, HZ - 0.115 * W) if DAY else (0.31 * W, HZ - 0.006 * W)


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
    if t <= stops[0][0]:
        return stops[0][1]
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            return lerp(ca, cb, (t - a) / (b - a))
    return stops[-1][1]


GRID = random.Random(61).randbytes(65536)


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


def stops(*pairs):
    return [(t, rgb(c)) for t, c in pairs]


if DAY:
    SKY = stops((0.0, "#4a62a8"), (0.40, "#7f82bf"), (0.72, "#c795b6"), (0.90, "#e8a996"), (1.0, "#f3c39c"))
    CLOUD = stops((0.0, "#5f4a80"), (0.25, "#8b6796"), (0.48, "#bf8aa0"), (0.70, "#e6b2ac"), (0.88, "#fadcc4"), (1.0, "#fff4e2"))
    AIR, WARM = rgb("#dba9b2"), rgb("#f4c6a0")
    THICK = 0.0042
else:
    SKY = stops((0.0, "#0a0a22"), (0.34, "#231a49"), (0.62, "#57305f"), (0.82, "#a04d66"), (0.94, "#dd7a66"), (1.0, "#f09a70"))
    CLOUD = stops((0.0, "#150d24"), (0.22, "#33193c"), (0.45, "#6a3558"), (0.66, "#b3566a"), (0.84, "#ee8d6c"), (1.0, "#ffd09a"))
    AIR, WARM = rgb("#8c4566"), rgb("#e27c62")
    THICK = 0.0050
FAR = 1100.0


def haze(z):
    return 0.93 * (1 - math.exp(-max(0, z - 60) * THICK))


def air(sx):
    """The haze's colour across the picture, warmer under the sun."""
    return lerp(AIR, WARM, 0.9 * math.exp(-((sx - SUN[0]) / (0.26 * W)) ** 2))


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def swell(x, z):
    """The top of the cloud sea: long banks with hollows between them."""
    h = 34 * (fbm(x * 0.0085 + 7, z * 0.0120 + 3, 3) - 0.52)
    return h * (0.35 + 0.65 * smooth(40, 130, z)) + 5.0 * smooth(400, 1000, z)


# ---- Puffs: small shaded balls of cloud with ragged edges, in five directions of light.
PUFF = 144
WAYS = 5
SHAPES = 7


def puffs():
    """The puffs' outlines, and for each direction of light how lit each point is."""
    masks, lits = [], [[] for _ in range(WAYS)]
    for s in range(SHAPES):
        mask = Image.new("L", (PUFF, PUFF), 0)
        lit = [Image.new("L", (PUFF, PUFF), 0) for _ in range(WAYS)]
        mx, lx = mask.load(), [im.load() for im in lit]
        for j in range(PUFF):
            for i in range(PUFF):
                x, y = (i + 0.5) / PUFF * 2 - 1, 1 - (j + 0.5) / PUFF * 2
                q = math.hypot(x, y)
                if q >= 1:
                    continue
                g = fbm(x * 2.3 + s * 11 + 3, y * 2.3 + s * 5 + 2, 4)
                edge = 0.80 + 0.46 * (g - 0.5)
                mx[i, j] = int(255 * smooth(edge + 0.07, edge - 0.10, q))
                r = min(0.999, q / 0.92)
                nz = math.sqrt(1 - r * r)
                for k in range(WAYS):
                    a = math.pi * (0.12 + 0.76 * k / (WAYS - 1))          # from the right round to the left
                    v = 0.5 + 0.44 * (x * math.cos(a) + y * math.sin(a)) / 0.92 + 0.06 * nz + 0.75 * (g - 0.5)
                    lx[k][i, j] = int(255 * max(0.0, min(1.0, v)))
        masks.append(mask)
        for k in range(WAYS):
            lits[k].append(lit[k])
    return masks, lits


MASKS, LITS = puffs()
CACHE = {}


def puff(img, x, y, p, lo, hi, way, shape, alpha=1.0):
    """One puff of radius p, shaded from lo to hi."""
    size = int(1.06 ** round(math.log(max(2.0, 2 * p)) / math.log(1.06)))
    x0, y0 = int(x - size / 2), int(y - size / 2)
    if x0 >= W or y0 >= H or x0 + size <= 0 or y0 + size <= 0:
        return
    key = (size, way, shape)
    if key not in CACHE:
        if len(CACHE) > 900:
            CACHE.clear()
        CACHE[key] = (MASKS[shape].resize((size, size), Image.BILINEAR), LITS[way][shape].resize((size, size), Image.BILINEAR))
    mask, lit = CACHE[key]
    tile = Image.composite(Image.new("RGB", (size, size), hi), Image.new("RGB", (size, size), lo), lit)
    img.paste(tile, (x0, y0), mask if alpha >= 1 else mask.point(lambda v: int(v * alpha)))


def light_at(sx):
    """Where the light comes from at this place in the picture: (right, up, away from the viewer)."""
    if DAY:
        v = (-0.76, 0.56, -0.34)
    else:
        v = (max(-0.95, min(0.95, (SUN[0] - sx) / (0.30 * W))), 0.46, 0.50)
    n = math.sqrt(sum(c * c for c in v))
    return tuple(c / n for c in v)


def billow(img, x, y, p, z, key, base=(0.0, 0.0, 0.0), lean=0.0, sun=1.0, deep=0.0):
    """A dome of cloud of radius p on the picture. base is the way the larger mass
    it belongs to faces there, lean how much of that its light follows."""
    r = random.Random(key)
    if x < -1.5 * p or x > W + 1.5 * p or y > H + 1.5 * p:
        return
    lx, ly, lz = light_at(x)
    way = max(0, min(WAYS - 1, round((math.atan2(ly, lx) / math.pi - 0.12) / 0.76 * (WAYS - 1))))
    f, tint = haze(z), air(x)
    near = smooth(10 * S, 120 * S, p)
    n = int(9 + 34 * near)
    spots = []
    for _ in range(n):
        a, q = r.uniform(-0.35, math.pi + 0.35), math.sqrt(r.random())
        spots.append((q * math.cos(a), q * math.sin(a) * 0.86, r.uniform(0.26, 0.46) * (1.15 - 0.35 * q)))
    spots.sort(key=lambda s: -s[1] + 0.25 * s[2])
    part = lean > 0.5                                        # a lobe of a tower, not a billow of its own
    body = 0.27 + 0.72 * max(0.0, base[0] * lx + base[1] * ly + base[2] * lz) if part else 0.16
    puff(img, x, y + 0.10 * p, p * (0.80 if part else 1.02), *[lerp(ramp(CLOUD, body + 0.1 * k - deep), tint, f) for k in (0, 1)], way, key % SHAPES)
    for ex, ey, e in spots:
        ez = -math.sqrt(max(0.0, 1 - ex * ex - ey * ey))
        nx, ny, nz = (b * lean + c * (1 - lean) for b, c in zip(base, (ex, max(ey, 0.1) if part else ey, ez)))
        lam = max(0.0, nx * lx + ny * ly + nz * lz)
        if DAY:
            t = 0.22 + 0.74 * lam * sun + 0.13 * ny + 0.05 * (r.random() - 0.5)
        else:
            t = 0.15 + 0.80 * lam * sun + 0.14 * max(0.0, ny) + 0.05 * (r.random() - 0.5)
        t -= deep + (0.03 if part else 0.16) * smooth(0.25, -0.35, ey)          # the underside, hidden in a tower by the next lobe
        wide = 0.17 if DAY else 0.15
        lo, hi = lerp(ramp(CLOUD, t - wide), tint, f), lerp(ramp(CLOUD, t + wide), tint, f)
        puff(img, x + ex * p, y - ey * p, p * e, lo, hi, way, r.randrange(SHAPES))


def sky():
    """The sky: thin high cloud combed by the wind, the sun's glow, and stars by night."""
    w = 1200
    h = max(2, round(w * H / W))
    im = Image.new("RGB", (w, h))
    px = im.load()
    hz = HZ / H * h
    cloud, under = (rgb("#fff0dc"), rgb("#b49cc4")) if DAY else (rgb("#f08c74"), rgb("#3a2050"))
    glow = rgb("#fff0cc") if DAY else rgb("#ffb070")
    for j in range(h):
        up = max(0.012, (hz - j) / h)
        row = ramp(SKY, min(1, j / hz))
        for i in range(w):
            dx, dy = (i / w - SUN[0] / W), (j / h - SUN[1] / H) * H / W
            near = math.exp(-math.hypot(dx * (1.0 if DAY else 0.75), dy * 1.25) / (0.085 if DAY else 0.105))
            base = lerp(row, glow, (0.80 if DAY else 0.72) * near)
            px[i, j] = base
            if j >= hz:
                continue
            x, y = (i / w - 0.5) * 0.62 / (up + 0.10), 0.42 / (up + 0.10)
            dd = fbm(x * 1.3 + 0.8 * y + 15, y * 4.6 - 0.5 * x + 2, 5)
            a = smooth(0.50, 0.74, dd) * smooth(0.0, 0.09, up)
            if a > 0:
                lit = 0.50 + 3.4 * (dd - fbm(x * 1.3 + 0.8 * y + 15 + 0.12, y * 4.6 - 0.5 * x + 2.08, 4)) + 0.6 * near - (0 if DAY else 0.9 * smooth(0.12, 0.45, up))
                px[i, j] = lerp(base, lerp(under, cloud, lit), a * (0.55 if DAY else 0.50))
    im = im.resize((W, H), Image.BICUBIC)
    if DAY:
        m = Image.new("L", (W, H), 0)
        q = 0.030 * W
        ImageDraw.Draw(m).ellipse([SUN[0] - q, SUN[1] - q, SUN[0] + q, SUN[1] + q], fill=245)
        return Image.composite(Image.new("RGB", (W, H), rgb("#fff9e8")), im, m.filter(ImageFilter.GaussianBlur(5 * S)))
    r = random.Random(4)
    stars = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(stars)
    for _ in range(900):
        x, y, a = r.random() * W, r.random() ** 1.5 * HZ * 0.72, r.uniform(1.2, 3.6) * S
        d.ellipse([x - a, y - a, x + a, y + a], fill=int(r.uniform(50, 220) * smooth(HZ * 0.74, HZ * 0.25, y)))
    return Image.composite(Image.new("RGB", (W, H), rgb("#f0e6f4")), im, stars)


def mist(img, z, much):
    """Haze lying over everything farther than z."""
    y = HZ + F * (EYE - 4) / z
    m = Image.new("L", (1, H), 0)
    px = m.load()
    for j in range(H):
        px[0, j] = int(255 * much * math.exp(-((j - y) / (0.030 * H)) ** 2))
    band = Image.new("RGB", (256, 1))
    bp = band.load()
    for i in range(256):
        bp[i, 0] = air((i + 0.5) / 256 * W)
    return Image.composite(band.resize((W, H), Image.BICUBIC), img, m.resize((W, H)))


# ---- The floating city: rings of hull round one axis, towers on top, a long stalk below.
HULL, HULL_DARK = (rgb("#e6cfd0"), rgb("#8a7398")) if DAY else (rgb("#d98a78"), rgb("#1f1434"))
LAMP = rgb("#ffd79a")
# (height, radius) down the outline, in units of the rim's radius
OUTLINE = [(0.200, 0.30), (0.150, 0.34), (0.148, 0.50), (0.095, 0.54), (0.092, 0.72), (0.050, 0.77), (0.047, 0.91), (0.022, 1.0), (-0.022, 1.0), (-0.040, 0.95), (-0.075, 0.86), (-0.130, 0.60), (-0.190, 0.34),
           (-0.240, 0.17), (-0.285, 0.115), (-0.300, 0.165), (-0.350, 0.165), (-0.370, 0.085), (-0.620, 0.060), (-0.640, 0.085), (-0.665, 0.085), (-0.685, 0.048), (-1.120, 0.020), (-1.300, 0.004)]


def city(img, cx, cy, size, far, seed, windows=True):
    """The city with its rim's middle at cx, cy; far is how deep it sits in the haze."""
    r = random.Random(seed)
    pad = int(size * 1.5)
    k2 = 2                                                    # drawn at twice the size again
    lay = Image.new("RGB", (pad * 2 * k2, pad * 2 * k2), HULL_DARK)
    cut = Image.new("L", lay.size, 0)
    d, c = ImageDraw.Draw(lay), ImageDraw.Draw(cut)
    u = size * k2
    ox, oy = pad * k2, pad * k2 * 0.80
    lx, ly, lz = light_at(cx)
    if not DAY:
        ly, lz = 0.12, 0.10
    tint = air(cx)
    glow = []

    def spot(a, y, rad):
        """A point on the hull at angle a (0 right, 90 toward the viewer), seen from a little below."""
        return ox + u * rad * math.cos(a), oy - u * y - u * rad * math.sin(a) * 0.052

    def paint(pts, t):
        d.polygon(pts, fill=lerp(lerp(HULL_DARK, HULL, t), tint, far))
        c.polygon(pts, fill=255)

    def tone(nx, ny, nz):
        lam = max(0.0, nx * lx + ny * ly + nz * lz)
        return 0.10 + 0.95 * lam + 0.10 * (1 + ny) - 0.07 * nz if DAY else 0.05 + 1.15 * lam + 0.03 * (1 + ny)

    towers = []
    for k in range(90):
        a = r.uniform(0, 2 * math.pi)
        rad = math.sqrt(r.random()) * 0.80
        tall = 0.07 + 0.40 * math.exp(-(rad / 0.34) ** 2) * r.uniform(0.35, 1.0) + 0.07 * r.random()
        towers.append((math.sin(a) * rad, math.cos(a) * rad, tall, r.uniform(0.020, 0.046) * (1.25 - 0.5 * rad), r.random()))
    towers += [(0.0, 0.0, 0.66, 0.060, 0.1), (0.1, -0.16, 0.48, 0.050, 0.5), (0.1, 0.17, 0.42, 0.054, 0.9)]
    for front, side, tall, wide, kind in sorted(towers):
        x, y0 = ox + u * side, oy - u * 0.03 - u * front * 0.052
        top = y0 - u * tall
        hw = u * wide
        n = 9
        for s in range(n):
            e0, e1 = -1 + 2 * s / n, -1 + 2 * (s + 1) / n
            nx = (e0 + e1) / 2
            t = tone(nx, 0, -math.sqrt(1 - nx * nx))
            taper = 0.82 if kind > 0.4 else 1.0
            paint([(x + hw * e0, y0), (x + hw * e1, y0), (x + hw * e1 * taper, top), (x + hw * e0 * taper, top)], t)
            if kind > 0.66:                                   # a domed roof
                c0, c1 = math.sqrt(max(0, 1 - (e0 * taper) ** 2)), math.sqrt(max(0, 1 - (e1 * taper) ** 2))
                paint([(x + hw * e0 * taper, top + 1), (x + hw * e1 * taper, top + 1), (x + hw * e1 * taper, top - hw * 0.8 * (c1 - 0.57 if taper < 1 else c1)), (x + hw * e0 * taper, top - hw * 0.8 * (c0 - 0.57 if taper < 1 else c0))], t + 0.10)
            elif kind < 0.33:                                 # a wider cap
                paint([(x + hw * e0 * 1.35, top), (x + hw * e1 * 1.35, top), (x + hw * e1 * 1.10, top - hw * 0.7), (x + hw * e0 * 1.10, top - hw * 0.7)], t + 0.06)
        if kind < 0.5 or tall > 0.4:
            m = max(1, hw * 0.10)
            paint([(x - m, top), (x + m, top), (x + m * 0.3, top - u * (0.05 + 0.10 * tall)), (x - m * 0.3, top - u * (0.05 + 0.10 * tall))], 0.35)
        floors = int(tall * u / (7.5 * k2 * S))
        for q in range(floors):
            wy = y0 - (q + 0.6) / floors * tall * u
            for s in range(max(2, int(hw / (4.2 * k2 * S)))):
                if windows and r.random() < (0.16 if DAY else 0.42):
                    wx = x + hw * r.uniform(-0.78, 0.78)
                    v = 1.15 * k2 * S
                    d.rectangle([wx - v, wy - v * 0.8, wx + v, wy + v * 0.8], fill=lerp(rgb("#6f5f86") if DAY else LAMP, tint, far + r.uniform(0, 0.45)))
    for (ya, ra), (yb, rb) in zip(OUTLINE, OUTLINE[1:]):
        rise, run = ya - yb, rb - ra
        long = math.hypot(rise, run) or 1
        out, up = rise / long, run / long
        n = max(10, int(64 * max(ra, rb)))
        for k in range(n):
            a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
            a = (a0 + a1) / 2
            t = tone(out * math.cos(a), up, -out * math.sin(a))
            t += 0.07 * (noise(k * 0.9 + ra * 40, ya * 60 + seed) - 0.5)
            if up < -0.3:                                     # the underside, ribbed, with light bounced off the clouds
                t = 0.10 + 0.55 * t + (0.16 if DAY else 0.07) + (0.05 if k % 2 else 0)
            paint([spot(a0, ya, ra), spot(a1 + 0.004, ya, ra), spot(a1 + 0.004, yb, rb), spot(a0, yb, rb)], t)
        line = [spot(math.pi * k / 60, ya, ra) for k in range(61)]
        d.line(line, fill=lerp(lerp(HULL_DARK, HULL, 0.08 if up < 0 else 0.5), tint, far), width=max(1, int(1.0 * k2 * S)))
    for y, rad, n in ((0.120, 0.52, 80), (0.070, 0.745, 110), (0.008, 1.0, 170), (-0.008, 1.0, 170), (-0.058, 0.905, 90), (-0.325, 0.165, 22)):
        for k in range(n):                                    # rows of windows round the rings
            a = math.pi * (k + 0.5) / n
            if not windows or noise(k * 0.35 + y * 900, seed) < 0.40 or math.sin(a) < 0.10:
                continue
            x, yy = spot(a, y, rad)
            v = 1.3 * k2 * S
            d.rectangle([x - v * (0.35 + 0.9 * math.sin(a)), yy - v * 0.7, x + v * (0.35 + 0.9 * math.sin(a)), yy + v * 0.7], fill=lerp(rgb("#6f5f86") if DAY else LAMP, tint, far + 0.25 * r.random()))
            if not DAY and abs(y) < 0.01:
                glow.append((x, yy))
    box = (int(cx - pad), int(cy - pad * 0.80))
    lay, cut = (im.resize((pad * 2, pad * 2), Image.LANCZOS) for im in (lay, cut))
    if not DAY and windows:
        m = Image.new("L", (pad * 2, pad * 2), 0)
        md = ImageDraw.Draw(m)
        md.ellipse([pad * 0.36, pad * 0.62, pad * 1.64, pad * 0.94], fill=64)
        m = m.filter(ImageFilter.GaussianBlur(size * 0.13))
        img.paste(Image.new("RGB", m.size, rgb("#ffa070")), box, m)
    img.paste(lay, box, cut)


def sea(img, near, towers):
    """The cloud sea, far to near, with whatever stands in it."""
    todo = sorted(towers, key=lambda t: -t[0])
    veils = [(760, 0.55), (560, 0.5), (420, 0.45), (320, 0.40), (240, 0.32), (180, 0.24), (130, 0.16)]
    z, row = FAR, 0
    while z > near:
        while todo and z < todo[0][0]:
            todo.pop(0)[1](img)
        while veils and z < veils[0][0]:
            img = mist(img, *veils.pop(0))
        gap = max(7.0, z * 0.042)
        reach = int(0.5 * W / F * z / gap) + 2
        for i in sorted(range(-reach, reach + 1), key=lambda i: (i * 7919 + row * 31) % 97):
            key = (i + 4000) * 10007 + row
            j = random.Random(key)
            x = (i + j.uniform(-0.4, 0.4) + 0.5 * (row % 2)) * gap
            zz = z * (1 + j.uniform(-0.016, 0.016))
            h = swell(x, zz)
            rise = h - (swell(x - gap * 1.6, zz) + swell(x + gap * 1.6, zz)) / 2       # on a crest or in a hollow
            crest = smooth(-2.2, 2.6, rise)
            big = smooth(0.46, 0.66, fbm(x * 0.021 + 15, zz * 0.024 + 33, 2)) * smooth(760, 300, zz)       # some banks heap up into large heads
            rad = gap * (0.60 + 0.45 * crest) * j.uniform(0.75, 1.2) * (1 + 1.25 * big * crest)
            sx, sy = project(x, h + rad * 0.15, zz)
            slope = (swell(x + 3, zz) - swell(x - 3, zz)) / 6
            base = (-slope * 1.4, 0.75, -0.5)
            open_ = smooth(0.30, 0.62, fbm(x * 0.010 + 41, zz * 0.012 + 8, 2))     # patches of sun
            low = (0.0 if DAY else 0.17 * smooth(190, 60, zz)) + 0.12 * (1 - crest)
            p = rad * F / zz
            billow(img, sx, sy, p, zz, key + 1, base, 0.34, 0.45 + 0.65 * open_, low)
            if crest < 0.40 and j.random() < 0.55:                                  # soft haze lying in the hollow
                veil = lerp(ramp(CLOUD, 0.62 if DAY else 0.20 + 0.16 * smooth(60, 260, zz)), air(sx), 0.35 + 0.6 * haze(zz))
                puff(img, sx, sy - 0.2 * p, p * 1.9, veil, veil, 2, key % SHAPES, 0.30)
        z -= max(3.6, z * 0.030)
        row += 1
    for _, draw in todo:
        draw(img)
    return img


def tower(x, z, wide, tall, seed):
    """A cumulus tower: lobes heaped on one another, broad at the foot and crown."""
    def width(t):
        """Half the tower's width at t, from its foot to its crown."""
        hw = wide * (1.25 - 0.70 * t ** 0.7) * math.sqrt(max(0.0, 1 - smooth(0.66, 1.10, t) ** 2))
        return hw * (0.62 + 0.76 * fbm(t * 5 + seed, 3.3, 2))

    def draw(img):
        r = random.Random(seed)
        lobes = []
        for _ in range(340):
            t = r.random() ** 0.85
            hw = width(t)
            a = r.uniform(0, math.pi)
            u, front = math.cos(a), math.sin(a)
            q = r.uniform(0.40, 1.0)
            lobes.append((front * q, u * q, t, hw, (r.uniform(0.17, 0.25) if r.random() < 0.6 else r.uniform(0.27, 0.40)) * (1.2 - 0.40 * t)))
        lobes.sort(key=lambda o: (round(o[0] * 4), o[2] * -1))
        mid = 1.1 * (fbm(seed, 1.5, 2) - 0.5) * wide
        for k in range(26):                                  # the body behind the lobes, so no sky shows between them
            t = 0.93 * (1 - k / 25)
            for side in (-0.45, 0.0, 0.45):
                sx, sy = project(x + side * width(t) + mid * t, -4 + tall * t, z)
                q = max(0.52 * width(t), 0.10 * wide) * F / z
                tones = [lerp(ramp(CLOUD, v), air(sx), haze(z)) for v in (0.46, 0.64)]
                puff(img, sx, sy, q * 1.1, *tones, WAYS - 2, k % SHAPES)
        for k, (front, side, t, hw, e) in enumerate(lobes):
            h = -4 + tall * t
            sx, sy = project(x + side * hw + mid * t, h, z - front * hw)
            up = 0.15 + 0.9 * smooth(0.70, 1.0, t)
            billow(img, sx, sy, wide * e * F / z, z, seed * 1000 + k, (side, up, -math.sqrt(1 - side * side)), 0.80, 1.0, 0.10 * smooth(0.35, 0.0, t))
    return (z, draw)


def deck(img):
    """The open deck's edge and its rail, seen from a standing person's height."""
    d = ImageDraw.Draw(img)
    eye, rim, rad = 1.75, 6.6, 15.0
    back = rim - rad                                         # the deck is a disc round this point
    light, dark = rgb("#d6b7b8"), rgb("#7b5f80")

    def at(r, a, h=0.0):
        x, z = r * math.sin(a), back + r * math.cos(a)
        z = max(0.35, z)
        return CX + F * x / z, HZ + F * (eye - h) / z

    span = 0.62
    edges = [(rad + 0.34, rad, 0.62), (rad, rad - 0.10, 0.30), (rad - 0.10, rad - 0.55, 0.86), (rad - 0.55, rad - 0.62, 0.34)]
    rings = []
    r0 = rad - 0.62
    while r0 > rad - 6.2:
        rings.append((r0, r0 - 0.80, None))
        r0 -= 0.80
    for outer, inner, flat in edges + rings:
        n = 150 if flat is not None else 40
        for k in range(n):
            a0, a1 = -span + 2 * span * k / n, -span + 2 * span * (k + 1) / n
            q = [at(outer, a0), at(outer, a1), at(inner, a1), at(inner, a0)]
            x, y = (q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2
            if flat is None:
                g = 0.60 + 0.10 * (noise(k * 3.7 + outer * 5, outer * 9) - 0.5) + 0.04 * (k % 2)
            else:
                g = flat
            sheen = math.exp(-((x - SUN[0]) / (0.16 * W)) ** 2)            # the sun's path on the polished floor
            col = lerp(lerp(dark, light, g), rgb("#fff0d8"), 0.50 * sheen * (1 if flat is None or flat > 0.5 else 0.4))
            d.polygon(q, fill=col)
            if flat is None:
                d.line([q[0], q[3]], fill=lerp(dark, col, 0.45), width=max(1, int(3 * S)))
                d.line([q[0], q[1]], fill=lerp(dark, col, 0.35), width=max(1, int(3 * S)))
    skirt = [at(rad + 0.34, -span + 2 * span * k / 90) for k in range(91)]
    d.line(skirt, fill=lerp(dark, light, 0.95), width=max(1, int(5 * S)))
    shadow = Image.new("L", (W, H), 0)                       # the rail's shadow, thrown toward the viewer
    sd = ImageDraw.Draw(shadow)
    posts = [-span + 2 * span * (k + 0.5) / 18 for k in range(18)]
    for a in posts:
        (x0, y0), (x1, y1) = at(rad - 0.3, a), at(rad - 2.3, a + 0.034)
        sd.line([(x0, y0), (x1, y1)], fill=90, width=max(1, int(16 * S)))
    for h in (1.0, 0.5):
        sd.line([at(rad - 0.3 - 2.0 * h, a + 0.034 * h) for a in [-span + 2 * span * k / 90 for k in range(91)]], fill=80, width=max(1, int((15 if h == 1 else 7) * S)))
    img.paste(Image.new("RGB", (W, H), dark), (0, 0), shadow.filter(ImageFilter.GaussianBlur(5 * S)))
    d = ImageDraw.Draw(img)
    arc = [-span + 2 * span * k / 120 for k in range(121)]
    for h, w, col in ((0.28, 5, "#8a6f90"), (0.52, 5, "#8a6f90"), (0.76, 5, "#8a6f90")):
        pts = [at(rad - 0.3, a, h) for a in arc]
        d.line(pts, fill=rgb(col), width=max(1, int(w * S)))
        d.line([(x, y - 2 * S) for x, y in pts], fill=rgb("#d9bcc0"), width=max(1, int(1.6 * S)))
    for a in posts:
        x, y = at(rad - 0.3, a)
        _, top = at(rad - 0.3, a, 1.04)
        w = 13 * S
        for s in range(6):
            t = (0.95, 0.80, 0.55, 0.35, 0.22, 0.30)[s]
            d.rectangle([x - w + 2 * w * s / 6, top, x - w + 2 * w * (s + 1) / 6, y], fill=lerp(rgb("#6b5278"), rgb("#f3dcd4"), t))
        d.rectangle([x - w * 2, y - 8 * S, x + w * 2, y + 8 * S], fill=rgb("#7c6286"))
        d.rectangle([x - w * 2, y - 9 * S, x + w * 0.6, y - 5 * S], fill=rgb("#e8cdca"))
    for drop, w, col in ((0, 34, "#80658a"), (-7, 22, "#d8b9bd"), (-12, 9, "#fff0e0")):
        d.line([(x, y + drop * S) for x, y in (at(rad - 0.3, a, 1.07) for a in arc)], fill=rgb(col), width=max(1, int(w * S)), joint="curve")
    return img


img = sky()
low = F * EYE / (H - HZ) * 0.62           # how near the bottom edge of the picture looks
if DAY:
    img = sea(img, max(low, 34), [
        tower(62, 225, 30, 80, 3), tower(168, 300, 32, 70, 8), tower(-158, 250, 30, 62, 5), tower(-330, 640, 50, 96, 9), tower(60, 700, 46, 70, 12),
        (520, lambda im: city(im, 0.475 * W, HZ - 0.066 * W, 0.040 * W, 0.45, 11, False))])
    img = deck(img)
else:
    img = sea(img, low, [tower(-330, 760, 46, 64, 9), tower(420, 800, 52, 70, 4), (430, lambda im: city(im, 0.675 * W, HZ - 0.100 * W, 0.116 * W, 0.07, 11))])
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)
