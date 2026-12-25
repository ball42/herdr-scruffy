#!/usr/bin/env python3
"""Hoth: the snow plain below an ice cliff, at dusk or by day.

    python3 scripts/hoth.py [--day] OUT.jpg [W H]

The ground is one height field, height(x, z), drawn far to near as lit patches,
so drifts, cliff and ridges share one perspective and one light. The hangar is
set into the cliff at its own depth, and nearer snow buries its sill. Drawn at
double size and scaled down. Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "hoth.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
K = max(2, math.ceil(6048 / OW))   # a small picture is drawn as large as the default one, so nothing fine is lost
W, H = OW * K, OH * K
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.50 * W, 0.53 * H
EYE = 2.1                         # the viewer's height over the plain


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


# ---- The land. x runs right, z away from the viewer.
DOOR_X, DOOR_Z = -5.6, 16.0


def height(x, z):
    h = 0.9 * noise(x / 13 + 3, z / 13) - 0.45
    for side in (-1, 1):  # snow blown up against both sides of the door
        h += 0.95 * math.exp(-((x - DOOR_X - side * 3.1) / 1.15) ** 2 - ((z - DOOR_Z + 0.7) / 1.5) ** 2)
    h += 0.30 * ridged(x * 0.16 + z * 0.05, z * 0.34, 2) * smooth(60, 20, z) + 0.05 * noise(x * 1.1, z * 2.6)
    # The cliff on the left, its front broken into buttresses.
    front = 18.2 + 3.8 * noise(x * 0.42 + 9, 2) + 0.9 * ridged(x * 0.8, 7, 2)
    near_door = math.exp(-((x - DOOR_X) / 2.4) ** 2)
    front = front * (1 - near_door) + (DOOR_Z + 0.5) * near_door
    edge = -2.2 - 1.6 * noise(z * 0.3, 11) - (z - 17) * 0.10
    side = smooth(edge + 0.6, edge - 1.6, x)
    if side > 0 and z > front - 0.1:
        top = 5.2 + 2.6 * smooth(-3, -11, x) + 1.5 * ridged(x * 0.35, z * 0.3, 2)
        h += top * side * smooth(front, front + 0.85, z) * smooth(70, 40, z)
    # Ice ridges along the horizon, lower to the right of the middle.
    far = smooth(52, 95, z)
    if far > 0:
        lift = 0.45 + 0.55 * abs(noise(x / 42 + 1.3, 4.5) * 2 - 1)
        h += far * lift * 19 * ridged(x / 30 + 2, z / 34, 4)
    return h


if DAY:
    SUN, FACE, SHADE = (-0.55, 0.62, -0.56), rgb("#cedae7"), rgb("#597aa5")
    ICE, ICE_DARK, AIR = rgb("#b0c9e0"), rgb("#4c7099"), rgb("#adc1d5")
    SKY = [(0, "#5f86b2"), (0.22, "#7d9fc3"), (0.42, "#a9bfd5"), (0.53, "#cdd9e4"), (1, "#d3dde6")]
else:
    SUN, FACE, SHADE = (0.62, 0.50, -0.60), rgb("#4b6996"), rgb("#09122a")
    ICE, ICE_DARK, AIR = rgb("#3f5f90"), rgb("#081228"), rgb("#2a3760")
    SKY = [(0, "#040816"), (0.22, "#09132c"), (0.40, "#162345"), (0.49, "#3d4069"), (0.53, "#665470"), (1, "#665470")]
WARM = rgb("#ffb86a")


def aurora(img):
    """Three folded curtains of light, brightest at the hem, fading upward in rays."""
    w, h = W // 12, H // 12
    sheet = Image.new("RGB", (w, h))
    px = sheet.load()
    curtains = [(0.27, 0.070, 1.7, 0.4, "#3fe0a0", "#2f7fc0", 1.0), (0.18, 0.050, 2.6, 2.1, "#39c9b0", "#5a4fb8", 0.7), (0.35, 0.035, 2.2, 4.0, "#2fb894", "#6a4fa8", 0.45)]
    for base, sway, turns, ph, low, high, power in curtains:
        low, high = rgb(low), rgb(high)
        for x in range(w):
            t = x / w
            hem = base + sway * math.sin(t * turns * 6.28 + ph) + 0.4 * sway * math.sin(t * turns * 15 + ph * 2)
            ray = 0.35 + 0.65 * noise(t * 46 + ph * 9, ph) * (0.5 + noise(t * 8, ph + 3))
            tall = 0.10 + 0.13 * noise(t * 17, ph + 8)
            fade = power * ray * (0.35 + 0.65 * noise(t * 3.1, ph + 20))
            for y in range(max(0, int((hem - tall * 2) * h)), min(h, int((hem + 0.02) * h) + 1)):
                up = hem - y / h
                k = fade * (math.exp(-max(0, up) / (tall * 0.55)) if up >= 0 else max(0, 1 + up / 0.02))
                c = lerp(low, high, min(1, max(0, up) / tall))
                old = px[x, y]
                px[x, y] = tuple(min(255, o + int(v * k * 0.52)) for o, v in zip(old, c))
    sheet = sheet.filter(ImageFilter.GaussianBlur(1.6 * S * 2)).resize((W, H), Image.BICUBIC)
    return ImageChops.add(img, sheet)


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
        for i in range(cols):
            a, b, c, e = back[i], back[i + 1], front[i], front[i + 1]
            wide = (xs[1] - xs[0]) * W * z / F
            sx, sz = (b - a + e - c) / (2 * wide), (a - c + b - e) / (2 * dz)
            n = math.sqrt(1 + sx * sx + sz * sz)
            sun = max(0.0, (-sx * SUN[0] + SUN[1] - sz * SUN[2]) / n)
            up = 1 / n
            x = xs[i] * W * z / F
            (ax, ay), (bx, by) = project(xs[i] * W * z / F, a, z), project(xs[i + 1] * W * z / F, b, z)
            (cx, cy), (ex, ey) = project(xs[i] * W * zn / F, c, zn), project(xs[i + 1] * W * zn / F, e, zn)
            if max(cy, ey) < 0 or min(ay, by) > H or max(cy, ey) < min(ay, by) - 1:
                continue
            air = (1 - math.exp(-max(0, z - 8) * (0.012 if DAY else 0.0135))) * (0.96 if DAY else 0.9)
            tall = (cy + ey - ay - by) / 2
            parts = max(1, min(160, int(tall / (9 * S)))) if up < 0.6 else 1
            for p in range(parts):
                t0, t1 = p / parts, (p + 1) / parts
                h = (a + b) / 2 + ((c + e) - (a + b)) / 2 * (t0 + t1) / 2
                if up < 0.6:  # ice: beds and flutes, with snow caught on the ledges
                    bed = noise(x * 0.5 + 40, h * 2.6 + noise(x * 0.4, h) * 1.5)
                    flute = noise(x * 2.2, h * 0.30 + 60) * 0.6 + noise(x * 6.1, h * 0.9 + 7) * 0.4
                    k = min(1.15, 0.15 + 0.75 * sun + 0.50 * (bed - 0.5) + 0.45 * (flute - 0.5))
                    col = lerp(ICE_DARK, ICE, max(0.0, k))
                    col = lerp(col, FACE, 0.6 * smooth(0.62, 0.78, bed) * smooth(0.25, 0.5, flute))
                else:
                    grain = noise(x * 2.3, z * 5.2) * 0.10 + noise(x * 0.7 + 9, z * 0.9) * 0.12 - 0.11
                    k = (sun - SUN[1]) * 2.1 + 0.52 + grain * smooth(40, 6, z)
                    col = lerp(SHADE, FACE, max(0.0, min(1.0, k)))
                    if up < 0.9:
                        col = lerp(col, ICE, smooth(0.9, 0.6, up) * 0.6)
                if not DAY:  # what the open hangar throws on the snow
                    lx, lz = x - DOOR_X, DOOR_Z - z
                    if lz > 0 and abs(lx) < 12 and up >= 0.6:
                        spread = 1.5 + lz * 0.42
                        k = math.exp(-((lx - lz * 0.12) / spread) ** 2) * math.exp(-lz / 3.8)
                        face = max(0.15, min(1.6, 1 + 4.5 * sz))
                        col = tuple(min(255, int(v + w * 0.95 * k * face)) for v, w in zip(col, (236, 150, 72)))
                col = lerp(col, AIR, air)
                if up < 0.6:  # level bands, so the beds run true from patch to patch
                    mid, low = (ay + by) / 2, (cy + ey) / 2
                    if low <= mid:  # it faces away
                        break
                    d.rectangle([ax, mid + (low - mid) * t0, max(bx, ax) + 1, mid + (low - mid) * t1 + 1], fill=col)
                    continue
                d.polygon([(ax, ay + (cy - ay) * t0), (bx + 1, by + (ey - by) * t0), (ex + 1 + (bx - ex) * (1 - t1), by + (ey - by) * t1 + 1), (cx + (ax - cx) * (1 - t1), ay + (cy - ay) * t1 + 1)], fill=col)
        z, back = zn, front


def hangar(img):
    """The hangar's mouth: a ragged cut in the ice, a heavy frame inside it, open and lit at dusk, shut by day."""
    base = height(DOOR_X, DOOR_Z - 0.6) - 0.6
    r = random.Random(12)

    def at(u, h, z=DOOR_Z):
        return project(DOOR_X + u, base + h, z)

    def arch(w, h, z, n=28, rough=0.0):  # a flat-topped arch, left foot to right foot
        pts = [at(-w, -0.4, z)]
        for i in range(n + 1):
            t = math.pi * (1 - i / n)
            k = 1 + r.uniform(-rough, rough)
            pts.append(at(w * k * max(-1, min(1, 1.3 * math.cos(t))), h * k * (0.55 + 0.45 * min(1, 1.25 * math.sin(t))), z))
        return pts + [at(w, -0.4, z)]
    d = ImageDraw.Draw(img)
    lip, cut, deep = [rgb(c) for c in (("#b9cfe3", "#6d8fb4", "#4a6c94") if DAY else ("#3c5582", "#14244a", "#0a1530"))]
    d.polygon(arch(3.00, 2.68, DOOR_Z - 0.35, 60, 0.010), fill=lip)
    for k in range(7):  # the cut runs back into the ice
        t = k / 6
        d.polygon(arch(2.95 - 0.42 * t, 2.62 - 0.24 * t, DOOR_Z - 0.3 + 0.1 * k, 60, 0.010 * (1 - t)), fill=lerp(cut, deep, t))
    z, w, h = DOOR_Z + 0.4, 2.34, 2.24
    steel = [rgb(c) for c in (("#8298b2", "#b4c5d6", "#5b728e") if DAY else ("#3a3f58", "#8b6f62", "#1c2036"))]
    for k in range(3):
        d.polygon(arch(w - 0.13 * k, h - 0.11 * k, z + 0.05 * k), fill=steel[(0, 2, 0)[k]])
        d.line(arch(w - 0.13 * k, h - 0.11 * k, z + 0.05 * k)[1:-1], fill=steel[1], width=max(1, round(3 * S)))
    w, h = w - 0.42, h - 0.36
    gate = arch(w, h, z + 0.2)
    if DAY:
        d.polygon(gate, fill=rgb("#6a82a0"))
        for i in range(1, 10):
            p = -w + 2 * w * i / 10
            top = h * (0.99 if 2 < i < 8 else 0.9)
            d.line([at(p, 0, z), at(p, top, z)], fill=rgb("#506884"), width=max(1, round(5 * S)))
            d.line([at(p + 0.025, 0, z), at(p + 0.025, top, z)], fill=rgb("#8ba1ba"), width=max(1, round(2.5 * S)))
        return img
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(gate, fill=255)
    (x0, y0), (x1, y1) = at(-w, h, z), at(w, 0, z)
    inside = Image.new("RGB", (W, H), rgb("#e0964c"))
    q = ImageDraw.Draw(inside)
    mx, floor = (x0 + x1) / 2, y1 - (y1 - y0) * 0.10
    q.rectangle([x0, floor, x1, H], fill=rgb("#f0b672"))
    for i in range(16):  # the hall's ribs, running back to a bright far end
        k = 1 / (1 + 0.16 * i)
        hall = [(mx + (px - mx) * k, floor + (py - floor) * k) for px, py in gate]
        q.polygon(hall, fill=lerp(rgb("#8a4d22"), rgb("#ffdca4"), (i / 15) ** 0.8) if i % 3 or i == 15 else lerp(rgb("#5f3417"), rgb("#d09a5c"), i / 15))
    for u, s in ((-0.95, 1.0), (-0.62, 0.95), (1.05, 1.0)):  # crew in the doorway
        fx, fy = at(u, 0.42, z)
        t = F * 0.50 * s / DOOR_Z
        ink = rgb("#2a160d")
        q.ellipse([fx - t * 0.085, fy - t, fx + t * 0.085, fy - t * 0.78], fill=ink)
        q.polygon([(fx - t * 0.16, fy - t * 0.80), (fx + t * 0.16, fy - t * 0.80), (fx + t * 0.13, fy - t * 0.36), (fx + t * 0.12, fy), (fx + t * 0.02, fy), (fx, fy - t * 0.34), (fx - t * 0.02, fy), (fx - t * 0.12, fy), (fx - t * 0.13, fy - t * 0.36)], fill=ink)
    return Image.composite(inside, img, mask)


def walkers(img):
    """A file of tall four-legged machines far off on the plain: an armoured body, a low cab, knees bent back."""
    snow = Image.new("L", (W, H), 0)
    sd, d = ImageDraw.Draw(snow), ImageDraw.Draw(img)
    for n, (x, z, phase) in enumerate(((10.0, 84, 0.7), (28.5, 106, 2.4), (51.5, 134, 1.2))):
        u = F * 1.0 / z
        ox, oy = project(x, -0.2, z)
        haze = 0.40 + n * 0.11
        body, shade, dark, far = (lerp(rgb(c), AIR, haze + k) for c, k in (("#70849d", 0), ("#536a87", 0), ("#3c526f", 0), ("#5f748f", 0.17)))
        pale = lerp(rgb("#eef3f8"), AIR, 0.12)

        def p(a, b):
            return ox + a * u, oy - b * u

        def shape(pts, col):
            d.polygon([p(*q) for q in pts], fill=col)

        def dot(a, b, r, col, on=d):
            (x0, y0), (x1, y1) = p(a - r, b + r), p(a + r, b - r)
            on.ellipse([x0, y0, x1, y1], fill=col)

        def limb(a, b, wa, wb, col):
            k = math.hypot(b[0] - a[0], b[1] - a[1])
            nx, ny = (a[1] - b[1]) / k, (b[0] - a[0]) / k
            shape([(a[0] + nx * wa, a[1] + ny * wa), (b[0] + nx * wb, b[1] + ny * wb), (b[0] - nx * wb, b[1] - ny * wb), (a[0] - nx * wa, a[1] - ny * wa)], col)
            dot(*b, wb, col)

        def leg(hip, turn, col, joint):
            """A plated thigh raked back to the knee, a long shin raked forward, a flat pad."""
            step, up = -1.05 * math.sin(turn), 0.8 * max(0.0, math.cos(turn))
            knee = (hip + 0.62 + 0.5 * step, 3.45 + 0.5 * up)
            ankle = (hip - 0.10 + step, 0.55 + up)
            limb((hip, 5.75), knee, 0.50, 0.36, col)
            limb(knee, ankle, 0.30, 0.21, col)
            dot(hip, 5.75, 0.66, col)
            dot(hip, 5.75, 0.34, joint)
            dot(*knee, 0.20, joint)
            a, b = ankle[0], up
            shape([(a - 0.66, b), (a - 0.55, b + 0.28), (a - 0.2, b + 0.6), (a + 0.22, b + 0.6), (a + 0.5, b + 0.28), (a + 0.56, b)], col)
            if up < 0.2:
                for k in range(6):
                    dot(a + 0.42 * k - 0.8, 0.05 + 0.03 * k, 0.38 - 0.04 * k, 105, sd)
        for hip, turn in ((-1.65, phase + math.pi), (2.75, phase)):
            leg(hip, turn, far, far)
        # the cab: slung low on a short collar, sloped to a visor slit
        shape([(-2.6, 7.0), (-3.35, 6.85), (-3.35, 5.75), (-2.6, 5.6)], dark)
        shape([(-3.2, 7.2), (-4.35, 7.05), (-5.15, 6.2), (-5.0, 5.65), (-4.2, 5.35), (-3.2, 5.5)], body)
        shape([(-5.12, 6.1), (-5.0, 5.65), (-4.2, 5.35), (-3.2, 5.5), (-3.2, 6.0)], shade)
        shape([(-4.42, 6.85), (-5.02, 6.25), (-3.75, 6.33), (-3.75, 6.75)], dark)
        # the body: long and slab-sided, its back sloping to the tail
        hull = [(-2.85, 6.9), (-2.3, 7.95), (0.6, 8.1), (2.6, 7.65), (3.45, 6.7), (3.3, 5.55), (2.5, 5.05), (-2.2, 5.05), (-2.8, 5.6)]
        shape(hull, body)
        shape([(-2.85, 6.4), (3.42, 6.4), (3.3, 5.55), (2.5, 5.05), (-2.2, 5.05), (-2.8, 5.6)], shade)
        for a in (-1.0, 1.15):  # plate seams
            limb((a, 7.95), (a + 0.12, 5.1), 0.035, 0.035, dark)
        shape([(1.55, 7.55), (1.75, 7.0), (2.75, 6.95), (2.6, 7.4)], shade)  # a vent at the tail
        d.line([p(*q) for q in hull[1:4]], fill=pale, width=max(1, round(0.17 * u)), joint="curve")
        d.line([p(-3.25, 7.24), p(-4.3, 7.1)], fill=pale, width=max(1, round(0.12 * u)))
        for hip, turn in ((-2.0, phase), (2.4, phase + math.pi)):
            leg(hip, turn, shade, dark)
    white = Image.new("RGB", (W, H), rgb("#eef3f8"))
    return Image.composite(white, img, snow.filter(ImageFilter.GaussianBlur(5 * S)))


def clouds(img):
    """High, thin overcast: streaks that flatten towards the horizon."""
    w, h = W // 16, H // 16
    m = Image.new("L", (w, h), 0)
    for y in range(int(h * 0.53)):
        far = 1 / (0.56 - y / h)  # how far off this band of sky is
        for x in range(w):
            u = (x / w - 0.5) * far
            v = noise(u * 1.1 + 4, far * 1.7) * 0.5 + noise(u * 2.6 + far, far * 4.1 + 8) * 0.3 + noise(u * 6 + 2, far * 9) * 0.2
            m.putpixel((x, y), int(255 * smooth(0.42, 0.78, v) * 0.75))
    m = m.filter(ImageFilter.GaussianBlur(1.2)).resize((W, H), Image.BICUBIC)
    return Image.composite(Image.new("RGB", (W, H), rgb("#dfe6ed")), img, m)


img = column(SKY)
if DAY:
    img = clouds(img)
if not DAY:
    d, rng = ImageDraw.Draw(img), random.Random(8)
    for _ in range(900):
        x, y, v = rng.random() * W, rng.random() * H * 0.46, rng.random() ** 3
        r = (1.2 + 2.6 * v) * S
        d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((62, 76, 116), (232, 240, 255), v))
    img = aurora(img)
land(img, 60, 150, 300)
if DAY:
    img = walkers(img)
land(img, 30, 60, 300, 2600)
land(img, DOOR_Z - 0.2, 30, 420, 3400)
img = hangar(img)
near = 3.2 * min(1, W / H * 1964 / 3024)  # a tall picture sees the ground closer in
land(img, near, DOOR_Z - 0.2, 420)
if not DAY:  # the doorway's glow in the cold air
    glow = Image.new("L", (W // 8, H // 8), 0)
    gx, gy = project(DOOR_X, height(DOOR_X, DOOR_Z) + 1.0, DOOR_Z)
    r = F * 2.4 / DOOR_Z
    ImageDraw.Draw(glow).ellipse([(gx - r) / 8, (gy - r * 0.8) / 8, (gx + r) / 8, (gy + r * 0.8) / 8], fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(r / 8 * 0.6)).resize((W, H), Image.BICUBIC)
    img = Image.composite(Image.new("RGB", (W, H), WARM), img, glow.point(lambda v: int(v * 0.55)))
img = img.resize((OW, OH), Image.LANCZOS)
rng = random.Random(11)
g = Image.frombytes("L", (OW, OH), rng.randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
img.save(OUT, quality=90)
print(OUT)
