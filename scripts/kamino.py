#!/usr/bin/env python3
"""Kamino: domed platforms on legs over a storm sea, by night or by day.

    python3 scripts/kamino.py [--day] OUT.jpg [W H]

The sea is one height field, found column by column from the viewer outward and shaded at every
point, with its distance kept, so waves break in front of the platforms' legs. The platforms are
turned solids joined by covered bridges, fading into rain with distance. Night and day share the
layout. Drawn at double size and scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "kamino.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
W, H = OW * 2, OH * 2
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.58 * H
EYE = 17.0                        # the viewer's height over the sea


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


# ---- Light and colour. Both scenes are lit from the upper left, where the cloud is brightest.
LX, LY, LZ = -0.66, 0.66, -0.36
if DAY:
    SKY = [(0.0, rgb("#58718a")), (0.5, rgb("#86a0b2")), (0.85, rgb("#b4c6ce")), (1.0, rgb("#d6dfdf"))]
    AIR = rgb("#bccbd2")
    CLOUD, CLOUD_DARK, BREAK = rgb("#cddadf"), rgb("#42596a"), rgb("#fff4da")
    DEEP, GREEN, SHEEN, FOAM = rgb("#2d4a59"), rgb("#5f9a97"), rgb("#b4c6cd"), rgb("#f4f9f8")
    HULL, HULL_DARK, WETLIT = rgb("#f1f3ef"), rgb("#66798a"), rgb("#ffffff")
    LEG, LEG_DARK = rgb("#b4c0c6"), rgb("#4c5f6d")
    PANE = rgb("#5c7486")
    RAIN = rgb("#eef4f6")
else:
    SKY = [(0.0, rgb("#070c14")), (0.5, rgb("#0f1a28")), (0.85, rgb("#1a2a3c")), (1.0, rgb("#24384b"))]
    AIR = rgb("#1b2c3d")
    CLOUD, CLOUD_DARK, BREAK = rgb("#34495e"), rgb("#060b12"), rgb("#a9c6e8")
    DEEP, GREEN, SHEEN, FOAM = rgb("#07111b"), rgb("#1c4450"), rgb("#2b4256"), rgb("#8299ae")
    HULL, HULL_DARK, WETLIT = rgb("#70869c"), rgb("#0d1722"), rgb("#b4cce4")
    LEG, LEG_DARK = rgb("#42566a"), rgb("#080f18")
    PANE = rgb("#0f1a26")
    RAIN = rgb("#9db4ca")
# Behind the rail by day: the hull's light, and the shade of the cloud and the sea.
HULL_SOFT, CLOUD_SOFT, DEEP_SOFT = rgb("#ccd4d6"), rgb("#6d8292"), rgb("#476676")
LAMP = rgb("#f3cf8e")
THICK = 0.00125                          # how fast rain hides what's far
BX, BY = 0.20 * W, 0.17 * H              # where the light comes through the cloud
GLOW = []                                # lit windows, for the light round them

# The platforms: place, radius, height of the underside over the sea, seed.
PODS = [(98, 190, 62, 34, 1), (-128, 395, 50, 34, 2), (40, 560, 52, 38, 3), (-330, 640, 56, 40, 4), (-60, 820, 50, 36, 5), (255, 800, 58, 42, 6), (-560, 960, 60, 44, 7), (470, 1050, 62, 44, 8),
        (120, 1180, 60, 44, 9), (-250, 1300, 62, 46, 10), (-900, 1500, 80, 54, 11), (760, 1500, 80, 54, 12), (330, 1700, 80, 54, 13), (-560, 1900, 90, 60, 14), (-60, 2000, 90, 60, 15)]
LINKS = [(1, 2), (2, 4), (2, 5), (1, 3), (3, 6), (4, 8), (5, 7), (4, 9), (3, 9), (8, 12)]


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
    """Heavy cloud in rolls, darkest overhead, with one bright break."""
    w = 1512
    h = max(2, round(w * H / W))
    im = Image.new("RGB", (w, h))
    px = im.load()
    hz = HZ / H * h
    bx, by = BX / W * w, BY / H * h
    for j in range(h):
        base = ramp(SKY, min(1, j / hz))
        up = max(0.010, (hz - j) / h)
        for i in range(w):
            if j > hz + 3:
                px[i, j] = base
                continue
            x, y = (i / w - 0.5) * 0.75 / (up + 0.14), 0.55 / (up + 0.14)
            warp = fbm(x * 0.9 + 3, y * 1.2 + 11, 3) - 0.5
            dd = fbm(x * 1.5 + 21 + 1.2 * warp, y * 2.6 + 6 + 1.2 * warp, 6)
            lit = 0.46 + 3.0 * (dd - fbm(x * 1.5 + 21 + 1.2 * warp - 0.14, y * 2.6 + 6.12 + 1.2 * warp, 5)) + 0.9 * (0.5 - dd)
            near = math.hypot((i - bx) / (0.26 * w), (j - by) / (0.27 * h))
            burst = math.exp(-near * near * 1.6)
            shady = lerp(CLOUD_DARK, CLOUD_SOFT, aside(i / w * W))
            c = lerp(base, lerp(shady, CLOUD, lit + (0.35 if DAY else 0.22) * burst), 0.85 * smooth(0.0, 0.16, up) + 0.10)
            thin = smooth(0.52, 0.36, dd)                  # light comes through where the cloud is thinnest
            c = lerp(c, BREAK, burst * ((0.14 + 0.70 * thin) if DAY else (0.04 + 0.46 * thin)))
            px[i, j] = c
    return im.resize((W, H), Image.BICUBIC)


def bolt(img):
    """Lightning from the bright cloud to the sea, forked, with its glow."""
    r0 = random.Random(12)
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)

    def branch(x, y, to, wide, much, forks):
        while y < to:
            nx, ny = x + r0.gauss(-0.12, 1) * 40 * S, y + r0.uniform(18, 60) * S
            d.line([(x, y), (nx, ny)], fill=much, width=max(1, int(wide)))
            x, y = nx, ny
            if forks and r0.random() < 0.20:
                side = r0.choice((-1, 1))
                fx, fy = x, y
                for _ in range(r0.randint(5, 11)):
                    gx, gy = fx + side * r0.uniform(10, 70) * S, fy + r0.uniform(14, 56) * S
                    d.line([(fx, fy), (gx, gy)], fill=int(much * 0.55), width=max(1, int(wide * 0.5)))
                    fx, fy = gx, gy

    branch(BX + 10 * S, BY - 0.08 * H, HZ - 6 * S, 7 * S, 235, True)
    fade = Image.new("L", (1, 64))                         # it comes out of the cloud rather than starting at a point
    for j in range(64):
        fade.putpixel((0, j), int(255 * smooth((BY - 0.07 * H) / H, (BY + 0.12 * H) / H, j / 63)))
    m = ImageChops.multiply(m, fade.resize((W, H), Image.BICUBIC))
    small = m.resize((max(1, W // 8), max(1, H // 8)), Image.BOX)
    for spread, much in ((26, 5.0), (5, 3.0)):
        img = Image.composite(Image.new("RGB", (W, H), BREAK), img, small.filter(ImageFilter.GaussianBlur(spread * S)).resize((W, H), Image.BICUBIC).point(lambda v: min(150, int(v * much))))
    return Image.composite(Image.new("RGB", (W, H), rgb("#e8f2ff")), img, m.filter(ImageFilter.GaussianBlur(1.2 * S)))


def shafts(img):
    """Daylight falling from the break in slanted bands."""
    m = Image.new("L", (W // 8, H // 8), 0)
    d = ImageDraw.Draw(m)
    r0 = random.Random(6)
    for k in range(11):
        a = -0.50 + 1.15 * k / 10 + r0.uniform(-0.03, 0.03)
        w0, w1 = r0.uniform(0.004, 0.012) * W, r0.uniform(0.018, 0.050) * W
        x0, x1 = BX + a * 0.10 * W, BX + a * 0.62 * W
        layer = Image.new("L", m.size, 0)
        ImageDraw.Draw(layer).polygon([((x0 - w0) / 8, BY / 8), ((x0 + w0) / 8, BY / 8), ((x1 + w1) / 8, HZ / 8 * 1.04), ((x1 - w1) / 8, HZ / 8 * 1.04)], fill=r0.randint(90, 175))
        m = ImageChops.lighter(m, layer)
    fade = Image.new("L", (1, 64))
    for j in range(64):
        fade.putpixel((0, j), int(255 * smooth(0.06, 0.30, j / 63) * (1 - 0.6 * smooth(0.3, 0.6, j / 63))))
    m = ImageChops.multiply(m.filter(ImageFilter.GaussianBlur(26 * S / 2)), fade.resize(m.size, Image.BICUBIC))
    return Image.composite(Image.new("RGB", (W, H), BREAK), img, m.resize((W, H), Image.BICUBIC))


def ridge(n):
    return 1 - abs(2 * n - 1)


def swell(x, z):
    """The sea's height, and how near a crest the point is."""
    w = 26 * (noise(x * 0.006 + 2, z * 0.009 + 7) - 0.5)
    a = ridge(noise(x * 0.0085 + z * 0.0045 + 4, (z + w) * 0.0185 + 1.3))
    b = ridge(noise(x * 0.026 + 9 - z * 0.01, (z + w) * 0.052 + 4))
    h = 11.5 * a ** 1.9 + 3.4 * b ** 1.6 * (0.35 + 0.65 * a) - 5.2
    if z < 900:
        h += 1.9 * (fbm(x * 0.085 + 3, z * 0.16 + 5, 4) - 0.5) * smooth(900, 200, z)
    if z < 30:                                             # a tall window looks almost straight down: no crest there
        calm = smooth(16, 30, z)
        h, a, b = -3 + (h + 3) * calm, a * calm, b * calm
    return h, a, b


def turned(d, x, z, prof, dark, lit, seed, ribs=0, tint=0.0):
    """A solid turned about an upright axis, its profile given as (radius, height) from the bottom up."""
    f = haze(z)
    n = 300 if z < 300 else 144 if z < 700 else 72
    for (ra, ya), (rb, yb) in zip(prof, prof[1:]):
        sx, sy = yb - ya, ra - rb
        m = math.hypot(sx, sy) or 1
        rm, ym = (ra + rb) / 2, (ya + yb) / 2
        for k in range(n):
            a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            c = (a + b) / 2
            nx, ny, nz = -math.cos(c) * sx / m, sy / m, -math.sin(c) * sx / m
            if nx * (x - rm * math.cos(c)) + ny * (ym - EYE) + nz * (z - rm * math.sin(c)) >= 0:
                continue                                   # turned from the viewer
            t = 0.10 + 0.92 * light(nx, ny, nz) + tint
            t += 0.10 * max(0.0, ny) + 0.13 * (fbm(c * 26 + seed, seed + 0.5, 3) - 0.5)
            if ribs:
                t += 0.10 * smooth(0.80, 0.98, math.cos(c * ribs) ** 2)
            calm = aside(project(x - rm * math.cos(c), ym, z - rm * math.sin(c))[0])
            col = lerp(dark, lerp(lit, HULL_SOFT, calm) if lit == HULL else lit, t)
            gloss = max(0.0, nx * -0.50 + ny * 0.62 + nz * -0.60) ** 14
            col = lerp(col, WETLIT, 0.55 * (1 - 0.7 * calm) * gloss)
            q = [project(x - r * math.cos(p), y, z - r * math.sin(p)) for r, y, p in ((ra, ya, a), (ra, ya, b), (rb, yb, b), (rb, yb, a))]
            col = lerp(col, AIR, f)
            d.polygon(q, fill=col, outline=col)


def pod(d, x, z, rad, base, seed):
    """One platform: splayed legs and a core, a dished underside, a band of windows and a ribbed dome."""
    r0, f = random.Random(seed), haze(z)
    legs = 8
    feet = []
    for k in range(legs):
        a = 2 * math.pi * (k + 0.5) / legs
        feet.append((z - 0.62 * rad * math.sin(a), a))
    core = [(0.17 * rad, -8), (0.13 * rad, base * 0.6), (0.20 * rad, base + 0.06 * rad)]
    done = False
    for lz, a in sorted(feet, reverse=True):
        if lz < z and not done:
            turned(d, x, z, core, LEG_DARK, LEG, seed, tint=-0.05)
            done = True
        ax, bx, az, bz = x - 0.74 * rad * math.cos(a), x - 0.50 * rad * math.cos(a), z - 0.74 * rad * math.sin(a), z - 0.50 * rad * math.sin(a)
        for t0 in range(10):                               # each leg leans in, and is thicker at its foot and its head
            p, q = t0 / 10, (t0 + 1) / 10
            wa, wb = [0.042 * rad * (1 + 0.8 * (2 * t - 1) ** 4) for t in (p, q)]
            (xa, za), (xb, zb) = [(ax + (bx - ax) * t, az + (bz - az) * t) for t in (p, q)]
            ya, yb = -8 + (base + 8 + 0.08 * rad) * p, -8 + (base + 8 + 0.08 * rad) * q
            for k in range(6):
                u, v = -1 + k / 3, -1 + (k + 1) / 3
                m = (u + v) / 2
                tone = 0.08 + 0.9 * light(m, 0.1, -math.sqrt(1 - m * m)) - 0.28 * smooth(0.7, 1.0, p) + 0.12 * (noise(k + seed, p * 9) - 0.5)
                col = lerp(lerp(LEG_DARK, LEG, tone), AIR, f)
                d.polygon([project(xa + u * wa, ya, za), project(xa + v * wa, ya, za), project(xb + v * wb, yb, zb), project(xb + u * wb, yb, zb)], fill=col, outline=col)
    if not done:
        turned(d, x, z, core, LEG_DARK, LEG, seed, tint=-0.05)
    at = lambda r, y: (r * rad, base + y * rad)
    turned(d, x, z, [at(0.20, 0.0), at(0.52, 0.035), at(0.80, 0.12), at(0.97, 0.21)], HULL_DARK, LEG, seed, ribs=24, tint=-0.10)
    turned(d, x, z, [at(0.97, 0.21), at(1.0, 0.225), at(1.0, 0.265), at(0.955, 0.28)], HULL_DARK, HULL, seed, tint=0.04)
    turned(d, x, z, [at(0.935, 0.28), at(0.925, 0.37)], HULL_DARK, LEG, seed, tint=-0.12)
    panes = 124
    for k in range(panes):                                 # the window band
        a, b = 2 * math.pi * (k + 0.16) / panes, 2 * math.pi * (k + 0.84) / panes
        if math.cos(a) * x + math.sin(a) * z < 0.95 * rad:
            continue
        q = [project(x - 0.94 * rad * math.cos(p), base + y * rad, z - 0.94 * rad * math.sin(p)) for p, y in ((a, 0.293), (b, 0.293), (b, 0.357), (a, 0.357))]
        lit = not DAY and noise(k * 0.55 + seed * 7, seed) > 0.36
        col = lerp(LAMP, AIR, f * 0.80) if lit else lerp(lerp(PANE, SHEEN, 0.35 * light(-math.cos(a), 0, -math.sin(a))), AIR, f)
        d.polygon(q, fill=col)
        if lit:
            GLOW.append(((q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, 0.085 * rad * F / z, 1 - f))
    # the cap and its mast first: the dome's curve hides their foot
    turned(d, x, z, [at(0.15, 0.79), at(0.14, 0.86), at(0.17, 0.87), at(0.17, 0.895), at(0.02, 0.94)], HULL_DARK, HULL, seed, tint=0.05)
    top = base + 0.94 * rad
    if r0.random() < 0.8:
        tall = rad * r0.uniform(0.30, 0.62)
        px, py = project(x, top + tall, z)
        d.line([project(x, top, z), (px, py)], fill=lerp(LEG, AIR, f), width=max(1, int(0.012 * rad * F / z)))
        if not DAY:
            s = max(1.5 * S, 0.008 * rad * F / z)
            d.ellipse([px - s, py - s, px + s, py + s], fill=lerp(rgb("#ff8f6a"), AIR, f * 0.6))
    dome = [at(0.985, 0.37), at(1.0, 0.385), at(1.0, 0.41)] + [at(0.97 * math.cos(t * math.pi / 2 * 0.93), 0.41 + 0.40 * math.sin(t * math.pi / 2 * 0.93)) for t in [k / 30 for k in range(31)]]
    turned(d, x, z, dome, HULL_DARK, HULL, seed, ribs=22)


def bridge(d, p, q):
    """A covered way between two platforms, in short lengths from far to near."""
    (xa, za, ra, ba, _), (xb, zb, rb, bb, _) = p, q
    if za < zb:
        xa, za, ra, ba, xb, zb, rb, bb = xb, zb, rb, bb, xa, za, ra, ba
    n = 26
    ya, yb = ba + 0.25 * ra, bb + 0.25 * rb
    long = math.hypot(xb - xa, zb - za)
    sa, sb = 0.96 * ra / long, 1 - 0.96 * rb / long       # it runs from edge to edge
    xa, ya, za, xb, yb, zb = [p + (q - p) * t for t in (sa, sb) for p, q in ((xa, xb), (ya, yb), (za, zb))]
    for k in range(n):
        s, t = k / n, (k + 1) / n
        (x0, y0, z0), (x1, y1, z1) = [(xa + (xb - xa) * v, ya + (yb - ya) * v - 5 * math.sin(math.pi * v), za + (zb - za) * v) for v in (s, t)]
        f = haze((z0 + z1) / 2)
        for lo, hi, tone in ((-2.4, -1.0, 0.10), (-1.0, 0.8, 0.42), (0.8, 2.0, 0.80)):
            col = lerp(lerp(HULL_DARK, HULL, tone), AIR, f)
            d.polygon([project(x0, y0 + lo, z0), project(x1, y1 + lo, z1), project(x1, y1 + hi, z1), project(x0, y0 + hi, z0)], fill=col, outline=col)
        if not DAY and k % 2:
            px, py = project((x0 + x1) / 2, (y0 + y1) / 2 - 0.1, (z0 + z1) / 2)
            w = max(1.2 * S, 0.8 * F / z0)
            d.rectangle([px - w, py - w * 0.5, px + w, py + w * 0.5], fill=lerp(LAMP, AIR, f * 0.8))


def water(u, z):
    """The colour of the sea at a point, u across the picture and z away."""
    x = u * z
    h, a, b = swell(x, z)
    e = 0.12 + z * 0.0025
    hx, hz = (swell(x + e, z)[0] - h) / e, (swell(x, z + e)[0] - h) / e
    m = math.sqrt(1 + hx * hx + hz * hz)
    chop = 0.55 * smooth(700, 60, z)                       # small chop over the swell
    nx = -hx / m + chop * (fbm(x * 0.42 + 11, z * 0.75 + 3, 3) - 0.5)
    ny, nz = 1 / m, -hz / m + chop * (fbm(x * 0.42 + 71, z * 0.75 + 43, 3) - 0.5)
    face = max(0.0, min(1.0, -nz + ny * (EYE - h) / z))
    mirror = (1 - face) ** 2.6
    f, fine = haze(z), smooth(1800, 250, z)
    calm = aside(CX + F * u)
    col = lerp(lerp(DEEP, DEEP_SOFT, calm), SHEEN, 0.08 + 0.70 * mirror + 0.55 * (light(nx, ny, nz) - 0.5))
    col = lerp(col, GREEN, 0.80 * smooth(0.50, 0.95, a) * smooth(0.10, 0.50, face))
    spark = noise(x * 0.30, z * 0.35)
    glint = math.exp(-((u - (BX - CX) / F) / 0.18) ** 2)
    col = lerp(col, BREAK, (0.45 if DAY else 0.32) * glint * smooth(0.40, 0.95, mirror) * smooth(0.35, 0.70, spark))
    if not DAY:
        for pu, pw, pf, pz in SHINE:                       # window light broken on the water
            t = (u - pu) / pw
            if z < pz and abs(t) < 1:
                col = lerp(col, LAMP, 0.55 * (1 - pf) * (1 - t * t) * smooth(0.25, 0.85, mirror) * smooth(0.42, 0.72, noise(x * 0.30 + 5, z * 0.16)))
    lace = fbm(x * 0.19 + 7, z * 0.30 + 2, 5)
    torn = fbm(x * 0.55 + 3, z * 0.7 + 8, 3) if z < 400 else 0.5
    edge = 0.70 * lace + 0.30 * torn
    foam = smooth(0.86, 1.0, a) * smooth(0.40, 0.60, edge) + 0.70 * smooth(0.88, 1.0, b) * smooth(0.35, 0.8, a) * smooth(0.44, 0.62, edge)
    drag = fbm(x * 0.34 + 40 + 1.4 * lace, z * 0.085 + 1.2 * lace, 5)
    trail = 0.60 * smooth(0.53, 0.74, drag) * smooth(0.10, 0.8, a) * smooth(0.36, 0.62, torn)       # foam dragged down the slopes in threads
    for px, pz, pr, _, _ in PODS[:4]:
        q = math.hypot(x - px, z - pz) / pr
        if q < 1.1:                                        # white water round the legs
            trail = max(trail, 0.85 * smooth(1.05, 0.65, q) * smooth(0.40, 0.56, edge))
    col = lerp(col, lerp(FOAM, GREEN, 0.30 * (1 - smooth(0.35, 0.75, light(nx, ny, nz)))), min(0.94, foam + trail) * (0.30 + 0.70 * fine) * (1 - 0.35 * calm))
    return lerp(col, AIR, f)


SHINE = [(p[0] / p[1], p[2] / p[1], haze(p[1]), p[1]) for p in PODS if p[1] < 1000]


def scene(img):
    """The sea, and each platform set in behind the waves that are nearer than it."""
    todo = sorted([(p[1], p, None) for p in PODS] + [(max(PODS[a][1], PODS[b][1]) - 1, PODS[a], PODS[b]) for a, b in LINKS], key=lambda t: -t[0])
    marks = sorted((p[1] for p in PODS), reverse=True)
    w = 2016
    top = int(HZ - 0.05 * W)                               # the highest a wave can reach
    n = max(2, round((H - top) * w / W))
    k = w / W
    sea, seen = Image.new("RGB", (w, n), AIR), Image.new("L", (w, n), 0)
    px, dx = sea.load(), seen.load()
    for i in range(w):
        u = ((i + 0.5) / k - CX) / F
        z = last = 9.0
        best = (HZ - F * (swell(u * z, z)[0] - EYE) / z - top) * k
        while best > 0 and z < 6000:
            h = swell(u * z, z)[0]
            y = (HZ - F * (h - EYE) / z - top) * k
            if y < best:
                lo, hi = max(0, math.ceil(y - 0.5)), math.ceil(best - 0.5)
                for j in range(lo, min(n, hi)):
                    t = (best - (j + 0.5)) / max(1e-6, best - y)
                    zz = last + (z - last) * max(0.0, min(1.0, t))
                    px[i, j] = water(u, zz)
                    dx[i, j] = 1 + sum(zz < v for v in marks)
                best, last = y, z
            else:
                last = z
            z *= 1.006 if z < 300 else 1.010
    sea = sea.resize((W, H - top), Image.BICUBIC)

    def lay(number):
        """The sea nearer than the given mark goes over what's painted."""
        img.paste(sea, (0, top), seen.point(lambda v: 255 if v > number else 0).resize((W, H - top), Image.BICUBIC))

    d = ImageDraw.Draw(img)
    lay(0)
    for z, p, q in todo:
        if q:
            bridge(d, p, q)
        else:
            pod(d, *p)
            if z < 1300:
                lay(1 + marks.index(z))
    return img


def lamps(img):
    """The light round the lit windows."""
    if not GLOW:
        return img
    for spread, much, blur in ((1.5, 70, 2.0), (6.0, 9, 10.0)):
        m = Image.new("L", (W // 4, H // 4), 0)
        for x, y, s, near in GLOW:
            s *= spread / 4
            ImageDraw.Draw(m).ellipse([x / 4 - s * 0.5, y / 4 - s * 0.5, x / 4 + s * 0.5, y / 4 + s * 0.5], fill=int(much * near))
        img = Image.composite(Image.new("RGB", (W, H), LAMP), img, m.filter(ImageFilter.GaussianBlur(blur * 4 * S)).resize((W, H), Image.BICUBIC))
    return img


def rain(img):
    """Rain in three depths, all on one slant, over drifting curtains of it."""
    r0 = random.Random(9)
    veil = Image.new("L", (W // 16, H // 16), 0)
    d = ImageDraw.Draw(veil)
    w, h = veil.size
    for _ in range(26):
        x, wide = r0.uniform(-0.1, 1.1) * w, r0.uniform(0.02, 0.09) * w
        layer = Image.new("L", veil.size, 0)
        ImageDraw.Draw(layer).polygon([(x, 0), (x + wide, 0), (x + wide - 0.13 * w, h), (x - 0.13 * w, h)], fill=r0.randint(10, 34))
        veil = ImageChops.lighter(veil, layer)
    img = Image.composite(Image.new("RGB", (W, H), AIR), img, veil.filter(ImageFilter.GaussianBlur(14 * S)).resize((W, H), Image.BICUBIC))
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    for count, long, wide, much in ((5200, 60, 1.6, 46), (1900, 130, 2.4, 58), (420, 260, 3.6, 46)):
        for _ in range(count):
            x, y, q = r0.uniform(-0.02, 1.08) * W, r0.uniform(-0.08, 1) * H, r0.uniform(0.6, 1.3) * long * S
            d.line([(x, y), (x - q * 0.27, y + q)], fill=int(much * r0.uniform(0.4, 1)), width=max(1, int(wide * S)))
    return Image.composite(Image.new("RGB", (W, H), RAIN), img, m.filter(ImageFilter.GaussianBlur(0.8 * S)))


img = sky()
img = shafts(img) if DAY else bolt(img)
img = rain(lamps(scene(img)))
img = img.resize((OW, OH), Image.LANCZOS)
g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // (30 if DAY else 42)), 1, -4 if DAY else -3)
img.save(OUT, quality=90)
print(OUT)
