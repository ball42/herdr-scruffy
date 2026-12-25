"""Mustafar: black basalt, a river of lava winding down the valley, and the
cone it comes from breathing ash.

    python3 scripts/mustafar.py [--day] OUT.jpg [W H]

Night is the same valley lit only by its lava: the river's glow on every basalt
face turned toward it, the cone's flows, an ash plume lit from beneath and embers
lifting off the river, under a smoky red sky. Day is the same valley under a torn ash sky. Both share one
height field, height(x, z), drawn far to near as lit patches at double size and
scaled down.

The lava is kept to orange and red, with only a thin hot thread: the scene's
needs-you colour is a white-hot yellow, and it must stay the brightest
yellow on screen. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

DAY = "--day" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--day"]
OW, OH = (int(ARGS[1]), int(ARGS[2])) if len(ARGS) > 2 else (3024, 1964)
OUT = ARGS[0]
W, H = OW * 2, OH * 2
S = W / 3024  # scale for sizes drawn in 3024-wide pixels

def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def layer(col=(0, 0, 0)):
    lay = Image.new("RGBA", (W, H), tuple(col) + (0,))
    return lay, ImageDraw.Draw(lay)


# ---- Day. x runs right, z away from the viewer, h up from the river.
F, CX, HZ, EYE = 0.62 * W, 0.50 * W, 0.60 * H, 9.0
SUN = (-0.70, 0.60, -0.38)
ROCK, ROCK_DARK, ASH, AIR = hexrgb("#9e908a"), hexrgb("#262124"), hexrgb("#cbbfb5"), hexrgb("#d6c5b4")
HOT, WARM, CRUST = hexrgb("#f27a2c"), hexrgb("#c9431a"), hexrgb("#453a3a")
CONE_X, CONE_Z, CONE_H = 108.0, 420.0, 136.0
LIP = 0.003 ** 0.53  # eases the cone's slope where it meets its lip


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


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


# The river's course, as (depth, x), and the cone's flows, as (drop, x) from its lip: the night's own bends
RIVER = [(12, -1.4), (20.5, -2.6), (30.7, -6.4), (48, -3.4), (64, -6.0), (86, -13.9), (140, -12.0), (245, -23.7), (330, 10.0)]
FLOWS = [[(0, -6), (20, -9), (38, -14), (56, -16), (80, -27), (98, -34), (121, -54)],
         [(0, 8), (22, 12), (38, 18), (56, 21), (76, 34), (94, 45)],
         [(0, 2), (18, 1), (34, 4)]]


def along(stops, t):
    """The eased value at t of a run of (place, value) stops."""
    for (a, va), (b, vb) in zip(stops, stops[1:]):
        if t <= b:
            return va + (vb - va) * smooth(a, b, t)
    return stops[-1][1]


def lava(x, z):
    """(distance to the river's middle, its half-width) on the valley floor."""
    wide = 1.25 + 0.5 * noise(z * 0.16, 3) + z * 0.006
    return abs(x - along(RIVER, z) - 0.9 * (noise(z * 0.21, 8) - 0.5)), wide


def height(x, z):
    off, wide = lava(x, z)
    rise = smooth(wide * 0.9, wide + 9 + z * 0.05, off)
    h = 0.14 * smooth(wide * 0.85, wide * 1.25, off) + 0.25 * noise(x * 0.9, z * 0.9)
    tall = 6.2 * smooth(16, 34, z) + 5.5 * smooth(50, 130, z) + 7 * smooth(130, 240, z)
    bend = 2.4 * noise(x * 0.11, z * 0.11 + 50)  # so the crests wander
    px, pz = (x + bend) * 0.052 + 2.6, (z + bend) * 0.040 + 1.3
    peaks = 0.74 * ridged(px, pz, 2) + 0.17 * noise(px * 5.1, pz * 5.1) + 0.09 * noise(px * 11.3, pz * 11.3)
    h += rise * (1.2 + tall * peaks ** 1.25 * 1.6 + 0.45 * noise(x * 0.9 + bend, z * 0.6))
    if z > 190:
        dx, dz = x - CONE_X, z - CONE_Z
        r = math.hypot(dx, dz)
        a = math.atan2(dx, -dz)
        gully = ridged(a * 5.5 + 20 + noise(r * 0.03, 4) * 0.6, r * 0.006, 3)
        t = max(0.0, (r - 13) / 225)
        if t < 1:
            c = CONE_H * (1 - ((t + 0.003) ** 0.53 - LIP) / (1.003 ** 0.53 - LIP)) - (7 * gully + 2.5 * noise(x * 0.12, z * 0.12)) * smooth(0, 0.12, t) * smooth(1, 0.6, t)
            # the mouth is tipped this way, so its far wall shows over the near lip
            c += 8 * dz / max(r, 13) * smooth(0.22, 0, t) + 2.5 * (noise(a * 2.2 + 9, 5) - 0.5) * smooth(0.1, 0, t)
            if r < 13:
                c -= 26 * (1 - (r / 13) ** 2)
            h = max(h * smooth(0.6, 1, t), c)
    return h


def ash_sky():
    """Torn ash cloud, thin over the sun at the left."""
    w, h = 756, round(756 * H / W)
    im = Image.new("RGB", (w, h))
    dark, mid, pale, gap = hexrgb("#77706f"), hexrgb("#a39b97"), hexrgb("#d8cbbd"), hexrgb("#f5e6cd")
    px = im.load()
    for j in range(h):
        v = j / h
        for i in range(w):
            u = i / w
            far = 0.16 / (0.74 - min(v, 0.62))
            x, y = (u - 0.5) * far * 9 + 12, far * 9
            wx, wy = noise(x * 0.8, y * 0.8 + 30), noise(x * 0.8 + 9, y * 0.8 + 60)
            n = 0.0
            for k, a in ((1, 0.5), (2.1, 0.26), (4.3, 0.14), (9, 0.10)):
                n += a * noise(x * k + wx * 1.8, y * k * 1.5 + wy * 1.8 + k)
            sun = math.exp(-(((u - 0.17) / 0.20) ** 2 + ((v - 0.20) / 0.22) ** 2))
            t = smooth(0.32, 0.68, n + 0.20 * sun)
            col = lerp(dark, mid, t * 2) if t < 0.5 else lerp(mid, pale, t * 2 - 1)
            col = lerp(col, gap, sun * smooth(0.50, 0.78, n + 0.20 * sun))
            col = lerp(col, AIR, 0.92 * smooth(0.22, 0.60, v))
            px[i, j] = col
    return im.resize((W, H), Image.BICUBIC)


def plume(img):
    """The cone's smoke: up out of its mouth, leaning left and widening. Drawn over the far wall, under the near lip."""
    w, h = 1512, round(1512 * H / W)
    dark, lit = hexrgb("#5f5758"), hexrgb("#a99f99")
    mouth, root = (CX + F * CONE_X / CONE_Z) / W, (HZ - F * (CONE_H - 14 - EYE) / (CONE_Z - 13)) / H
    im, mask = Image.new("RGB", (w, h), dark), Image.new("L", (w, h))
    px, mx = im.load(), mask.load()
    for j in range(min(h, int(root * h) + 1)):
        v = j / h
        t = 1 - v / root
        axis = mouth - 0.33 * t ** 1.8
        half = 0.0125 + 0.13 * t ** 1.35
        torn = 0.10 + 1.20 * smooth(0.06, 0.34, t)  # a tight column at the mouth, ragged higher up
        for i in range(max(0, int((axis - 2 * half) * w)), min(w, int((axis + 2 * half) * w) + 1)):
            u = i / w
            p, q = u * 24 + 1.6 * noise(u * 30, v * 22 + 9) + v * 9, v * 17 + 1.6 * noise(u * 30 + 40, v * 22) - u * 7
            b = noise(p, q) * 0.5 + noise(p * 2.3, q * 2.3) * 0.32 + noise(p * 5, q * 5) * 0.18
            d = (u - axis) / half
            puff = smooth(1.15, 0.45, abs(d) + (b - 0.5) * torn) * (1 - 0.55 * smooth(0.35, 1.0, t))
            col = lerp(dark, lit, max(0.0, min(1.0, 0.45 - 0.45 * d + (b - 0.5) * 1.5)))
            px[i, j] = lerp(col, HOT, 0.36 * smooth(0.13, 0.0, t) * smooth(1.2, 0.2, abs(d)))  # lit from below by the vent
            mx[i, j] = round(255 * 0.92 * puff)
    img.paste(im.resize((W, H), Image.BICUBIC), (0, 0), mask.resize((W, H), Image.BICUBIC))


def molten(x, z, off, wide):
    """The lava's own colour: a hot middle, plates of crust riding it, cooler at the banks."""
    edge = off / wide
    flow = x - along(RIVER, z)
    plate = cracked(flow * 1.5 + 0.5 * noise(x, z), z * 0.85)
    skin = smooth(0.28, 0.75, noise(flow * 0.9 + 40, z * 0.33) * 0.75 + edge * 0.45)
    col = lerp(HOT, WARM, min(1.0, 0.15 + 0.75 * edge ** 2 + 0.3 * noise(x * 3, z * 2)))
    return lerp(col, CRUST, 0.80 * skin * (1 - smooth(0.05, 0.75, plate)))


def land(img, z0, z1, steps, cols):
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
        air = 0.68 * (1 - math.exp(-max(0, z - 18) * 0.0085))
        wide = (xs[1] - xs[0]) * W * z / F
        for i in range(cols):
            a, b, c, e = back[i], back[i + 1], front[i], front[i + 1]
            x = xs[i] * W * z / F
            ax, bx = CX + xs[i] * W, CX + xs[i + 1] * W
            ay, by = HZ - F * (a - EYE) / z, HZ - F * (b - EYE) / z
            cy, ey = HZ - F * (c - EYE) / zn, HZ - F * (e - EYE) / zn
            if max(cy, ey) < 0 or min(ay, by) > H or max(cy, ey) < min(ay, by) - 1:
                continue
            sx, sz = (b - a + e - c) / (2 * wide), (a - c + b - e) / (2 * dz)
            n = math.sqrt(1 + sx * sx + sz * sz)
            sun = max(0.0, (-sx * SUN[0] + SUN[1] - sz * SUN[2]) / n)
            up = 1 / n
            h, haze = (a + b) / 2, air
            steep = smooth(0.92, 0.60, up)
            # steep rock is ribbed like cooled columns; level rock is pitted, with ash lying on it
            rib = noise(x * 5.5 + noise(x, h) * 2, h * 0.8) * 0.6 + noise(x * 13, h * 2.5 + z) * 0.4 - 0.5
            pit = noise(x * 3.1, z * 2.7) * 0.5 + noise(x * 8.3, z * 7.1) * 0.5 - 0.5
            grain = (rib * 0.75 * steep + pit * 0.50 * (1 - steep)) * smooth(260, 40, z) + (noise(x * 0.6 + 7, h * 1.6 + z * 0.2) - 0.5) * 0.24
            col = lerp(ROCK_DARK, ROCK, max(0.0, min(1.0, 1.05 * sun - 0.04 - 0.10 * steep + grain)))
            lie = noise(x * 0.4 + 70, z * 0.4) * 0.6 + noise(x * 2.2, z * 1.8 + 30) * 0.4
            col = lerp(col, ASH, (0.60 if z < 200 else 0.25) * smooth(0.80, 0.96, up) * smooth(0.36, 0.60, lie) * min(1.0, 0.25 + sun))
            if z < 300:
                off, half = lava(x, z)
                if off < half + 5:  # scorched banks, with its light on them
                    by_it = min(1.0, 1 - (off - half) / 5)
                    scorch = max(0.62 * smooth(0.25, 1.0, by_it + pit * 0.5), 0.85 * smooth(0.86, 0.97, by_it))
                    col = lerp(lerp(col, ROCK_DARK, scorch), WARM, 0.30 * by_it ** 3)
                if off < half:
                    col = lerp(col, molten(x, z, off, half), smooth(1.0, 0.93, off / half))
            if z > 200:
                drop = CONE_H - h
                inner = math.hypot(x - CONE_X, z - CONE_Z)
                if inner < 13:  # inside the mouth: burnt rock, with the vent's glow on it
                    col = lerp(col, lerp(WARM, ROCK_DARK, smooth(5, 12.5, inner)), smooth(13, 12.6, inner))
                    haze *= 0.55
                for k, flow in enumerate(FLOWS):
                    if z < CONE_Z - 8 and 4 < drop < flow[-1][0]:
                        off = abs(x - (CONE_X + along(flow, drop)) * z / CONE_Z) / (1.5 - 1.0 * drop / flow[-1][0])
                        col = lerp(col, WARM, 0.35 * smooth(4, 1, off))
                        col = lerp(col, lerp(HOT, WARM, 0.35), smooth(1.15, 0.7, off))
            d.polygon([(ax, ay), (bx + 1, by), (bx + 1, ey + 1), (ax, cy + 1)], fill=lerp(col, AIR, haze))
        z, back = zn, front


def day():
    img = ash_sky()
    land(img, CONE_Z + 16, 660, 480, 3400)
    land(img, CONE_Z, CONE_Z + 16, 140, 3400)
    plume(img)
    land(img, CONE_Z - 24, CONE_Z, 220, 3400)
    land(img, 190, CONE_Z - 24, 830, 3400)
    land(img, 60, 190, 2000, 3400)
    near = 11 * min(1, W / H * 1964 / 3024)  # a tall picture sees the ground closer in
    land(img, near, 60, 2400, 3000)
    # Drifting ash dulls the right end, where the rail's faint names sit over it.
    ash = Image.new("L", (256, 1))
    for i in range(256):
        ash.putpixel((i, 0), round(255 * 0.28 * smooth(0.64, 0.76, i / 255)))
    img = Image.composite(Image.new("RGB", (W, H), hexrgb("#968c85")), img, ash.resize((W, H), Image.BICUBIC))
    img = img.resize((OW, OH), Image.LANCZOS)
    g = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
    img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
    img.save(OUT, quality=90)
    print(OUT)



if DAY:
    day()
    sys.exit()


# ---- Night: the same valley and camera as the day, lit only by its lava. The river's glow climbs the
# basalt faces turned toward it and catches every edge; the cone's flows light its flanks; the plume
# glows from beneath; embers lift off the river.
NB, NB_DARK = (0.42, 0.38, 0.40), (0.10, 0.09, 0.10)      # basalt albedo, lit faces and pitted hollows
LAVA_L = (1.0, 0.40, 0.12)                                 # the colour of the lava's light
NHOT, NWARM, NCRUST = (255, 128, 40), (206, 58, 14), (38, 20, 18)
NAIR = (52, 17, 11)                                        # the smoky air, lit red from below


def night_sky():
    """Smoke from near-black overhead to an ember-red band at the horizon, cloud bellies lit from below."""
    w, h = 756, round(756 * H / W)
    im = Image.new("RGB", (w, h))
    px = im.load()
    for j in range(h):
        v = j / h
        for i in range(w):
            u = i / w
            far = 0.16 / (0.74 - min(v, 0.62))
            x, y = (u - 0.5) * far * 9 + 12, far * 9
            wx, wy = noise(x * 0.8, y * 0.8 + 30), noise(x * 0.8 + 9, y * 0.8 + 60)
            n = 0.0
            for k, a in ((1, 0.5), (2.1, 0.26), (4.3, 0.14), (9, 0.10)):
                n += a * noise(x * k + wx * 1.8, y * k * 1.5 + wy * 1.8 + k)
            low = smooth(0.18, 0.60, v)
            vent = math.exp(-(((u - 0.69) / 0.16) ** 2 + ((v - 0.30) / 0.20) ** 2))
            base = lerp((5, 4, 5), (30, 11, 9), low)
            base = lerp(base, (104, 34, 16), smooth(0.42, 0.62, v) * 0.85)
            cloud = smooth(0.40, 0.70, n)
            belly = lerp((16, 10, 10), (128, 46, 20), min(1.0, 0.85 * low + 0.6 * vent))
            col = lerp(base, belly, 0.75 * cloud)
            col = lerp(col, (150, 58, 24), 0.30 * vent)
            px[i, j] = col
    return im.resize((W, H), Image.BICUBIC)


def night_plume(img):
    """The ash plume, leaning left: dark and torn above, lit orange from the vent below."""
    w, h = 1512, round(1512 * H / W)
    dark, lit = (14, 10, 10), (52, 38, 36)
    mouth, root = (CX + F * CONE_X / CONE_Z) / W, (HZ - F * (CONE_H - 14 - EYE) / (CONE_Z - 13)) / H
    im, mask = Image.new("RGB", (w, h), dark), Image.new("L", (w, h))
    px, mx = im.load(), mask.load()
    for j in range(min(h, int(root * h) + 1)):
        v = j / h
        t = 1 - v / root
        axis = mouth - 0.33 * t ** 1.8
        half = 0.0125 + 0.13 * t ** 1.35
        torn = 0.10 + 1.20 * smooth(0.06, 0.34, t)
        for i in range(max(0, int((axis - 2 * half) * w)), min(w, int((axis + 2 * half) * w) + 1)):
            u = i / w
            p, q = u * 24 + 1.6 * noise(u * 30, v * 22 + 9) + v * 9, v * 17 + 1.6 * noise(u * 30 + 40, v * 22) - u * 7
            b = noise(p, q) * 0.5 + noise(p * 2.3, q * 2.3) * 0.32 + noise(p * 5, q * 5) * 0.18
            d = (u - axis) / half
            puff = smooth(1.15, 0.45, abs(d) + (b - 0.5) * torn) * (1 - 0.45 * smooth(0.35, 1.0, t))
            col = lerp(dark, lit, max(0.0, min(1.0, 0.40 - 0.35 * d + (b - 0.5) * 1.6)))
            under = smooth(0.75, 0.0, t) * max(0.0, min(1.0, 0.55 + (0.5 - b) * 1.6 + 0.25 * d))      # the vent lights the bellies of the puffs
            col = lerp(col, (214, 80, 28), 0.9 * under ** 1.2)
            px[i, j] = col
            mx[i, j] = round(255 * 0.94 * puff)
    img.paste(im.resize((W, H), Image.BICUBIC), (0, 0), mask.resize((W, H), Image.BICUBIC))


def night_land(img, glow, z0, z1, steps, cols):
    """The ground between two depths, far to near, lit by the lava. Glowing patches go into glow too."""
    d, g = ImageDraw.Draw(img), ImageDraw.Draw(glow)
    xs = [(i / cols - 0.5) * 1.04 for i in range(cols + 1)]

    def row(z):
        return [height(s * W * z / F, z) for s in xs]
    z, q = z1, (z0 / z1) ** (1 / steps)
    back = row(z)
    for _ in range(steps):
        zn = z * q
        front = row(zn)
        dz = z - zn
        air = 0.80 * (1 - math.exp(-max(0, z - 14) * 0.0075))
        wide = (xs[1] - xs[0]) * W * z / F
        rx = along(RIVER, z) if z < 330 else 0.0
        for i in range(cols):
            a, b, c, e = back[i], back[i + 1], front[i], front[i + 1]
            x = xs[i] * W * z / F
            ax, bx = CX + xs[i] * W, CX + xs[i + 1] * W
            ay, by = HZ - F * (a - EYE) / z, HZ - F * (b - EYE) / z
            cy, ey = HZ - F * (c - EYE) / zn, HZ - F * (e - EYE) / zn
            if max(cy, ey) < 0 or min(ay, by) > H or max(cy, ey) < min(ay, by) - 1:
                continue
            sx, sz = (b - a + e - c) / (2 * wide), (a - c + b - e) / (2 * dz)
            n = math.sqrt(1 + sx * sx + sz * sz)
            nx, ny, nzv = -sx / n, 1 / n, -sz / n
            h = (a + b) / 2
            steep = smooth(0.92, 0.60, ny)
            rib = noise(x * 5.5 + noise(x, h) * 2, h * 0.8) * 0.6 + noise(x * 13, h * 2.5 + z) * 0.4 - 0.5
            pit = noise(x * 3.1, z * 2.7) * 0.5 + noise(x * 8.3, z * 7.1) * 0.5 - 0.5
            grain = (rib * 0.9 * steep + pit * 0.6 * (1 - steep)) * smooth(300, 30, z) + (noise(x * 0.6 + 7, h * 1.6 + z * 0.2) - 0.5) * 0.3
            alb = max(0.0, min(1.0, 0.55 + grain * 1.3))
            alb = tuple(p + (q_ - p) * alb for p, q_ in zip(NB_DARK, NB))
            # the river's light: on faces turned toward it, falling off with distance and with height
            lr = 0.0
            glowing = 0.0
            if z < 330:
                off, half = lava(x, z)
                dist = max(0.0, off - half)
                side = 1.0 if rx > x else -1.0
                face = max(0.0, side * 0.80 * nx + 0.50 * ny + 0.30 * nzv * 0.0 - 0.05)
                reach = 2.2 + 0.035 * z
                lr = 3.4 * math.exp(-dist / reach) * (0.25 + face) * math.exp(-max(0.0, h - 0.2) / (3.0 + 0.05 * z))
                lr += 0.55 * math.exp(-dist / (reach * 4)) * (0.3 + face)          # the wider wash
            # the cone's flows and vent light its own flanks
            lf = 0.0
            if z > 200:
                inner = math.hypot(x - CONE_X, z - CONE_Z)
                drop = CONE_H - h
                lf += 1.6 * smooth(16, 6, inner) * (0.4 + ny)
                for flow in FLOWS:
                    if z < CONE_Z - 8 and 4 < drop < flow[-1][0] + 6:
                        off2 = abs(x - (CONE_X + along(flow, min(drop, flow[-1][0]))) * z / CONE_Z)
                        lf += 1.1 * math.exp(-off2 / 5.0) * smooth(flow[-1][0] + 6, flow[-1][0] - 10, drop)
            sky = 0.24 + 0.20 * ny
            rim = 0.75 * max(0.0, nzv - 0.05) ** 0.7 * smooth(40, 120, z) * (1 - smooth(300, 600, z))      # crests facing the red horizon catch it
            light = [sky * s + rim * t_ for s, t_ in zip((0.55, 0.24, 0.18), (0.95, 0.36, 0.16))]
            light = [l + (lr + lf) * k for l, k in zip(light, LAVA_L)]
            col = tuple(int(min(255, 255 * al * li)) for al, li in zip(alb, light))
            haze = air
            if z < 330:
                off, half = lava(x, z)
                if off < half + 4:              # scorched, glowing banks
                    by_it = min(1.0, 1 - (off - half) / 4)
                    col = lerp(col, NWARM, 0.45 * by_it ** 2.5)
                if off < half:
                    # dark plates of crust riding a glowing flow, split by bright cracks, the middle running hot and open
                    edge = off / half
                    flow = x - along(RIVER, z)
                    plate = cracked(flow * 1.5 + 0.5 * noise(x, z), z * 0.85)
                    skin = smooth(0.30, 0.72, noise(flow * 0.9 + 40, z * 0.33) * 0.75 + edge * 0.55) * smooth(0.12, 0.40, edge)
                    m = lerp((255, 214, 130), NHOT, min(1.0, 1.6 * edge))
                    m = lerp(m, NWARM, smooth(0.5, 1.0, edge) * 0.8)
                    crust = 0.92 * skin * (1 - smooth(0.04, 0.55, plate))
                    m = lerp(m, NCRUST, crust)
                    hot = smooth(1.0, 0.93, edge)
                    col = lerp(col, m, hot)
                    glowing = hot * (1 - 0.85 * crust) * (0.5 + 0.5 * smooth(0.8, 0.1, edge))
                    haze *= 0.45
            if z > 200:
                drop = CONE_H - h
                inner = math.hypot(x - CONE_X, z - CONE_Z)
                if inner < 13:
                    col = lerp(col, lerp(NHOT, NCRUST, smooth(4, 12.5, inner)), smooth(13, 12.6, inner))
                    glowing = max(glowing, smooth(12, 4, inner))
                    haze *= 0.4
                for k, flow in enumerate(FLOWS):
                    if z < CONE_Z - 8 and 4 < drop < flow[-1][0]:
                        off = abs(x - (CONE_X + along(flow, drop)) * z / CONE_Z) / (1.5 - 1.0 * drop / flow[-1][0])
                        cool = drop / flow[-1][0]
                        col = lerp(col, NWARM, 0.55 * smooth(3.5, 1, off))
                        hotc = lerp(NHOT, NWARM, 0.25 + 0.6 * cool)
                        col = lerp(col, hotc, smooth(1.15, 0.6, off) * (1 - 0.4 * cool))
                        glowing = max(glowing, smooth(1.3, 0.5, off) * (1 - 0.5 * cool))
                        haze *= 1 - 0.5 * smooth(1.3, 0.5, off)
            quad = [(ax, ay), (bx + 1, by), (bx + 1, ey + 1), (ax, cy + 1)]
            d.polygon(quad, fill=lerp(col, NAIR, haze))
            g.polygon(quad, fill=int(255 * glowing * (1 - 0.6 * air)))
        z, back = zn, front


def night():
    k = min(1.0, W / 6048)                     # small test renders need fewer patches
    cols = max(300, int(3400 * k))
    img = night_sky()
    glow = Image.new("L", (W, H), 0)
    night_land(img, glow, CONE_Z + 16, 660, max(60, int(480 * k)), cols)
    night_land(img, glow, CONE_Z, CONE_Z + 16, max(20, int(140 * k)), cols)
    night_plume(img)
    night_land(img, glow, CONE_Z - 24, CONE_Z, max(30, int(220 * k)), cols)
    night_land(img, glow, 190, CONE_Z - 24, max(100, int(830 * k)), cols)
    night_land(img, glow, 60, 190, max(200, int(2000 * k)), cols)
    near = 11 * min(1, W / H * 1964 / 3024)
    night_land(img, glow, near, 60, max(240, int(2400 * k)), cols)
    # the lava's light in the air: a tight bloom over it and a broad red wash
    small = glow.resize((W // 8, H // 8), Image.BILINEAR)
    wash = small.filter(ImageFilter.GaussianBlur(14)).point(lambda v: min(255, v * 3)).resize((W, H), Image.BICUBIC)
    bloom = small.filter(ImageFilter.GaussianBlur(1.5)).point(lambda v: min(255, v * 3 // 2)).resize((W, H), Image.BICUBIC)
    tint = lambda L, c: Image.merge("RGB", [L.point(lambda v, q=q: v * q // 255) for q in c])
    img = ImageChops.screen(img, tint(wash, (120, 34, 10)))
    img = ImageChops.screen(img, tint(bloom, (150, 56, 14)))
    # backlit crests: wherever a nearer ridge's top cuts across brighter air or rock behind it, its edge glows
    lum = img.convert("L")
    above = ImageChops.offset(lum, 0, max(1, int(2 * S)))
    edge = ImageChops.subtract(above, lum, 0.35).point(lambda v: min(255, max(0, v - 6) * 3))
    below = Image.new("L", (W, H), 0)
    below.paste(255, (0, int(HZ - 0.12 * H), W, H))
    edge = ImageChops.multiply(edge, below.filter(ImageFilter.GaussianBlur(0.04 * H)))
    edge = ImageChops.subtract(edge, glow.filter(ImageFilter.MaxFilter(5)).point(lambda v: min(255, v * 4)))
    img = ImageChops.screen(img, tint(edge.filter(ImageFilter.GaussianBlur(0.7 * S)), (190, 74, 26)))
    # embers lifted off the river and spat from the vent
    rr = random.Random(66)
    sparks = Image.new("RGB", (W, H))
    halo = Image.new("L", (W // 2, H // 2))
    sd, hd = ImageDraw.Draw(sparks), ImageDraw.Draw(halo)
    for k2 in range(900):
        if rr.random() < 0.85:
            z = 22 + 260 * rr.random() ** 1.4
            x = along(RIVER, z) + rr.gauss(0, 1.6 + 0.02 * z)
            hgt = rr.uniform(0.3, 2.5 + 0.06 * z) * rr.random()
        else:
            z = CONE_Z - 10 + rr.uniform(-6, 6)
            x = CONE_X + rr.gauss(0, 6)
            hgt = CONE_H + rr.uniform(-4, 22)
        px_, py_ = CX + F * x / z, HZ - F * (hgt - EYE) / z
        if not (0 <= px_ < W and 0 <= py_ < H):
            continue
        r = max(0.5, min(2.6, F / z * 0.0035 * rr.uniform(0.5, 1.3))) * S
        col = lerp((190, 54, 12), (255, 170, 70), rr.random())
        if rr.random() < 0.3:
            a = rr.uniform(-2.2, -1.0)
            long = r * rr.uniform(4, 10)
            sd.line([(px_, py_), (px_ + long * math.cos(a), py_ + long * math.sin(a))], fill=col, width=max(1, int(r)))
        else:
            sd.ellipse([px_ - r, py_ - r, px_ + r, py_ + r], fill=col)
        hd.ellipse([px_ / 2 - r * 1.5, py_ / 2 - r * 1.5, px_ / 2 + r * 1.5, py_ / 2 + r * 1.5], fill=int(rr.uniform(40, 110)))
    img = ImageChops.lighter(img, sparks)
    img = ImageChops.screen(img, tint(halo.filter(ImageFilter.GaussianBlur(3 * S)).resize((W, H), Image.BICUBIC), (255, 100, 34)))
    vig = Image.radial_gradient("L").resize((W, H), Image.BICUBIC).point(lambda v: int(255 * min(1.0, max(0.0, (v - 150) / 105)) ** 1.5 * 0.55))
    img = Image.composite(Image.new("RGB", (W, H)), img, vig)
    img = img.resize((OW, OH), Image.LANCZOS)
    gr = Image.frombytes("L", (OW, OH), random.Random(11).randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.7))
    return ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(gr)] * 3).point(lambda v: v // 32), 1, -4)


night().save(OUT, quality=90)
print(OUT)
