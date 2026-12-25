#!/usr/bin/env python3
"""Crait: white salt over red earth, and the old mine's door in the mountain.

    python3 scripts/crait.py [--day] OUT.jpg [W H]

The ground is one height field, height(x, z), drawn far to near as lit patches.
Skimmer trails cut through the salt crust to the red under it and run to the
door, which is set into the mountain at its own depth. Drawn at double size and
scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "crait.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
K = max(2, math.ceil(6048 / OW))   # a small picture is drawn as large as the default one, so nothing fine is lost
W, H = OW * K, OH * K
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.50 * H
EYE = 3.0                         # the viewer's height over the flat


def rgb(v):
    return tuple(int(v[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    return tuple(int(p + (q - p) * t) for p, q in zip(a, b))


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def ramp(stops, t):
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            return lerp(ca, cb, max(0, (t - a) / (b - a)))
    return stops[-1][1]


def column(stops):
    """A picture-sized vertical gradient; places are parts of the height."""
    stops = [(p, rgb(c)) for p, c in stops]
    im = Image.new("RGB", (1, 512))
    for y in range(512):
        im.putpixel((0, y), ramp(stops, y / 511))
    return im.resize((W, H), Image.BICUBIC)


GRID = random.Random(41).randbytes(65536)


def noise(x, y):
    """Smooth value noise, 0 to 1."""
    i, j = math.floor(x), math.floor(y)
    u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = (i & 255) + ((j & 255) << 8), (i & 255) + (((j + 1) & 255) << 8)
    c, d = ((i + 1) & 255) + ((j & 255) << 8), ((i + 1) & 255) + (((j + 1) & 255) << 8)
    top = GRID[a] + (GRID[c] - GRID[a]) * u
    return (top + (GRID[b] + (GRID[d] - GRID[b]) * u - top) * v) / 255


def ridged(x, y, octaves):
    """Sharp-crested noise, 0 to 1."""
    total, k, norm = 0, 1, 0
    for _ in range(octaves):
        total += k * (1 - abs(2 * noise(x, y) - 1)) ** 2
        norm += k
        x, y, k = x * 2.07 + 13.7, y * 2.07 + 5.1, k * 0.5
    return total / norm


def project(x, h, z):
    return CX + F * x / z, HZ - F * (h - EYE) / z


def cracked(x, y):
    """How near (x, y) is to a crack between plates of crust: 1 on it, 0 away from it."""
    i, j = math.floor(x), math.floor(y)
    a = b = 9.0
    for p in (i - 1, i, i + 1):
        for q in (j - 1, j, j + 1):
            k = (p & 255) + ((q & 255) << 8)
            d = (p + 0.15 + GRID[k] / 365 - x) ** 2 + (q + 0.15 + GRID[(k + 7919) & 65535] / 365 - y) ** 2
            if d < a:
                a, b = d, a
            elif d < b:
                b = d
    return max(0.0, 1 - (math.sqrt(b) - math.sqrt(a)) / 0.10)


# ---- The land. x runs right, z away from the viewer.
DOOR_X, DOOR_Z = -4.6, 25.0
# The trails: (where it crosses the foot of the picture, how far it bows, its phase, its width)
TRAILS = [(-2.9, 0.5, 0.3, 0.055), (-1.55, -0.5, 1.7, 0.085), (-0.75, 0.5, 2.9, 0.045), (0.10, 1.3, 4.1, 0.10), (1.25, 2.9, 5.2, 0.06), (0.75, 0.9, 0.9, 0.04)]


def trail(n, z):
    """Where trail n runs at depth z: from the viewer's feet to the mine door."""
    x0, bow, ph, _ = TRAILS[n]
    t = min(1, max(0, (z - 4) / (DOOR_Z - 5)))
    return x0 * (1 - t) ** 1.2 + (DOOR_X + (n - 2.5) * 0.36) * t ** 1.1 + bow * math.sin(math.pi * t) + 0.10 * math.sin(z * 0.55 + ph) * (1 - t)


def height(x, z):
    h = 0.35 * noise(x / 17 + 3, z / 17) - 0.18 + 0.05 * noise(x * 0.8, z * 1.2)
    # The mountain: a broken wall on the left, its crest falling away to the right.
    edge = 5.0 - 3.0 * noise(z * 0.2, 11) - (z - 25) * 0.05
    side = smooth(edge, edge - 8.5, x)
    front = 27.5 + 5.0 * noise(x * 0.23 + 9, 2) + 2.2 * ridged(x * 0.45, 7, 2)
    off = abs(x - DOOR_X)
    front += (DOOR_Z - 1.6 + 1.1 * noise(x * 0.9, 31) - front) * smooth(9.0, 3.4, off)  # spurs come forward on both sides of the door
    front += (DOOR_Z + 0.7 - front) * smooth(3.05, 2.65, off)  # and the door stands back between them
    h += 0.75 * side * smooth(front - 2.6, front, z) * (0.4 + noise(x * 0.7, z)) * smooth(2.6, 3.4, off)  # salt drifted at the foot
    if side > 0 and z > front - 0.1:
        rise = smooth(front, front + 1.5, z) * 0.60 + smooth(front + 1.0, front + 13, z) * 0.40
        top = 11.0 + 9.5 * ridged(x * 0.085 + 3, z * 0.06, 4) + 1.6 * ridged(x * 0.4, z * 0.4, 3)
        h += top * side * rise * smooth(95, 60, z)
    far = smooth(80, 125, z)  # low mesas on the horizon
    if far > 0:
        m = noise(x / 22 + 6.3, 2.5)
        h += far * (5.5 * smooth(0.46, 0.56, m) + 2.2 * smooth(0.60, 0.66, m) + 0.6 * noise(x / 3, z / 3))
    return h


if DAY:
    SUN = (0.50, 0.66, -0.56)
    SALT, SALT_DARK = rgb("#d2d0cf"), rgb("#868ba1")
    ROCK, ROCK_DARK, AIR = rgb("#a87f78"), rgb("#4d3a44"), rgb("#bdc6d4")
    RED, RED_DARK = rgb("#a8382c"), rgb("#6f1f1c")
    SKY = [(0, "#6f93bb"), (0.20, "#8fabc8"), (0.40, "#b9c7d6"), (0.50, "#d6d9dc"), (1, "#d6d9dc")]
else:
    SUN = (0.62, 0.52, -0.58)
    SALT, SALT_DARK = rgb("#797fa9"), rgb("#171730")
    ROCK, ROCK_DARK, AIR = rgb("#54435e"), rgb("#0c0a18"), rgb("#2c2b4c")
    RED, RED_DARK = rgb("#8f2a26"), rgb("#4a141a")
    SKY = [(0, "#070715"), (0.20, "#100f28"), (0.38, "#211f44"), (0.47, "#38325c"), (0.50, "#453a62"), (1, "#453a62")]


def land(img, z0, z1, steps, cols=1100):
    """Draw the ground between two depths, far to near, as lit patches."""
    d = ImageDraw.Draw(img)
    xs = [(i / cols - 0.5) * 1.04 for i in range(cols + 1)]

    def row(z):
        return [height(s * W * z / F, z) for s in xs]
    z, q = z1, (z0 / z1) ** (1 / steps)
    back = row(z)
    for _ in range(steps):
        zn = z * q
        front = row(zn)
        dz = z - zn
        cuts = [(trail(n, z), TRAILS[n][3]) for n in range(len(TRAILS))] if z < DOOR_Z + 1 else []
        air = (1 - math.exp(-max(0, z - 9) * (0.013 if DAY else 0.012))) * 0.94
        wide = (xs[1] - xs[0]) * W * z / F
        for i in range(cols):
            a, b, c, e = back[i], back[i + 1], front[i], front[i + 1]
            x = xs[i] * W * z / F
            (ax, ay), (bx, by) = project(x, a, z), project(x + wide, b, z)
            (cx, cy), (ex, ey) = project(x * zn / z, c, zn), project((x + wide) * zn / z, e, zn)
            if max(cy, ey) < 0 or min(ay, by) > H or max(cy, ey) < min(ay, by) - 1:
                continue
            sx, sz = (b - a + e - c) / (2 * wide), (a - c + b - e) / (2 * dz)
            n = math.sqrt(1 + sx * sx + sz * sz)
            sun = max(0.0, (-sx * SUN[0] + SUN[1] - sz * SUN[2]) / n)
            up = 1 / n
            mid, low = (ay + by) / 2, (cy + ey) / 2
            if up < 0.6:  # rock: level beds with salt caught on them
                if low <= mid:  # it faces away
                    continue
                parts = max(1, min(600, int((low - mid) / (2.5 * S))))  # fine enough for the salt's edges
                for p in range(parts):
                    t0, t1 = p / parts, (p + 1) / parts
                    h = (a + b) / 2 + ((c + e) - (a + b)) / 2 * (t0 + t1) / 2
                    bed = noise(x * 0.35 + 40, h * 2.2 + noise(x * 0.3, h) * 1.6)
                    chip = noise(x * 2.6, h * 1.4 + 60) * 0.6 + noise(x * 7, h * 4 + 7) * 0.4
                    col = lerp(ROCK_DARK, ROCK, max(0.0, min(1.0, 0.10 + 0.95 * sun + 0.45 * (bed - 0.5) + 0.40 * (chip - 0.5))))
                    col = lerp(col, lerp(SALT_DARK, SALT, min(1, 0.25 + sun)), 0.85 * smooth(0.60, 0.74, bed) * smooth(0.30, 0.55, chip))
                    d.rectangle([ax, mid + (low - mid) * t0, max(bx, ax) + 1, mid + (low - mid) * t1 + 1], fill=lerp(col, AIR, air))
                continue
            near = smooth(34, 7, z)
            grain = (noise(x * 2.1, z * 4.1) - 0.5) * 0.16 * near + (noise(x * 0.5 + 9, z * 0.7) - 0.5) * 0.20
            k = max(0.0, min(1.0, (sun - SUN[1]) * 1.9 + 0.66 + grain))
            col = lerp(SALT_DARK, SALT, k)
            if up < 0.88:
                col = lerp(col, lerp(ROCK_DARK, ROCK, min(1, 0.2 + sun)), smooth(0.88, 0.66, up) * 0.8)
            if z < 30:
                wx, wz = x + 0.5 * noise(x * 1.3, z * 1.3), z + 0.5 * noise(x * 1.3 + 50, z * 1.3)
                line = cracked(wx * 1.25, wz * 1.25) * (0.35 + 0.65 * noise(x * 0.9, z * 0.9 + 20)) * near
                if line > 0:
                    col = lerp(col, SALT_DARK, 0.55 * line)
                for tx, tw in cuts:
                    off = abs(x - tx)
                    if off > tw * 9:
                        continue
                    rough = noise(x * 13, z * 9) * 0.6 + noise(x * 31, z * 19) * 0.4
                    reach = tw * (0.75 + 0.6 * noise(tx * 2, z * 0.9) + 0.55 * (rough - 0.5))
                    if off < reach * 0.94:  # scraped down to the red, in streaks along the run
                        streak = noise((x - tx) / tw * 5 + 80, z * 0.5) * 0.6 + rough * 0.4
                        col = lerp(RED_DARK, RED, max(0.0, min(1.0, streak * 1.5 - 0.25)))
                        if off > reach * 0.82:
                            col = lerp(col, RED_DARK, 0.5)
                    elif off < reach * 1.12:  # broken crust along its lip
                        col = lerp(lerp(col, SALT, 0.6 * rough), RED, 0.25)
                    else:  # red grit thrown to the sides, thinning out
                        fall = 1 - (off - reach) / (tw * 9 - reach)
                        lie = rough * 0.55 + noise(x * 2.2, z * 1.1) * 0.45 - 1.02 + 0.62 * fall ** 1.5
                        col = lerp(col, RED, (0.25 + 0.45 * fall) * smooth(-0.07, 0.09, lie))
            col = lerp(col, AIR, air)
            d.polygon([(ax, ay), (bx + 1, by), (ex + 1, ey + 1), (cx, cy + 1)], fill=col)
        z, back = zn, front


def mine(img):
    """The mine door: a tall armoured leaf deep in a cut frame, with a lamp on each post by night."""
    base = height(DOOR_X, DOOR_Z - 1) - 0.3

    def at(u, h, z=DOOR_Z):
        return project(DOOR_X + u, base + h, z)

    def gate(w, h, z):  # upright sides, then shoulders drawn in to a flat head
        return [at(-w, 0, z), at(-w, h * 0.66, z), at(-w * 0.62, h, z), at(w * 0.62, h, z), at(w, h * 0.66, z), at(w, 0, z)]
    d = ImageDraw.Draw(img)
    pale, stone, dark, leaf = [rgb(c) for c in (("#c9bcb8", "#8d7577", "#54434c", "#75686f") if DAY else ("#6a6288", "#2b2540", "#0d0b1a", "#1f1c33"))]
    for k in range(6):  # the frame steps back into the rock
        t = k / 5
        d.polygon(gate(3.1 - 0.75 * t, 6.2 - 0.75 * t, DOOR_Z - 0.4 + 0.18 * k), fill=lerp(stone, dark, t) if k % 2 == 0 else lerp(stone, dark, min(1, t + 0.25)))
        d.line(gate(3.1 - 0.75 * t, 6.2 - 0.75 * t, DOOR_Z - 0.4 + 0.18 * k)[1:4], fill=lerp(pale, dark, t), width=max(1, round(4 * S)))
    z, w, h = DOOR_Z + 0.6, 2.2, 5.3
    d.polygon(gate(w, h, z), fill=leaf)
    for i in range(1, 9):  # plates across the leaf
        y = h * i / 9
        half = w if y < h * 0.66 else w * (1 - 0.38 * (y - h * 0.66) / (h * 0.34))
        d.line([at(-half, y, z), at(half, y, z)], fill=lerp(leaf, dark, 0.6), width=max(1, round(6 * S)))
        d.line([at(-half, y - 0.04, z), at(half, y - 0.04, z)], fill=lerp(leaf, pale, 0.35), width=max(1, round(3 * S)))
    for u in (-0.55, 0.55):
        d.line([at(w * u, 0, z), at(w * u, h * 0.98, z)], fill=lerp(leaf, dark, 0.5), width=max(1, round(9 * S)))
    d.polygon([at(-0.28, 0, z), at(-0.28, h, z), at(0.28, h, z), at(0.28, 0, z)], fill=lerp(leaf, pale, 0.12))
    if not DAY:
        for u in (-2.75, 2.75):  # a lamp on each post
            x, y = at(u, 3.6, DOOR_Z - 0.4)
            r = 8 * S
            d.ellipse([x - r, y - r * 1.6, x + r, y + r * 1.6], fill=rgb("#ffe2b8"))
    return img


def clouds(img):
    """High, thin overcast: streaks that flatten towards the horizon."""
    w, h = W // 16, H // 16
    m = Image.new("L", (w, h), 0)
    for y in range(int(h * 0.53)):
        far = 1 / (0.56 - y / h)  # how far off this band of sky is
        for x in range(w):
            u = (x / w - 0.5) * far
            v = noise(u * 1.0 + 31, far * 1.5 + 12) * 0.5 + noise(u * 2.6 + far, far * 4.1 + 8) * 0.3 + noise(u * 6 + 2, far * 9) * 0.2
            m.putpixel((x, y), int(255 * smooth(0.42, 0.78, v) * 0.75))
    m = m.filter(ImageFilter.GaussianBlur(1.2)).resize((W, H), Image.BICUBIC)
    return Image.composite(Image.new("RGB", (W, H), rgb("#dfe6ed")), img, m)


img = column(SKY)
if DAY:
    img = clouds(img)
else:
    d, rng = ImageDraw.Draw(img), random.Random(8)
    for _ in range(1100):
        x, y, v = rng.random() * W, rng.random() * H * 0.46, rng.random() ** 3
        r = (1.2 + 2.6 * v) * S
        d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((66, 62, 100), (238, 236, 255), v))
if not DAY:  # the moon that lights the flat
    x, y, r = 0.655 * W, 0.135 * H, 58 * S
    halo = Image.new("L", (W // 8, H // 8), 0)
    ImageDraw.Draw(halo).ellipse([(x - r * 2.6) / 8, (y - r * 2.6) / 8, (x + r * 2.6) / 8, (y + r * 2.6) / 8], fill=90)
    halo = halo.filter(ImageFilter.GaussianBlur(r / 8 * 1.6)).resize((W, H), Image.BICUBIC)
    img = Image.composite(Image.new("RGB", (W, H), rgb("#9a98cc")), img, halo)
    d = ImageDraw.Draw(img)
    d.ellipse([x - r, y - r, x + r, y + r], fill=rgb("#d9d6ea"))
    rng = random.Random(14)
    for _ in range(16):
        a, q, e = rng.uniform(0, 6.28), rng.random() ** 0.5 * r * 0.75, rng.uniform(0.05, 0.22) * r
        d.ellipse([x + q * math.cos(a) - e, y + q * math.sin(a) - e, x + q * math.cos(a) + e, y + q * math.sin(a) + e], fill=rgb("#c4c0da"))
land(img, 70, 170, 260)
land(img, DOOR_Z - 0.2, 70, 520, 3000)
img = mine(img)
near = 4.4 * min(1, W / H * 1964 / 3024)  # a tall picture sees the ground closer in
land(img, near, DOOR_Z - 0.2, 900, 3000)
if not DAY:  # the lamps' glow
    glow = Image.new("L", (W // 8, H // 8), 0)
    r = F * 0.8 / DOOR_Z / 8
    for u in (-2.75, 2.75):
        x, y = project(DOOR_X + u, height(DOOR_X, DOOR_Z - 1) + 3.3, DOOR_Z - 0.4)
        ImageDraw.Draw(glow).ellipse([x / 8 - r, y / 8 - r, x / 8 + r, y / 8 + r], fill=150)
    glow = glow.filter(ImageFilter.GaussianBlur(r * 0.7)).resize((W, H), Image.BICUBIC)
    img = Image.composite(Image.new("RGB", (W, H), rgb("#ffc98a")), img, glow.point(lambda v: int(v * 0.6)))
img = img.resize((OW, OH), Image.LANCZOS)
rng = random.Random(11)
g = Image.frombytes("L", (OW, OH), rng.randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
img.save(OUT, quality=90)
print(OUT)
