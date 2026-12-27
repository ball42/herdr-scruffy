"""Render an original jump-to-lightspeed wallpaper: star streaks pouring out
of a soft bright core just off centre, faint and fine near it and long and
bright toward the edges, through a blue-violet tunnel of haze that turns as it
runs past.

With --day, the same jump from inside a bright tunnel: pale blue and white
cloud turning past on its walls, the streaks running out of the same point.

Usage: python3 scripts/hyperspace.py [--day] OUT.jpg [WIDTH HEIGHT]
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
S = W / 3024
rng = random.Random(12)

P = dict(
    centre="#1c2a66",
    edge="#020309",
    haze="#2a3f8f",
    streaks=["#ffffff", "#cfdcff", "#9fb8ff"],
    core="#f0f4ff",
    grain=4,
)
CX, CY = W * 0.53, H * 0.46


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def solid(c):
    return Image.new("RGB", (W, H), c)


# ---- Day: inside the jump. Cloud streams along the walls of a bright tunnel, drawn in the tunnel's own
# turning coordinates, with the night's streaks running out of the same point. Runs and exits before the
# night code below.
def day():
    rng = random.Random(31)
    grid = random.Random(57).randbytes(65536)

    def lerp(a, b, t):
        t = max(0.0, min(1.0, t))
        return tuple(p + (q - p) * t for p, q in zip(a, b))

    def smooth(a, b, v):
        t = max(0.0, min(1.0, (v - a) / (b - a)))
        return t * t * (3 - 2 * t)

    def aside(u):
        """How far into the picture's right end a place u of the way across is, 0 to 1: the app's rail of faint names sits over it."""
        return smooth(0.62, 0.77, u)

    deep, blue, pale, white = rgb("#1c46a0"), rgb("#4a8ae0"), rgb("#a2d0fa"), rgb("#fafdff")
    cyan, lilac = rgb("#2fc6e6"), rgb("#8a62e6")

    def round_field(u, v, around, row):
        """Smooth value noise that repeats after a whole number of cells, so it closes up round the tunnel."""
        i, j = math.floor(u), math.floor(v)
        a, b = u - i, v - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        i0, i1, j0, j1 = i % around & 255, (i + 1) % around & 255, ((j + row) & 255) << 8, ((j + 1 + row) & 255) << 8
        top = grid[i0 + j0] + (grid[i1 + j0] - grid[i0 + j0]) * a
        return (top + (grid[i0 + j1] + (grid[i1 + j1] - grid[i0 + j1]) * a - top) * b) / 255

    def wrap(a, lr, around, long, octaves, row=0):
        """Layers of it at an angle and a distance, long times longer down the tunnel than round it."""
        total, k, norm = 0, 1, 0
        for _ in range(octaves):
            total += k * round_field(a / (2 * math.pi) * around, lr / (2 * math.pi) * around / long, around, row)
            norm += k
            around, k, row = around * 2, k * 0.54, row + 37
        return total / norm

    def walls(a, lr):
        """How thick the cloud is at an angle and a distance along the tunnel."""
        stir = wrap(a, lr, 5, 1.3, 3, 90) - 0.5
        return 0.60 * wrap(a + 0.55 * stir, lr + 0.5 * stir, 9, 2.0, 6) + 0.40 * wrap(a + 0.9 * stir, lr + 0.8 * stir, 22, 2.6, 4, 60)

    n = 1512
    m = max(2, round(n * H / W))
    img = Image.new("RGB", (n, m))
    px = img.load()
    for j in range(m):
        for i in range(n):
            dx, dy = (i / n - CX / W) / 1.3, (j - m * CY / H) / n
            r = math.hypot(dx, dy) + 1e-5
            lr = math.log(r)
            a = math.atan2(dy, dx) + 0.34 * lr            # the walls turn as they come toward us
            v = walls(a, lr)
            side = v - walls(a + 0.030, lr + 0.035)         # lit from one side of each billow
            calm = aside(i / n)                             # thinner cloud over a lighter wall there
            dim = lerp(deep, blue, 0.65 * calm)
            c = lerp(dim, blue, smooth(0.34, 0.50, v))
            c = lerp(c, pale, 0.95 * (1 - 0.12 * calm) * smooth(0.46, 0.60, v + 1.1 * side))
            c = lerp(c, white, 0.80 * (1 - 0.65 * calm) * smooth(0.53, 0.70, v + 1.6 * side))
            tint = wrap(a, lr, 3, 1.5, 2, 150)
            c = lerp(c, cyan, 0.78 * smooth(0.50, 0.68, tint) * smooth(0.70, 0.46, v))
            c = lerp(c, lilac, (0.74 - 0.26 * calm) * smooth(0.46, 0.28, tint) * smooth(0.70, 0.46, v))
            c = lerp(c, dim, 0.34 * smooth(0.20, 0.62, r))
            c = lerp(c, pale, 0.70 * math.exp(-(r / 0.135) ** 2))
            c = lerp(c, white, 0.96 * math.exp(-(r / 0.095) ** 1.3))      # the light at the end, wide and soft
            px[i, j] = tuple(int(q) for q in c)
    img = img.resize((W * 2, H * 2), Image.BICUBIC)

    # Streaks, as the night's: wedges that widen and brighten as they run outward. A few are dark.
    U = 2 * S
    R = max(1964 * U, 2 * H)      # the default picture's height at this scale; more in a tall window, so streaks reach its ends
    for col, count, much in (("#12337f", 330, 0.42), ("#8fe6ff", 420, 0.85), ("#ffffff", 900, 1.0)):
        mask = Image.new("L", (W * 2, H * 2), 0)
        d = ImageDraw.Draw(mask)
        for _ in range(count):
            a = rng.uniform(0, 2 * math.pi)
            d0 = (0.05 + rng.uniform(0.02, 0.50) ** 1.3) * R
            d1 = d0 + rng.uniform(0.10, 0.75) * R * (0.35 + d0 / R)
            wide, bright = rng.uniform(0.8, 4.6) * U * (0.5 + d1 / R), rng.uniform(0.35, 1)
            ca, sa = math.cos(a) * 1.3, math.sin(a)
            k = math.hypot(ca, sa)
            nx, ny = -sa / k, ca / k
            for s in range(10):
                t0, t1 = s / 10, (s + 1) / 10
                q = []
                for t, g in ((t0, 1), (t1, 1), (t1, -1), (t0, -1)):
                    r, w = d0 + (d1 - d0) * t, wide * (0.15 + 0.85 * t) * smooth(1.06, 0.90, t) / 2 * g
                    q.append((2 * CX + ca * r + nx * w, 2 * CY + sa * r + ny * w))
                faint = 1 - 0.45 * aside(q[1][0] / (W * 2))
                d.polygon(q, fill=int(255 * bright * faint * (0.10 + 0.90 * t1) * smooth(0.04, 0.30, r / R)))
        small = mask.resize((max(1, W // 2), max(1, H // 2)), Image.BOX).filter(ImageFilter.GaussianBlur(5 * S)).resize((W * 2, H * 2), Image.BICUBIC)
        layer = Image.new("RGB", (W * 2, H * 2), rgb(col))
        img = Image.composite(layer, img, small.point(lambda v: int(min(255, v * much * 1.1))))
        img = Image.composite(layer, img, mask.point(lambda v: int(v * much)))
    img = img.resize((W, H), Image.LANCZOS)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 30), 1, -4).save(OUT, quality=90)
    print(OUT)


if DAY:
    day()
    sys.exit(0)


def night():
    """The tunnel by night: haze in a turning spiral, streaks along the same spiral, and the soft core
    they pour out of. Drawn at double size and scaled down."""
    DW, DH = 2 * W, 2 * H
    Z = DW / 6048
    cx, cy = CX * 2, CY * 2
    RMAX = math.hypot(max(cx, DW - cx), max(cy, DH - cy))
    TWIST = 0.85                                 # how far the tunnel turns per e-fold of distance out
    GRID = random.Random(4242).randbytes(65536)

    def noise(x, y):
        i, j = math.floor(x), math.floor(y)
        u, v = x - i, y - j
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        a, b = (i & 255) + ((j & 255) << 8), (i & 255) + (((j + 1) & 255) << 8)
        c, d = ((i + 1) & 255) + ((j & 255) << 8), ((i + 1) & 255) + (((j + 1) & 255) << 8)
        top = GRID[a] + (GRID[c] - GRID[a]) * u
        return (top + (GRID[b] + (GRID[d] - GRID[b]) * u - top) * v) / 255

    def fbm(x, y, octaves):
        total, k, norm = 0.0, 1.0, 0.0
        for _ in range(octaves):
            total += k * noise(x, y)
            norm += k
            x, y, k = x * 2.03 + 17.1, y * 2.03 + 3.7, k * 0.5
        return total / norm

    def smooth(a, b, v):
        t = max(0.0, min(1.0, (v - a) / (b - a)))
        return t * t * (3 - 2 * t)

    def lerp(a, b, t):
        t = max(0.0, min(1.0, t))
        return tuple(int(p + (q - p) * t) for p, q in zip(a, b))

    # ---- the haze on the tunnel's walls, in its own turning coordinates
    q = 6
    gw, gh = DW // q + 2, DH // q + 2
    haze = Image.new("RGB", (gw, gh))
    hp = haze.load()
    DEEP, EDGE = (7, 8, 30), (2, 2, 10)
    BLUE, VIOLET, CYAN = (46, 84, 230), (122, 64, 226), (120, 200, 255)
    for j in range(gh):
        for i in range(gw):
            x, y = i * q - cx, j * q - cy
            r = math.hypot(x, y) / DH
            a = math.atan2(y, x)
            t = math.log(r + 0.015)
            phi = a + TWIST * t
            ca, sa = math.cos(phi), math.sin(phi)
            cloud = fbm(5.0 * ca + 0.55 * t + 11, 5.0 * sa + 0.55 * t + 3, 5)
            fine = fbm(14 * ca + 1.6 * t, 14 * sa - 1.6 * t + 40, 3)
            hue = fbm(1.6 * ca + 0.3 * t + 70, 1.6 * sa + 90, 3)
            dens = smooth(0.40, 0.78, cloud * 0.8 + fine * 0.3) * smooth(0.10, 0.75, r)
            c = lerp(DEEP, EDGE, smooth(0.25, 1.1, r))
            col = lerp(BLUE, VIOLET, smooth(0.38, 0.66, hue))
            c = lerp(c, col, 0.62 * dens)
            c = lerp(c, CYAN, 0.30 * dens * smooth(0.6, 0.9, fine) * smooth(0.3, 0.9, r))
            glow = math.exp(-r / 0.06) * 0.75 + math.exp(-r / 0.22) * 0.30
            c = lerp(c, (120, 120, 250), glow)
            hp[i, j] = c
    img = haze.resize((gw * q, gh * q), Image.BICUBIC).crop((0, 0, DW, DH)).filter(ImageFilter.GaussianBlur(3 * Z))

    # ---- the streaks: thin and dim near the core, long, wide and bright toward the edges
    lay = Image.new("RGB", (DW, DH))
    d = ImageDraw.Draw(lay)
    rr = random.Random(77)
    tones = [((236, 242, 255), 5), ((170, 200, 255), 3), ((120, 220, 255), 2), ((176, 140, 255), 2), ((232, 160, 255), 1)]
    pool = [c for c, n in tones for _ in range(n)]
    for k in range(3800):
        u = rr.uniform(0.0, 1.0)
        r0 = RMAX * (0.035 + 0.965 * u ** 0.85)
        f = min(1.25, r0 / (0.62 * DH))           # how near the streak is: the walls close in toward the edges
        long = r0 * (0.04 + 0.85 * f ** 1.5) * rr.uniform(0.5, 1.4)
        r1 = r0 + long
        th = rr.uniform(-math.pi, math.pi)
        wide = (0.8 + 12.0 * f ** 2.0) * Z * rr.uniform(0.5, 1.3)
        bright = min(1.0, (0.06 + 0.95 * f ** 1.4) * rr.uniform(0.45, 1.05))
        col = pool[rr.randrange(len(pool))]
        n = max(3, int(long / (40 * Z)))
        n = min(n, 24)
        pts = []
        for s in range(n + 1):
            r = r0 + long * s / n
            a = th - TWIST * 0.42 * math.log(r / r0)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        for s in range(n):
            p = (s + 1) / n                      # the tail fades in, the head is brightest
            c = tuple(min(255, int((ch + (255 - ch) * 0.5 * p ** 3) * bright * (0.25 + 0.75 * p ** 1.5))) for ch in col)
            d.line([pts[s], pts[s + 1]], fill=c, width=max(1, int(round(wide * (0.35 + 0.65 * p)))))
    bloom = lay.filter(ImageFilter.GaussianBlur(9 * Z))
    img = ImageChops.add(img, bloom.point(lambda v: v * 9 // 10))
    img = ImageChops.screen(img, lay.filter(ImageFilter.GaussianBlur(0.8 * Z)))

    # ---- the core: a soft white heart, calm for the text over it
    cg = Image.new("L", (DW // 8 + 2, DH // 8 + 2))
    cp = cg.load()
    for j in range(cg.size[1]):
        for i in range(cg.size[0]):
            r = math.hypot(i * 8 - cx, j * 8 - cy) / DH
            cp[i, j] = int(255 * min(1.0, 0.95 * math.exp(-r / 0.016) + 0.30 * math.exp(-r / 0.05) + 0.10 * math.exp(-r / 0.14)))
    core = cg.resize((cg.size[0] * 8, cg.size[1] * 8), Image.BICUBIC).crop((0, 0, DW, DH)).filter(ImageFilter.GaussianBlur(4 * Z))
    img = ImageChops.screen(img, Image.merge("RGB", [core.point(lambda v, k=k: v * k // 255) for k in (232, 234, 255)]))
    # a calm middle: soften what crosses the terminal's lines, near the core
    calm = Image.new("L", (DW, DH), 0)
    ImageDraw.Draw(calm).ellipse([cx - 0.36 * DH, cy - 0.30 * DH, cx + 0.36 * DH, cy + 0.30 * DH], fill=120)
    calm = calm.filter(ImageFilter.GaussianBlur(0.12 * DH))
    img = Image.composite(img.filter(ImageFilter.GaussianBlur(5 * Z)), img, calm)
    vig = Image.radial_gradient("L").resize((DW, DH), Image.BICUBIC).point(lambda v: int(255 * min(1.0, max(0.0, (v - 150) / 105)) ** 1.6 * 0.35))
    img = Image.composite(Image.new("RGB", (DW, DH)), img, vig)
    img = img.resize((W, H), Image.LANCZOS)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.7))
    return ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 32), 1, -4)


night().save(OUT, quality=90)
print(OUT)
