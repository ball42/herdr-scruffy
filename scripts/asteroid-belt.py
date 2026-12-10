"""Render an original asteroid-belt wallpaper. By night: big cratered rocks at
several depths, all lit from the left by a distant star, with drifts of dust
and gravel between them. With --day: standing on one of them, the ground cratered
and dusty, its horizon close and curved, the belt crossing a pale sky.

Usage: python3 scripts/asteroid-belt.py [--day] OUT.jpg [WIDTH HEIGHT]
Needs Pillow.
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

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
    stars=True,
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


def outline(cx, cy, r, seed, lumps=1.0):
    """An irregular rock outline, as polygon points."""
    sh = shape(r, seed, lumps)
    c, s_ = math.cos(sh["tilt"]), math.sin(sh["tilt"])
    pts = []
    for i in range(160):
        a = i / 160 * 2 * math.pi
        m = radius(sh, a)
        x, y = math.cos(a) * m, math.sin(a) * m * sh["squash"]
        pts.append((cx + x * c - y * s_, cy + x * s_ + y * c))
    return pts


def rock(img, cx, cy, r, depth, seed):
    """A cratered rock, shaded pixel by pixel as a lumpy sphere lit from the
    star: a crisp terminator, craters whose far walls catch the light, bumps,
    and a haze over far ones. `depth` 0 is the farthest rank."""
    shadow, lit = (hexrgb(c) for c in P["rock"][depth])
    sh = shape(r, seed)
    co, si = math.cos(sh["tilt"]), math.sin(sh["tilt"])
    sq = sh["squash"]
    # light: toward the star, from a little in front
    lx, ly = STAR[0] * W - cx, STAR[1] * H - cy
    n = math.hypot(lx, ly) or 1
    L = (lx / n * 0.97, ly / n * 0.97, 0.22)
    rmax = r * 1.4
    x0, y0 = int(cx - rmax), int(cy - rmax)
    bw = bh = int(2 * rmax) + 1
    if x0 >= W or y0 >= H or x0 + bw <= 0 or y0 + bh <= 0:
        return
    rr = random.Random(seed + 5)
    # craters in the rock's own frame: (x, y, radius) as fractions of r
    craters = []
    for _ in range(int(3 + r / (18 * S)) if r > 14 * S else 0):
        a, dist = rr.uniform(0, 6.28), rr.random() ** 0.7 * 0.8
        c = (math.cos(a) * dist, math.sin(a) * dist, rr.uniform(0.04, 0.2) * (1 - dist * 0.4), rr.uniform(0, 6.28), rr.uniform(0.06, 0.16))
        # a few may nest, but none overlaps another's wall
        if all(math.hypot(c[0] - o[0], c[1] - o[1]) > (c[2] + o[2]) * 1.25 or math.hypot(c[0] - o[0], c[1] - o[1]) < o[2] - c[2] * 1.3
               for o in craters):
            craters.append(c)
    bumps = Image.effect_noise((12, 12), 60).resize((bw, bh), Image.BICUBIC)
    bump = bumps.load()
    fine = Image.effect_noise((max(2, bw // 6), max(2, bh // 6)), 50).resize((bw, bh), Image.BICUBIC)
    fn = fine.load()
    out = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    px = out.load()
    haze = P["haze"]
    fade = [0.55, 0.32, 0.12, 0.0][depth]
    for j in range(bh):
        dy = y0 + j - cy
        for i in range(bw):
            dx = x0 + i - cx
            # into the rock's frame: untilt, unsquash
            u = (dx * co + dy * si) / r
            v = (-dx * si + dy * co) / (r * sq)
            rho = math.hypot(u, v)
            a = math.atan2(v, u)
            R = radius(sh, a) / r
            if rho > R:
                continue
            q = rho / R
            nx, ny = u / R, v / R
            nz = math.sqrt(max(0.0, 1 - q * q))
            for (ccx, ccy, cr, cph, cwob) in craters:
                ex, ey = (u - ccx) / cr, (v - ccy) / cr
                d2 = ex * ex + ey * ey
                if d2 >= 1.7:
                    continue
                d2 /= (1 + cwob * math.sin(3 * math.atan2(ey, ex) + cph)) ** 2  # not quite round
                if d2 < 1.0:  # the bowl: its normal leans inward, softening toward the lip
                    k = 0.9 * (1 - max(0.0, d2 - 0.75) / 0.25 * 0.6)
                    nx -= ex * k
                    ny -= ey * k
                elif d2 < 1.5:  # the raised rim leans outward
                    k = (1.5 - d2) / 0.5
                    nx += ex * 0.2 * k
                    ny += ey * 0.2 * k
            # back to screen: retilt the normal
            sx = nx * co - ny * si
            sy = nx * si + ny * co
            nl = math.sqrt(sx * sx + sy * sy + nz * nz) or 1
            lam = (sx * L[0] + sy * L[1] + nz * L[2]) / nl
            b = (bump[i, j] - 128) / 128 * 0.22 + (fn[i, j] - 128) / 128 * 0.10
            t = max(0.0, lam + b * max(0.2, lam)) ** 0.9
            c = lerp(shadow, lit, t)
            if fade:
                c = lerp(c, haze, fade)
            edge = min(1.0, (R - rho) * r / (1.2 * S + 0.5))
            px[i, j] = c + (int(255 * edge),)
    img.alpha_composite(out, (max(0, x0), max(0, y0)), (max(0, -x0), max(0, -y0)))


def gravel(img, n, size, depth):
    """Small rocks between the big ones, scattered along the dust band."""
    for _ in range(n):
        t = rng.random()
        x = t * W * 1.2 - W * 0.1
        y = H * (0.30 + 0.38 * t) + rng.gauss(0, 0.16) * H
        rock(img, x, y, rng.uniform(*size) * S, depth, rng.randint(0, 10 ** 6))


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
            hx = (line[min(cols - 1, i + 1)] - line[max(0, i - 1)]) / (2 * dx)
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
    line = [belt(k / 120) for k in range(121)]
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

img = space()
if P["stars"]:
    starfield(img)
star(img)
dust(img)
gravel(img, 240, (2, 6), 0)
# Ranks of rocks, far to near: (x, y, radius) in fractions of W and H, radius in 3024-px
FIELD = [
    [(0.20, 0.18, 70), (0.52, 0.40, 54), (0.70, 0.16, 80), (0.88, 0.48, 60), (0.36, 0.62, 48), (0.62, 0.70, 66), (0.08, 0.52, 42)],
    [(0.32, 0.30, 130), (0.80, 0.30, 150), (0.56, 0.58, 110), (0.16, 0.80, 120), (0.94, 0.80, 100)],
    gravel,
    [(0.62, 0.22, 260), (0.40, 0.80, 230), (1.02, 0.62, 300)],
    [(0.30, -0.04, 400), (0.84, 1.06, 480)],
]
seed = 1
for k, rank in enumerate(FIELD):
    if rank is gravel:
        gravel(img, 120, (6, 18), 1)
        dust(img)
        continue
    depth = min(k, 3) if k < 2 else k - 1
    for x, y, r in rank:
        rock(img, x * W, y * H, r * S, depth, seed)
        seed += 1
    if k == 1:
        gravel(img, 160, (3, 10), 1)
gravel(img, 30, (14, 36), 3)
noise = Image.effect_noise((W, H), 40).convert("RGB")
Image.blend(img.convert("RGB"), noise, P["grain"] / 100).save(OUT, quality=90)
print(OUT)
