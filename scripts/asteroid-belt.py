"""Render an original asteroid-belt wallpaper. By night: one huge cratered rock close
by, rim-lit by a star beyond it, and the belt running away from it in hundreds of
rocks that shrink and fade into dust the star lights from behind. With --day: standing on one of them, the ground cratered
and dusty, its horizon close and curved, the belt crossing a pale sky.

Usage: python3 scripts/asteroid-belt.py [--day] OUT.jpg [WIDTH HEIGHT]
Needs Pillow.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

DAY = "--day" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--day"]
W, H = (int(ARGS[1]), int(ARGS[2])) if len(ARGS) > 2 else (3024, 1964)
OUT = ARGS[0]
S = W / 3024  # scale for sizes drawn in 3024-wide pixels

# The night palette: the space behind (centre, edge), the star (core, glow, how
# wide), the dust band, rock (shadow, lit) far to near, the haze laid over
# far rocks, stars in the background, grain.
NIGHT = dict(
    space=("#0d0f14", "#040507"),
    star=((255, 246, 226), (255, 214, 160), 1.0),
    dust=(150, 128, 104),
    dust_alpha=34,
    rock=[("#14130f", "#545046"), ("#110f0d", "#78705e"), ("#0c0b09", "#a09078"), ("#090807", "#bcaa8a")],
    haze=(26, 24, 22),
    grain=4,
)
P = NIGHT
rng = random.Random(3720)
STAR = (0.015, 0.44)  # off the left edge, a third of the way down
LIGHT = (-0.94, -0.33)  # roughly where the light comes from, for the gravel


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def layer(col=(0, 0, 0)):
    lay = Image.new("RGBA", (W, H), tuple(col) + (0,))
    return lay, ImageDraw.Draw(lay)


def space():
    """The dark behind: brighter toward the star, a radial falloff drawn in rings."""
    centre, edge = hexrgb(P["space"][0]), hexrgb(P["space"][1])
    img = Image.new("RGBA", (W, H), edge + (255,))
    d = ImageDraw.Draw(img)
    sx, sy = STAR[0] * W, STAR[1] * H
    R = math.hypot(W, H) * 1.05
    for k in range(120, 0, -1):
        r = R * k / 120
        d.ellipse([sx - r, sy - r, sx + r, sy + r], fill=lerp(centre, edge, (k / 120) ** 0.8) + (255,))
    return img.filter(ImageFilter.GaussianBlur(20 * S))


def starfield(img):
    lay, d = layer((255, 255, 255))
    for _ in range(1400):
        x, y = rng.random() * W, rng.random() * H
        r = rng.choice([0.6, 0.8, 1.0, 1.0, 1.4, 2.0]) * S
        a = int(rng.uniform(40, 200) * (r / (2 * S)) ** 0.5)
        tint = rng.choice([(255, 255, 255), (220, 230, 255), (255, 236, 210)])
        d.ellipse([x - r, y - r, x + r, y + r], fill=tint + (a,))
    img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.4 * S)))


def star(img):
    core, glow, spread = P["star"]
    sx, sy = STAR[0] * W, STAR[1] * H
    for r, a, blur in ((900, 40, 300), (420, 90, 160), (180, 170, 60), (70, 255, 14)):
        lay, d = layer(glow if r > 100 else core)
        rr = r * S * spread ** 0.5
        d.ellipse([sx - rr, sy - rr, sx + rr, sy + rr], fill=(glow if r > 100 else core) + (a,))
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(blur * S * spread ** 0.5)))


def dust(img):
    """A broad band of dust and gravel crossing the field on a slant, thicker at its middle."""
    c = P["dust"]
    lay, d = layer(c)
    for _ in range(320):
        t = rng.random()
        x = t * W * 1.2 - W * 0.1
        y = H * (0.30 + 0.38 * t) + rng.gauss(0, 0.11) * H
        r = rng.uniform(80, 320) * S
        d.ellipse([x - r * 1.8, y - r * 0.5, x + r * 1.8, y + r * 0.5], fill=c + (int(P["dust_alpha"] * rng.uniform(0.3, 1)),))
    img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(90 * S)))


def shape(r, seed, lumps=1.0):
    """A rock's form: harmonics that push a circle in and out, a squash and a tilt."""
    rr = random.Random(seed)
    harm = [(k, rr.uniform(0, 6.28), rr.uniform(0.02, 0.12) * lumps / (k ** 0.6)) for k in range(2, 9)]
    return dict(r=r, harm=harm, squash=rr.uniform(0.62, 0.9), tilt=rr.uniform(0, math.pi))


def radius(sh, a):
    return sh["r"] * (1 + sum(amp * math.sin(k * a + ph) for k, ph, amp in sh["harm"]))


# ---- Day: standing on one of the rocks, the belt crossing a pale dusty sky.
SUN = (-0.80, 0.46, -0.38)         # toward the star: left, up, a little behind the viewer
SLOPE = 0.50                       # how fast a shadow's edge falls as it runs right
F, EYE = 0.62 * W, 1.6             # focal length in pixels, eye height
HZ = 0.17 * H                      # eye level; the ground curves away well below it
BEND = 25.0                        # the radius of the ground's curve
AIR = (196, 188, 174)
SEEDED = random.Random(3720)
GRID = [SEEDED.random() for _ in range(65536)]


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def noise(x, y):
    """Smooth value noise in -0.5 to 0.5."""
    i, j = math.floor(x), math.floor(y)
    u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = (j & 255) * 256, (j + 1 & 255) * 256
    i, k = i & 255, i + 1 & 255
    p, q = GRID[a + i], GRID[b + i]
    p += (GRID[a + k] - p) * u
    return p + (q + (GRID[b + k] - q) * u - p) * v - 0.5


def noise3(x, y, z):
    k = math.floor(z)
    t = z - k
    t = t * t * (3 - 2 * t)
    a = noise(x + 37.3 * k, y + 91.7 * k)
    return a + (noise(x + 37.3 * (k + 1), y + 91.7 * (k + 1)) - a) * t


def crater(d, r):
    """The ground's height at d radii from a crater's middle: a bowl in a soft raised rim."""
    bowl = -0.27 * (1 - d * d) ** 1.4 if d < 1 else 0.0
    return r * (bowl + 0.075 * math.exp(-((d - 1) / 0.24) ** 2))


def tint(lit, z=0.0):
    """Dust's colour for an amount of light, 0 to 1, fading to the air with distance."""
    c = lerp((70, 66, 70), (226, 205, 173), lit)
    return lerp(c, AIR, z)


def ground():
    """The near ground as a height field, marched column by column from near to far."""
    cols, rows = max(150, int(W / 1.5)), max(260, int(W / 2))
    tall = H * 2
    near, far = F * EYE / (H - HZ) * 0.80, 15.0
    zs = [near * (far / near) ** (j / (rows - 1)) for j in range(rows)]
    half = W / 2 / F
    us = [((i + 0.5) / cols * 2 - 1) * half for i in range(cols)]
    du, dl = us[1] - us[0], math.log(far / near) / (rows - 1)
    field = []
    for z in zs:
        waves = [(w, a * smooth(3, 6, w / (z * max(du, dl)))) for w, a in ((5.0, 0.42), (2.1, 0.15), (0.9, 0.055), (0.36, 0.030), (0.14, 0.013), (0.055, 0.0062), (0.022, 0.0026)) if w > 3 * z * max(du, dl)]
        line = []
        for u in us:
            x = u * z
            h = -(x * x + z * z) / (2 * BEND)
            for w, a in waves:
                h += a * noise(x / w + 50 * w, z / w)
            line.append(h)
        field.append(line)
    r = random.Random(41)
    pits = [(-1.05, 4.3, 0.80), (1.75, 5.4, 1.05), (0.42, 3.05, 0.36), (-1.55, 2.75, 0.34), (-0.35, 6.6, 0.62), (2.0, 3.1, 0.30), (-3.6, 6.4, 0.9)]
    for _ in range(640):
        z = 0.55 * (10 / 0.55) ** r.random()
        pits.append((r.uniform(-0.85, 0.85) * z, z, 0.030 * (1 - r.random() * 0.985) ** -0.62))
    stones = []
    for _ in range(1350):
        z = 0.5 * (10 / 0.5) ** r.random()
        stones.append((r.uniform(-0.85, 0.85) * z, z, 0.011 * (1 - r.random() * 0.992) ** -0.60))
    stones += [(-1.75, 3.7, 0.26), (-1.38, 3.45, 0.10), (1.05, 4.15, 0.17), (0.1, 5.2, 0.16)]
    stones.sort(key=lambda q: -q[1])
    humps = {}                     # the stones' heights, kept apart: they throw the shadows, drifter() draws them
    for kind, things in ((0, pits), (1, stones)):
        for n, (cx, cz, cr) in enumerate(things):
            reach = cr * (0.66 if kind else 2.1)
            j0 = max(0, int(math.log(max(near, cz - reach) / near) / dl))
            j1 = min(rows - 1, int(math.log(max(near, cz + reach) / near) / dl) + 1)
            for j in range(j0, j1 + 1):
                z = zs[j]
                i0, i1 = int(((cx - reach) / z + half) / du), int(((cx + reach) / z + half) / du) + 1
                line = field[j]
                for i in range(max(0, i0), min(cols - 1, i1) + 1):
                    dx, dz = (us[i] * z - cx) / cr, (z - cz) / cr
                    d = math.hypot(dx, dz)
                    if kind:
                        if d < 0.66:
                            humps[j, i] = max(humps.get((j, i), 0.0), cr * 1.25 * math.sqrt(1 - d * d / 0.44))
                    elif d < 2.1:
                        line[i] += crater(d * (1 + 0.22 * noise(dx * 1.1 + n * 5.3, dz * 1.1 + n * 2.9)), cr)
    img = Image.new("RGBA", (cols, tall), (0, 0, 0, 0))
    px = img.load()
    floor = [tall] * cols
    last = [None] * cols           # the colour of the row before, where it was in view
    spots, seen = {}, set()
    for n, (x, z, cr) in enumerate(stones):
        spots[int(math.log(z / near) / dl), int((x / z + half) / du)] = n, F * cr / z
    for j in range(rows - 1):
        z, line, nxt, step = zs[j], field[j], field[j + 1], zs[j + 1] - zs[j]
        dx = z * du
        sh = -99.0
        fade = 0.42 * smooth(3.0, 10.5, z)
        for i in range(cols):
            h = line[i]
            sh = max(sh - dx * SLOPE, h)
            shade = smooth(0.030, 0.004, sh - h) if sh - h < 0.030 else 0.0
            hump = humps.get((j, i))
            if hump:
                sh = max(sh, h + hump)
            hx = (line[min(cols - 1, i + 1)] - line[max(0, i - 1)]) / ((2 if 0 < i < cols - 1 else 1) * dx)
            hz = (nxt[i] - h) / step - us[i] * hx
            lam = (SUN[1] - hx * SUN[0] - hz * SUN[2]) / math.sqrt(1 + hx * hx + hz * hz)
            y = int((HZ + F * (EYE - h) / z) * 2)
            if (j, i) in spots and y < floor[i] + spots[j, i][1] * 0.8:
                seen.add(spots[j, i][0])
            if y >= floor[i]:
                last[i] = None
            else:
                lit = max(0.0, lam) * shade
                amb = 0.13 + 0.10 * max(0.0, 1 - 0.8 * abs(hz)) + 0.05 * max(0.0, hx)
                tone = amb + 0.98 * lit + 0.10 * noise(us[i] * z * 0.8, z * 0.8 + 90) * (lit + 0.2)
                col, old, n = tint(tone, fade), last[i], floor[i] - y
                for yy in range(max(0, y), floor[i]):
                    px[i, yy] = (lerp(col, old, (yy - y) / n) if old else col) + (255,)
                floor[i], last[i] = max(0, y), col
    img = img.resize((W, H), Image.LANCZOS)
    for n, (x, z, cr) in enumerate(stones):
        i, j = int((x / z + half) / du), int(math.log(z / near) / dl)
        size = F * cr / z
        if n in seen and size > 0.8:
            y = HZ + F * (EYE - field[j][i]) / (z - 0.74 * cr)      # where its front meets the dust
            drifter(img, W / 2 + F * x / z, y - 0.46 * size, size, 3000 + n, 0.42 * smooth(3.0, 10.5, z), 0.34)
    return img


def drifter(img, cx, cy, r, seed, fade, sunk=None):
    """A rock adrift: a lumpy ball with real craters, its relief shaded and casting shadows.
    One that is sunk stands in the dust, cut off that far (in radii) below its middle."""
    n = int(r * 1.45) + 2
    if not (-n < cx < W + n and -n < cy < H + n):
        return
    rr = random.Random(seed)
    sh = shape(1.0, seed, 0.9)
    co, si = math.cos(sh["tilt"]), math.sin(sh["tilt"])
    pits = []
    for _ in range(int(min(46, 6 + r / (5 * S))) if sunk is None else 2):
        a, up = rr.uniform(0, 2 * math.pi), rr.uniform(0.05, 1)
        q = math.sqrt(1 - up * up)
        pits.append((math.cos(a) * q, math.sin(a) * q, up, 0.06 * (1 - rr.random() * 0.97) ** -0.52))
    size = 2 * n + 1
    off = seed * 13.7
    Z, A = [], []
    for j in range(size):
        zl, al = [], []
        for i in range(size):
            x, y = (i - n) / r, (j - n) / r
            u, v = x * co + y * si, (-x * si + y * co) / sh["squash"]
            rho = math.hypot(u, v)
            R = radius(sh, math.atan2(v, u)) + 0.045 * noise(u * 3 + off, v * 3)
            q = rho / R
            if q >= 1 or sunk is not None and y > sunk + 0.30 * math.sqrt(max(0.0, 1 - x * x)) - 0.16 + 0.12 * noise(x * 5 + off, 3.3):
                zl.append(None)
                al.append(0)
                continue
            nz = math.sqrt(1 - q * q)
            nx, ny = u / R, v / R
            h = 0.26 * noise3(nx * 1.6 + off, ny * 1.6, nz * 1.6) + 0.09 * noise3(nx * 4.5 + off, ny * 4.5, nz * 4.5) + 0.035 * noise3(nx * 12 + off, ny * 12, nz * 12)
            if r > 60 * S:
                h += 0.014 * noise3(nx * 34 + off, ny * 34, nz * 34)
            for px_, py_, pz_, pr in pits:
                dot = nx * px_ + ny * py_ + nz * pz_
                if dot > 0.6:
                    d = math.sqrt(max(0.0, 2 - 2 * dot)) / pr
                    if d < 1.9:
                        h += crater(d, pr) * 1.15
            zl.append((nz * 0.86 + h) * r)
            al.append(int(255 * min(1.0, (R - rho) * r / 1.4)))
        Z.append(zl)
        A.append(al)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = out.load()
    lx, ly, lz = -0.80, -0.46, 0.38         # the same star, in picture terms: y runs down, z to the viewer
    for j in range(size):
        sh_ = -1e9
        for i in range(size):
            z = Z[j][i]
            if z is None:
                continue
            sh_ = max(sh_ - 0.42, z)
            a, b = Z[j][i - 1] if i else None, Z[j][i + 1] if i < size - 1 else None
            c, e = Z[j - 1][i] if j else None, Z[j + 1][i] if j < size - 1 else None
            gx = (b - a) / 2 if a is not None and b is not None else (b - z if b is not None else z - a if a is not None else 0)
            gy = (e - c) / 2 if c is not None and e is not None else (e - z if e is not None else z - c if c is not None else 0)
            lam = (-gx * lx - gy * ly + lz) / math.sqrt(1 + gx * gx + gy * gy)
            lit = max(0.0, lam) * smooth(0.045 * r, 0.004 * r, sh_ - z)
            bounce = 0.10 * max(0.0, gy) / math.sqrt(1 + gx * gx + gy * gy)      # light off the ground below
            px[i, j] = tint(0.15 + bounce + 0.92 * lit, fade) + (A[j][i],)
    x0, y0 = int(cx) - n, int(cy) - n
    img.alpha_composite(out, (max(0, x0), max(0, y0)), (max(0, -x0), max(0, -y0)))


def belt(t):
    """The belt's middle line: far off at the right, t 0, to overhead at the left, t 1."""
    return W * (1.08 - 1.20 * t), H * (0.47 - 0.60 * t + 0.16 * t * t)


def day():
    img = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(img)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=lerp((112, 115, 124), (204, 195, 180), (y / (0.56 * H)) ** 0.85) + (255,))
    small = (378, max(2, round(378 * H / W)))
    glow, band = Image.new("L", small), Image.new("L", small)
    for j in range(small[1]):
        for i in range(small[0]):
            x, y = (i + 0.5) / 378 * W, (j + 0.5) / 378 * W
            q = math.hypot(x + 0.06 * W, y - 0.02 * H) / W
            glow.putpixel((i, j), int(255 * 0.80 * math.exp(-(q / 0.22) ** 1.3)))
            t = (1.08 - x / W) / 1.20
            wide = H * (0.035 + 0.10 * t)
            off = (y - belt(t)[1]) / wide
            band.putpixel((i, j), int(255 * 0.50 * math.exp(-off * off) * (0.75 + 0.9 * noise(x / W * 9 + 3, off * 1.4))))
    img = Image.composite(Image.new("RGBA", (W, H), (222, 212, 194, 255)), img, band.resize((W, H), Image.BICUBIC))
    img = Image.composite(Image.new("RGBA", (W, H), (255, 246, 226, 255)), img, glow.resize((W, H), Image.BICUBIC))
    r = random.Random(77)
    rocks = []
    for _ in range(9500):
        t = r.random() ** 0.85
        x, y = belt(t)
        s = (0.7 + 5.5 * t * t) * (1 - r.random() * 0.97) ** -0.42
        rocks.append((x + r.gauss(0, 0.02) * W, y + r.gauss(0, 0.012 + 0.060 * t) * H, s * S, t))
    for _ in range(150):           # bigger ones, in and around the band
        t = r.random() ** 0.8
        x, y = belt(t)
        s = (5 + 11 * t) * (1 - r.random() * 0.95) ** -0.45
        rocks.append((x + r.gauss(0, 0.03) * W, y + r.gauss(0, 0.035 + 0.085 * t) * H, s * S, t))
    rocks.sort(key=lambda q: q[2])
    fine = Image.new("RGBA", (W * 2, H * 2), (0, 0, 0, 0))      # the small ones, drawn double size
    d = ImageDraw.Draw(fine)
    for n, (x, y, s, t) in enumerate(rocks):
        fade = max(0.18, 0.82 - 0.50 * t - s / S * 0.012)
        if s > 7 * S and s > 3:
            continue
        a0, k = r.uniform(0, 6.28), 7
        pts = [(math.cos(a0 + q * 6.283 / k) * s * r.uniform(0.7, 1.15), math.sin(a0 + q * 6.283 / k) * s * r.uniform(0.6, 1.0)) for q in range(k)]
        d.polygon([(2 * (x + a), 2 * (y + b)) for a, b in pts], fill=tint(0.34, fade) + (255,))
        d.polygon([(2 * (x + a * 0.78 - s * 0.20), 2 * (y + b * 0.78 - s * 0.15)) for a, b in pts], fill=tint(0.85, fade) + (255,))
    img.alpha_composite(fine.resize((W, H), Image.LANCZOS))
    for n, (x, y, s, t) in enumerate(rocks):
        if s > 7 * S and s > 3:
            drifter(img, x, y, s, 500 + n, max(0.18, 0.82 - 0.50 * t - s / S * 0.012))
    for x, y, s, seed, fade in ((0.885, 0.300, 34, 31, 0.56), (0.655, 0.345, 40, 33, 0.52), (0.800, 0.095, 52, 36, 0.48), (0.715, 0.205, 46, 21, 0.46),
                                (0.350, 0.375, 50, 38, 0.44), (0.515, 0.175, 44, 40, 0.44), (0.455, 0.265, 62, 8, 0.40), (0.430, 0.050, 74, 42, 0.34),
                                (0.130, 0.175, 88, 45, 0.30), (0.600, 0.085, 96, 5, 0.28), (0.075, 0.335, 108, 12, 0.22), (0.275, 0.130, 205, 3, 0.10)):
        drifter(img, x * W, y * H, s * S, seed, fade)
    img.alpha_composite(ground())
    grain = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    return Image.blend(img.convert("RGB"), Image.merge("RGB", [grain] * 3), 0.035)


if DAY:
    day().save(OUT, quality=90)
    print(OUT)
    sys.exit()


# ---- Night: the belt seen from inside it, against a star half hidden by the rocks.
def night():
    K = max(2, math.ceil(6048 / W))        # drawn at double size and scaled down; a smaller picture just as large,
    DW, DH = K * W, K * H                  # since a rock's craters and boulders are counted in pixels
    Z = DW / 6048                          # one pixel of the full-size drawing
    SX, SY = 0.872 * DW, 0.165 * DH        # the star, high on the right
    VX, VY = 0.80 * DW, 0.245 * DH         # where the belt runs away to, just short of it
    BAND = (-0.989, 0.148)                 # the belt's direction on the picture from there
    FOC = 0.55 * DW
    rnd = random.Random(808)

    def ramp(stops, t):
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if t <= b:
                return lerp(ca, cb, (t - a) / (b - a))
        return stops[-1][1]

    def noise_img(w, h, cell, seed):
        """Smooth value noise as an L image: random cells scaled up."""
        cell = max(1.0, cell)
        cw, ch = int(w / cell) + 4, int(h / cell) + 4
        small = Image.frombytes("L", (cw, ch), random.Random(seed).randbytes(cw * ch))
        big = small.resize((max(1, int(cw * cell)), max(1, int(ch * cell))), Image.BICUBIC)
        o = int(cell * 1.5)
        return big.crop((o, o, o + w, o + h))

    def fbm_img(w, h, cell, octaves, seed):
        acc, wsum, k = None, 0.0, 1.0
        for o in range(octaves):
            c = cell / 2 ** o
            if c < 1.2:
                break
            n = noise_img(w, h, c, seed + 101 * o)
            if acc is None:
                acc, wsum = n, k
            else:
                acc = Image.blend(acc, n, k / (wsum + k))
                wsum += k
            k *= 0.6
        return ImageOps.autocontrast(acc, cutoff=1)

    def star_glow(x, y):
        """How strongly the star lights the dust at a point, 0 to 1."""
        d = math.hypot((x - SX) / DW, (y - SY) / DW)
        return math.exp(-d / 0.085) * 0.75 + math.exp(-d / 0.30) * 0.25

    # crater stamps: a bowl and its raised rim, as masks
    n = 128
    BOWL, RIM = Image.new("L", (n, n)), Image.new("L", (n, n))
    bp, rp = BOWL.load(), RIM.load()
    for j in range(n):
        for i in range(n):
            d = math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2 / 1.35)
            bp[i, j] = int(255 * max(0.0, 1 - d * d) ** 1.3)
            rp[i, j] = int(255 * math.exp(-((d - 1.0) / 0.17) ** 2))

    def rock(img, cx, cy, R, seed, lz=0.15, haze=0.0, lumps=1.0, glowk=0.0, dark=1.0, FILL=0.12):
        """One rock, R pixels across its middle: a lumpy outline, relief lit from the star,
        cratered and grained, with its sunward edge rim-lit."""
        rr = random.Random(seed)
        harm = [(k, rr.uniform(0, 6.283), rr.uniform(0.03, 0.12) * lumps / k ** 0.8) for k in range(2, 10)]
        squash, tilt = rr.uniform(0.68, 0.95), rr.uniform(0, math.pi)
        o1, o2 = rr.uniform(0, 200), rr.uniform(0, 200)

        def edge(a):
            e = 1 + sum(amp * math.sin(k * a + ph) for k, ph, amp in harm)
            return e + 0.05 * noise(o1 + 2.3 * math.cos(a), o2 + 2.3 * math.sin(a)) + 0.03 * noise(o1 + 8 * math.cos(a), o2 + 8 * math.sin(a)) + 0.012 * noise(o2 + 24 * math.cos(a), o1 + 24 * math.sin(a))

        ct, st = math.cos(tilt), math.sin(tilt)

        def to_screen(u, v):
            v *= squash
            return (u * ct - v * st) * R, (u * st + v * ct) * R

        def to_rock(px, py):
            return (px * ct + py * st) / R, (-px * st + py * ct) / R / squash

        N = max(40, min(900, int(R * 1.2)))
        poly = []
        for i in range(N):
            a = 2 * math.pi * i / N
            e = edge(a)
            poly.append(to_screen(e * math.cos(a), e * math.sin(a)))
        pad = int(R * 0.10) + 6
        bx0, by0 = int(cx + min(p[0] for p in poly)) - pad, int(cy + min(p[1] for p in poly)) - pad
        bx1, by1 = int(cx + max(p[0] for p in poly)) + pad, int(cy + max(p[1] for p in poly)) + pad
        X0, Y0, X1, Y1 = max(0, bx0), max(0, by0), min(DW, bx1), min(DH, by1)
        if X1 - X0 < 3 or Y1 - Y0 < 3:
            return
        pw, ph = X1 - X0, Y1 - Y0
        ss = 4 if R < 90 else 1                 # small outlines drawn finer, so they stay round
        mask = Image.new("L", (pw * ss, ph * ss), 0)
        ImageDraw.Draw(mask).polygon([((cx + x - X0) * ss, (cy + y - Y0) * ss) for x, y in poly], fill=255)
        if ss > 1:
            mask = mask.resize((pw, ph), Image.LANCZOS)

        lx, ly = SX - cx, SY - cy
        m = math.hypot(lx, ly) or 1
        c = math.sqrt(1 - lz * lz)
        L = (lx / m * c, ly / m * c, lz)
        FL = (-0.55, 0.55, 0.63)                # a faint fill from the lit dust below and behind
        # the broad form, worked out on a coarse grid
        q = max(1.0, R / 70)
        gw, gh = max(2, int(pw / q) + 2), max(2, int(ph / q) + 2)
        hg = [[0.0] * gw for _ in range(gh)]
        for j in range(gh):
            for i in range(gw):
                u, v = to_rock(X0 + i * q - cx, Y0 + j * q - cy)
                r = math.hypot(u, v)
                s = r / edge(math.atan2(v, u))
                if s < 1:
                    base = math.sqrt(1 - s * s)
                    ridge = 0.5 - abs(noise(u * 2.6 + o2, v * 2.6 + o1)) * 2      # sharp creases between the lumps
                    hg[j][i] = base + (0.24 * noise(u * 1.3 + o1, v * 1.3 + o2) + 0.10 * ridge + 0.12 * noise(u * 3.4 + o2, v * 3.4 + o1) + 0.05 * noise(u * 8 + o1, v * 8 + o2)) * base ** 0.5
        key, wb, rim, fill = (Image.new("L", (gw, gh)) for _ in range(4))
        kp, wp, rp2, fp = key.load(), wb.load(), rim.load(), fill.load()
        step = q / R
        for j in range(gh):
            for i in range(gw):
                h0 = hg[j][i]
                if h0 <= 0:
                    hx = hy = 0.0
                    nx, ny, nz = 0.0, 0.0, 0.0
                    # outside: borrow the neighbour's normal so the edge doesn't go dark
                    continue
                hx = (hg[j][min(gw - 1, i + 1)] - hg[j][max(0, i - 1)]) / (2 * step)
                hy = (hg[min(gh - 1, j + 1)][i] - hg[max(0, j - 1)][i]) / (2 * step)
                ln = math.sqrt(hx * hx + hy * hy + 1)
                nx, ny, nz = -hx / ln, -hy / ln, 1 / ln
                ndl = nx * L[0] + ny * L[1] + nz * L[2]
                k = max(0.0, ndl)
                kp[i, j] = int(255 * min(1.0, 0.86 * k ** 1.15))
                term = smooth(-0.04, 0.10, ndl) * (1 - 0.6 * smooth(0.25, 0.8, ndl))
                wp[i, j] = int(255 * min(1.0, 0.95 * term + 0.65 * k + 0.10))
                rp2[i, j] = int(255 * k * smooth(0.60, 0.10, nz))
                fp[i, j] = int(255 * FILL * max(0.0, nx * FL[0] + ny * FL[1] + nz * FL[2]))
        # grow the grid's values out past the edge, so scaling up doesn't darken the rim
        for im_ in (key, wb, rim, fill):
            pass
        sz = (int(gw * q), int(gh * q))
        up = lambda im_: im_.resize(sz, Image.BICUBIC).crop((0, 0, pw, ph))
        grow = lambda im_: ImageChops.lighter(im_, im_.filter(ImageFilter.MaxFilter(3)))
        key, wb, rim, fill = (up(grow(im_)) for im_ in (key, wb, rim, fill))

        # the fine relief: grit, lumps and craters as a height map
        hd = fbm_img(pw, ph, max(3.0, R * 0.22), 4, seed + 3)
        mid = fbm_img(pw, ph, max(2.5, R * 0.045), 3, seed + 4)
        grit = fbm_img(pw, ph, max(2.0, min(6.0, R * 0.015)), 2, seed + 5)
        if R > 300:                              # the scales between, so close up it isn't smooth
            hd = Image.blend(hd, fbm_img(pw, ph, 24.0, 3, seed + 11), 0.30)
        ridged = ImageOps.invert(ImageChops.difference(fbm_img(pw, ph, max(3.0, R * 0.07), 3, seed + 8), Image.new("L", (pw, ph), 128)).point(lambda v_: min(255, v_ * 2)))
        hd = Image.blend(Image.blend(Image.blend(hd, mid, 0.40), ridged, 0.30), grit, 0.22 if R > 120 else 0.12)
        hd = Image.blend(Image.new("L", (pw, ph), 128), hd, 0.85)
        for k in range(int(min(500, R / 4))):  # boulders sitting on the surface
            u, v = rr.uniform(-1, 1), rr.uniform(-1, 1)
            s = math.hypot(u, v) / edge(math.atan2(v, u))
            if s > 0.95:
                continue
            br = R * 0.012 * (0.4 + rr.random() ** 2 * 2.2)
            if br < 1.5:
                continue
            px, py = to_screen(u, v)
            sz_ = max(2, int(br * 2.7))
            hd.paste(235, (int(cx + px - X0 - sz_ / 2), int(cy + py - Y0 - sz_ / 2)), BOWL.resize((sz_, max(2, int(sz_ * math.sqrt(max(0.1, 1 - s * s))))), Image.BILINEAR))
        ncr = int(min(900, 14 + R / 3))
        for k in range(ncr):
            while True:
                u, v = rr.uniform(-1, 1), rr.uniform(-1, 1)
                s = math.hypot(u, v) / edge(math.atan2(v, u))
                if s < 0.94:
                    break
            nzl = math.sqrt(max(0.06, 1 - s * s))
            cr = R * (0.006 + 0.22 * rr.random() ** 4.0)
            if cr < 1.5:
                continue
            px, py = to_screen(u, v)
            ang = math.degrees(math.atan2(py, px)) if (px or py) else 0.0
            wpx, hpx = max(2, int(2 * cr * 1.35)), max(2, int(2 * cr * 1.35 * nzl))
            b = BOWL.resize((wpx, hpx), Image.BILINEAR).rotate(90 - ang, expand=True, resample=Image.BICUBIC)
            r_ = RIM.resize((wpx, hpx), Image.BILINEAR).rotate(90 - ang, expand=True, resample=Image.BICUBIC)
            ox, oy = int(cx + px - X0 - b.size[0] / 2), int(cy + py - Y0 - b.size[1] / 2)
            fresh = rr.uniform(0.45, 1.0) * min(1.0, 0.35 + cr / 40)
            hd.paste(int(128 - 110 * fresh), (ox, oy), b.point(lambda v_, f=fresh: int(v_ * (0.55 + 0.45 * f))))
            if cr > 24:
                hd.paste(int(128 + 105 * fresh), (ox, oy), r_.point(lambda v_, f=fresh: int(v_ * 0.75 * f)))
        hb = hd.filter(ImageFilter.GaussianBlur(0.6))
        kq = max(1.5, min(3.0, R / 260))
        fine = ImageChops.subtract(hb, ImageChops.offset(hb, int(round(-L[0] / c * kq)), int(round(-L[1] / c * kq))), 0.22 if R > 300 else 0.4, 128)
        kb = max(3.0, R / 120)
        broad_h = hd.filter(ImageFilter.GaussianBlur(kb))
        broad = ImageChops.subtract(broad_h, ImageChops.offset(broad_h, int(round(-L[0] / c * kb * 1.5)), int(round(-L[1] / c * kb * 1.5))), 0.22, 128)
        bump = Image.blend(fine, broad, 0.5)
        if R > 300:
            mh = hd.filter(ImageFilter.GaussianBlur(2.5))
            midb = ImageChops.subtract(mh, ImageChops.offset(mh, int(round(-L[0] / c * 6)), int(round(-L[1] / c * 6))), 0.25, 128)
            bump = Image.blend(bump, midb, 0.38)
        gain = 4 if R > 300 else 3
        pos = bump.point(lambda v_: min(255, max(0, v_ - 128) * gain))
        neg = bump.point(lambda v_: min(255, max(0, 128 - v_) * gain))
        alb = Image.blend(fbm_img(pw, ph, max(4.0, R * 0.6), 4, seed + 9), fbm_img(pw, ph, max(3.0, R * 0.08), 3, seed + 10), 0.35).point(lambda v_: 105 + v_ * 150 // 255)
        I = ImageChops.multiply(key, alb)
        I = ImageChops.add(I, ImageChops.multiply(pos, wb).point(lambda v_: v_ * 2 // 3))
        I = ImageChops.subtract(I, ImageChops.multiply(neg, wb))
        # the shadowed side, in the cool fill from the dust, its relief lit the other way
        fine_f = ImageChops.subtract(hb, ImageChops.offset(hb, int(round(-FL[0] * kq)), int(round(-FL[1] * kq))), 0.4, 128)
        J = ImageChops.multiply(fill, alb)
        J = ImageChops.add(J, ImageChops.multiply(fine_f.point(lambda v_: min(255, max(0, v_ - 128) * 2)), fill))
        J = ImageChops.subtract(J, ImageChops.multiply(fine_f.point(lambda v_: min(255, max(0, 128 - v_) * 2)), fill))
        stops = [(0.0, (5, 4, 4)), (0.10, (22, 18, 16)), (0.35, (74, 63, 54)), (0.65, (152, 130, 106)), (0.88, (218, 196, 166)), (1.0, (255, 240, 214))]
        luts = [[ramp(stops, v_ / 255)[ch] for v_ in range(256)] for ch in range(3)]
        rgb = Image.merge("RGB", [I.point(luts[ch]) for ch in range(3)])
        rgb = ImageChops.add(rgb, Image.merge("RGB", [J.point(lambda v_, k=k: v_ * k // 255) for k in (150, 160, 182)]))
        rimc = rim.point(lambda v_: min(255, v_ * 3 // 2))
        rgb = ImageChops.screen(rgb, Image.merge("RGB", [rimc.point(lambda v_, k=k: v_ * k // 255) for k in (255, 222, 180)]))
        if dark < 1:
            rgb = rgb.point(lambda v_: int(v_ * dark))
        if haze > 0:
            g = star_glow(cx, cy)
            hc = lerp((14, 12, 11), (176, 138, 104), min(1.0, 0.25 + 1.1 * g))
            rgb = Image.blend(rgb, Image.new("RGB", (pw, ph), hc), haze)
        img.paste(rgb, (X0, Y0), mask)
        if glowk > 0:                           # the rim's light caught in the dust round it
            g = ImageChops.multiply(rim, mask).filter(ImageFilter.GaussianBlur(R * 0.012))
            img.paste(ImageChops.screen(img.crop((X0, Y0, X1, Y1)), Image.merge("RGB", [g.point(lambda v_, k=k: int(v_ * glowk * k / 255)) for k in (255, 190, 130)])), (X0, Y0))

    # ---- the dark, the dust and the star
    gw, gh = DW // 8, DH // 8
    bg, veil = Image.new("RGB", (gw, gh)), Image.new("RGB", (gw, gh))
    bpx, vpx = bg.load(), veil.load()
    px_, py_ = -BAND[1], BAND[0]
    for j in range(gh):
        for i in range(gw):
            x, y = (i + 0.5) * 8, (j + 0.5) * 8
            g = star_glow(x, y)
            cross = ((x - VX) * px_ + (y - VY) * py_) / DH
            along = ((x - VX) * BAND[0] + (y - VY) * BAND[1]) / DW
            width = 0.05 + 0.11 * max(0.0, along)
            band = math.exp(-(cross / width) ** 2)
            wisp = 0.5 + noise(x / DW * 7 + 3, y / DW * 22) + 0.5 * noise(x / DW * 19, y / DW * 50 + 7)
            dust_ = band * (0.30 + 0.70 * max(0.0, wisp)) * (0.16 + 2.2 * g)
            base = lerp((3, 3, 5), (22, 16, 13), 1.6 * g)
            c = lerp(base, (200, 150, 104), min(1.0, dust_ * 0.55))
            c = lerp(c, (255, 228, 190), min(1.0, g ** 2.2 * 0.85))
            bpx[i, j] = c
            vpx[i, j] = lerp((0, 0, 0), (210, 158, 110), min(1.0, dust_ * 0.38 + 0.5 * g ** 1.6))
    img = bg.resize((DW, DH), Image.BICUBIC).filter(ImageFilter.GaussianBlur(6 * Z))
    # shafts of starlight through the dust, fanning out from the star
    rays = Image.new("L", (gw, gh), 0)
    for _ in range(70):
        a = rnd.uniform(0, 2 * math.pi)
        w_ = rnd.uniform(0.004, 0.03)
        lay = Image.new("L", (gw, gh), 0)
        long_ = 1.6 * gw
        sx_, sy_ = SX / 8, SY / 8
        ImageDraw.Draw(lay).polygon([(sx_, sy_), (sx_ + long_ * math.cos(a - w_), sy_ + long_ * math.sin(a - w_)), (sx_ + long_ * math.cos(a + w_), sy_ + long_ * math.sin(a + w_))], fill=rnd.randint(30, 140))
        rays = ImageChops.lighter(rays, lay)
    rays = rays.filter(ImageFilter.GaussianBlur(1.5))
    veil = ImageChops.multiply(veil, Image.merge("RGB", [rays.point(lambda v_: 90 + v_)] * 3))
    veil = veil.resize((DW, DH), Image.BICUBIC).filter(ImageFilter.GaussianBlur(6 * Z))
    img = ImageChops.screen(img, veil.point(lambda v_: v_ * 2 // 3))
    st = Image.new("RGB", (DW, DH))
    sd = ImageDraw.Draw(st)
    for _ in range(1300):                      # faint stars, drowned near the star and in the dust
        x, y = rnd.random() * DW, rnd.random() * DH
        r = rnd.choice((1.2, 1.6, 2.0, 2.0, 2.8, 3.6)) * Z
        b = int(rnd.uniform(60, 210) * (1 - min(1.0, 2.2 * star_glow(x, y))))
        tint = rnd.choice(((255, 255, 255), (215, 225, 255), (255, 232, 205)))
        sd.ellipse([x - r, y - r, x + r, y + r], fill=tuple(t * b // 255 for t in tint))
    img = ImageChops.lighter(img, st.filter(ImageFilter.GaussianBlur(0.8 * Z)))

    def bloom(img, x, y, r, col, k):
        lay = Image.new("L", (DW, DH), 0)
        ImageDraw.Draw(lay).ellipse([x - r, y - r, x + r, y + r], fill=int(255 * k))
        lay = lay.filter(ImageFilter.GaussianBlur(r * 0.8))
        return ImageChops.screen(img, Image.merge("RGB", [lay.point(lambda v_, c=c: v_ * c // 255) for c in col]))

    img = bloom(img, SX, SY, 520 * Z, (255, 180, 120), 0.30)
    img = bloom(img, SX, SY, 260 * Z, (255, 196, 140), 0.55)
    img = bloom(img, SX, SY, 90 * Z, (255, 226, 186), 0.9)
    img = bloom(img, SX, SY, 26 * Z, (255, 250, 240), 1.0)

    # ---- the belt: rocks scattered through a slab, seen in perspective from inside it
    field = []
    for k in range(1100):
        z = math.exp(rnd.uniform(math.log(5), math.log(300)))
        a = rnd.uniform(-60, 60)
        b = rnd.gauss(0, 4.5)
        x = VX + (a * BAND[0] - b * BAND[1]) * FOC / z
        y = VY + (a * BAND[1] + b * BAND[0]) * FOC / z
        rw = 0.55 * math.exp(rnd.gauss(0, 0.65))
        R = rw * FOC / z
        if R < 1.2 * Z or not (-R < x < DW + R and -R < y < DH + R):
            continue
        if 0.20 * DW < x < 0.77 * DW and y < 0.80 * DH and R > 26 * Z:
            continue                           # the middle stays clear of near rocks, for the terminals
        if math.hypot(x - SX, y - SY) < R * 1.1 + 0.03 * DW and R > 16 * Z:
            continue                           # the star itself stays in sight
        if math.hypot(x - 0.10 * DW, y - 0.97 * DH) < 0.50 * DH:
            continue                           # hidden behind the big rock anyway
        field.append((z, x, y, R, 5000 + k))
    field.sort(reverse=True)
    veils = [60.0, 24.0, 10.0]
    for z, x, y, R, seed in field:
        while veils and z < veils[0]:          # dust hangs between the far rocks and the near
            img = ImageChops.screen(img, veil.point(lambda v_: v_ // 4))
            veils.pop(0)
        haze = min(0.92, 1 - math.exp(-z / 70))
        if R < 7 * Z:                          # too small for relief: a lit speck
            g = star_glow(x, y)
            col = lerp(lerp((40, 32, 27), (170, 136, 100), 0.4 + g), (150, 116, 88), haze * 0.7)
            d = ImageDraw.Draw(img)
            d.ellipse([x - R, y - R * 0.8, x + R, y + R * 0.8], fill=lerp((10, 8, 7), col, 0.35 + 0.5 * haze))
            lx, ly = SX - x, SY - y
            m = math.hypot(lx, ly) or 1
            d.ellipse([x - R * 0.55 + lx / m * R * 0.3, y - R * 0.45 + ly / m * R * 0.3, x + R * 0.55 + lx / m * R * 0.3, y + R * 0.45 + ly / m * R * 0.3], fill=col)
            continue
        back = math.exp(-math.hypot(x - SX, y - SY) / (0.20 * DW))
        rock(img, x, y, R, seed, lz=0.12 - 0.85 * back, haze=haze, lumps=1.1)
    # the near rocks: one on the right, and the huge one filling the lower left
    rock(img, 0.975 * DW, 0.83 * DH, 0.21 * DH, 77, lz=-0.35, haze=0.06, lumps=1.2, FILL=0.30)
    rock(img, 0.10 * DW, 0.97 * DH, 0.56 * DH, 41, lz=-0.72, haze=0.0, lumps=1.35, glowk=0.35, FILL=0.42)
    # the star's glare over everything near it
    img = bloom(img, SX, SY, 420 * Z, (255, 200, 150), 0.18)
    vig = Image.radial_gradient("L").resize((DW, DH), Image.BICUBIC).point(lambda v_: int(255 * min(1.0, max(0.0, (v_ - 150) / 105)) ** 1.5 * 0.55))
    img = Image.composite(Image.new("RGB", (DW, DH)), img, vig)
    img = img.resize((W, H), Image.LANCZOS)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.7))
    return ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v_: v_ // 32), 1, -4)


night().save(OUT, quality=90)
print(OUT)
