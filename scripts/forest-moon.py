"""Render an original forest-moon wallpaper: the night forest, giant mossy trunks
and a village of huts and rope bridges high in the trees, their doorways and
rails lit with fires, a banded gas giant seen through the canopy. With --day, the
same forest in morning sun: ferns and moss between the trunks and beams
through the mist.

Original artwork, drawn in code. Needs Pillow.
Usage: python3 scripts/forest-moon.py [--day] OUT.jpg [WIDTH HEIGHT]
"""

import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

DAY = "--day" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--day"]
W, H = (int(ARGS[1]), int(ARGS[2])) if len(ARGS) > 2 else (3024, 1964)
OUT = ARGS[0]

# ---- Day: the forest floor in sun. Runs and exits before the night code below, so night's bytes don't move.
def day():
    """The forest floor in morning sun: giant trunks, ferns and moss, beams through
    the mist, and a village of huts and rope bridges high in the trees. Drawn at
    double size and scaled down."""
    DW, DH = W * 2, H * 2
    S = DW / 6048                              # one unit of line width
    F, CX, HZ, EYE = 0.62 * DW, 0.50 * DW, 0.665 * DH, 3.0
    LX, LY, LZ = -0.80, 0.50, -0.30            # the sun: from the upper left, a little behind the viewer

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

    def aside(sx):
        """How far into the picture's right end a place is, 0 to 1: the app's rail of faint names sits over it."""
        return smooth(0.60 * DW, 0.75 * DW, sx)

    BARK_SOFT, MOSS_SOFT, LEAF_SOFT = rgb("#6a5141"), rgb("#4b6a46"), rgb("#44704e")   # the shade there, opened up
    AIR, GLOW = rgb("#b4cf9a"), rgb("#fff4c6")
    BARK, BARK_DARK, BARK_LIT = rgb("#8f5f41"), rgb("#2a211b"), rgb("#f6c68c")
    MOSS, MOSS_DARK, MOSS_LIT = rgb("#5f8236"), rgb("#1b3420"), rgb("#dfe67c")
    LEAF, LEAF_DARK, LEAF_LIT = rgb("#4f8443"), rgb("#163626"), rgb("#e0ee88")
    LITTER, LITTER_DARK = rgb("#a5804f"), rgb("#3c3a22")
    WOOD, WOOD_DARK = rgb("#bd8a55"), rgb("#33261b")
    THATCH, THATCH_DARK = rgb("#e8bd6a"), rgb("#4a3820")
    # The trunks: place and radius. The middle keeps only distant ones, for the terminals.
    TRUNKS = [(-9.7, 14.0, 2.1), (10.5, 13.6, 2.2), (-10.2, 28, 1.9), (13.0, 31, 2.2), (-21.5, 43, 2.4), (2.2, 50, 2.2), (-12.5, 57, 2.6), (19.5, 53, 2.6),
              (-33, 68, 2.6), (9.0, 78, 2.6), (33, 72, 2.4), (-4.5, 90, 2.8), (-40, 98, 2.8), (21, 104, 2.8), (-21, 108, 3.0), (46, 112, 3.0), (3.5, 124, 3.0), (-58, 128, 3.0), (33, 134, 3.0)]
    far = random.Random(5)
    for k in range(64):
        z = far.uniform(135, 330)
        TRUNKS.append((far.uniform(-0.88, 0.88) * z, z, far.uniform(2.0, 3.6)))

    def haze(z):
        return 1 - math.exp(-z * 0.0085)

    def project(x, h, z):
        return CX + F * x / z, HZ - F * (h - EYE) / z

    def light(nx, ny, nz):
        return max(0.0, nx * LX + ny * LY + nz * LZ)

    def dapple(x, y, z):
        """How much sun gets through the canopy to a point, followed back along the light."""
        u, v = x - LX / LY * y, z - LZ / LY * y
        return smooth(0.44, 0.60, fbm(u * 0.13 + 4, v * 0.13 + 9, 3))

    def air():
        """The bright mist behind everything, brightest where the sun comes in."""
        w = 756
        h = max(2, round(w * DH / DW))
        im = Image.new("RGB", (w, h))
        px = im.load()
        stops = [(0.0, rgb("#6f9f6a")), (0.45, rgb("#9fc388")), (0.70, rgb("#bdd69f")), (1.0, rgb("#94b37c"))]
        for j in range(h):
            base = ramp(stops, j / h)
            for i in range(w):
                q = math.hypot((i / w - 0.30) / 0.36, (j / h - 0.14) / 0.60)
                leaf = fbm(i / w * 16, j / w * 16, 4)
                c = lerp(base, GLOW, 0.95 * math.exp(-q * q))
                px[i, j] = lerp(c, lerp(LEAF, AIR, 0.52), 0.60 * smooth(0.50, 0.66, leaf) * smooth(0.55, 0.10, j / h))
        return im.resize((DW, DH), Image.BICUBIC)

    def floor(img):
        """The forest floor: moss, litter and patches of sun."""
        w = 1512
        top = int(HZ)
        n = max(2, round((DH - top) * w / DW))
        im = Image.new("RGB", (w, n))
        px = im.load()
        for j in range(n):
            z = min(900.0, EYE * F / ((j + 0.5) / n * (DH - top)))
            f = haze(z)
            for i in range(w):
                x = ((i + 0.5) / w * DW - CX) / F * z
                g = fbm(x * 0.35 + 3, z * 0.35 + 8, 5)
                fine = fbm(x * 3.1, z * 3.1, 3)
                sun = dapple(x, 0, z)
                c = lerp(lerp(MOSS_DARK, MOSS, 0.35 + 0.9 * (fine - 0.2)), lerp(LITTER_DARK, LITTER, 0.3 + 0.9 * (fine - 0.2)), smooth(0.50, 0.62, g))
                c = lerp(c, MOSS_LIT, 0.62 * sun * (0.4 + 0.8 * fine))
                for tx, tz, tr in TRUNKS[:8]:                  # the near trunks' shadows, lying to the right and away
                    ax, az = x - tx, z - tz
                    along = ax * 0.936 + az * 0.351
                    if along > -tr and abs(ax * 0.351 - az * 0.936) < tr:
                        c = lerp(c, MOSS_DARK, 0.45 * smooth(60, 5, along))
                    near = math.hypot(ax, az) / tr
                    if near < 2.6:
                        c = lerp(c, MOSS_DARK, 0.55 * smooth(2.6, 1.2, near))
                px[i, j] = lerp(c, AIR, f)
        img.paste(im.resize((DW, DH - top), Image.BICUBIC), (0, top))

    def trunk(d, x, z, rad):
        """One giant trunk: fissured bark, a flared foot, moss on its foot and shaded side."""
        f = haze(z)
        seed = x * 3.7 + z * 1.3
        wide = 2 * rad * F / z
        cols = int(max(6, min(420, wide / ((4 if z < 100 else 7) * S))))
        top = EYE + HZ * z / F + 1
        low = EYE - (DH - HZ) * z / F
        y0 = max(-0.3, low - 0.5)
        rows = int(max(14, min(900, (top - y0) * F / z / ((7 if z < 100 else 15) * S))))
        plain = z > 130

        def spot(k, y):
            a = math.pi * k / cols
            flare = 1.15 * math.exp(-max(0, y) / 1.5) + 0.22 * math.exp(-max(0, y) / 6)
            r = rad * (1 + flare * (0.62 + 0.38 * math.sin(a * 7 + seed)) - 0.0035 * y)
            return (*project(x - r * math.cos(a), y, z - 0.4 * (r - rad) * math.sin(a)), a)

        ys = [y0 + (top - y0) * (r / rows) ** 1.25 for r in range(rows + 1)]
        line = [spot(k, ys[0]) for k in range(cols + 1)]
        for r in range(rows):
            above = [spot(k, ys[r + 1]) for k in range(cols + 1)]
            y = (ys[r] + ys[r + 1]) / 2
            sun = dapple(x - rad, y, z) * 0.75 + 0.25
            for k in range(cols):
                a = math.pi * (k + 0.5) / cols
                nx, nz = -math.cos(a), -math.sin(a)
                lit = light(nx, 0.1, nz)
                calm = aside(line[k][0])
                bark_dark = lerp(BARK_DARK, BARK_SOFT, 0.8 * calm)
                if plain:
                    c = lerp(bark_dark, BARK, 0.35 + 0.9 * lit * sun)
                else:
                    u = a * rad * 1.55 + seed
                    warp = 0.9 * (noise(u * 0.8, y * 0.16) - 0.5)
                    plate = abs(2 * fbm(u * 1.5 + warp, y * 0.085 + seed, 3) - 1)
                    split = abs(2 * noise(u * 4.6 + 2 * warp, y * 0.30 + seed) - 1)
                    crack = smooth(0.00, 0.15, plate) * (0.45 + 0.55 * smooth(0.02, 0.30, split))
                    if z < 100:                                 # close enough to see the fibres
                        fibre = noise(u * 17 + 5 * warp, y * 0.9) + 0.6 * noise(u * 34, y * 2.6)
                        crack *= 0.62 + 0.48 * smooth(0.35, 1.05, fibre)
                    grit = fbm(u * 7, y * 2.4, 5 if z < 100 else 2)
                    c = lerp(bark_dark, BARK, (0.22 + 0.55 * lit + 0.45 * (grit - 0.5)) * (0.35 + 0.65 * crack))
                    c = lerp(c, BARK_LIT, 0.78 * sun * smooth(0.30, 0.95, lit) * crack * (0.6 + 0.7 * grit))
                    green = smooth(0.52, 0.62, fbm(u * 0.9 + 30, y * 0.42 + 4, 6 if z < 100 else 4) + 0.32 * math.exp(-max(0, y) / 2.6) + 0.10 * smooth(0.2, 0.9, math.cos(math.pi - a)))
                    c = lerp(c, lerp(lerp(lerp(MOSS_DARK, MOSS_SOFT, calm), MOSS, 0.28 + 0.7 * lit + 1.3 * (grit - 0.5)), MOSS_LIT, 0.65 * sun * lit), 0.85 * green)
                back = smooth(0.25, 0.0, a / math.pi) + 0.6 * smooth(0.80, 1.0, a / math.pi)      # light wrapping round its edges
                c = lerp(c, GLOW, 0.22 * back)
                c = lerp(c, AIR, f)
                if line[k + 1][0] <= line[k][0]:
                    continue                                   # folded behind the flare of the foot
                d.polygon([line[k][:2], line[k + 1][:2], above[k + 1][:2], above[k][:2]], fill=c, outline=c)
            line = above

    def bough(d, x, y, z, long, side, key):
        """A drooping conifer bough, its needles in flat hanging fans."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        sun = dapple(x, y, z)
        n = int(max(6, min(26, long * u / (34 * S))))
        rib = []
        for k in range(n + 1):
            t = k / n
            rib.append(project(x + side * long * t, y + long * (0.10 * t - 0.42 * t * t), z - 0.2 * long * t))
        d.line(rib, fill=lerp(lerp(BARK_DARK, BARK_SOFT, aside(rib[0][0])), AIR, f), width=max(1, int(0.07 * u)))
        for k in range(1, n + 1):
            t = k / n
            px, py = rib[k]
            size = long * u * 0.20 * math.sin(math.pi * min(1, 0.16 + 0.80 * t)) + 3 * S
            for s in range(5):
                a = rr.uniform(0.15, 1.35) if s % 2 else rr.uniform(1.8, 3.0)
                ex, ey = px + size * math.cos(a) * rr.uniform(0.7, 1.25), py + size * math.sin(a) * rr.uniform(0.35, 0.8)
                w = size * 0.17
                c = lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(px)), LEAF, rr.uniform(0.15, 0.95))
                c = lerp(c, LEAF_LIT, (0.70 * sun + 0.10) * rr.random())
                d.polygon([(px, py - w * 0.4), ((px + ex) / 2 - w * 0.2, (py + ey) / 2 - w), (ex, ey), ((px + ex) / 2 + w * 0.2, (py + ey) / 2 + w)], fill=lerp(c, AIR, f))

    def fern(d, x, z, size, key):
        """A fern: arching fronds from one root, leaflets down both sides."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        sun = dapple(x, 0.5, z)
        bx, by = project(x, 0, z)
        fronds = rr.randint(8, 12)
        wide = 0.12 if size * u > 220 * S else 0.20             # leaflets stand apart once they're big enough to see
        n = int(max(5, min(34, size * u / (14 * S))))
        for k in sorted(range(fronds), key=lambda k: -abs(k - fronds / 2)):
            a = math.pi * (0.06 + 0.88 * (k + rr.random() * 0.6) / fronds)
            long = size * rr.uniform(0.75, 1.15)
            tone = rr.uniform(0.10, 0.75)
            pts = []
            for t in range(n + 1):
                q = t / n
                pts.append((bx + math.cos(a) * long * u * q * (1 + 0.15 * q), by - u * long * (math.sin(a) * q * 1.05 - 0.50 * q * q)))
            for t in range(1, n):
                (px, py), (qx, qy) = pts[t], pts[t + 1]
                m = math.hypot(qx - px, qy - py) or 1
                dx, dy = (qx - px) / m, (qy - py) / m
                leaf = 0.20 * long * u * (1 - t / n) ** 0.75 * smooth(0, 0.22, t / n) + 1.5 * S
                for s in (-1, 1):
                    ex, ey = px + (dx * 0.45 + s * dy) * leaf, py + (dy * 0.45 - s * dx) * leaf + 0.18 * leaf
                    c = lerp(lerp(LEAF_DARK, LEAF_SOFT, aside(px)), LEAF, tone + 0.30 * t / n + (0.10 if s * dy > 0 else -0.10))
                    c = lerp(c, LEAF_LIT, (0.72 * sun + 0.06) * (0.35 + 0.65 * t / n) * (1.0 if ey < py else 0.55))
                    d.polygon([(px, py), ((px + ex) / 2 + dx * leaf * wide, (py + ey) / 2 + dy * leaf * wide), (ex, ey), ((px + ex) / 2 - dx * leaf * wide * 0.7, (py + ey) / 2 - dy * leaf * wide * 0.7)], fill=lerp(c, AIR, f))

    def log(d, a, b, rad):
        """A fallen trunk, mossy on top, its broken end toward the viewer."""
        (ax, az), (bx, bz) = a, b
        n, m = 190, 40
        long = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / long, (bz - az) / long

        def spot(t, c):
            r = rad * (1 - 0.18 * t) * (1 + 0.05 * (noise(t * 14, c * 3) - 0.5))
            out, up = math.cos(c) * r, math.sin(c) * r
            return project(ax + ux * long * t + uz * out, rad * 0.78 + up, az + uz * long * t - ux * out)

        for i in range(m):
            c0, c1 = -0.9 + 3.0 * i / m, -0.9 + 3.0 * (i + 1) / m
            c = (c0 + c1) / 2
            for k in range(n):
                t = (k + 0.5) / n
                x, z = ax + ux * long * t, az + uz * long * t
                lit = light(uz * math.cos(c), math.sin(c), -ux * math.cos(c))
                grit = fbm(t * long * 1.2, c * rad * 7, 3)
                calm = aside(project(x, 0, z)[0])
                col = lerp(lerp(BARK_DARK, BARK_SOFT, calm), BARK, 0.15 + 0.7 * lit + 0.5 * (grit - 0.5))
                green = smooth(0.36, 0.60, fbm(t * long * 0.7 + 9, c * 1.3, 4) + 0.42 * math.sin(c) - 0.12)
                col = lerp(col, lerp(lerp(MOSS_DARK, MOSS_SOFT, calm), MOSS, 0.25 + 0.75 * lit + 0.6 * (grit - 0.5)), 0.95 * green)
                col = lerp(col, MOSS_LIT, 0.75 * lit * dapple(x, 1, z) * (0.5 + 0.8 * grit))
                col = lerp(col, AIR, haze(z))
                q = [spot(k / n, c0), spot((k + 1) / n, c0), spot((k + 1) / n, c1), spot(k / n, c1)]
                d.polygon(q, fill=col, outline=col)

        for k, (size, t) in enumerate(((1.0, 0.10), (0.93, 0.62), (0.74, 0.46), (0.70, 0.66), (0.48, 0.48), (0.44, 0.70), (0.20, 0.50))):
            end = [project(ax + uz * math.cos(c) * rad * size, rad * 0.78 + math.sin(c) * rad * size, az - ux * math.cos(c) * rad * size) for c in [2 * math.pi * q / 48 for q in range(48)]]
            d.polygon(end, fill=lerp(lerp(BARK_DARK, rgb("#d9b483"), t), AIR, haze(az)))

    def rope(d, pts, wide, col):
        d.line(pts, fill=col, width=max(1, int(wide)), joint="curve")

    def hut(d, x, z, rad, h, size, key):
        """A round platform braced to a trunk, with a thatched hut on it."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        tone = lambda t, a=WOOD_DARK, b=WOOD: lerp(lerp(a, b, t), AIR, f)
        out = rad + size
        ring = lambda r, y, n=40, a0=0.0, a1=2 * math.pi: [project(x - r * math.cos(a0 + (a1 - a0) * k / n), y, z - r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
        for k in range(9):                                     # braces under the deck
            a = math.pi * (k + 0.5) / 9
            d.line([project(x - out * 0.88 * math.cos(a), h, z - out * 0.88 * math.sin(a)), project(x - rad * 0.96 * math.cos(a), h - size * 1.15, z - rad * math.sin(a))], fill=tone(0.25 + 0.4 * light(-math.cos(a), 0, -math.sin(a))), width=max(1, int(0.20 * u)))
        d.polygon(ring(out, h), fill=tone(0.10))               # the deck, seen from below
        for k in range(26):
            a = math.pi * k / 26
            d.line([project(x - rad * math.cos(a), h, z - rad * math.sin(a)), project(x - out * math.cos(a), h, z - out * math.sin(a))], fill=tone(0.28), width=max(1, int(0.05 * u)))
        edge, upper = ring(out, h, 48, 0, math.pi), ring(out, h + 0.34, 48, 0, math.pi)
        for k in range(48):
            a = math.pi * (k + 0.5) / 48
            d.polygon([edge[k], edge[k + 1], upper[k + 1], upper[k]], fill=tone(0.35 + 0.75 * light(-math.cos(a), 0.1, -math.sin(a)) + 0.12 * rr.random()))
        # the hut: a wattle wall and a deep thatched roof round the trunk
        wall, tall = rad + size * 0.56, size * 0.80
        d.polygon(ring(rad + size * 0.92, h + tall * 0.86), fill=tone(0.04))                # under the eaves
        for k in range(40):
            a, b = math.pi * k / 40, math.pi * (k + 1) / 40
            m = (a + b) / 2
            c = tone(0.22 + 0.75 * light(-math.cos(m), 0, -math.sin(m)) + 0.16 * (rr.random() - 0.5))
            d.polygon([project(x - wall * math.cos(p), y, z - wall * math.sin(p)) for p, y in ((a, h + 0.34), (b, h + 0.34), (b, h + tall), (a, h + tall))], fill=c, outline=c)
        for a in (0.95, 2.05):                                 # a round-headed door and a window
            door = a < 1.5
            wd, lo, hi = (0.15, 0.36, 0.62) if door else (0.09, 0.62, 0.40)
            pts = [(a - wd, h + lo), (a + wd, h + lo)] + [(a + wd * math.cos(t * math.pi / 8), h + lo + size * hi * (0.62 + 0.38 * math.sin(t * math.pi / 8))) for t in range(9)]
            d.polygon([project(x - wall * 1.01 * math.cos(p), y, z - wall * 1.01 * math.sin(p)) for p, y in pts], fill=tone(0.0))
        eave, peak = rad + size * 0.92, h + tall + size * 1.15
        for lay in range(6):
            t0, t1 = lay / 6, (lay + 1) / 6
            r0, r1 = eave + (rad * 0.98 - eave) * t0 ** 0.85, eave + (rad * 0.98 - eave) * t1 ** 0.85
            ya, yb = h + tall * 0.86 + (peak - h - tall * 0.86) * t0, h + tall * 0.86 + (peak - h - tall * 0.86) * t1
            for k in range(64):
                a, b = math.pi * k / 64, math.pi * (k + 1) / 64
                m = (a + b) / 2
                fray = 0.16 * size * rr.random() * (1 if lay == 0 else 0.5)
                t = 0.18 + 0.95 * light(-math.cos(m) * 0.72, 0.70, -math.sin(m) * 0.72) + 0.28 * (rr.random() - 0.5)
                c = lerp(lerp(THATCH_DARK, THATCH, t), MOSS, 0.35 * smooth(0.5, 0.7, noise(m * 5 + key, lay * 1.1)))
                c = lerp(c, AIR, f)
                d.polygon([project(x - r0 * math.cos(a), ya - fray, z - r0 * math.sin(a)), project(x - r0 * math.cos(b), ya - fray * 0.6, z - r0 * math.sin(b)), project(x - r1 * math.cos(b), yb, z - r1 * math.sin(b)), project(x - r1 * math.cos(a), yb, z - r1 * math.sin(a))], fill=c, outline=c)
        posts = 13
        rail = []
        for k in range(posts):                                 # the railing
            a = math.pi * k / (posts - 1)
            p, q = project(x - out * 0.97 * math.cos(a), h + 0.3, z - out * 0.97 * math.sin(a)), project(x - out * 0.97 * math.cos(a), h + 1.45, z - out * 0.97 * math.sin(a))
            d.line([p, q], fill=tone(0.62), width=max(1, int(0.13 * u)))
            rail.append(q)
        rope(d, rail, 0.09 * u, tone(0.7))
        rope(d, [(p[0], p[1] + 0.5 * u) for p in rail], 0.06 * u, tone(0.6))

    def bridge(d, a, b, sag):
        """A rope bridge between two decks: planks, side ropes and hangers."""
        (ax, ay, az), (bx, by, bz) = a, b
        n = 46
        at = lambda t, dy=0.0, dz=0.0: project(ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t) + dy, az + (bz - az) * t + dz)
        f, u = haze((az + bz) / 2), 2 * F / (az + bz)
        tone = lambda t: lerp(lerp(WOOD_DARK, WOOD, t), AIR, f)
        for dz in (0.7, -0.7):                                 # the far side first
            rope(d, [at(k / n, 1.25 + 0.15 * math.sin(k * math.pi / n), dz) for k in range(n + 1)], 0.085 * u, tone(0.42 if dz > 0 else 0.72))
            for k in range(1, n, 2):
                d.line([at(k / n, 0.0, dz), at(k / n, 1.22, dz)], fill=tone(0.34 if dz > 0 else 0.60), width=max(1, int(0.035 * u)))
            if dz > 0:
                rr = random.Random(int(ax * 7 + bz))
                for k in range(n):
                    c = tone(0.20 + 0.45 * rr.random())
                    d.polygon([at((k + 0.08) / n, 0, -0.7), at((k + 0.92) / n, 0, -0.7), at((k + 0.92) / n, -0.13, -0.7), at((k + 0.08) / n, -0.13, -0.7)], fill=c)
                    d.polygon([at((k + 0.08) / n, -0.13, -0.7), at((k + 0.92) / n, -0.13, -0.7), at((k + 0.92) / n, -0.13, 0.7), at((k + 0.08) / n, -0.13, 0.7)], fill=tone(0.12))

    def beams(img, seed, much, low):
        """Sun through the mist, in slanted bands from the upper left."""
        r0 = random.Random(seed)
        m = Image.new("L", (DW // 8, DH // 8), 0)
        sx, sy = 0.16 * DW, -0.42 * DH                         # where the beams seem to meet
        for _ in range(26):
            a = r0.uniform(0.04, 1.20)
            w = r0.uniform(0.0025, 0.016)
            long = 2.3 * DH
            layer = Image.new("L", m.size, 0)
            ImageDraw.Draw(layer).polygon([(sx / 8, sy / 8), ((sx + long * math.sin(a - w)) / 8, (sy + long * math.cos(a - w)) / 8), ((sx + long * math.sin(a + w)) / 8, (sy + long * math.cos(a + w)) / 8)], fill=r0.randint(40, 235))
            m = ImageChops.lighter(m, layer)
        fade = Image.new("L", (64, 64))
        for j in range(64):
            for i in range(64):
                fade.putpixel((i, j), int(255 * smooth(low, 0.30, j / 63) * (0.45 + 0.55 * smooth(1.0, 0.25, i / 63)) * (0.72 + 0.5 * (fbm(i * 0.11, j * 0.11, 2) - 0.3))))
        m = ImageChops.multiply(m.filter(ImageFilter.GaussianBlur(2.2 * S)), fade.resize(m.size, Image.BICUBIC)).resize((DW, DH), Image.BICUBIC)
        # added as light, so what it crosses keeps its colour
        return ImageChops.screen(img, Image.merge("RGB", [m.point(lambda v, c=c: int(v * much * c / 255)) for c in (255, 238, 168)]))

    img = air()
    floor(img)
    d = ImageDraw.Draw(img)
    r0 = random.Random(19)
    things = [(z, "trunk", x, z, rad) for x, z, rad in TRUNKS]
    for k in range(1500):                                      # ferns, thick between the trunks and thin in the middle
        z = 6.6 + 100 * r0.random() ** 1.8
        x = r0.uniform(-0.86, 0.86) * z
        if fbm(x * 0.11 + 7, z * 0.11, 3) < 0.50 + 0.07 * math.exp(-((x / z) / 0.30) ** 2) or any(math.hypot(x - t[0], z - t[1]) < t[2] * 1.7 for t in TRUNKS[:12]):
            continue
        things.append((z, "fern", x, z, r0.uniform(0.55, 1.1) * (1.7 if r0.random() < 0.16 else 1), k))
    for k, (x, z, rad) in enumerate(TRUNKS[:9]):               # ferns round each near foot, where it meets the ground
        for j in range(46):
            a, q = math.pi * r0.uniform(-0.12, 1.12), rad * r0.uniform(1.75, 2.75)
            fz = z - 0.75 * q * math.sin(a)
            if fz > 5.5:
                things.append((min(fz, z - 0.2), "fern", x - q * math.cos(a), fz, r0.uniform(0.45, 1.05), 9000 + 50 * k + j))
    for k, (x, z, rad) in enumerate(TRUNKS[2:40]):             # boughs on the trunks
        for j in range(7 if z < 120 else 4):
            y = r0.uniform(0.45, 1.15) * (EYE + HZ * z / F)
            things.append((z - 0.1 - j * 0.01, "bough", x, y, z - rad * 0.6, r0.uniform(4.0, 9.5) * (1 if z > 40 else 0.62), r0.choice((-1, 1)), 70 * k + j))
    for k in range(26):                                        # and some from trees out of the picture
        z = r0.uniform(20, 44)
        side = r0.choice((-1, 1))
        things.append((z, "bough", side * -1 * r0.uniform(0.2, 0.9) * z, (EYE + HZ * z / F) * r0.uniform(0.97, 1.10), z, r0.uniform(4, 8), side, 5000 + k))
    r1 = random.Random(23)
    for k in range(420):                                       # low ones underfoot, which only a tall window looks down on
        z = r1.uniform(3.3, 6.5)
        things.append((z, "fern", r1.uniform(-0.86, 0.86) * z, z, r1.uniform(0.26, 0.50), 20000 + k))
    things.append((19.5, "log", (3.4, 17.0), (13.5, 22.5), 0.95))
    HUTS = [(-12.5, 57, 2.6, 25.0, 4.2, 1), (2.2, 50, 2.2, 22.5, 3.4, 2), (19.5, 53, 2.6, 23.0, 4.0, 3), (-21.5, 43, 2.4, 17.5, 3.4, 4), (9.0, 78, 2.6, 33.0, 4.0, 5), (-33, 68, 2.6, 30.0, 4.0, 6), (33, 72, 2.4, 31.0, 4.0, 7)]
    for x, z, rad, h, size, key in HUTS:
        things.append((z - 0.5, "hut", x, z, rad, h, size, key))
    for a, b in ((0, 1), (1, 2), (3, 0), (1, 4), (2, 4), (5, 0), (2, 6)):
        (ax, az, ar, ah, asz, _), (bx, bz, br, bh, bsz, _) = HUTS[a], HUTS[b]
        if ax > bx:
            ax, az, ar, ah, asz, bx, bz, br, bh, bsz = bx, bz, br, bh, bsz, ax, az, ar, ah, asz
        long = math.hypot(bx - ax, bz - az)
        ta, tb = (ar + asz) * 0.97 / long, 1 - (br + bsz) * 0.97 / long
        p, q = [(ax + (bx - ax) * t, (ah, bh)[k] + 0.3, az + (bz - az) * t) for k, t in enumerate((ta, tb))]
        things.append((max(az, bz) - 1.2, "bridge", p, q, 0.06 * long))
    done = 0
    for t in sorted(things, key=lambda t: -t[0]):
        for k, (z, seed, much) in enumerate(((95, 3, 0.72), (36, 8, 0.80))):      # the beams hang in the air between the trunks
            if done == k and t[0] < z:
                img = beams(img, seed, much, 0.96)
                d = ImageDraw.Draw(img)
                done += 1
        {"trunk": trunk, "fern": fern, "bough": bough, "log": log, "hut": hut, "bridge": bridge}[t[1]](d, *t[2:])
    img = beams(img, 14, 0.36, 1.05)
    motes = Image.new("L", (DW, DH), 0)
    md = ImageDraw.Draw(motes)
    for _ in range(420):                                       # dust in the sun, off to the sides
        x, y = r0.random(), r0.uniform(0.15, 0.95)
        if abs(x - 0.47) < 0.26 * r0.random() + 0.06:
            continue
        a = r0.uniform(1.5, 4.6) * S
        md.ellipse([x * DW - a, y * DH - a, x * DW + a, y * DH + a], fill=r0.randint(60, 190))
    img = Image.composite(Image.new("RGB", (DW, DH), rgb("#fffbe0")), img, motes.filter(ImageFilter.GaussianBlur(1.2 * S)))
    img = img.resize((W, H), Image.LANCZOS).point([int(255 * (v / 255) ** 0.88 + 0.5) for v in range(256)] * 3)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    return ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 30), 1, -4)




# ---- Night: the same trunks and village, lit by fires and the gas giant.
def night():
    """The same forest by night: giant trunks and the treetop village, its doorways,
    rails and rope bridges lit with fires, and the gas giant seen through the canopy.
    Drawn at double size and scaled down."""
    DW, DH = W * 2, H * 2
    S = DW / 6048                              # one unit of line width
    F, CX, HZ, EYE = 0.62 * DW, 0.50 * DW, 0.665 * DH, 3.0
    LX, LY, LZ = 0.78, 0.45, 0.42              # the gas giant's light: from the upper right, behind the trunks, so it only rims them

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

    AIR, GLOW = rgb("#153b3b"), rgb("#6fa89c")
    BARK, BARK_DARK, BARK_LIT = rgb("#2b3b36"), rgb("#070f0f"), rgb("#8fbaa8")
    MOSS, MOSS_DARK, MOSS_LIT = rgb("#2b5a46"), rgb("#07161a"), rgb("#5aa38c")
    LEAF, LEAF_DARK, LEAF_LIT = rgb("#1e4a3d"), rgb("#05141a"), rgb("#4f9a88")
    LITTER, LITTER_DARK = rgb("#3a4a36"), rgb("#09130f")
    WOOD, WOOD_DARK = rgb("#6e5b44"), rgb("#13100d")
    THATCH, THATCH_DARK = rgb("#7e7048"), rgb("#19150e")
    FIRE, FIRE_DEEP = rgb("#ffd079"), rgb("#c2561b")
    # The trunks: place and radius. The middle keeps only distant ones, for the terminals.
    TRUNKS = [(-9.7, 14.0, 2.1), (10.5, 13.6, 2.2), (-10.2, 28, 1.9), (16.5, 27, 2.2), (-21.5, 43, 2.4), (2.2, 50, 2.2), (-12.5, 57, 2.6), (25.0, 53, 2.6),
              (-33, 68, 2.6), (9.0, 78, 2.6), (33, 72, 2.4), (-4.5, 90, 2.8), (-40, 98, 2.8), (21, 104, 2.8), (-21, 108, 3.0), (46, 112, 3.0), (3.5, 124, 3.0), (-58, 128, 3.0), (33, 134, 3.0)]
    far = random.Random(5)
    for k in range(64):
        z = far.uniform(135, 330)
        TRUNKS.append((far.uniform(-0.88, 0.88) * z, z, far.uniform(2.0, 3.6)))
    # the canopy's gap: no trunk stands behind the gas giant but the village's own
    TRUNKS = [t for t in TRUNKS if t[1] < 60 or t in ((9.0, 78, 2.6), (-33, 68, 2.6), (33, 72, 2.4)) or not 0.53 < 0.5 + 0.62 * t[0] / t[1] < 0.80]

    def haze(z):
        return 1 - math.exp(-z * 0.0085)

    def project(x, h, z):
        return CX + F * x / z, HZ - F * (h - EYE) / z

    def light(nx, ny, nz):
        return max(0.0, nx * LX + ny * LY + nz * LZ)

    def dapple(x, y, z):
        """How much sun gets through the canopy to a point, followed back along the light."""
        u, v = x - LX / LY * y, z - LZ / LY * y
        return smooth(0.44, 0.60, fbm(u * 0.13 + 4, v * 0.13 + 9, 3))

    GX, GY, GR = 0.672, 0.232, 0.145                 # the gas giant: centre (fractions of the picture) and radius (of its width)

    def air():
        """The night sky seen through the canopy: stars, the gas giant, and dark leaves."""
        w = 756
        h = max(2, round(w * DH / DW))
        sky, leaves, cover = Image.new("RGB", (w, h)), Image.new("RGB", (w, h)), Image.new("L", (w, h))
        sp, lp, cp = sky.load(), leaves.load(), cover.load()
        stops = [(0.0, rgb("#030d10")), (0.40, rgb("#0a2528")), (0.68, rgb("#154039")), (1.0, rgb("#0f3431"))]
        for j in range(h):
            base = ramp(stops, j / h)
            for i in range(w):
                leaf = fbm(i / w * 16, j / w * 16, 4)
                sp[i, j] = base
                lp[i, j] = lerp(rgb("#040d0e"), rgb("#14382f"), smooth(0.35, 0.9, fbm(i / w * 42 + 9, j / w * 42, 3)))
                near = math.hypot((i / w - GX) / GR, (j / w - GY * DH / DW) / GR)      # the canopy opens clear round the gas giant
                cp[i, j] = int(255 * 0.93 * smooth(0.50, 0.63, leaf) * smooth(0.62, 0.12, j / h) * smooth(1.08, 2.0, near))
        im = sky.resize((DW, DH), Image.BICUBIC)
        cover = cover.filter(ImageFilter.GaussianBlur(1.5)).resize((DW, DH), Image.BICUBIC)
        sr = random.Random(41)
        stars = Image.new("RGB", (DW, DH))
        sd = ImageDraw.Draw(stars)
        for _ in range(1500):                                  # stars, fading toward the horizon
            x, y = sr.uniform(0, DW), sr.uniform(0, 0.55 * DH)
            b = int(215 * (1 - y / (0.55 * DH)) * sr.uniform(0.25, 1))
            q = sr.choice((1.4, 1.4, 2.2, 3.2)) * S * 1.6
            sd.ellipse([x - q, y - q, x + q, y + q], fill=(int(b * 0.9), b, int(b * 0.95)))
        im = ImageChops.add(im, stars)
        # the gas giant: tilted bands, lit from the upper left, its night side to the lower right
        cx, cy, R = GX * DW, GY * DH, int(GR * DW)
        halo = Image.new("RGB", (DW, DH))
        ImageDraw.Draw(halo).ellipse([cx - R * 1.25, cy - R * 1.25, cx + R * 1.25, cy + R * 1.25], fill=(30, 52, 46))
        im = ImageChops.add(im, halo.filter(ImageFilter.GaussianBlur(R * 0.30)))
        size = 2 * R
        big = int(size * 1.5)
        disc = Image.new("RGB", (big, big), rgb("#b9c299"))
        dd = ImageDraw.Draw(disc)
        br = random.Random(3)
        y = 0.0
        while y < big:
            hgt = br.uniform(0.008, 0.045) * size
            col = rgb(br.choice(["#c3c9a2", "#a2b28c", "#d8d2ae", "#8fa286", "#b8ac80", "#cfbf92", "#879c88", "#b0bc96"]))
            ph, amp, k2 = br.uniform(0, 6.3), br.uniform(0.002, 0.008) * size, br.uniform(2.0, 6.0)
            top = [(x, y + amp * math.sin(k2 * x / size * 6.28 + ph) + 0.003 * size * math.sin(23 * x / size + ph)) for x in range(-20, big + 20, 12)]
            low = [(x, y + hgt + amp * math.sin(k2 * x / size * 6.28 + ph + 0.7)) for x in range(big + 20, -20, -12)]
            dd.polygon(top + low, fill=col)
            y += hgt + br.uniform(0.0, 0.012) * size
        sx, sy = 0.62 * big, 0.56 * big                        # one storm, an eye in a pale belt
        dd.ellipse([sx - 0.045 * size, sy - 0.018 * size, sx + 0.045 * size, sy + 0.018 * size], fill=rgb("#d8b585"))
        dd.ellipse([sx - 0.025 * size, sy - 0.009 * size, sx + 0.025 * size, sy + 0.009 * size], fill=rgb("#b58a60"))
        disc = disc.filter(ImageFilter.GaussianBlur(size * 0.004)).rotate(-16, resample=Image.BICUBIC)
        o = (big - size) // 2
        disc = disc.crop((o, o, o + size, o + size))
        n = 256                                                 # the shading, worked out on a small grid and scaled up
        shade, rim = Image.new("L", (n, n)), Image.new("L", (n, n))
        sp2, rp2 = shade.load(), rim.load()
        lx, ly, lz = -0.62, -0.50, 0.60
        ln = math.sqrt(lx * lx + ly * ly + lz * lz)
        lx, ly, lz = lx / ln, ly / ln, lz / ln
        for j in range(n):
            for i in range(n):
                nx, ny = (i + 0.5) / n * 2 - 1, (j + 0.5) / n * 2 - 1
                rr2 = min(0.9999, nx * nx + ny * ny)                   # carried past the edge, which the mask cuts cleanly
                nx, ny = nx * min(1.0, 0.99995 / math.sqrt(nx * nx + ny * ny + 1e-9)), ny * min(1.0, 0.99995 / math.sqrt(nx * nx + ny * ny + 1e-9))
                nz = math.sqrt(1 - rr2)
                lam = max(0.0, nx * lx + ny * ly + nz * lz)
                sp2[i, j] = int(255 * min(1.0, 0.07 + 0.98 * lam ** 0.85 * (0.55 + 0.45 * nz ** 0.4)))
                rp2[i, j] = int(255 * smooth(0.80, 1.0, math.sqrt(rr2)) * max(0.0, -(nx * lx + ny * ly) / math.sqrt(rr2) - 0.1))
        shade = shade.resize((size, size), Image.BICUBIC)
        disc = ImageChops.multiply(disc, Image.merge("RGB", [shade.point(lambda v: int(v * 0.82))] * 3))
        disc = Image.blend(disc, Image.new("RGB", (size, size), rgb("#1d4640")), 0.22)     # seen through the forest's own haze
        rim = rim.resize((size, size), Image.BICUBIC).filter(ImageFilter.GaussianBlur(size * 0.004))
        disc = ImageChops.screen(disc, Image.merge("RGB", [rim.point(lambda v, c=c: int(v * c / 255)) for c in (150, 205, 185)]))
        disc_mask = Image.new("L", (size * 2, size * 2))
        ImageDraw.Draw(disc_mask).ellipse([0, 0, size * 2 - 1, size * 2 - 1], fill=245)
        disc_mask = disc_mask.resize((size, size), Image.LANCZOS)
        im.paste(disc, (int(cx - R), int(cy - R)), disc_mask)
        return Image.composite(leaves.resize((DW, DH), Image.BICUBIC), im, cover)

    def floor(img):
        """The forest floor: moss, litter and patches of sun."""
        w = 1512
        top = int(HZ)
        n = max(2, round((DH - top) * w / DW))
        im = Image.new("RGB", (w, n))
        px = im.load()
        for j in range(n):
            z = min(900.0, EYE * F / ((j + 0.5) / n * (DH - top)))
            f = haze(z)
            for i in range(w):
                x = ((i + 0.5) / w * DW - CX) / F * z
                g = fbm(x * 0.35 + 3, z * 0.35 + 8, 5)
                fine = fbm(x * 3.1, z * 3.1, 3)
                sun = dapple(x, 0, z)
                c = lerp(lerp(MOSS_DARK, MOSS, 0.35 + 0.9 * (fine - 0.2)), lerp(LITTER_DARK, LITTER, 0.3 + 0.9 * (fine - 0.2)), smooth(0.50, 0.62, g))
                c = lerp(c, MOSS_LIT, 0.62 * sun * (0.4 + 0.8 * fine))
                for tx, tz, tr in TRUNKS[:8]:                  # the near trunks' shadows, lying to the right and away
                    ax, az = x - tx, z - tz
                    along = ax * 0.936 + az * 0.351
                    if along > -tr and abs(ax * 0.351 - az * 0.936) < tr:
                        c = lerp(c, MOSS_DARK, 0.45 * smooth(60, 5, along))
                    near = math.hypot(ax, az) / tr
                    if near < 2.6:
                        c = lerp(c, MOSS_DARK, 0.55 * smooth(2.6, 1.2, near))
                px[i, j] = lerp(c, AIR, f)
        img.paste(im.resize((DW, DH - top), Image.BICUBIC), (0, top))

    def trunk(d, x, z, rad):
        """One giant trunk: fissured bark, a flared foot, moss on its foot and shaded side."""
        f = haze(z)
        seed = x * 3.7 + z * 1.3
        wide = 2 * rad * F / z
        cols = int(max(6, min(420, wide / ((4 if z < 100 else 7) * S))))
        top = EYE + HZ * z / F + 1
        low = EYE - (DH - HZ) * z / F
        y0 = max(-0.3, low - 0.5)
        rows = int(max(14, min(900, (top - y0) * F / z / ((7 if z < 100 else 15) * S))))
        plain = z > 130

        def spot(k, y):
            a = math.pi * k / cols
            flare = 1.15 * math.exp(-max(0, y) / 1.5) + 0.22 * math.exp(-max(0, y) / 6)
            r = rad * (1 + flare * (0.62 + 0.38 * math.sin(a * 7 + seed)) - 0.0035 * y)
            return (*project(x - r * math.cos(a), y, z - 0.4 * (r - rad) * math.sin(a)), a)

        ys = [y0 + (top - y0) * (r / rows) ** 1.25 for r in range(rows + 1)]
        line = [spot(k, ys[0]) for k in range(cols + 1)]
        for r in range(rows):
            above = [spot(k, ys[r + 1]) for k in range(cols + 1)]
            y = (ys[r] + ys[r + 1]) / 2
            sun = dapple(x - rad, y, z) * 0.75 + 0.25
            for k in range(cols):
                a = math.pi * (k + 0.5) / cols
                nx, nz = -math.cos(a), -math.sin(a)
                lit = light(nx, 0.1, nz)
                if plain:
                    c = lerp(BARK_DARK, BARK, 0.35 + 0.9 * lit * sun)
                else:
                    u = a * rad * 1.55 + seed
                    warp = 0.9 * (noise(u * 0.8, y * 0.16) - 0.5)
                    plate = abs(2 * fbm(u * 1.5 + warp, y * 0.085 + seed, 3) - 1)
                    split = abs(2 * noise(u * 4.6 + 2 * warp, y * 0.30 + seed) - 1)
                    crack = smooth(0.00, 0.15, plate) * (0.45 + 0.55 * smooth(0.02, 0.30, split))
                    if z < 100:                                 # close enough to see the fibres
                        fibre = noise(u * 17 + 5 * warp, y * 0.9) + 0.6 * noise(u * 34, y * 2.6)
                        crack *= 0.62 + 0.48 * smooth(0.35, 1.05, fibre)
                    grit = fbm(u * 7, y * 2.4, 5 if z < 100 else 2)
                    c = lerp(BARK_DARK, BARK, (0.22 + 0.55 * lit + 0.45 * (grit - 0.5)) * (0.35 + 0.65 * crack))
                    c = lerp(c, BARK_LIT, 0.78 * sun * smooth(0.30, 0.95, lit) * crack * (0.6 + 0.7 * grit))
                    green = smooth(0.52, 0.62, fbm(u * 0.9 + 30, y * 0.42 + 4, 6 if z < 100 else 4) + 0.32 * math.exp(-max(0, y) / 2.6) + 0.10 * smooth(0.2, 0.9, math.cos(math.pi - a)))
                    c = lerp(c, lerp(lerp(MOSS_DARK, MOSS, 0.28 + 0.7 * lit + 1.3 * (grit - 0.5)), MOSS_LIT, 0.65 * sun * lit), 0.85 * green)
                back = 0.25 * smooth(0.25, 0.0, a / math.pi) + 1.0 * smooth(0.72, 1.0, a / math.pi)      # the giant's light along its right edge
                c = lerp(c, GLOW, 0.34 * back)
                c = lerp(c, AIR, f)
                if line[k + 1][0] <= line[k][0]:
                    continue                                   # folded behind the flare of the foot
                d.polygon([line[k][:2], line[k + 1][:2], above[k + 1][:2], above[k][:2]], fill=c, outline=c)
                if z < 16:                                     # the nearest trunks stand in front of the village's light
                    OCC.polygon([line[k][:2], line[k + 1][:2], above[k + 1][:2], above[k][:2]], fill=255)
            line = above

    def bough(d, x, y, z, long, side, key):
        """A drooping conifer bough, its needles in flat hanging fans."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        sun = dapple(x, y, z)
        n = int(max(6, min(26, long * u / (34 * S))))
        rib = []
        for k in range(n + 1):
            t = k / n
            rib.append(project(x + side * long * t, y + long * (0.10 * t - 0.42 * t * t), z - 0.2 * long * t))
        d.line(rib, fill=lerp(BARK_DARK, AIR, f), width=max(1, int(0.07 * u)))
        for k in range(1, n + 1):
            t = k / n
            px, py = rib[k]
            size = long * u * 0.20 * math.sin(math.pi * min(1, 0.16 + 0.80 * t)) + 3 * S
            for s in range(5):
                a = rr.uniform(0.15, 1.35) if s % 2 else rr.uniform(1.8, 3.0)
                ex, ey = px + size * math.cos(a) * rr.uniform(0.7, 1.25), py + size * math.sin(a) * rr.uniform(0.35, 0.8)
                w = size * 0.17
                c = lerp(LEAF_DARK, LEAF, rr.uniform(0.15, 0.95))
                c = lerp(c, LEAF_LIT, (0.70 * sun + 0.10) * rr.random())
                d.polygon([(px, py - w * 0.4), ((px + ex) / 2 - w * 0.2, (py + ey) / 2 - w), (ex, ey), ((px + ex) / 2 + w * 0.2, (py + ey) / 2 + w)], fill=lerp(c, AIR, f))

    def fern(d, x, z, size, key):
        """A fern: arching fronds from one root, leaflets down both sides."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        sun = dapple(x, 0.5, z)
        bx, by = project(x, 0, z)
        fronds = rr.randint(8, 12)
        wide = 0.12 if size * u > 220 * S else 0.20             # leaflets stand apart once they're big enough to see
        n = int(max(5, min(34, size * u / (14 * S))))
        for k in sorted(range(fronds), key=lambda k: -abs(k - fronds / 2)):
            a = math.pi * (0.06 + 0.88 * (k + rr.random() * 0.6) / fronds)
            long = size * rr.uniform(0.75, 1.15)
            tone = rr.uniform(0.10, 0.75)
            pts = []
            for t in range(n + 1):
                q = t / n
                pts.append((bx + math.cos(a) * long * u * q * (1 + 0.15 * q), by - u * long * (math.sin(a) * q * 1.05 - 0.50 * q * q)))
            for t in range(1, n):
                (px, py), (qx, qy) = pts[t], pts[t + 1]
                m = math.hypot(qx - px, qy - py) or 1
                dx, dy = (qx - px) / m, (qy - py) / m
                leaf = 0.20 * long * u * (1 - t / n) ** 0.75 * smooth(0, 0.22, t / n) + 1.5 * S
                for s in (-1, 1):
                    ex, ey = px + (dx * 0.45 + s * dy) * leaf, py + (dy * 0.45 - s * dx) * leaf + 0.18 * leaf
                    c = lerp(LEAF_DARK, LEAF, tone + 0.30 * t / n + (0.10 if s * dy > 0 else -0.10))
                    c = lerp(c, LEAF_LIT, (0.72 * sun + 0.06) * (0.35 + 0.65 * t / n) * (1.0 if ey < py else 0.55))
                    d.polygon([(px, py), ((px + ex) / 2 + dx * leaf * wide, (py + ey) / 2 + dy * leaf * wide), (ex, ey), ((px + ex) / 2 - dx * leaf * wide * 0.7, (py + ey) / 2 - dy * leaf * wide * 0.7)], fill=lerp(c, AIR, f))

    def log(d, a, b, rad):
        """A fallen trunk, mossy on top, its broken end toward the viewer."""
        (ax, az), (bx, bz) = a, b
        n, m = 190, 40
        long = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / long, (bz - az) / long

        def spot(t, c):
            r = rad * (1 - 0.18 * t) * (1 + 0.05 * (noise(t * 14, c * 3) - 0.5))
            out, up = math.cos(c) * r, math.sin(c) * r
            return project(ax + ux * long * t + uz * out, rad * 0.78 + up, az + uz * long * t - ux * out)

        for i in range(m):
            c0, c1 = -0.9 + 3.0 * i / m, -0.9 + 3.0 * (i + 1) / m
            c = (c0 + c1) / 2
            for k in range(n):
                t = (k + 0.5) / n
                x, z = ax + ux * long * t, az + uz * long * t
                lit = light(uz * math.cos(c), math.sin(c), -ux * math.cos(c))
                grit = fbm(t * long * 1.2, c * rad * 7, 3)
                col = lerp(BARK_DARK, BARK, 0.15 + 0.7 * lit + 0.5 * (grit - 0.5))
                green = smooth(0.36, 0.60, fbm(t * long * 0.7 + 9, c * 1.3, 4) + 0.42 * math.sin(c) - 0.12)
                col = lerp(col, lerp(MOSS_DARK, MOSS, 0.25 + 0.75 * lit + 0.6 * (grit - 0.5)), 0.95 * green)
                col = lerp(col, MOSS_LIT, 0.75 * lit * dapple(x, 1, z) * (0.5 + 0.8 * grit))
                col = lerp(col, AIR, haze(z))
                q = [spot(k / n, c0), spot((k + 1) / n, c0), spot((k + 1) / n, c1), spot(k / n, c1)]
                d.polygon(q, fill=col, outline=col)

        for k, (size, t) in enumerate(((1.0, 0.10), (0.93, 0.62), (0.74, 0.46), (0.70, 0.66), (0.48, 0.48), (0.44, 0.70), (0.20, 0.50))):
            end = [project(ax + uz * math.cos(c) * rad * size, rad * 0.78 + math.sin(c) * rad * size, az - ux * math.cos(c) * rad * size) for c in [2 * math.pi * q / 48 for q in range(48)]]
            d.polygon(end, fill=lerp(lerp(BARK_DARK, rgb("#9c7a58"), t), AIR, haze(az)))

    def rope(d, pts, wide, col):
        d.line(pts, fill=col, width=max(1, int(wide)), joint="curve")

    def glow(x, y, r, col, k):
        """Firelight falling off round a point, added over what is already drawn."""
        if k <= 0.01:
            return
        r = max(r, 3.0)
        r3 = int(r * 3)
        x0, y0 = int(x) - r3, int(y) - r3
        box = (max(0, x0), max(0, y0), min(DW, x0 + 2 * r3), min(DH, y0 + 2 * r3))
        if box[2] <= box[0] or box[3] <= box[1]:
            return
        m = Image.new("L", (2 * r3, 2 * r3), 0)
        ImageDraw.Draw(m).ellipse([r3 - r * 0.5, r3 - r * 0.5, r3 + r * 0.5, r3 + r * 0.5], fill=255)
        m = m.filter(ImageFilter.GaussianBlur(r * 0.7)).crop((box[0] - x0, box[1] - y0, box[2] - x0, box[3] - y0))
        add = Image.merge("RGB", [m.point(lambda v, c=c: int(v * k * c / 255)) for c in col])
        img.paste(ImageChops.screen(img.crop(box), add), box)

    def lamp(x, y, r, f, k=1.0):
        """A hanging lantern: a halo, a warm body and a white-hot core."""
        glow(x, y, r * 5, (255, 140, 52), 0.55 * k * (1 - 0.5 * f))
        glow(x, y, r * 1.6, (255, 190, 100), 0.8 * k * (1 - 0.4 * f))
        ImageDraw.Draw(img).ellipse([x - r, y - r * 1.2, x + r, y + r * 1.2], fill=lerp(FIRE_DEEP, FIRE, 0.7))
        ImageDraw.Draw(img).ellipse([x - r * 0.45, y - r * 0.55, x + r * 0.45, y + r * 0.55], fill=rgb("#fff3c8"))

    def flame(x, y, size, f, key):
        """A brazier fire: a tongue of flame with a bright heart, and its glow."""
        rr = random.Random(key)
        glow(x, y - size * 0.5, size * 4.2, (255, 120, 40), 0.60 * (1 - 0.5 * f))
        for k, (wd, ht, c) in enumerate(((0.60, 1.7, FIRE_DEEP), (0.44, 1.4, rgb("#ff9a2e")), (0.24, 0.9, rgb("#fff0b0")))):
            lean = rr.uniform(-0.25, 0.25) * size
            pts = []
            for t in range(21):                                # a teardrop whose tip sways
                q = t / 20
                half = wd * size * math.sin(math.pi * q ** 0.7) * (1 - 0.3 * q)
                pts.append((x - half + lean * q * q, y - ht * size * q))
            for t in range(20, -1, -1):
                q = t / 20
                half = wd * size * math.sin(math.pi * q ** 0.7) * (1 - 0.3 * q)
                pts.append((x + half + lean * q * q, y - ht * size * q))
            ImageDraw.Draw(img).polygon(pts, fill=c)

    def hut(d, x, z, rad, h, size, key):
        """A round platform braced to a trunk, with a thatched hut on it."""
        rr = random.Random(key)
        f, u = haze(z), F / z
        tone = lambda t, a=WOOD_DARK, b=WOOD: lerp(lerp(a, b, t), AIR, f)
        out = rad + size
        ring = lambda r, y, n=40, a0=0.0, a1=2 * math.pi: [project(x - r * math.cos(a0 + (a1 - a0) * k / n), y, z - r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
        for k in range(9):                                     # braces under the deck
            a = math.pi * (k + 0.5) / 9
            d.line([project(x - out * 0.88 * math.cos(a), h, z - out * 0.88 * math.sin(a)), project(x - rad * 0.96 * math.cos(a), h - size * 1.15, z - rad * math.sin(a))], fill=tone(0.25 + 0.4 * light(-math.cos(a), 0, -math.sin(a))), width=max(1, int(0.20 * u)))
        d.polygon(ring(out, h), fill=tone(0.10))               # the deck, seen from below
        for k in range(26):
            a = math.pi * k / 26
            d.line([project(x - rad * math.cos(a), h, z - rad * math.sin(a)), project(x - out * math.cos(a), h, z - out * math.sin(a))], fill=tone(0.28), width=max(1, int(0.05 * u)))
        edge, upper = ring(out, h, 48, 0, math.pi), ring(out, h + 0.34, 48, 0, math.pi)
        for k in range(48):
            a = math.pi * (k + 0.5) / 48
            d.polygon([edge[k], edge[k + 1], upper[k + 1], upper[k]], fill=tone(0.35 + 0.75 * light(-math.cos(a), 0.1, -math.sin(a)) + 0.12 * rr.random()))
        # the hut: a wattle wall and a deep thatched roof round the trunk
        wall, tall = rad + size * 0.56, size * 0.80
        d.polygon(ring(rad + size * 0.92, h + tall * 0.86), fill=tone(0.04))                # under the eaves
        for k in range(40):
            a, b = math.pi * k / 40, math.pi * (k + 1) / 40
            m = (a + b) / 2
            c = tone(0.22 + 0.75 * light(-math.cos(m), 0, -math.sin(m)) + 0.16 * (rr.random() - 0.5))
            d.polygon([project(x - wall * math.cos(p), y, z - wall * math.sin(p)) for p, y in ((a, h + 0.34), (b, h + 0.34), (b, h + tall), (a, h + tall))], fill=c, outline=c)
        for a in (0.95, 2.05):                                 # a round-headed door and a window
            door = a < 1.5
            wd, lo, hi = (0.15, 0.36, 0.62) if door else (0.09, 0.62, 0.40)
            pts = [(a - wd, h + lo), (a + wd, h + lo)] + [(a + wd * math.cos(t * math.pi / 8), h + lo + size * hi * (0.62 + 0.38 * math.sin(t * math.pi / 8))) for t in range(9)]
            d.polygon([project(x - wall * 1.01 * math.cos(p), y, z - wall * 1.01 * math.sin(p)) for p, y in pts], fill=lerp(FIRE_DEEP, FIRE, (0.55 if door else 0.35) + 0.3 * rr.random()))
        eave, peak = rad + size * 0.92, h + tall + size * 1.15
        for lay in range(6):
            t0, t1 = lay / 6, (lay + 1) / 6
            r0, r1 = eave + (rad * 0.98 - eave) * t0 ** 0.85, eave + (rad * 0.98 - eave) * t1 ** 0.85
            ya, yb = h + tall * 0.86 + (peak - h - tall * 0.86) * t0, h + tall * 0.86 + (peak - h - tall * 0.86) * t1
            for k in range(64):
                a, b = math.pi * k / 64, math.pi * (k + 1) / 64
                m = (a + b) / 2
                fray = 0.16 * size * rr.random() * (1 if lay == 0 else 0.5)
                t = 0.18 + 0.95 * light(-math.cos(m) * 0.72, 0.70, -math.sin(m) * 0.72) + 0.28 * (rr.random() - 0.5)
                c = lerp(lerp(THATCH_DARK, THATCH, t), MOSS, 0.35 * smooth(0.5, 0.7, noise(m * 5 + key, lay * 1.1)))
                c = lerp(c, AIR, f)
                d.polygon([project(x - r0 * math.cos(a), ya - fray, z - r0 * math.sin(a)), project(x - r0 * math.cos(b), ya - fray * 0.6, z - r0 * math.sin(b)), project(x - r1 * math.cos(b), yb, z - r1 * math.sin(b)), project(x - r1 * math.cos(a), yb, z - r1 * math.sin(a))], fill=c, outline=c)
        posts = 13
        rail = []
        for k in range(posts):                                 # the railing
            a = math.pi * k / (posts - 1)
            p, q = project(x - out * 0.97 * math.cos(a), h + 0.3, z - out * 0.97 * math.sin(a)), project(x - out * 0.97 * math.cos(a), h + 1.45, z - out * 0.97 * math.sin(a))
            d.line([p, q], fill=tone(0.62), width=max(1, int(0.13 * u)))
            rail.append(q)
        rope(d, rail, 0.09 * u, tone(0.7))
        rope(d, [(p[0], p[1] + 0.5 * u) for p in rail], 0.06 * u, tone(0.6))
        for a, lo, hi in ((0.95, 0.36, 0.62), (2.05, 0.62, 0.40)):         # fire in the doorway and the window
            gx, gy = project(x - wall * math.cos(a), h + lo + size * hi * 0.5, z - wall * math.sin(a))
            glow(gx, gy, size * u * (1.4 if lo < 0.5 else 0.9), (255, 150, 60), (0.9 if lo < 0.5 else 0.7) * (1 - 0.5 * f))
        dx, dy = project(x, h - 0.4, z - out * 0.55)                          # the lamps below light the underside of the deck
        glow(dx, dy, out * u * 0.9, (255, 140, 50), 0.15 * (1 - 0.5 * f))
        for k in range(1, posts - 1, 3):
            lamp(rail[k][0], rail[k][1] + 0.55 * u, 0.20 * u, f)
        for k in (3, posts - 4):
            flame(rail[k][0], rail[k][1] - 0.1 * u, 0.75 * u, f, key * 13 + k)
        for k, t in enumerate((0.70, 0.42, 0.16)):            # lanterns hung down the trunk's front, to the floor
            a = 1.25 + 0.65 * ((key + k) % 3 - 1)
            lx, ly = project(x - rad * 1.02 * math.cos(a), h * t, z - rad * 1.02 * math.sin(a))
            d.line([(lx, ly - 0.55 * u), (lx, ly - 0.2 * u)], fill=tone(0.2), width=max(1, int(0.05 * u)))
            lamp(lx, ly, 0.24 * u, f, 1.1)
            glow(lx, ly + 0.8 * u, rad * u * 1.3, (255, 130, 45), 0.35 * (1 - 0.5 * f))

    def pit(d, x, z):
        """A fire pit on the forest floor: a ring of stones round a low fire."""
        u = F / z
        rr = random.Random(61)
        bx, by = project(x, 0, z)
        bed = Image.new("L", (int(3 * u), int(1.4 * u)), 0)
        ImageDraw.Draw(bed).ellipse([0.35 * u, 0.35 * u, 2.65 * u, 1.05 * u], fill=235)
        bed = bed.filter(ImageFilter.GaussianBlur(0.12 * u))
        img.paste(rgb("#0d0806"), (int(bx - 1.5 * u), int(by - 0.7 * u)), bed)
        for k in range(9):                                     # charred logs leaning in, their ends glowing
            a = math.pi * 2 * (k + rr.random() * 0.5) / 9
            ox, oz = 1.05 * math.cos(a), 0.70 * math.sin(a)
            p, q = project(x + ox, 0.05, z + oz), project(x + ox * 0.12, 0.55, z + oz * 0.12)
            wdt = max(2, int(rr.uniform(0.10, 0.16) * u))
            d.line([p, q], fill=lerp(rgb("#0a0706"), rgb("#3a2618"), rr.random()), width=wdt)
            d.line([(p[0] + (q[0] - p[0]) * 0.7, p[1] + (q[1] - p[1]) * 0.7), q], fill=lerp(rgb("#a8300c"), rgb("#ff9a3a"), rr.random()), width=max(1, wdt // 2))
        for k2 in range(40):                                   # embers in the ash, the brightest under the flames
            ex, ey = bx + rr.gauss(0, 0.40) * u, by + rr.uniform(-0.16, 0.18) * u
            q2 = rr.uniform(0.015, 0.045) * u
            hot = math.exp(-((ex - bx) / u / 0.4) ** 2) * rr.random()
            d.ellipse([ex - q2, ey - q2 * 0.6, ex + q2, ey + q2 * 0.6], fill=lerp(rgb("#4a1606"), rgb("#ffb050"), hot))
        glow(bx, by - 0.7 * u, 2.6 * u, (255, 140, 50), 0.70)
        x0, y0 = int(bx - 2.0 * u), int(by - 3.2 * u)
        fl = Image.new("RGB", (int(4.0 * u), int(3.6 * u)))
        fd = ImageDraw.Draw(fl)
        for k in range(16):                                    # tongues of flame, the deep red ones first
            t = k / 15
            dx, sz = rr.uniform(-0.55, 0.55) * (1 - 0.6 * t), rr.uniform(0.5, 1.0) * (1.2 - 0.55 * t)
            lean = rr.uniform(-0.3, 0.3) * sz * u
            col = lerp(lerp(rgb("#b8320e"), rgb("#ff8a24"), t * 1.6), rgb("#fff4c0"), (t - 0.55) * 2.2)
            cx, cy = bx + dx * u - x0, by + 0.05 * u - y0
            wd, ht = 0.32 * sz * u * (1 - 0.35 * t), 1.9 * sz * u * (1 - 0.3 * t)
            pts = []
            for s in list(range(21)) + list(range(20, -1, -1)):
                p = s / 20
                side = -1 if len(pts) < 21 else 1
                half = wd * math.sin(math.pi * p ** 0.6) * (1 - 0.4 * p)
                pts.append((cx + side * half + lean * p * p, cy - ht * p))
            fd.polygon(pts, fill=col)
        fl = fl.filter(ImageFilter.GaussianBlur(0.10 * u))
        box = (x0, y0, x0 + fl.size[0], y0 + fl.size[1])
        img.paste(ImageChops.lighter(img.crop(box), fl), box)
        glow(bx, by - 0.5 * u, 0.9 * u, (255, 220, 150), 0.6)
        for k in range(26):                                    # sparks going up
            sx, sy = bx + rr.gauss(0, 0.5) * u, by - rr.uniform(1.2, 7.5) * u
            q = rr.uniform(0.02, 0.05) * u
            d.ellipse([sx - q, sy - q, sx + q, sy + q], fill=lerp(rgb("#ff7a20"), rgb("#ffe6a0"), rr.random()))

    def firelight(img):
        """The village fires as light: pools on the floor under the huts and round the pit, warmth
        spilling down each trunk, lighting what is already there in proportion to its own colour."""
        q = 4
        lw, lh = DW // q, DH // q
        L = Image.new("L", (lw, lh), 0)

        def pool(x, z, rad, k):
            """A pool of light on the ground round (x, z), rad wide in the forest's units."""
            nonlocal L
            for s in range(12, 0, -1):
                r = rad * s / 12
                lx, _ = project(x - r, 0, z)
                rx, _ = project(x + r, 0, z)
                _, top = project(x, 0, z + r * 0.9)
                _, bot = project(x, 0, max(2.0, z - r * 0.9))
                m = Image.new("L", (lw, lh), 0)
                ImageDraw.Draw(m).ellipse([lx / q, top / q, rx / q, bot / q], fill=int(255 * k / 12 * 1.6))
                L = ImageChops.add(L, m)

        def column(x, z, rad, h, k):
            """Warmth falling down a trunk from the deck at height h to its foot."""
            nonlocal L
            m = Image.new("L", (lw, lh), 0)
            md = ImageDraw.Draw(m)
            steps = 40
            for s in range(steps):
                y0, y1 = h * (1 - s / steps), h * (1 - (s + 1) / steps)
                t = s / steps
                w = rad * (1.6 + 0.6 * t)
                p0, p1 = project(x - w, y0, z), project(x + w, y1, z)
                md.rectangle([p0[0] / q, p0[1] / q, p1[0] / q, p1[1] / q + 1], fill=int(255 * k * (0.85 - 0.45 * t)))
            L = ImageChops.lighter(L, m.filter(ImageFilter.GaussianBlur(rad * F / z / q * 0.9)))

        def orb(x, y, z, rad, k):
            """Light all round a fire at (x, y, z), fading over rad."""
            nonlocal L
            px, py = project(x, y, z)
            r = rad * F / z / q
            m = Image.new("L", (lw, lh), 0)
            ImageDraw.Draw(m).ellipse([px / q - r * 0.35, py / q - r * 0.35, px / q + r * 0.35, py / q + r * 0.35], fill=int(255 * k))
            L = ImageChops.add(L, m.filter(ImageFilter.GaussianBlur(r * 0.55)))

        for x, z, rad, h, size, key in HUTS:
            near = 1 - haze(z)
            column(x, z, rad, h, 1.15 * near)
            pool(x, z - rad * 0.4, rad + size * 2.3, 1.25 * near)
            orb(x, h - size * 0.8, z - rad, rad + size * 2.2, 0.38 * near)
        pool(PIT[0], PIT[1], 14.0, 1.05)
        pool(PIT[0], PIT[1], 4.0, 0.9)
        orb(PIT[0], 1.6, PIT[1], 16.0, 0.75)
        L = L.filter(ImageFilter.GaussianBlur(10 * S / q))
        L = ImageChops.multiply(L, ImageOps.invert(occ.resize((lw, lh), Image.BILINEAR).point(lambda v: int(v * 0.8))))
        L = L.resize((DW, DH), Image.BICUBIC)
        warm = Image.merge("RGB", [L.point(lambda v, c=c: int(min(255, v * c))) for c in (1.0, 0.50, 0.17)])
        lit = ImageChops.multiply(img, warm)
        img = ImageChops.add(img, lit)
        img = ImageChops.add(img, ImageChops.multiply(lit, warm))
        return ImageChops.screen(img, warm.point(lambda v: int(v * 0.10)))

    def bridge(d, a, b, sag):
        """A rope bridge between two decks: planks, side ropes and hangers."""
        (ax, ay, az), (bx, by, bz) = a, b
        n = 46
        at = lambda t, dy=0.0, dz=0.0: project(ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t) + dy, az + (bz - az) * t + dz)
        f, u = haze((az + bz) / 2), 2 * F / (az + bz)
        tone = lambda t: lerp(lerp(WOOD_DARK, WOOD, t), AIR, f)
        for dz in (0.7, -0.7):                                 # the far side first
            rope(d, [at(k / n, 1.25 + 0.15 * math.sin(k * math.pi / n), dz) for k in range(n + 1)], 0.085 * u, tone(0.42 if dz > 0 else 0.72))
            for k in range(1, n, 2):
                d.line([at(k / n, 0.0, dz), at(k / n, 1.22, dz)], fill=tone(0.34 if dz > 0 else 0.60), width=max(1, int(0.035 * u)))
            if dz > 0:
                rr = random.Random(int(ax * 7 + bz))
                for k in range(n):
                    c = tone(0.20 + 0.45 * rr.random())
                    d.polygon([at((k + 0.08) / n, 0, -0.7), at((k + 0.92) / n, 0, -0.7), at((k + 0.92) / n, -0.13, -0.7), at((k + 0.08) / n, -0.13, -0.7)], fill=c)
                    d.polygon([at((k + 0.08) / n, -0.13, -0.7), at((k + 0.92) / n, -0.13, -0.7), at((k + 0.92) / n, -0.13, 0.7), at((k + 0.08) / n, -0.13, 0.7)], fill=tone(0.12))
        for t in (0.22, 0.5, 0.78):                            # a lantern on the near rope at each third
            lx, ly = at(t, 1.0, -0.7)
            lamp(lx, ly + 0.2 * u, 0.15 * u, f, 0.8)

    def beams(img, seed, much, low):
        """Light from the gas giant through the mist, in slanted bands from the upper right."""
        r0 = random.Random(seed)
        m = Image.new("L", (DW // 8, DH // 8), 0)
        sx, sy = 0.16 * DW, -0.42 * DH                         # where the beams seem to meet
        for _ in range(26):
            a = r0.uniform(0.04, 1.20)
            w = r0.uniform(0.0025, 0.016)
            long = 2.3 * DH
            layer = Image.new("L", m.size, 0)
            ImageDraw.Draw(layer).polygon([(sx / 8, sy / 8), ((sx + long * math.sin(a - w)) / 8, (sy + long * math.cos(a - w)) / 8), ((sx + long * math.sin(a + w)) / 8, (sy + long * math.cos(a + w)) / 8)], fill=r0.randint(40, 235))
            m = ImageChops.lighter(m, layer)
        m = ImageOps.mirror(m)
        fade = Image.new("L", (64, 64))
        for j in range(64):
            for i in range(64):
                fade.putpixel((i, j), int(255 * smooth(low, 0.30, j / 63) * (0.45 + 0.55 * smooth(0.0, 0.75, i / 63)) * (0.72 + 0.5 * (fbm(i * 0.11, j * 0.11, 2) - 0.3))))
        m = ImageChops.multiply(m.filter(ImageFilter.GaussianBlur(2.2 * S)), fade.resize(m.size, Image.BICUBIC)).resize((DW, DH), Image.BICUBIC)
        # added as light, so what it crosses keeps its colour
        return ImageChops.screen(img, Image.merge("RGB", [m.point(lambda v, c=c: int(v * much * 0.28 * c / 255)) for c in (140, 215, 205)]))

    PIT = (-3.5, 23.0)
    occ = Image.new("L", (DW, DH), 0)
    OCC = ImageDraw.Draw(occ)
    img = air()
    floor(img)
    d = ImageDraw.Draw(img)
    r0 = random.Random(19)
    things = [(z, "trunk", x, z, rad) for x, z, rad in TRUNKS]
    for k in range(1500):                                      # ferns, thick between the trunks and thin in the middle
        z = 6.6 + 100 * r0.random() ** 1.8
        x = r0.uniform(-0.86, 0.86) * z
        if math.hypot(x - PIT[0], z - PIT[1]) < 2.6 or fbm(x * 0.11 + 7, z * 0.11, 3) < 0.50 + 0.07 * math.exp(-((x / z) / 0.30) ** 2) or any(math.hypot(x - t[0], z - t[1]) < t[2] * 1.7 for t in TRUNKS[:12]):
            continue
        things.append((z, "fern", x, z, r0.uniform(0.55, 1.1) * (1.7 if r0.random() < 0.16 else 1), k))
    for k, (x, z, rad) in enumerate(TRUNKS[:9]):               # ferns round each near foot, where it meets the ground
        for j in range(46):
            a, q = math.pi * r0.uniform(-0.12, 1.12), rad * r0.uniform(1.75, 2.75)
            fz = z - 0.75 * q * math.sin(a)
            if fz > 5.5:
                things.append((min(fz, z - 0.2), "fern", x - q * math.cos(a), fz, r0.uniform(0.45, 1.05), 9000 + 50 * k + j))
    for k, (x, z, rad) in enumerate(TRUNKS[2:40]):             # boughs on the trunks
        for j in range(7 if z < 120 else 4):
            y = r0.uniform(0.45, 1.15) * (EYE + HZ * z / F)
            if 0.50 < 0.5 + 0.62 * x / z < 0.86 and y > 0.62 * (EYE + HZ * z / F):
                continue                                       # the gap in the canopy round the gas giant
            things.append((z - 0.1 - j * 0.01, "bough", x, y, z - rad * 0.6, r0.uniform(4.0, 9.5) * (1 if z > 40 else 0.62), r0.choice((-1, 1)), 70 * k + j))
    for k in range(26):                                        # and some from trees out of the picture
        z = r0.uniform(20, 44)
        side = r0.choice((-1, 1))
        things.append((z, "bough", side * -1 * r0.uniform(0.2, 0.9) * z, (EYE + HZ * z / F) * r0.uniform(0.97, 1.10), z, r0.uniform(4, 8), side, 5000 + k))
    r1 = random.Random(23)
    for k in range(420):                                       # low ones underfoot, which only a tall window looks down on
        z = r1.uniform(3.3, 6.5)
        things.append((z, "fern", r1.uniform(-0.86, 0.86) * z, z, r1.uniform(0.26, 0.50), 20000 + k))
    things.append((19.5, "log", (3.4, 17.0), (13.5, 22.5), 0.95))
    things.append((PIT[1], "pit", PIT[0], PIT[1]))
    HUTS = [(-12.5, 57, 2.6, 25.0, 4.2, 1), (2.2, 50, 2.2, 22.5, 3.4, 2), (25.0, 53, 2.6, 23.0, 4.0, 3), (-21.5, 43, 2.4, 17.5, 3.4, 4), (9.0, 78, 2.6, 33.0, 4.0, 5), (-33, 68, 2.6, 30.0, 4.0, 6), (33, 72, 2.4, 31.0, 4.0, 7)]
    for x, z, rad, h, size, key in HUTS:
        things.append((z - 0.5, "hut", x, z, rad, h, size, key))
    for a, b in ((0, 1), (1, 2), (3, 0), (1, 4), (2, 4), (5, 0), (2, 6)):
        (ax, az, ar, ah, asz, _), (bx, bz, br, bh, bsz, _) = HUTS[a], HUTS[b]
        if ax > bx:
            ax, az, ar, ah, asz, bx, bz, br, bh, bsz = bx, bz, br, bh, bsz, ax, az, ar, ah, asz
        long = math.hypot(bx - ax, bz - az)
        ta, tb = (ar + asz) * 0.97 / long, 1 - (br + bsz) * 0.97 / long
        p, q = [(ax + (bx - ax) * t, (ah, bh)[k] + 0.3, az + (bz - az) * t) for k, t in enumerate((ta, tb))]
        things.append((max(az, bz) - 1.2, "bridge", p, q, 0.06 * long))
    done = 0
    for t in sorted(things, key=lambda t: -t[0]):
        for k, (z, seed, much) in enumerate(((95, 3, 0.50), (36, 8, 0.72))):      # the beams hang in the air between the trunks
            if done == k and t[0] < z:
                img = beams(img, seed, much, 0.96)
                d = ImageDraw.Draw(img)
                done += 1
        {"trunk": trunk, "fern": fern, "bough": bough, "log": log, "hut": hut, "bridge": bridge, "pit": pit}[t[1]](d, *t[2:])
    img = firelight(img)
    img = beams(img, 14, 0.18, 1.05)
    for _ in range(150):                                       # fireflies low between the trunks, and a few by the village
        x, y = r0.uniform(0.02, 0.98) * DW, (r0.uniform(0.58, 0.97) if r0.random() < 0.8 else r0.uniform(0.2, 0.5)) * DH
        q = r0.uniform(1.6, 3.4) * S * 1.5
        b = r0.uniform(0.5, 1.0)
        glow(x, y, q * 3.5, (150, 220, 110), 0.40 * b)
        ImageDraw.Draw(img).ellipse([x - q * 0.5, y - q * 0.5, x + q * 0.5, y + q * 0.5], fill=lerp(rgb("#bfe27a"), rgb("#fffbd0"), b))
    img = img.point(lambda v: int(v * 0.95)).resize((W, H), Image.LANCZOS)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    return ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 30), 1, -4)


if DAY:
    day().save(OUT, quality=90)
    print(OUT)
    sys.exit(0)

night().save(OUT, quality=90)
print(OUT)
