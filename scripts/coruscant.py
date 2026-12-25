#!/usr/bin/env python3
"""Coruscant: down in the canyon between the towers, at night or by day.

    python3 scripts/coruscant.py [--day] OUT.jpg [W H]

Every tower is a solid in one 3D canyon that curves away to a great dome. It is
drawn far to near at double size, with haze laid between, then scaled down.
Seeded, Pillow only.
"""
import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

args = [a for a in sys.argv[1:] if a != "--day"]
DAY = "--day" in sys.argv
OUT = args[0] if args else "coruscant.jpg"
OW, OH = (int(args[1]), int(args[2])) if len(args) > 2 else (3024, 1964)
K = max(2, math.ceil(6048 / OW))   # a small picture is drawn as large as the default one, so nothing fine is lost
W, H = OW * K, OH * K
S = W / 6048                      # one unit of line width
F, CX, HZ = 0.62 * W, 0.47 * W, 0.46 * H


def rgb(v):
    return tuple(int(v[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    return tuple(int(p + (q - p) * t) for p, q in zip(a, b))


def mul(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c)


def ramp(stops, t):
    """The colour at t in a list of (place, colour)."""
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


NIGHT_LOOK = dict(
    sky=[(0, "#0a0a1c"), (0.16, "#1a1738"), (0.30, "#4a3456"), (0.40, "#a06a54"), (0.47, "#c08658"), (0.60, "#7a4d40"), (1, "#1c1522")],
    haze=[(0, "#14122a"), (0.25, "#2a2342"), (0.44, "#76504f"), (0.56, "#6d473f"), (0.75, "#3d2a38"), (1, "#1d1728")],
    stone=["#4d4674", "#3f3b66", "#5a4d76", "#454a6c", "#5f4f70"],
    thick=0.020, low=0.015, warm="#b0684c",
)
DAY_LOOK = dict(
    sky=[(0, "#5f8cc0"), (0.20, "#8fb0d2"), (0.36, "#e0d2ba"), (0.46, "#f8dca6"), (0.62, "#e2c9a4"), (1, "#a99a92")],
    haze=[(0, "#b4c4d8"), (0.28, "#cfc9c4"), (0.46, "#efd3a2"), (0.62, "#c9b199"), (1, "#85839a")],
    stone=["#b7b6ae", "#a6abb8", "#c9b8a6", "#abb2c2", "#c6b4a2"],
    thick=0.030, low=0.016, warm="#f0d2a0",
)
FAR = 46                          # the city ends here: nothing deeper is built or drawn
LOOK = DAY_LOOK if DAY else NIGHT_LOOK
HAZE = column(LOOK["haze"])
WINDOWS = [rgb(c) for c in ("#ffd79a", "#ffc878", "#ffe9c4", "#f3b765", "#dfe6ff")]


def middle(z):
    """Where the canyon's centre line runs at depth z."""
    return 2.3 * (1 - math.exp(-((z / 11) ** 1.6)))


def half(z):
    """Half the canyon's width at depth z: it opens towards the dome."""
    return 1.02 + 0.13 * z


def project(x, h, z):
    return CX + F * x / z, HZ - F * h / z


def light_on(nx, nz):
    """How much light a wall facing (nx, nz) takes."""
    if DAY:
        return 0.70 + 0.44 * max(0, -nx) + 0.10 * max(0, -nz)  # the sun is low on the left
    return 0.42 + 0.30 * max(0, nx) + 0.12 * max(0, -nx) + 0.14 * max(0, -nz)


def settle(x):
    """How strongly a wall at x shows its windows: the app's rail of faint names covers the right fifth."""
    t = max(0.0, min(1.0, (x / W - 0.74) / 0.08))
    return 1 - 0.68 * t * t * (3 - 2 * t)


def wall(d, lamps, a, b, h0, h1, k0, k1, stone, style, key):
    """One flat wall from plan point a to b, between two heights, with its windows."""
    (cx, cz), (ax, az), (bx, bz) = key[1], a, b

    def at(u, h):
        k = k0 + (k1 - k0) * (h - h0) / (h1 - h0)
        x, z = ax + (bx - ax) * u, az + (bz - az) * u
        return project(cx + (x - cx) * k, h, max(0.3, cz + (z - cz) * k))
    n = math.hypot(bx - ax, bz - az)
    nx, nz = (bz - az) / n, -(bx - ax) / n
    mx, mz = (ax + bx) / 2, (az + bz) / 2
    if nx * mx + nz * mz >= 0:  # faces away
        return
    xs = [at(0, h0)[0], at(1, h0)[0], at(0, h1)[0], at(1, h1)[0]]
    if max(xs) < 0 or min(xs) > W:
        return
    lit = light_on(nx, nz)
    calm = settle(max(0, min(xs)))
    stone = lerp(stone, rgb(LOOK["warm"]), min(0.34, 0.06 + mz * 0.035) * (max(0, -nx) * 1.6 if DAY else abs(nx)))  # walls along the canyon take its glow
    top, bottom = min(h1, HZ / F * max(az, bz) * 1.1), max(h0, -(H - HZ) / F * max(az, bz) * 1.1)
    if top <= bottom:
        return
    d.polygon([at(0, bottom), at(1, bottom), at(1, top), at(0, top)], fill=mul(stone, lit))
    storey, every, fill, wide = style
    px = F * storey / mz
    if px < 3.2:
        return
    r0 = random.Random(f"{key[0]}")
    ribs = max(1, round(n / r0.choice([0.11, 0.16, 0.24])))
    if px > 8:
        for i in range(ribs + 1):
            p, q = at(i / ribs, bottom), at(i / ribs, top)
            d.line([p, q], fill=mul(stone, lit * (1 - 0.28 * calm)), width=max(1, round(px * 0.07)))
            d.line([(p[0] + px * 0.07, p[1]), (q[0] + px * 0.07, q[1])], fill=mul(stone, lit * (1 + 0.18 * calm)), width=max(1, round(px * 0.04)))
    cells = max(1, round(n / wide))
    fin = r0.choice([0, 0, 1])  # some walls carry a lit seam from top to bottom
    if fin and not DAY and px > 5:
        u = r0.choice([0.25, 0.5, 0.75])
        box = [at(u - 0.012, bottom), at(u + 0.012, bottom), at(u + 0.012, top), at(u - 0.012, top)]
        d.polygon(box, fill=lerp(mul(stone, lit), mul(rgb("#ffc27a"), 0.55), calm))
        lamps.polygon(box, fill=int(70 * calm))
    for f in range(math.floor(bottom / storey), math.ceil(top / storey)):
        h = f * storey
        r = random.Random(f"{key[0]}/{f}")
        place = f % every
        if place == 0:  # a deep ledge: shadow under it, light along its lip
            if h > bottom and h + storey < top:
                for a0, a1, k in ((0, 0.6, 0.72 if DAY else 0.50), (0.6, 0.95, 0.94), (0.95, 1.08, 1.16 if DAY else 1.5)):
                    d.polygon([at(0, h + storey * a0), at(1, h + storey * a0), at(1, h + storey * a1), at(0, h + storey * a1)], fill=mul(stone, lit * (1 + (k - 1) * calm)))
            continue
        if h < bottom or h + storey > top:
            continue
        band = random.Random(f"{key[0]}/band{f // every}")
        glass = band.randint(1, max(1, every // 2))
        first = band.randint(1, every - glass)
        if not first <= place < first + glass:  # blank plates, with a seam now and then
            if px > 8 and r.random() < 0.6:
                d.line([at(0, h), at(1, h)], fill=mul(stone, lit * 0.82), width=max(1, round(px * 0.05)))
            if px > 14:
                for _ in range(2):
                    u, w = r.random() * 0.92, r.uniform(0.03, 0.10)
                    d.polygon([at(u, h), at(min(1, u + w), h), at(min(1, u + w), h + storey * 0.9), at(u, h + storey * 0.9)], fill=mul(stone, lit * (r.uniform(0.90, 1.08) if DAY else r.uniform(0.84, 1.14))))
            continue
        busy = fill * band.choice([0.2, 0.7, 1, 1.4])
        y0, y1 = h + storey * 0.12, h + storey * 0.88
        d.polygon([at(0, y0), at(1, y0), at(1, y1), at(0, y1)], fill=lerp(mul(stone, lit * (1 - 0.26 * calm)), rgb("#8ea4bb"), 0.45 * calm) if DAY else mul(stone, lit * (1 - 0.54 * calm)))
        run = 0
        for i in range(cells):
            run = run - 1 if run > 0 else (r.randint(1, 5) if r.random() < busy * 0.4 else 0)
            tone, dim = r.choice(WINDOWS), r.uniform(0.4, 1)
            u0, u1 = (i + 0.12) / cells, (i + 0.88) / cells
            if not run:
                continue
            box = [at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)]
            show = settle(box[0][0])
            if DAY:
                d.polygon(box, fill=lerp(mul(stone, lit * (1 - 0.26 * calm)), (250, 238, 212) if nx < 0 else (176, 194, 212), 0.75 * dim * show))
            else:
                d.polygon(box, fill=lerp(mul(stone, lit * (1 - 0.54 * calm)), mul(tone, dim), show))
                lamps.polygon(box, fill=int(150 * dim * show))


def ring(cx, cz, r, sides, turn=0.0):
    return [(cx + r * math.sin(turn + 2 * math.pi * i / sides), cz - r * math.cos(turn + 2 * math.pi * i / sides)) for i in range(sides)]


def tower(d, lamps, plan, parts, stone, style, key):
    """A solid: its plan (corners in order, seen from above) carried up through parts (bottom, top, scale, scale)."""
    cx, cz = sum(p[0] for p in plan) / len(plan), sum(p[1] for p in plan) / len(plan)
    for n, (h0, h1, k0, k1) in enumerate(parts):
        sides = sorted(range(len(plan)), key=lambda i: -(plan[i][1] + plan[(i + 1) % len(plan)][1]))
        for i in sides:
            wall(d, lamps, plan[i], plan[(i + 1) % len(plan)], h0, h1, k0, k1, stone, style, (f"{key}/{n}/{i}", (cx, cz)))
        if h1 < 0:  # its roof, seen from above
            d.polygon([project(cx + (x - cx) * k1, h1, max(0.3, cz + (z - cz) * k1)) for x, z in plan], fill=mul(stone, 0.8 if not DAY else 1.15))


def build():
    """The city: a list of (depth, draw) for every tower, both sides of the canyon and the rows behind."""
    out = []
    rng = random.Random(77)
    for side in (-1, 1):
        for row in range(4):
            z = 1.25 + row * 0.5
            i = 0
            while z < FAR:
                deep = rng.uniform(0.7, 1.5) * (1 + z * 0.045)
                across = rng.uniform(0.6, 1.2) * (1 + z * 0.045)
                zc = z + deep / 2
                back = row * 1.5 * (1 + zc * 0.045) + (rng.uniform(0, 0.28) if row == 0 else rng.uniform(-0.3, 0.3))
                xc = middle(zc) + side * (half(zc) + back + across / 2)
                tall = (rng.choice([-0.7, -0.2, 0.3, 0.7, 1.1, 2.1]) + rng.uniform(-0.2, 0.3) + row * 0.30) * (1 + zc * 0.06)
                if zc > 12:
                    tall *= 0.62
                if row == 0 and zc < 3.2:
                    tall = 4
                kind = rng.choice("bboorrs")
                if row == 0 and zc < 2.4:
                    kind = "b"
                stone = rgb(rng.choice(LOOK["stone"]))
                storey = rng.choice([0.028, 0.034, 0.042]) * (1 + zc * 0.045)
                style = (storey, rng.choice([7, 9, 13]), rng.choice([0.3, 0.5, 0.75]), storey * rng.choice([0.45, 0.7, 1.2]))
                if row == 0 and zc < 3.2:  # the towers at the picture's edges, behind the sidebar and the rail
                    style = (0.030, 13, 0.22, 0.020)
                if kind == "b":
                    a, b = across / 2, deep / 2 * 0.94
                    plan = [(xc - a, zc - b), (xc + a, zc - b), (xc + a, zc + b), (xc - a, zc + b)]
                elif kind == "o":
                    plan = ring(xc, zc, min(across, deep) * 0.54, 8, math.pi / 8)
                else:
                    plan = ring(xc, zc, min(across, deep) * 0.5, 28)
                parts, base = [], -60
                steps = rng.choice([1, 2, 3])
                for n in range(steps):
                    up = tall - (steps - 1 - n) * rng.uniform(0.25, 0.5) * (1 + zc * 0.04)
                    k = 1 - 0.2 * n
                    parts.append((base, up, k, k * (0.94 if n == steps - 1 else 1)))
                    base = up
                if kind == "s":  # a spire: drawn in towards the top, with a needle
                    size = 1 + zc * 0.05
                    tall = max(tall, 0.5) + 0.7 * size
                    parts = [(-60, tall - 1.5 * size, 0.9, 0.86), (tall - 1.5 * size, tall - 0.5 * size, 0.74, 0.50), (tall - 0.5 * size, tall, 0.40, 0.26), (tall, tall + 0.9 * size, 0.07, 0.01)]
                elif rng.random() < 0.4:
                    parts.append((tall, tall + rng.uniform(0.3, 0.9) * (1 + zc * 0.05), 0.07, 0.01))
                if zc < FAR:
                    out.append((zc, plan, parts, stone, style, f"{side}{row}{i}"))
                z += deep * rng.uniform(1.0, 1.25)
                i += 1
    for i in range(150):  # the low city across the canyon's end, at the dome's feet
        z = rng.uniform(26, 50)
        x, size = rng.uniform(-9, 9) + middle(z), rng.uniform(0.5, 1.3)
        top = -z * rng.uniform(0.012, 0.05) - rng.uniform(0, 1.2)
        plan = ring(x, z, size, 8, math.pi / 8) if rng.random() < 0.5 else [(x - size, z - size), (x + size, z - size), (x + size, z + size), (x - size, z + size)]
        parts = [(-60, top, 1, 1)] + ([(top, top + rng.uniform(0.6, 1.8), 0.12, 0.03)] if rng.random() < 0.3 else [])
        stone = rgb(rng.choice(LOOK["stone"]))
        if z < FAR:
            out.append((z, plan, parts, stone, (0.12, 7, 0.8, 0.10), f"far{i}"))
    return sorted(out, key=lambda t: -t[0])


def dome(img):
    """The great dome that closes the canyon: a shallow cap on a flared drum."""
    z, r = 60, 13
    x = 0
    d = ImageDraw.Draw(img)
    cx, _ = project(x, 0, z)
    R = F * r / z
    y = HZ - 0.048 * W
    dark, pale = (rgb("#2c2140"), rgb("#ffcf98")) if not DAY else (rgb("#8d8794"), rgb("#fff3d8"))
    n = 90
    for i in range(n):  # drum, flaring up to the cap's rim
        u0, u1 = -1 + 2 * i / n, -1 + 2 * (i + 1) / n
        k = 0.5 + 0.5 * math.cos((u0 - 0.15) * 1.5)
        d.polygon([(cx + R * 0.74 * u0, HZ + R), (cx + R * 0.74 * u1 + 1, HZ + R), (cx + R * 0.80 * u1 + 1, y), (cx + R * 0.80 * u0, y)], fill=lerp(dark, pale, 0.5 * k))

    def edge(u, t):  # a point on the cap: u across, t up
        return cx + R * u * max(0.0, 1 - t ** 2.1) ** 0.62, y - R * 0.40 * t
    for i in range(n):  # lit from the glow beyond, brightest low on the left
        u0, u1 = math.sin(-math.pi / 2 + math.pi * i / n), math.sin(-math.pi / 2 + math.pi * (i + 1) / n)
        k = 0.16 + 0.62 * math.exp(-((u0 + 0.62) / 0.40) ** 2)
        for j in range(24):
            a, b = j / 24, (j + 1) / 24
            e = [edge(u0, a), edge(u1, a), edge(u1, b), edge(u0, b)]
            e = [(px + (1 if m in (1, 2) else 0), py - (1 if m > 1 else 0)) for m, (px, py) in enumerate(e)]
            d.polygon(e, fill=lerp(dark, pale, k + 0.18 * a))
    for i in range(-8, 9):  # ribs
        u = math.sin(i / 8 * 1.5)
        pts = [edge(u, j / 30) for j in range(31)]
        d.line(pts, fill=lerp(dark, pale, 0.28), width=max(1, round(3 * S)))
    d.rectangle([cx - R * 1.04, y - 2 * S, cx + R * 1.04, y + 12 * S], fill=lerp(dark, pale, 0.9))
    d.rectangle([cx - R * 1.04, y + 12 * S, cx + R * 1.04, y + 26 * S], fill=mul(dark, 0.8))
    d.line([(cx, y - R * 0.40), (cx, y - R * 0.56)], fill=lerp(dark, pale, 0.5), width=max(2, round(7 * S)))
    rim = [edge(math.cos(math.pi * i / 80), 0)[0] for i in (0, 80)]
    d.line([(rim[0], y), (rim[1], y)], fill=pale, width=max(1, round(5 * S)))
    if not DAY:
        rng = random.Random(5)
        for row in range(5):
            for i in range(60):
                if rng.random() < 0.55:
                    u = -0.76 + 1.52 * i / 59
                    px, py = cx + R * u, y + (44 + row * 34) * S
                    d.rectangle([px, py, px + 7 * S, py + 12 * S], fill=mul(rng.choice(WINDOWS), rng.uniform(0.6, 1)))


# ---- Traffic: (side offset, height, craft per unit, colours)
WHITE, AMBER = ("#fff1d6", "#ffffff", "#ffe2b0"), ("#ffb04a", "#ff9c38", "#ffc56e")
LANES = [(-0.45, 0.42, 46, WHITE), (0.40, 0.66, 46, AMBER), (0.46, -0.72, 50, WHITE), (-0.36, -0.62, 50, AMBER), (0.05, -1.25, 50, WHITE)]


def traffic(img, z0, z1):
    """The craft on every lane between two depths: ordered files of lights, each with a trail along its path."""
    pic = Image.new("RGB", (W, H))
    d, day = ImageDraw.Draw(pic), ImageDraw.Draw(img)
    for n, (off, h, rate, tones) in enumerate(LANES):

        def at(q, dx, dh):
            return project(middle(q) + off * half(q) * 0.8 + dx * (1 + q * 0.05), h * (1 + q * 0.03) + dh * (1 + q * 0.03), q)
        for row in range(3):
            r = random.Random(f"lane{n}/{row}")
            dx, dh = (row - 1) * 0.034, (row % 2) * 0.020
            z = 0.2 + r.random() * 0.1
            while z < 30:
                tone, long, dim = rgb(r.choice(tones)), r.uniform(0.10, 0.34) * (1 + z * 0.03), r.uniform(0.45, 1) * max(0, min(1, 1.5 - z / 20))
                z += (r.expovariate(rate / 3) + 0.05) * (1 + z * 0.03)
                if not z0 <= z < z1:
                    continue
                size = max(1.9 * S, min(11 * S, F * 0.0026 / z))
                pts = [at(z + long * k / 5, dx, dh) for k in range(6)]
                if DAY:  # a small hull, its sunlit top over a darker belly
                    if r.random() < 0.5:
                        (x, y), (u, v) = at(z, dx, dh), at(z + 0.045 * (1 + z * 0.03), dx, dh)
                        w = max(1, round(size * 2.2))
                        day.line([(x, y + w * 0.5), (u, v + w * 0.5)], fill=lerp(rgb("#4d4a5c"), rgb("#e8d4b0"), min(0.8, z / 24)), width=w)
                        day.line([(x, y), (u, v)], fill=lerp(rgb("#f4f1ea"), rgb("#fbe6bd"), min(1, z / 24)), width=max(1, w // 2))
                    continue
                for k in range(5):
                    d.line([pts[k], pts[k + 1]], fill=mul(tone, dim * 0.85 * (1 - k / 5) ** 1.3), width=max(1, round(size * 1.5)))
                x, y = pts[0]
                d.ellipse([x - size * 1.3, y - size, x + size * 1.3, y + size], fill=mul(tone, dim))
    if DAY:
        return img
    soft = pic.resize((W // 4, H // 4), Image.BOX).filter(ImageFilter.GaussianBlur(6 * S)).resize((W, H), Image.BICUBIC)
    return ImageChops.add(ImageChops.lighter(img, pic), soft.point(lambda v: min(255, int(v * 1.5))))


def fog(img, dz):
    """Lay dz of haze over the picture so far, thicker down in the depths."""
    m = Image.new("L", (1, 256))
    for y in range(256):
        deep = max(0, (y / 255 - 0.46) / 0.54)
        m.putpixel((0, y), int(255 * (1 - math.exp(-dz * (LOOK["thick"] + LOOK["low"] * 4 * deep)))))
    return Image.composite(HAZE, img, m.resize((W, H), Image.BICUBIC))


img = column(LOOK["sky"])
if not DAY:
    d, rng = ImageDraw.Draw(img), random.Random(3)
    for _ in range(420):
        x, y, v = rng.random() * W, rng.random() ** 1.5 * H * 0.30, rng.random() ** 3
        r = (1.3 + 2.4 * v) * S
        d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((60, 58, 92), (225, 225, 250), v))
halo = Image.new("L", (W // 8, H // 8), 0)
ImageDraw.Draw(halo).ellipse([(CX - 0.30 * W) / 8, (HZ - 0.15 * W) / 8, (CX + 0.30 * W) / 8, (HZ + 0.10 * W) / 8], fill=200 if not DAY else 170)
halo = halo.filter(ImageFilter.GaussianBlur(0.05 * W / 8)).resize((W, H), Image.BICUBIC)
img = Image.composite(Image.new("RGB", (W, H), rgb("#f0a468") if not DAY else rgb("#ffecc0")), img, halo)
if DAY:
    rng, veil = random.Random(21), Image.new("L", (W // 8, H // 8), 0)
    d = ImageDraw.Draw(veil)
    for _ in range(26):
        x, y, w = rng.random() * W / 8, rng.uniform(0.03, 0.30) * H / 8, rng.uniform(0.06, 0.20) * W / 8
        for _ in range(14):
            q, t = x + rng.uniform(-w, w), y + rng.uniform(-0.008, 0.008) * H / 8
            e = rng.uniform(0.2, 0.6) * w
            d.ellipse([q - e, t - e * 0.06, q + e, t + e * 0.06], fill=rng.randint(60, 150))
    veil = veil.filter(ImageFilter.GaussianBlur(0.0022 * W / 2)).resize((W, H), Image.BICUBIC)
    img = Image.composite(Image.new("RGB", (W, H), rgb("#fbf3e6")), img, veil.point(lambda v: int(v * 0.8)))
dome(img)
img = fog(img, 1)
city = build()
cuts = [FAR, 38, 31, 25, 20, 16, 12.5, 9.8, 7.6, 5.9, 4.5, 3.4, 2.5, 0]
for far, near in zip(cuts, cuts[1:]):
    lamps = Image.new("L", (W, H), 0)
    d, ld = ImageDraw.Draw(img), ImageDraw.Draw(lamps)
    for z, *rest in city:
        if near <= z < far:
            tower(d, ld, *rest)
    if not DAY:
        small = lamps.resize((W // 4, H // 4), Image.BOX).filter(ImageFilter.GaussianBlur(5 * S)).resize((W, H), Image.BICUBIC)
        img = Image.composite(Image.new("RGB", (W, H), rgb("#ffb866")), img, small.point(lambda v: int(v * 0.5)))
    img = traffic(img, near, far)
    if near:
        img = fog(img, min(2.6, far - near))

img = img.resize((OW, OH), Image.LANCZOS)
rng = random.Random(11)
g = Image.frombytes("L", (OW, OH), rng.randbytes(OW * OH)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
img.save(OUT, quality=90)
print(OUT)
