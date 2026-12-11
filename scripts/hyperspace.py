"""Render an original jump-to-lightspeed wallpaper: star streaks pouring out
of a bright point just off centre, faint and fine near it and long and bright
toward the edges, in a blue tunnel of haze.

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
            c = lerp(deep, blue, smooth(0.34, 0.50, v))
            c = lerp(c, pale, 0.95 * smooth(0.46, 0.60, v + 1.1 * side))
            c = lerp(c, white, 0.80 * smooth(0.53, 0.70, v + 1.6 * side))
            tint = wrap(a, lr, 3, 1.5, 2, 150)
            c = lerp(c, cyan, 0.78 * smooth(0.50, 0.68, tint) * smooth(0.70, 0.46, v))
            c = lerp(c, lilac, 0.74 * smooth(0.46, 0.28, tint) * smooth(0.70, 0.46, v))
            c = lerp(c, deep, 0.34 * smooth(0.20, 0.62, r))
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
                d.polygon(q, fill=int(255 * bright * (0.10 + 0.90 * t1) * smooth(0.04, 0.30, r / R)))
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

# ---- Ground: a radial fall from the centre to the edges.
reach = math.hypot(W, H) * 0.62
g = Image.radial_gradient("L").resize((int(reach * 2), int(reach * 2)))
fall = Image.new("L", (W, H), 255)
fall.paste(g.point(lambda v: min(255, int(v * 1.45))), (int(CX - reach), int(CY - reach)))
img = Image.composite(solid(rgb(P["edge"])), solid(rgb(P["centre"])), fall)

# A tunnel of haze: a soft ring around the centre, uneven, so the streaks
# seem to run down a tube.
ring = Image.new("L", (W, H), 0)
rd = ImageDraw.Draw(ring)
for _ in range(220):
    a = rng.uniform(0, 2 * math.pi)
    r = rng.uniform(0.18, 0.42) * H
    x, y = CX + math.cos(a) * r * 1.35, CY + math.sin(a) * r
    s = rng.uniform(40, 140) * S
    rd.ellipse([x - s, y - s * 0.6, x + s, y + s * 0.6], fill=rng.randint(30, 90))
img = Image.composite(solid(rgb(P["haze"])), img, ring.filter(ImageFilter.GaussianBlur(70 * S)))

# ---- Streaks: each runs outward along its angle, a wedge that widens and
# brightens with distance. Drawn as masks per colour, glowing by night.
layers = [Image.new("L", (W, H), 0) for _ in P["streaks"]]
draws = [ImageDraw.Draw(m) for m in layers]
for _ in range(int(1100 * S) + 200):
    a = rng.uniform(0, 2 * math.pi)
    d0 = rng.uniform(0.02, 0.35) ** 1.3 * H
    d1 = d0 + rng.uniform(0.15, 0.9) * H * (0.4 + d0 / H)
    w = rng.uniform(0.5, 2.6) * S * (0.6 + d1 / H)
    k = rng.choices(range(len(layers)), weights=[5, 3, 2])[0]
    segs = 6
    for i in range(segs):
        t0, t1 = i / segs, (i + 1) / segs
        r0, r1 = d0 + (d1 - d0) * t0, d0 + (d1 - d0) * t1
        x0, y0 = CX + math.cos(a) * r0 * 1.3, CY + math.sin(a) * r0
        x1, y1 = CX + math.cos(a) * r1 * 1.3, CY + math.sin(a) * r1
        draws[k].line([(x0, y0), (x1, y1)], fill=int(255 * (0.15 + 0.85 * t1) * rng.uniform(0.6, 1)), width=max(1, int(w * (0.4 + t1))))
for m, col in zip(layers, P["streaks"]):
    img = Image.composite(solid(rgb(col)), img, m.filter(ImageFilter.GaussianBlur(9 * S)).point(lambda v: int(v * 0.45)))
    img = Image.composite(solid(rgb(col)), img, m.filter(ImageFilter.GaussianBlur(0.8 * S)).point(lambda v: int(v * (1))))

# ---- The bright point the streaks leave from.
core = Image.new("L", (W, H), 0)
ImageDraw.Draw(core).ellipse([CX - 90 * S, CY - 70 * S, CX + 90 * S, CY + 70 * S], fill=255)
img = Image.composite(solid(rgb(P["core"])), img, core.filter(ImageFilter.GaussianBlur(60 * S)).point(lambda v: int(v * 0.9)))

# ---- Vignette and grain.
vig = Image.new("L", (W, H), 255)
ImageDraw.Draw(vig).ellipse([-W * 0.1, -H * 0.15, W * 1.1, H * 1.15], fill=0)
vig = vig.filter(ImageFilter.GaussianBlur(260 * S))
img = Image.composite(solid((0, 0, 0)), img, vig.point(lambda v: int(v * (0.6))))
noise = Image.effect_noise((W, H), 40).convert("RGB")
img = Image.blend(img, ImageChops.overlay(img, noise), P["grain"] / 30)

img.save(OUT, quality=90)
print(OUT)
