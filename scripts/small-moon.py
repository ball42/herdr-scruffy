#!/usr/bin/env python3
"""Small Moon: a grey armoured station half lit in space, or low over its plating by day.

    python3 scripts/small-moon.py [--day] OUT.jpg [W H]

By night the station is shaded point by point: plates at three sizes, the trench
round its middle, and lights in clusters on its dark side. By day the plating is
boxes on a curving ground, drawn far to near in one hard light, with the trench
running straight to the horizon. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

DAY = "--day" in sys.argv
args = [a for a in sys.argv[1:] if a != "--day"]
OUT = args[0] if args else "small-moon.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = (OW * 2, OH * 2) if DAY else (OW, OH)
S = OW / 3024                     # scale for sizes drawn in 3024-wide pixels
SEED = 1977 if DAY else 1983
TILT, ROLL = math.radians(24), math.radians(-14)       # how the station sits: the trench tilts and bows
CUT = [(-0.46, 0.0), (-0.46, -1.15), (0.46, -1.15), (0.46, 0.0)]      # across the trench: (x, height)

rng = random.Random(SEED)


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def smooth(a, b, v):
    """0 at a to 1 at b, eased; a may be the larger."""
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def layer(col=(0, 0, 0)):
    lay = Image.new("RGBA", (W, H), tuple(col) + (0,))
    return lay, ImageDraw.Draw(lay)


def h01(*k):
    """A stable pseudo-random number in [0, 1) from integer keys."""
    v = 2166136261
    for x in k:
        v = ((v ^ (x & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
    v ^= v >> 13
    v = (v * 1274126177) & 0xFFFFFFFF
    return (v ^ (v >> 16)) % 100000 / 100000


def finish(img, amount, lift):
    """Scale to size, add fine seeded grain and save."""
    img = img.convert("RGB").resize((OW, OH), Image.LANCZOS) if img.size != (OW, OH) else img.convert("RGB")
    g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
    g = Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // amount)
    ImageChops.add(img, g, 1, lift).save(OUT, quality=90)
    print(OUT)


# ---- Night: the station in space.
def space():
    img = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=lerp((4, 5, 12), (10, 12, 26), t) + (255,))
    # a faint galactic band running corner to corner, dust and haze
    band, bd = layer((90, 100, 140))
    for _ in range(140):
        u = rng.random()
        x = u * W
        y = H * (0.95 - 0.8 * u) + rng.gauss(0, 120) * S
        r = rng.uniform(80, 220) * S
        bd.ellipse([x - r, y - r * 0.6, x + r, y + r * 0.6], fill=(90, 100, 140, 10))
    img.alpha_composite(band.filter(ImageFilter.GaussianBlur(70 * S)))
    neb, nd = layer((120, 70, 110))
    nd.ellipse([W * 0.02, H * 0.55, W * 0.32, H * 0.95], fill=(120, 70, 110, 22))
    img.alpha_composite(neb.filter(ImageFilter.GaussianBlur(160 * S)))
    stars, sd = layer((255, 255, 255))
    for _ in range(1400):
        u = rng.random()
        near_band = rng.random() < 0.5
        x = u * W if near_band else rng.random() * W
        y = (H * (0.95 - 0.8 * u) + rng.gauss(0, 160) * S) if near_band else rng.random() * H
        r = rng.choice([0.6, 0.8, 1.0, 1.0, 1.4, 2.0]) * S * 1.3
        b = int(rng.uniform(110, 245))
        tint = rng.choice([(b, b, b), (b, b, min(255, b + 25)), (min(255, b + 20), b, b - 10)])
        sd.ellipse([x - r, y - r, x + r, y + r], fill=tint + (255,))
    img.alpha_composite(stars)
    for _ in range(14):  # a few bright stars with soft halos
        x, y = rng.random() * W, rng.random() * H
        g, gd = layer((220, 230, 255))
        gd.ellipse([x - 9 * S, y - 9 * S, x + 9 * S, y + 9 * S], fill=(220, 230, 255, 70))
        img.alpha_composite(g.filter(ImageFilter.GaussianBlur(6 * S)))
    return img

def unit(x, y, z):
    n = math.sqrt(x * x + y * y + z * z)
    return x / n, y / n, z / n


LIGHT = unit(-0.62, -0.5, 0.6)    # from the upper left, as y runs down


def frame(nx, ny, nz):
    """A view-space normal in the station's own frame, y along its axis."""
    y1 = ny * math.cos(TILT) - nz * math.sin(TILT)
    z1 = ny * math.sin(TILT) + nz * math.cos(TILT)
    return nx * math.cos(ROLL) - y1 * math.sin(ROLL), nx * math.sin(ROLL) + y1 * math.cos(ROLL), z1


def plates(lat, lon, rows, wide, key):
    """(tone, nearness to a seam) of the plate at a place, rows per radian; plates keep their
    width toward the poles, and each row starts at its own offset."""
    fr = (lat + 2) * rows
    row = int(fr)
    n = max(5, int(2 * math.pi * rows / wide * math.cos((row + 0.5) / rows - 2)))
    fc = (lon + math.pi) / (2 * math.pi) * n + h01(row, key) * 7
    col = int(fc)
    return h01(row, col % n, key + 1), min(fr - row, row + 1 - fr, (fc - col) * wide, (col + 1 - fc) * wide)


def skin(by, lat, lon):
    """The plating's brightness at a place, 1 in the middle."""
    big, e0 = plates(lat, lon, 7, 2.6, 21)
    own = int(big * 997)           # each big plate is cut up in its own way
    mid, e1 = plates(lat, lon, 15 + 5 * (own % 4), 0.9 + 0.5 * (own % 5), 31 + own)
    fine, _ = plates(lat, lon, 62 + 16 * (own % 5), 0.8 + 0.7 * (own % 3), 41 + own)
    v = 1 + 0.15 * (big - 0.5) + 0.075 * (mid - 0.5) + (0.05 + 0.04 * (own % 4)) * (fine - 0.5)
    if e0 < 0.030:
        v *= 0.90
    if e1 < 0.05:
        v *= 0.965
    a = abs(by)
    if a < 0.013:                  # the trench, its floor broken by bays
        return v * (0.26 + 0.16 * (h01(int((lon + math.pi) * 34), 61) > 0.72))
    if -0.019 < by < 0:
        return v * 0.62
    if 0 < by < 0.020:
        return v * 1.16
    if a < 0.052:                  # heavier works along both its edges
        return v * (0.90 + 0.16 * (h01(int((lon + math.pi) * 46), by > 0, 71) - 0.5))
    return v


def station(img):
    cx, cy, R = W * 0.70, H * 0.37, 380 * S
    k = 2                          # the station is drawn double size
    n = int(R * k) + 2
    body = Image.new("RGBA", (2 * n, 2 * n), (0, 0, 0, 0))
    px = body.load()
    for j in range(2 * n):
        ny = (j - n + 0.5) / (R * k)
        for i in range(2 * n):
            nx = (i - n + 0.5) / (R * k)
            rr = nx * nx + ny * ny
            if rr >= 1:
                continue
            nz = math.sqrt(1 - rr)
            bx, by, bz = frame(nx, ny, nz)
            lat, lon = math.asin(max(-1.0, min(1.0, by))), math.atan2(bx, bz)
            v = skin(by, lat, lon)
            lam = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
            lit = smooth(-0.07, 0.30, lam) * (0.30 + 0.70 * max(0.0, lam))
            v = 1 + (v - 1) * (1 + 0.9 * smooth(0.45, 0.10, lam))     # low light picks out the plates
            t = 158 * v * (0.040 + 0.96 * lit)
            col = (int(t * 0.94), int(t * 0.97), int(t * 1.04))
            rim = max(0.0, (rr - 0.95) / 0.05) * max(0.0, lam)
            px[i, j] = lerp(col, (220, 226, 236), rim * 0.45) + (int(255 * min(1.0, (1 - rr) * R * k / 2)),)
    lights = ImageDraw.Draw(body)
    for _ in range(15000):          # windows, in rows, gathered where people are
        a, q = rng.uniform(0, 2 * math.pi), math.sqrt(rng.random()) * 0.975
        nx, ny = math.cos(a) * q, math.sin(a) * q
        nz = math.sqrt(1 - nx * nx - ny * ny)
        lam = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
        bx, by, bz = frame(nx, ny, nz)
        lat, lon = math.asin(max(-1.0, min(1.0, by))), math.atan2(bx, bz)
        here = plates(lat, lon, 9, 1.6, 91)[0]
        bright, dim = rng.uniform(60, 235), rng.random()
        fr = (lat + 2) * 64
        if lam > 0.16 or dim > 0.10 + 1.5 * max(0.0, here - 0.45) ** 1.2 or abs(fr - int(fr) - 0.5) > 0.16:
            continue
        x, y = n + nx * R * k, n + ny * R * k
        under = body.getpixel((int(x), int(y)))[:3]
        lights.rectangle([x, y, x + 3.4 * S, y + 1.8 * S], fill=lerp(under, (255, 222, 170), bright / 255 * smooth(0.16, -0.06, lam)) + (255,))
    body = body.resize((2 * n // k, 2 * n // k), Image.LANCZOS)
    img.alpha_composite(body, (int(cx) - n // k, int(cy) - n // k))
    halo, hd = layer((180, 200, 240))
    hd.ellipse([cx - R * 1.03, cy - R * 1.03, cx + R * 1.03, cy + R * 1.03], outline=(180, 200, 240, 40), width=max(1, int(10 * S)))
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).pieslice([cx - R * 1.1, cy - R * 1.1, cx + R * 1.1, cy + R * 1.1], 150, 300, fill=255)
    halo.putalpha(ImageChops.multiply(halo.getchannel("A"), m))
    img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(8 * S)))


# ---- Day: low over the plating.
F, HZ = 0.62 * W, 0.29 * H
HAZE = (190, 199, 212)
REACH = 1.75                      # how far a thing one high throws its shadow, to the right
FAR = 62.0


def project(x, h, z):
    u = x / z * 0.62
    return W / 2 + F * x / z, HZ - F * (h - 1) / z + 0.17 * H * u * u


def aside(u):
    """How far into the picture's right end a place u of the way across is, 0 to 1: the app's rail of faint names sits over it."""
    return smooth(0.62, 0.77, u)


def grey(t, z, x=0.0):
    """A plating tone seen at a distance. The light is softer on the right, where the rail is."""
    t += (163 - t) * 0.36 * aside(0.5 + 0.62 * x / z)
    warm = smooth(90, 200, t)      # sunlight is warm, shade is cool
    col = (int(min(255, t * (0.93 + 0.085 * warm))), int(min(255, t * (0.98 + 0.018 * warm))), int(min(255, t * (1.10 - 0.125 * warm))))
    return lerp(col, HAZE, 0.94 * (1 - math.exp(-max(0, z - 3) / 24)))


def split(x, z, w, d, deep, key):
    """Cut a plate in two, and those again, down to a size that still shows at its distance."""
    least = max(0.13, z * 0.030)
    if deep and max(w, d) > least * 2 and (deep > 3 or h01(key, 1) < 0.86):
        cut = 0.30 + 0.40 * h01(key, 2)
        if w > d * (0.7 + 0.6 * h01(key, 3)):
            return split(x, z, w * cut, d, deep - 1, key * 2 + 1) + split(x + w * cut, z, w * (1 - cut), d, deep - 1, key * 2 + 2)
        return split(x, z, w, d * cut, deep - 1, key * 2 + 1) + split(x, z + d * cut, w, d * (1 - cut), deep - 1, key * 2 + 2)
    a = h01(key, 4)
    h = 0.012 + 0.030 * h01(key, 5) if a < 0.62 else 0.045 + 0.06 * h01(key, 5) if a < 0.92 else 0.10 + 0.17 * h01(key, 5)
    h *= 1 - 0.65 * smooth(0.40, 0.47, (x + w / 2) / z)     # lower and plainer behind the app's list of names
    if max(w, d) > 0.7:
        h *= 0.4
    return [(x, z, w, d, h, key)]


CELL = 1.6


def beside(p):
    """The plate if it clears the trench; far off, where plates are wide, the parts of it that do."""
    x, z, w, dep, h, key = p
    lip = CUT[-1][0]
    if x > lip or x + w < -lip:
        return [p]
    if z < 18:
        return []
    return [(a, z, b - a, dep, h, key) for a, b in ((x, min(x + w, -lip)), (max(x, lip), x + w)) if b > a]


def plating():
    """Every plate in view, as {(column, row): [(x, z, w, d, height, key)]}."""
    cells = {}
    for j in range(-1, int(FAR / CELL)):
        z = 0.9 + j * CELL
        side = int(0.95 * (z + CELL) / CELL) + 1
        for i in range(-side - 1, side + 1):
            cells[i, j] = [q for p in split(i * CELL, z, CELL, CELL, 7, (i + 500) * 1009 + j * 7919) for q in beside(p)]
    return cells


def level(cells, x, z):
    for p in cells.get((math.floor(x / CELL), math.floor((z - 0.9) / CELL)), ()):
        if p[0] <= x < p[0] + p[2] and p[1] <= z < p[1] + p[3]:
            return p[4]
    return 0.0


def box(d, x, z, w, dep, base, h, tone, cells=None):
    """A lit box: its top, the side toward the middle and the face toward the viewer."""
    top, x1, z1 = base + h, x + w, z + dep
    if x > 0:
        d.polygon([project(x, base, z), project(x, base, z1), project(x, top, z1), project(x, top, z)], fill=grey(min(250, tone * 1.22), z, x))
    elif x1 < 0:
        d.polygon([project(x1, base, z), project(x1, base, z1), project(x1, top, z1), project(x1, top, z)], fill=grey(tone * 0.50, z))
    d.polygon([project(x, base, z), project(x1, base, z), project(x1, top, z), project(x, top, z)], fill=grey(tone * 0.70, z, x))
    edge = min(0.010, w * 0.06, dep * 0.06) if z < 14 else 0
    if edge:
        d.polygon([project(x, top, z), project(x1, top, z), project(x1, top, z1), project(x, top, z1)], fill=grey(tone * 0.86, z, x))
    d.polygon([project(x + edge, top, z + edge), project(x1 - edge, top, z + edge), project(x1 - edge, top, z1 - edge), project(x + edge, top, z1 - edge)], fill=grey(tone, z, x))
    if cells and z < 24:           # the shadow a taller plate to the left lays across this top
        for k in range(4):
            za, zb = z + dep * k / 4, z + dep * (k + 1) / 4
            run = max((level(cells, x - s, (za + zb) / 2) - top) * REACH - s for s in (0.01, 0.14, 0.32))
            if run > 0:
                xe = min(x1, x + run)
                d.polygon([project(x, top, za), project(xe, top, za), project(xe, top, zb), project(x, top, zb)], fill=grey(tone * 0.58, z, x))


def front(d, p, tone):
    """Panels and slots on the face a taller block turns to the viewer."""
    x, z, w, dep, h, key = p
    rows = max(2, int(h / 0.045))
    for r in range(rows):
        n = 2 + int(h01(key, 40, r) * 4)
        for c in range(n):
            a = h01(key, 41, r, c)
            xa, xb = x + w * (c + 0.12) / n, x + w * (c + 0.88) / n
            ya, yb = h * (r + 0.16) / rows, h * (r + 0.84) / rows
            if a < 0.60:
                d.polygon([project(xa, ya, z), project(xb, ya, z), project(xb, yb, z), project(xa, yb, z)], fill=grey(tone * (0.60 + 0.20 * h01(key, 42, r, c)), z, x))
            elif a < 0.72:
                ym = (ya + yb) / 2
                d.polygon([project(xa, ym - h * 0.02, z), project(xb, ym - h * 0.02, z), project(xb, ym + h * 0.02, z), project(xa, ym + h * 0.02, z)], fill=grey(tone * 0.36, z, x))


def fittings(d, p, tone):
    """Small things on a near plate: slots, a hatch, pipes, or a few boxes."""
    x, z, w, dep, h, key = p
    a = h01(key, 8)
    if a < 0.10:
        for k in range(4):
            za = z + dep * (0.18 + 0.17 * k)
            d.polygon([project(x + w * 0.16, h, za), project(x + w * 0.84, h, za), project(x + w * 0.84, h, za + dep * 0.075), project(x + w * 0.16, h, za + dep * 0.075)], fill=grey(tone * 0.48, z, x))
    elif a < 0.16:
        q = min(w, dep) * 0.30
        for size, t in ((1.0, 0.62), (0.86, 1.06), (0.55, 0.84)):
            d.polygon([project(x + w / 2 + math.cos(k * math.pi / 14) * q * size, h, z + dep / 2 + math.sin(k * math.pi / 14) * q * size) for k in range(28)], fill=grey(tone * t, z, x))
    elif a < 0.30:
        for k in range(1 + int(h01(key, 9) * 3)):
            if w > dep:
                box(d, x + w * 0.06, z + dep * (0.66 - 0.22 * k), w * 0.88, dep * 0.07, h, 0.012, tone * 1.04)
            else:
                box(d, x + w * (0.20 + 0.22 * k), z + dep * 0.06, w * 0.07, dep * 0.88, h, 0.012, tone * 1.04)
    elif a < 0.52:
        spots = sorted(((h01(key, 10, k), h01(key, 11, k), k) for k in range(5)), key=lambda q: -q[1])
        for u, v, k in spots:
            ww, dd, hh = w * (0.10 + 0.18 * h01(key, 12, k)), dep * (0.08 + 0.14 * h01(key, 13, k)), 0.010 + 0.03 * h01(key, 14, k)
            xx, zz = x + (w - ww) * (0.08 + 0.80 * u), z + (dep - dd) * (0.08 + 0.80 * v)
            xe = min(x + w, xx + ww + hh * REACH)
            d.polygon([project(xx + ww, h, zz), project(xe, h, zz), project(xe, h, zz + dd), project(xx + ww, h, zz + dd)], fill=grey(tone * 0.58, z, x))
            box(d, xx, zz, ww, dd, h, hh, tone * 1.02)


def sunlit(o, h):
    """Whether light coming over the left lip reaches a place in the cut."""
    return all(h > y + 1e-6 - (o - a) / REACH or a >= o - 1e-6 for a, y in CUT)


def cut(d, z0, z1):
    """The trench between two distances: its floor and both walls, in strips."""
    row = int(z1 * 2.4)
    for k, ((a, ha), (b, hb)) in enumerate(zip(CUT, CUT[1:])):
        wall = a == b
        n = max(1, int((abs(ha - hb) if wall else b - a) / 0.11)) if z1 < 26 else 2
        for i in range(n):
            s, e = i / n, (i + 1) / n
            oa, ob, ya, yb = a + (b - a) * s, a + (b - a) * e, ha + (hb - ha) * s, ha + (hb - ha) * e
            lit = sunlit((oa + ob) / 2, (ya + yb) / 2) and not (wall and hb < ha)
            t = (214 if wall else 184) if lit else (88 if wall else 80)
            t *= 0.94 + 0.12 * h01(row // (1 + i % 3), i, k, 17)
            pts = [project(oa, ya, z0), project(ob, yb, z0), project(ob, yb, z1), project(oa, ya, z1)]
            d.polygon(pts, fill=grey(t, z1), outline=grey(t, z1))


def works(d, j, foot):
    """Boxes on the trench's floor, and ribs and ducts along its walls."""
    z0 = 0.9 + j * CELL
    r = random.Random(j * 31 + 5)
    out = []
    for (a, ha), (b, hb) in zip(CUT, CUT[1:]):
        if a == b:
            for _ in range(9):
                z, dep, h = z0 + r.random() * CELL, r.choice([0.06, 0.10, 0.35, 0.8]), r.uniform(0.02, 0.10)
                y, w, x = min(ha, hb) + r.random() * (abs(ha - hb) - h), r.uniform(0.015, 0.055), a
                if z < foot:
                    continue
                lit = hb > ha and sunlit(a - w, y + h)
                out.append((x if hb < ha else x - w, z, w, dep, y, h, 206 if lit else 98))
        else:
            for _ in range(int(26 * (b - a) + 4)):
                z, w, dep, h = z0 + r.random() * CELL, r.uniform(0.05, 0.26), r.uniform(0.05, 0.36), r.uniform(0.010, 0.07)
                o = a + 0.02 + r.random() * max(0.0, b - a - w - 0.04)
                if z > foot and o + w < b - 0.01:
                    out.append((o, z, w, dep, ha, h, 186 if sunlit(o, ha + h) and sunlit(o + w, ha + h) else 92))
    for x, z, w, dep, y, h, t in sorted(out, key=lambda q: (-q[1], -abs(q[0]))):
        box(d, x, z, w, dep, y, h, t * r.uniform(0.92, 1.08))


def lamps(d, z0, z1):
    """Warm lights on the shaded walls of the cut."""
    for k, ((a, ha), (b, hb)) in enumerate(zip(CUT, CUT[1:])):
        j = int(z0 / 0.31)
        if a == b and int(z1 / 0.31) != j and h01(j, k, 23) < 0.5 and not sunlit(a, ha * 0.4 + hb * 0.6):
            x, y = project(a, ha * 0.4 + hb * 0.6, z0)
            q = max(1.5 * S, 11 * S / z0 ** 0.8)
            d.ellipse([x - q, y - q * 0.7, x + q, y + q * 0.7], fill=lerp((255, 214, 150), HAZE, z0 / 40))


def day():
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    top = HZ * 1.25
    for y in range(int(top) + 2):
        d.line([(0, y), (W, y)], fill=lerp((58, 72, 102), (196, 204, 216), (y / top) ** 1.5))
        for k in range(160):       # the dark overhead thins toward the right end
            u = 0.50 + k / 400
            d.line([(W * u, y), (W, y)], fill=lerp(lerp((58, 72, 102), (92, 107, 138), smooth(0.50, 0.80, u)), (196, 204, 216), (y / top) ** 1.5))
    for _ in range(170):
        x, y, q = rng.random() * W, rng.random() * HZ * 0.6, rng.choice([0.9, 1.3, 1.7]) * 2.2 * S
        d.ellipse([x - q, y - q, x + q, y + q], fill=lerp(img.getpixel((int(x), int(y))), (240, 244, 255), rng.uniform(0.3, 0.8) * (1 - 0.4 * aside(x / W))))
    sx, sy = 0.11 * W, 0.085 * H
    small = (378, max(2, round(378 * H / W)))
    m = Image.new("L", small)
    for j in range(small[1]):
        for i in range(small[0]):
            q = math.hypot((i + 0.5) / 378 * W - sx, (j + 0.5) / 378 * W - sy) / W
            m.putpixel((i, j), int(255 * (0.42 * math.exp(-q / 0.16) + 0.34 * math.exp(-(q / 0.045) ** 2))))
    sun = Image.new("RGB", (W, H), (255, 247, 228))
    img = Image.composite(sun, img, m.resize((W, H), Image.BICUBIC))
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).ellipse([sx - 108 * S, sy - 108 * S, sx + 108 * S, sy + 108 * S], fill=255)
    img = Image.composite(sun, img, m.filter(ImageFilter.GaussianBlur(9 * S)))
    d = ImageDraw.Draw(img)
    cells = plating()
    edge = CUT[-1][0]
    foot = F / (H - HZ) * 0.72     # how near the bottom edge of the picture looks
    d.polygon([project(-FAR, 0, FAR), *[project(u * FAR / 20, 0, FAR) for u in range(-20, 21)], project(FAR, 0, FAR), (W, H), (0, H)], fill=grey(190, FAR))
    d.polygon([project(a, y, FAR) for a, y in CUT], fill=grey(84, FAR))       # the trench running on past the last of it
    for j in range(int(FAR / CELL) - 1, -2, -1):
        z1 = 0.9 + (j + 1) * CELL
        steps = 5 if z1 > 25 else 12 if z1 > 9 else 26
        for s in range(steps, 0, -1):
            za, zb = z1 - CELL + CELL * (s - 1) / steps, z1 - CELL + CELL * s / steps
            if zb < foot:
                continue
            za = max(za * 0.995, foot * 0.9)
            for way in (-1, 1):    # the bare plate under everything, up to the lips of the cut
                far = way * 1.0 * zb
                xs = [way * edge + (far - way * edge) * q / 12 for q in range(13)]
                d.polygon([project(x, 0, zb) for x in xs] + [project(x, 0, za) for x in reversed(xs)], fill=grey(158, zb), outline=grey(158, zb))
            cut(d, za, zb)
            if zb < 22:
                lamps(d, za, zb)
        if z1 > foot and z1 < 30:
            works(d, j, foot)
        row = [p for (i, jj), ps in cells.items() if jj == j for p in ps if p[1] + p[3] > foot]
        for p in sorted(row, key=lambda p: (-p[1], -abs(p[0] + p[2] / 2))):
            x, z, w, dep, h, key = p
            near = max(z, foot * 0.9)
            p = (x, near, w, z + dep - near, h, key)
            tone = 184 + 34 * (h01(key, 6) - 0.5) + (9 if h > 0.09 else 0)
            box(d, x, near, w, z + dep - near, 0, h, tone, cells)
            if z < 13 and min(w, dep) > 0.16:
                fittings(d, p, tone)
            if z < 16 and h > 0.085:
                front(d, p, tone)
        if z1 < 40:                # a curb of small blocks along both lips
            for s in range(8, 0, -1):
                z = z1 - CELL + CELL * (s - 1) / 8
                for way in (-1, 1):
                    q = h01(j, s, way + 5, 29)
                    if z > foot and q < 0.72:
                        x = way * (edge + 0.05)
                        box(d, x - 0.045, z, 0.09, 0.07 + 0.10 * q, 0, 0.02 + 0.09 * h01(j, s, way + 5, 31), 196)
    return img


if DAY:
    finish(day(), 30, -4)
else:
    img = space()
    station(img)
    finish(img, 42, 1)
