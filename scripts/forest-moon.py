"""Render an original forest-moon wallpaper: a misty night, giant trees fading
back into blue-green fog under a banded gas giant. With --day, the
same kind of forest in morning sun: ferns and moss between giant trunks, beams
through the mist, and a village of huts and rope bridges high in the trees.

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


if DAY:
    day().save(OUT, quality=90)
    print(OUT)
    sys.exit(0)


# ---- Night.
# Night palette: sky stops, star brightness, the planet (lit, shadow, bands,
# halo strength, opacity), forest layers far to near as (trunk, shade) colors,
# the fog between them, the ground mist, fireflies, and grain.
NIGHT = dict(
    sky=[(0.0, "#03100f"), (0.30, "#082221"), (0.55, "#15403b"), (0.78, "#2a5e53"), (1.0, "#2f6656")],
    stars=210,
    planet=dict(lit="#e9dcb4", dark="#24433c", bands=["#b9b48e", "#d8cfa6", "#9da583", "#cbbf98"],
                halo=0.22, alpha=235),
    layers=[("#2c5a50", "#244c44"), ("#1f463f", "#183a34"), ("#143430", "#0f2926"),
            ("#0c2320", "#081a18"), ("#06120f", "#040c0a")],
    fog="#3d7a69", fog_alpha=[150, 110, 70, 30, 0],
    mist=("#4f8d7a", 120),
    fireflies=("#e9f5a6", 44),
    grain=6,
)
P = NIGHT
rng = random.Random(7)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def hexrgb(h):
    return tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))


def gradient(stops, height):
    """Vertical gradient column from (offset, hex) stops."""
    col = []
    stops = [(o, hexrgb(c)) for o, c in stops]
    for y in range(height):
        t = y / max(1, height - 1)
        for (o0, c0), (o1, c1) in zip(stops, stops[1:]):
            if o0 <= t <= o1:
                col.append(lerp(c0, c1, (t - o0) / max(1e-6, o1 - o0)))
                break
        else:
            col.append(stops[-1][1])
    return col


def vfill(stops):
    col = Image.new("RGB", (1, H))
    for y, c in enumerate(gradient(stops, H)):
        col.putpixel((0, y), c)
    return col.resize((W, H))


def wash(img, color, alpha):
    """Lay a flat colour over everything at `alpha` (0..255)."""
    if alpha <= 0:
        return img
    return Image.blend(img, Image.new("RGB", (W, H), hexrgb(color)), alpha / 255)


# Sky
img = vfill(P["sky"])

# Stars, fading toward the treeline
if P["stars"]:
    stars = Image.new("RGB", (W, H))
    sd = ImageDraw.Draw(stars)
    for _ in range(int(W * H / 8000)):
        x, y = rng.randrange(W), rng.randrange(int(H * 0.6))
        b = int(P["stars"] * (1 - y / (H * 0.6)) * rng.uniform(0.25, 1))
        r = rng.choice([1, 1, 1, 2])
        sd.ellipse([x - r, y - r, x + r, y + r], fill=(int(b * 0.92), b, int(b * 0.96)))
    img = ImageChops.add(img, stars)

# The gas giant: banded disc, lit from the upper left, with a soft halo.
pl = P["planet"]
cx, cy, R = 0.69 * W, 0.27 * H, 0.165 * W
if pl["halo"]:
    halo = Image.new("RGB", (W, H))
    hc = tuple(int(c * pl["halo"]) for c in hexrgb(pl["lit"]))
    ImageDraw.Draw(halo).ellipse([cx - R * 1.5, cy - R * 1.5, cx + R * 1.5, cy + R * 1.5], fill=hc)
    img = ImageChops.add(img, halo.filter(ImageFilter.GaussianBlur(W * 0.04)))

S = int(R * 2.4)
disc = Image.new("RGB", (S, S), hexrgb(pl["lit"]))
dd = ImageDraw.Draw(disc)
y = 0
br = random.Random(3)
while y < S:
    h = br.uniform(0.012, 0.05) * S
    dd.rectangle([0, y, S, y + h], fill=hexrgb(br.choice(pl["bands"])))
    y += h + br.uniform(0.004, 0.03) * S
disc = disc.filter(ImageFilter.GaussianBlur(S * 0.006)).rotate(-14, resample=Image.BICUBIC)
# Night side: a shadow disc offset to the lower right, softened.
shadow = Image.new("L", (S, S))
off = R * 0.42
c0 = S / 2
ImageDraw.Draw(shadow).ellipse([c0 - R + off, c0 - R + off * 0.7, c0 + R + off * 1.6, c0 + R + off * 1.4], fill=200)
shadow = shadow.filter(ImageFilter.GaussianBlur(R * 0.22))
disc = Image.composite(Image.new("RGB", (S, S), hexrgb(pl["dark"])), disc, shadow)
mask = Image.new("L", (S, S))
ImageDraw.Draw(mask).ellipse([c0 - R, c0 - R, c0 + R, c0 + R], fill=pl["alpha"])
mask = mask.filter(ImageFilter.GaussianBlur(R * 0.012))
img.paste(disc, (int(cx - S / 2), int(cy - S / 2)), mask)


def conifer(d, x, top, w, ground, color, r):
    """A tall tree: straight trunk under a narrow spire of drooping tiers."""
    d.rectangle([x - w * 0.09, top + w * 0.6, x + w * 0.09, ground], fill=color)
    tiers = r.randint(9, 15)
    for i in range(tiers):
        t = i / tiers
        ty = top + t * w * 6
        half = w * (0.12 + 0.55 * t) * r.uniform(0.85, 1.1)
        drop = w * 0.5
        d.polygon([(x, ty), (x + half, ty + drop), (x - half, ty + drop)], fill=color)


def giant(d, x, w, ground, color, shade, r):
    """A near trunk too tall to fit: flared base, bark grooves, a shaded side."""
    lean = r.uniform(-0.01, 0.01) * W
    top_w, base_w = w * 0.82, w * 1.35
    d.polygon([(x - top_w / 2 + lean, -10), (x + top_w / 2 + lean, -10),
               (x + base_w / 2, ground), (x - base_w / 2, ground)], fill=color)
    d.polygon([(x + top_w * 0.12 + lean, -10), (x + top_w / 2 + lean, -10),
               (x + base_w / 2, ground), (x + base_w * 0.12, ground)], fill=shade)
    for _ in range(r.randint(3, 6)):
        gx = r.uniform(-0.35, 0.3)
        d.line([(x + gx * top_w + lean, -10), (x + gx * base_w, ground)], fill=shade, width=max(1, int(w * 0.03)))
    # Buttress roots
    for side in (-1, 1):
        d.polygon([(x + side * base_w * 0.45, ground - w * 0.9), (x + side * base_w * 0.95, ground),
                   (x + side * base_w * 0.3, ground)], fill=color if side < 0 else shade)


def spray(d, x, y, w, side, color, r):
    """A drooping fan of needles off one side of a trunk."""
    for k in range(r.randint(5, 8)):
        ox = side * w * (0.4 + k * 0.32)
        oy = y + w * 0.08 * k * k * 0.25
        rx, ry = w * r.uniform(0.5, 0.8), w * r.uniform(0.18, 0.3)
        d.ellipse([x + ox - rx, oy - ry, x + ox + rx, oy + ry], fill=color)


def fern(d, x, ground, size, color, r):
    """A low fern: arching fronds fanned out from one root."""
    for k in range(r.randint(6, 9)):
        a = math.pi * (0.12 + 0.76 * k / 8) + r.uniform(-0.08, 0.08)
        length = size * r.uniform(0.7, 1.1)
        pts = []
        for t in range(0, 11):
            u = t / 10
            px = x + math.cos(a) * length * u * (1 + 0.25 * u)
            py = ground - math.sin(a) * length * u + size * 0.55 * u * u
            pts.append((px, py))
        d.line(pts, fill=color, width=max(2, int(size * 0.05)))
        for t in range(2, 10):
            px, py = pts[t]
            leaf = size * 0.13 * (1 - t / 12)
            d.ellipse([px - leaf, py - leaf * 0.45, px + leaf, py + leaf * 0.45], fill=color)


# Forest, far to near; fog settles over everything behind each layer. Near
# trunks have set places: clear of the middle, where the terminals sit, and
# mostly clear of the planet.
rnd = random.Random(21)
layers = [
    dict(kind="conifer", xs=[(k + rnd.uniform(0.1, 0.9)) / 40 for k in range(40)], w=(0.014, 0.022), top=(0.36, 0.52), ground=0.84),
    dict(kind="conifer", xs=[(k + rnd.uniform(0.1, 0.9)) / 24 for k in range(24)], w=(0.02, 0.032), top=(0.26, 0.44), ground=0.87),
    dict(kind="trunk", xs=[0.04, 0.16, 0.27, 0.41, 0.55, 0.83, 0.95], w=(0.011, 0.016), ground=0.9),
    dict(kind="trunk", xs=[0.09, 0.62, 0.89], w=(0.024, 0.032), ground=0.95),
    dict(kind="trunk", xs=[0.015, 0.975], w=(0.06, 0.075), ground=1.02),
]
for i, (spec, (col, shade)) in enumerate(zip(layers, P["layers"])):
    r = random.Random(100 + i)
    # Clear pixels carry the layer colour, so the blur below leaves no dark fringe.
    lay = Image.new("RGBA", (W, H), hexrgb(col) + (0,))
    d = ImageDraw.Draw(lay)
    ground = spec["ground"] * H
    fill, dark = hexrgb(col) + (255,), hexrgb(shade) + (255,)
    for fx in spec["xs"]:
        x = fx * W
        w = r.uniform(*spec["w"]) * W
        if spec["kind"] == "conifer":
            conifer(d, x, r.uniform(*spec["top"]) * H, w, ground, fill, r)
            continue
        giant(d, x, w, ground, fill, dark, r)
        if i < 4:
            for _ in range(r.randint(2, 3)):
                spray(d, x, r.uniform(0.04, 0.42) * H, w * 0.9, r.choice([-1, 1]), fill, r)
    if i >= 2:
        for _ in range(3 + 3 * (i - 2)):
            fern(d, r.uniform(0, 1) * W, min(ground, H) + 4, (0.03 + 0.025 * (i - 2)) * H, dark, r)
    if ground < H:
        d.rectangle([0, ground - 2, W, H], fill=dark)
    if i < 2:
        lay = lay.filter(ImageFilter.GaussianBlur(W * 0.0012 * (2 - i)))
    img.paste(lay, (0, 0), lay)
    img = wash(img, P["fog"], P["fog_alpha"][i] // 3)
    # A band of mist hugging this layer's ground.
    mist = Image.new("L", (W, H))
    md = ImageDraw.Draw(mist)
    band = 0.16 * H
    for yy in range(int(ground - band), min(H, int(ground + band * 0.4))):
        t = 1 - abs(yy - ground) / band
        md.line([(0, yy), (W, yy)], fill=int(max(0, t) * P["fog_alpha"][i]))
    img = Image.composite(Image.new("RGB", (W, H), hexrgb(P["fog"])), img, mist)

# Ground mist over the forest floor
gm = Image.new("L", (W, H))
gd = ImageDraw.Draw(gm)
mcol, malpha = P["mist"]
for yy in range(int(0.78 * H), H):
    t = (yy - 0.78 * H) / (0.22 * H)
    gd.line([(0, yy), (W, yy)], fill=int(malpha * math.sin(min(1.0, t * 1.4) * math.pi / 2) * 0.8))
img = Image.composite(Image.new("RGB", (W, H), hexrgb(mcol)), img, gm.filter(ImageFilter.GaussianBlur(H * 0.02)))

# Fireflies: small glows drifting low between the trunks.
if P["fireflies"]:
    fcol, n = P["fireflies"]
    glow = Image.new("RGB", (W, H))
    dots = Image.new("RGB", (W, H))
    g, dt = ImageDraw.Draw(glow), ImageDraw.Draw(dots)
    r = random.Random(5)
    for _ in range(n):
        x, y = r.uniform(0, W), r.uniform(0.6, 0.97) * H
        rr = W * r.uniform(0.0012, 0.0024)
        b = r.uniform(0.4, 1)
        c = tuple(int(v * b) for v in hexrgb(fcol))
        g.ellipse([x - rr * 4, y - rr * 4, x + rr * 4, y + rr * 4], fill=tuple(int(v * 0.35) for v in c))
        dt.ellipse([x - rr, y - rr, x + rr, y + rr], fill=c)
    img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(W * 0.004)))
    img = ImageChops.lighter(img, dots.filter(ImageFilter.GaussianBlur(W * 0.0006)))

# Film grain
noise = Image.effect_noise((W, H), P["grain"]).convert("RGB")
img = ImageChops.add(img, noise, scale=1.0, offset=-128)
img.save(OUT, quality=88, optimize=True, progressive=True)
print(OUT)
