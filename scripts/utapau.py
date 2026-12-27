"""Render an original sinkhole-city wallpaper: at night, from a ledge part-way
down inside a round sinkhole whose wall wraps from one edge of the picture to
the other. The city is carved into the rock in curved tiers of lit galleries,
with halls hanging down between them like stalactites and landing platforms
reaching out on brackets of rock. Moonlight comes over the left rim and falls
on the right wall; mist lies in the bottom.

The wall is drawn flat, unrolled (angle across, height down), then wrapped on
to the inside of a cylinder; ledges and platforms are projected over it in the
same perspective.

With --day the viewpoint changes: on a bluff at noon, looking down into the
same city in one great sinkhole, and out over the cracked plain to more of
them, weathered rock pinnacles and layered mesas.

Usage: python3 scripts/utapau.py [--day] OUT.jpg [WIDTH HEIGHT]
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


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def ramp(stops, t):
    t = max(0.0, min(1.0, t)) * (len(stops) - 1)
    i = min(int(t), len(stops) - 2)
    return lerp(rgb(stops[i]), rgb(stops[i + 1]), t - i)


def solid(c):
    return Image.new("RGB", (W, H), c)


def mask_poly(pts, blur=0):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m


def noise(rng, size, cells):
    """Smooth value noise: seeded random grids (across, down, weight) scaled up and averaged."""
    acc, tot = None, 0
    for nx, ny, k in cells:
        g = Image.frombytes("L", (nx, ny), rng.randbytes(nx * ny)).resize(size, Image.BICUBIC)
        tot += k
        acc = g if acc is None else Image.blend(acc, g, k / tot)
    return ImageOps.autocontrast(acc, 1)


def bedded(rng, size, full):
    """Beds of rock: uneven layers, each with a broken lower lip, a lit upper
    edge and a shadow under it. It is laid out at `full`, the size at the
    default width, so every output size takes the same draws from rng and
    what is drawn after it lands in the same place."""
    tw, th = full
    im = Image.new("L", size, 128)
    b = ImageDraw.Draw(im)

    def line(pts, dy, fill, width):
        b.line([(x * S, (y + dy) * S) for x, y in pts], fill=fill, width=max(1, int(width * S)))
    y = -20
    while y < th:
        step = rng.choice([7, 11, 16, 24, 40, 60]) * rng.uniform(0.7, 1.3)
        v = rng.randint(96, 158)
        ph = [rng.uniform(0, 6) for _ in range(3)]
        pts, off, x = [], 0, 0
        while x <= tw + 12:
            if rng.random() < 0.10:
                off = rng.uniform(-0.35, 0.35) * step
            wave = 9 * math.sin(x / 430 + ph[0]) + 4 * math.sin(x / 120 + ph[1])
            pts.append((x, y + off + wave + rng.uniform(-1.2, 1.2)))
            x += rng.uniform(6, 22)
        b.polygon([(x * S, y * S) for x, y in pts] + [size, (0, size[1])], fill=v)
        line(pts, -2, max(0, v - 62), rng.uniform(2, 5))
        line(pts, 2, min(255, v + 34), 2.2)
        y += step
    for _ in range(170):  # cracks down through the beds
        x, y0 = rng.uniform(0, tw), rng.uniform(0, th)
        drop = rng.uniform(40, 260)
        pts = []
        for i in range(12):
            pts.append((x, y0 + drop * i / 11))
            x += rng.uniform(-7, 7)
        line(pts, 0, rng.randint(40, 85), rng.uniform(1.5, 4))
    return im.filter(ImageFilter.GaussianBlur(0.9 * S))


# ---- Day: the plateau at noon, seen from a bluff. Runs and exits before the
# night code below.
def day():
    rng = random.Random(7)
    hz, f = H * 0.315, 0.60 * W  # horizon and focal length; the eye is 1 unit above the plain
    sun = math.radians(-138)     # where the sun stands, off straight ahead: behind the left shoulder
    climb = math.tan(math.radians(43))

    def ground(x, z):
        return W / 2 + f * x / z, hz + f / z

    def shadow(img, pts, k, blur):
        return Image.composite(solid(rgb("#4a3a3c")), img, mask_poly(pts, blur).point(lambda v: int(v * k)))

    # Sky: deep at the top, dusty at the horizon, thin high cloud.
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    for y in range(int(hz) + 4):
        d.line([(0, y), (W, y)], fill=ramp(["#6f9dc0", "#9dbdd0", "#cfd8d4", "#ecdfc4"], (y / hz) ** 1.15))
    cloud = noise(rng, (W, H), [(5, 34, 4), (11, 70, 3), (30, 160, 1.5)])
    cloud = cloud.point(lambda v: max(0, int((v - 138) * 1.5)))
    thin = Image.new("L", (100, 1))  # thinner toward the right end, where the rail's faint idle cards sit over it
    for i in range(100):
        q = min(1.0, max(0.0, (i / 99 - 0.62) / 0.15))
        thin.putpixel((i, 0), int(255 * (1 - 0.30 * q * q * (3 - 2 * q))))
    cloud = ImageChops.multiply(cloud, thin.resize((W, H), Image.BICUBIC))
    img = Image.composite(solid((250, 244, 232)), img, cloud)

    # Far mesas: bedded rock, hazed toward the sky.
    beds = bedded(rng, (W, H), (3024, 1964))
    for base, tall, lit, dim, haze in [(hz + 3 * S, 0.075, "#d8bf9a", "#94796a", 0.50),
                                       (hz + 9 * S, 0.038, "#d9b586", "#7f5f4a", 0.26)]:
        pts = [(-10, base)]
        x = rng.uniform(-0.05, 0.05) * W
        while x < W:
            w, h = rng.uniform(0.07, 0.20) * W, H * tall * rng.uniform(0.35, 1.0)
            x1 = x + w
            pts += [(x, base), (x + 0.010 * W, base - h * 0.45), (x + 0.015 * W, base - h * 0.95)]
            for i in range(1, 9):
                pts.append((x + 0.015 * W + (w - 0.03 * W) * i / 9, base - h * rng.uniform(0.93, 1.0)))
            pts += [(x1 - 0.014 * W, base - h * 0.93), (x1 - 0.009 * W, base - h * 0.4), (x1, base)]
            x = x1 + rng.uniform(0.02, 0.16) * W
        rock = ImageOps.colorize(beds.resize((W, H // 3)).resize((W, H)), dim, lit)
        rock = Image.blend(rock, solid((226, 218, 200)), haze)
        img.paste(rock, mask=mask_poly(pts + [(W + 10, base), (W + 10, base + 6 * S), (-10, base + 6 * S)], 0.8 * S))

    # The plain, laid flat and seen in perspective: bedrock, drifted sand and wind streaks.
    n = 2048
    sand = noise(rng, (n, n), [(6, 5, 5), (16, 12, 4), (50, 34, 2.5), (30, 120, 1.2), (190, 150, 1.6),
                               (700, 700, 1.2)])
    pd = ImageDraw.Draw(sand)
    for _ in range(420):  # cracks between slabs
        x, y = rng.uniform(0, n), rng.uniform(0, n)
        a, p = rng.uniform(0, 6.3), []
        for _ in range(rng.randint(4, 12)):
            p.append((x, y))
            a += rng.uniform(-0.7, 0.7)
            x += 16 * math.cos(a)
            y += 11 * math.sin(a)
        pd.line(p, fill=rng.randint(40, 95), width=rng.choice([1, 1, 2]))
    plain = ImageOps.colorize(sand.filter(ImageFilter.GaussianBlur(0.7)), "#93734f", "#dcc498", "#bb9d72")
    zn, zf = f / (H - hz), 70.0
    u_of = lambda x: n / 2 + x * n / 13
    v_of = lambda z: n * (1 - math.log(z / zn) / math.log(zf / zn))
    quads = []
    rows = [int(hz + f / zf) + 1]
    while rows[-1] < H:
        rows.append(min(H, rows[-1] + max(2, int((rows[-1] - hz) * 0.03))))
    for y0, y1 in zip(rows, rows[1:]):
        z0, z1 = f / (y0 - hz), f / (y1 - hz)
        a, b = W / 2 / f * z0, W / 2 / f * z1
        ka, kb = min(a, 6.4), min(b, 6.4)
        quads.append(((0, y0, W, y1),
                      (u_of(-ka), v_of(z0), u_of(-kb), v_of(z1), u_of(kb), v_of(z1), u_of(ka), v_of(z0))))
    flat = plain.transform((W, H), Image.MESH, quads, Image.BICUBIC)
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).rectangle([0, rows[0], W, H], fill=255)
    far = Image.new("RGB", (W, H), rgb("#d9c7a2"))
    ImageDraw.Draw(m).rectangle([0, 0, W, int(hz + 2 * S)], fill=0)
    fade = Image.new("L", (1, H), 0)
    for y in range(H):
        fade.putpixel((0, y), int(255 * (1 - min(1.0, max(0.0, (y - hz) / H - 0.018) / 0.12)) ** 2) if y > hz else 0)
    land = Image.composite(far, Image.composite(flat, far, m), fade.resize((W, H)))
    under = Image.new("L", (W, H), 0)
    ImageDraw.Draw(under).rectangle([0, int(hz + 4 * S), W, H], fill=255)
    img = Image.composite(land, img, under)

    def sinkhole(img, cx, cz, r, deep, seed, city, decks=()):
        """A round shaft in the plain. Its wall is drawn unrolled, lit by the sun
        with the rim's own shadow curving across it, then wrapped into place a
        hair outside the broken rim, so rock shows in every notch. City is a
        list of hanging halls (angle, top, bottom, half-width) and decks one of
        landing platforms (angle, depth, radius), all in parts of r."""
        g = random.Random(seed)
        t = 1.15 * f / cz
        top = 0.16 * r
        span = 2.25  # past a half turn: from outside, the eye sees round behind the near corners
        size = (int(2 * span * r * t), int((deep + top) * t))
        tx = lambda a: (a + span) * r * t
        ty = lambda h: (h + top) * t  # h is depth below the plain
        strata = bedded(g, size, (int(2 * span * r * t / S), int((deep + top) * t / S)))
        tone = Image.blend(strata, noise(g, size, [(26, 4, 5), (60, 10, 3), (300, 160, 2)]), 0.42)
        tone = tone.point(lambda v: max(0, min(255, int((v - 128) * 1.3 + 130))))
        bright = ImageOps.colorize(tone, "#8d5f3a", "#f7dfb0", "#d6a874")
        dim = ImageOps.colorize(tone, "#33262c", "#947765", "#654d48")
        cave = Image.new("L", size, 0)
        cd = ImageDraw.Draw(cave)
        ledge = Image.new("L", size, 0)
        ld = ImageDraw.Draw(ledge)
        cast = Image.new("L", size, 0)
        sd = ImageDraw.Draw(cast)
        if city:
            tall = r * 0.075
            h = r * 0.20
            while h < deep:
                a = -span + g.uniform(0, 0.15)
                while a < span:
                    run = g.uniform(0.16, 0.55)
                    if g.random() < 0.78:
                        x0, x1, y1, gp = tx(a), tx(a + run), ty(h), tall * t
                        roof = []
                        for i in range(15):
                            arch = abs(math.sin(math.pi * i / 14)) ** 0.3 * 0.9
                            roof.append((x0 + (x1 - x0) * i / 14, y1 - gp * (arch + g.uniform(-0.05, 0.05))))
                        cd.polygon([(x0, y1)] + roof + [(x1, y1)], fill=150)
                        x = x0 + gp * 0.4  # doorways, darker than the cave's own shade
                        while x < x1 - gp * 0.5:
                            w = gp * g.uniform(0.16, 0.34)
                            if g.random() < 0.8:
                                cd.pieslice([x, y1 - gp * 0.66, x + w, y1 - gp * 0.66 + w], 180, 360, fill=250)
                                cd.rectangle([x, y1 - gp * 0.66 + w / 2, x + w, y1], fill=250)
                            x += w * g.uniform(1.5, 2.2)
                        lip = gp * g.uniform(0.20, 0.34)
                        sd.polygon([(x0, y1 + lip), (x1, y1 + lip), (x1 + gp * 0.5, y1 + gp * 0.85),
                                    (x0 + gp * 0.5, y1 + gp * 0.85)], fill=190)
                        edge = [(x0 - gp * 0.2 + (x1 - x0 + gp * 0.4) * i / 20, y1 + lip * g.uniform(0.85, 1.1))
                                for i in range(21)]
                        ld.polygon([(x0 - gp * 0.1, y1)] + edge + [(x1 + gp * 0.1, y1)], fill=255)
                    a += run + g.uniform(0.03, 0.08)
                h += tall * g.uniform(1.9, 2.5)
        for a, h, q in decks:  # the shadow each landing platform throws on the wall
            sd.ellipse([tx(a - q * 0.5), ty((h + 0.04) * r), tx(a + q * 2.0), ty((h + q * 2.1) * r)], fill=225)
        halls = Image.new("L", size, 0)
        hm = Image.new("L", size, 0)
        if city:
            hd, hk = ImageDraw.Draw(halls), ImageDraw.Draw(hm)
            for a, h0, h1, hw in city:
                c, y0, y1 = tx(a), ty(h0 * r), ty(h1 * r)
                prof = []
                for i in range(41):
                    q = i / 40
                    flare = 0.8 + 0.75 * (1 - min(1, q / 0.13)) ** 2 + 0.18 * math.sin(min(1, q / 0.7) * math.pi)
                    w = hw * r * t * flare * (1 + 0.04 * math.sin(q * 17 + c / S)) * max(0.02, 1 - q ** 2.6) ** 0.9
                    prof.append((y0 + (y1 - y0) * q, w))
                poly = [(c - w, y) for y, w in prof] + [(c + w, y) for y, w in reversed(prof)]
                sd.polygon([(x + hw * r * t * 0.9, y + hw * r * t * 0.7) for x, y in poly], fill=220)
                cd.polygon(poly, fill=0)
                ld.polygon(poly, fill=0)
                hk.polygon(poly, fill=255)
                for (ya, wa), (yb, wb) in zip(prof, prof[1:]):
                    for j in range(30):
                        s = -1 + j / 15
                        v = int(255 * max(0.12, math.cos((s + 0.45) * 1.15)) * (0.86 if j % 5 == 0 else 1))
                        hd.polygon([(c + wa * s, ya), (c + wa * (s + 0.07), ya),
                                    (c + wb * (s + 0.07), yb + 1), (c + wb * s, yb + 1)], fill=v)
                y = y0 + (y1 - y0) * 0.14
                while y < y0 + (y1 - y0) * 0.85:
                    w = prof[int((y - y0) / (y1 - y0) * 40)][1]
                    k = max(2, int(w / (11 * S)))
                    busy = g.choice([0, 0.35, 0.6, 0.8])
                    for j in range(k):
                        if g.random() < busy:
                            q = c + w * (-0.78 + 1.56 * (j + 0.5) / k)
                            hd.rectangle([q - 2 * S, y, q + 2 * S, y + 11 * S], fill=10)
                    y += 11 * S * g.uniform(2.6, 4.6)
        lit = Image.new("L", size, 0)
        pts = []
        for i in range(160):
            a = -span + 2 * span * i / 159
            reach = max(-top, 2 * r * math.cos(a - sun - math.pi) * climb)
            pts.append((tx(a), ty(reach + 0.02 * r * math.sin(a * 19))))
        ImageDraw.Draw(lit).polygon(pts + [(size[0], 0), (0, 0)], fill=255)
        cast = ImageChops.subtract(cast.filter(ImageFilter.GaussianBlur(4 * S)), hm)
        lit = ImageChops.multiply(lit.filter(ImageFilter.GaussianBlur(5 * S)), ImageChops.invert(cast))
        face = Image.new("L", (64, 1))
        for i in range(64):
            a = -span + 2 * span * i / 63
            face.putpixel((i, 0), int(255 * max(0.0, min(1.0, 0.35 + 0.75 * math.cos(a - sun - math.pi)))))
        lit = ImageChops.multiply(lit, face.resize(size, Image.BICUBIC))
        wall = Image.composite(bright, dim, lit)
        lips = Image.composite(Image.new("RGB", size, rgb("#f1d7a8")), Image.new("RGB", size, rgb("#80695d")), lit)
        wall = Image.composite(lips, wall, ledge.filter(ImageFilter.GaussianBlur(0.8 * S)))
        wall = Image.composite(Image.new("RGB", size, rgb("#2a1c1c")), wall,
                               cave.filter(ImageFilter.GaussianBlur(0.8 * S)))
        halls = Image.blend(halls, ImageChops.multiply(halls, tone.point(lambda v: min(255, 70 + v))), 0.8)
        hall = Image.composite(ImageOps.colorize(halls, "#3d2820", "#f0d2a0", "#b98d62"),
                               ImageOps.colorize(halls, "#1b1418", "#8d7466", "#564440"), lit)
        wall.paste(hall, mask=hm.filter(ImageFilter.GaussianBlur(0.8 * S)))
        sink = Image.new("L", (1, 64))  # the light gives out on the way down
        for i in range(64):
            sink.putpixel((0, i), int(255 * min(1, max(0, (i / 63 - 0.20) / 0.62)) ** 1.15 * 0.86))
        wall = Image.composite(Image.new("RGB", size, rgb("#2b2733")), wall, sink.resize(size, Image.BICUBIC))

        # The rim: a broken circle on the plain.
        ph = [g.uniform(0, 6) for _ in range(4)]
        rim = []
        for i in range(360):
            a = math.radians(i)
            q = r * (1 + 0.018 * math.sin(a * 5 + ph[0]) + 0.012 * math.sin(a * 13 + ph[1])
                     + 0.006 * math.sin(a * 31 + ph[2]) + g.uniform(-0.004, 0.004))
            rim.append((cx + q * math.sin(a), cz + q * math.cos(a)))
        mouth = [ground(x, z) for x, z in rim]
        lip = [ground(cx + (x - cx) * 1.07, cz + (z - cz) * 1.07) for x, z in rim]
        img = Image.composite(solid(rgb("#e8d3a8")), img, mask_poly(lip, 9 * S * 3 / cz).point(lambda v: int(v * 0.62)))
        x0, x1 = min(p[0] for p in mouth) - 3, max(p[0] for p in mouth) + 3
        quads, k = [], 260

        def src(x):
            s = (x - W / 2) / f  # the sight line x = s z meets the circle at its far side
            A, B, Q = 1 + s * s, -2 * (cx * s + cz), cx * cx + cz * cz - (r * 1.05) ** 2
            z = (-B + math.sqrt(max(0.0, B * B - 4 * A * Q))) / (2 * A)
            a = math.atan2(s * z - cx, z - cz)
            return tx(a), ty((0 - hz) * z / f - 1), ty((H - hz) * z / f - 1)
        for i in range(k):
            a, b = round(x0 + (x1 - x0) * i / k), round(x0 + (x1 - x0) * (i + 1) / k)
            a, b = max(0, a), min(W, b)
            if b <= a:
                continue
            (ua, ta, ba), (ub, tb, bb) = src(a), src(b)
            quads.append(((a, 0, b, H), (ua, ta, ua, ba, ub, bb, ub, tb)))
        shaft = wall.transform((W, H), Image.MESH, quads, Image.BICUBIC)
        big = shaft.resize((W * 2, H * 2)) if decks else shaft  # drawn double size, for clean edges
        dd = ImageDraw.Draw(big)

        def spot(a, q, h):
            x, z = cx + q * r * math.sin(a), cz + q * r * math.cos(a)
            return W + 2 * f * x / z, 2 * hz + 2 * f * (1 + h * r) / z
        for a, h, q in decks:  # landing platforms, each on a bracket of rock
            sunny = 2 * math.cos(a - sun - math.pi) * climb > h
            shades = ("#f2dcb0", "#a87e56", "#4b342b") if sunny else ("#a08a7a", "#5c4a44", "#2c2023")
            floor, side, dk = [rgb(v) for v in shades]
            c = 1 - q - 0.02

            def ring(k, h1):
                ox, oz = cx + c * r * math.sin(a), cz + c * r * math.cos(a)
                pts = []
                for i in range(64):
                    b = 2 * math.pi * i / 64
                    x, z = ox + k * r * math.cos(b), oz + k * r * math.sin(b)
                    pts.append((W + 2 * f * x / z, 2 * hz + 2 * f * (1 + h1 * r) / z))
                return pts
            for u0, u1, col in ((-0.75, 0.1, lerp(dk, side, 0.8)), (0.1, 0.75, dk)):
                p = [spot(a + u * q * (1 - i / 8) ** 1.4, c + (1 - c) * (i / 8) ** 0.6, h + q * (0.1 + 1.5 * i / 8))
                     for u, steps in ((u0, range(9)), (u1, range(8, -1, -1))) for i in steps]
                dd.polygon(p, fill=col)
            for i in range(9):
                dd.polygon(ring(q * (0.80 + 0.025 * i), h + q * 0.24 * (1 - i / 8)), fill=lerp(dk, side, i / 8))
            dd.polygon(ring(q, h), fill=floor)
            dd.polygon(ring(q * 0.84, h), fill=lerp(floor, side, 0.22))
            dd.polygon(ring(q * 0.50, h), fill=lerp(floor, side, 0.45))
            dd.polygon(ring(q * 0.43, h), fill=lerp(floor, side, 0.22))
        if decks:
            shaft = big.resize((W, H), Image.LANCZOS)
            # Sunlit dust hangs at the right end, where the rail's faint idle cards sit over it.
            dust = Image.new("L", (100, 1))
            for i in range(100):
                q = min(1.0, max(0.0, (i / 99 - 0.70) / 0.12))
                dust.putpixel((i, 0), int(255 * 0.62 * q * q * (3 - 2 * q)))
            shaft = Image.composite(solid(rgb("#d9b78a")), shaft, dust.resize((W, H), Image.BICUBIC))
        return Image.composite(shaft, img, mask_poly(mouth, 0.9 * S))

    # Each is (across, away, radius, depth, seed, city, decks), far to near: city
    # and decks are lists, laid out as sinkhole() says.
    holes = [
        (-5.2, 11.5, 1.5, 3.2, 3, []),
        (5.6, 13.5, 1.7, 3.2, 4, []),
        (0.2, 15.0, 1.3, 3, 5, []),
        (-4.3, 6.4, 1.25, 3.2, 8, [(0.1, 0.1, 0.9, 0.07), (0.9, 0.3, 1.1, 0.06)]),
        (0.50, 3.55, 1.76, 3.6, 12,
         [(-0.98, 0.10, 0.80, 0.085), (-0.52, 0.34, 0.92, 0.05), (0.16, 0.14, 0.74, 0.075),
          (0.46, 0.52, 1.15, 0.045), (0.98, 0.12, 0.98, 0.09)],
         [(0.72, 0.42, 0.13), (-0.16, 0.50, 0.10), (-0.76, 0.46, 0.11)]),
    ]
    for h in holes:
        img = sinkhole(img, *h)

    def pinnacle(img, px, base, h, w, seed):
        """Wind-cut rock: hard beds stand proud, soft ones are worn back, one face in the sun."""
        g = random.Random(seed)
        x, b, h, w = W * px, H * base, H * h, W * w
        img = shadow(img, [(x - w * 0.9, b), (x + w * 0.9, b + h * 0.015), (x + w * 1.2 + h * 0.75, b - h * 0.085),
                           (x + w * 0.4 + h * 0.72, b - h * 0.105)], 0.62, 4 * S)
        L, R, y, lean = [], [], 0.0, g.uniform(-0.25, 0.25)
        wl = wr = 1.0
        while y < 1:  # bed by bed: a hard one juts a little, the next is cut back
            step = g.uniform(0.012, 0.03) if y < 0.18 else g.uniform(0.02, 0.10)
            wl, wr = wl * 0.5 + 0.5 * g.uniform(0.80, 1.18), wr * 0.5 + 0.5 * g.uniform(0.80, 1.18)
            for i in range(4):
                yy = min(1, y + step * i / 3.4)
                q = (1 - 0.50 * yy) * (1 + 1.5 * max(0.0, 1 - yy / 0.20) ** 2.4) * (1.22 if 0.84 < yy < 0.95 else 1)
                c = x + lean * w * yy
                L.append((c - w * q * wl + g.uniform(-0.035, 0.035) * w, b - h * yy))
                R.append((c + w * q * wr + g.uniform(-0.035, 0.035) * w, b - h * yy))
            y += step
        top = [(L[-1][0] + w * 0.18, b - h * 1.018), (x + lean * w, b - h * 1.03),
               (R[-1][0] - w * 0.12, b - h * 1.012)]
        m = mask_poly(L + top + R[::-1], 0.8 * S)
        tone = ImageChops.offset(beds, int(g.uniform(0, W)), int(g.uniform(0, H)))
        tone = Image.blend(tone, noise(g, (W, H), [(200, 14, 3), (340, 60, 2), (600, 400, 1.4)]), 0.35)
        tone = tone.point(lambda v: max(0, min(255, int((v - 128) * 1.5 + 128))))
        soft = px > 0.77                 # the shaded side is lighter behind the rail
        shady = ("#745a4c", "#b89a80", "#8f705d") if soft else ("#4c3630", "#a88a72", "#775a4b")
        rock = ImageOps.colorize(tone, *shady)
        seam = [(x + w * (0.05 + (lean + 0.1) * i / 24 + g.uniform(-0.13, 0.13)), b - h * 1.05 * i / 24)
                for i in range(25)]
        face = ImageChops.multiply(mask_poly([(x - 3 * w, b + 5)] + seam + [(x - 3 * w, b - h * 1.1)], 1.4 * S), m)
        rock = Image.composite(ImageOps.colorize(tone, "#94663f", "#fbe6bd", "#dcb381"), rock, face)
        return Image.composite(rock, img, m)

    # Each is (across, base, height, half-width, seed), in parts of the picture.
    for p in [(0.345, 0.385, 0.075, 0.0075, 2), (0.362, 0.382, 0.045, 0.006, 5), (0.895, 0.455, 0.17, 0.014, 9),
              (0.945, 0.50, 0.27, 0.021, 4), (0.075, 0.66, 0.31, 0.023, 6), (0.128, 0.635, 0.16, 0.015, 13)]:
        img = pinnacle(img, *p)
    haze = Image.new("L", (1, H), 0)
    for y in range(H):
        haze.putpixel((0, y), int(90 * math.exp(-((y - hz) / (H * 0.05)) ** 2)))
    img = Image.composite(solid((238, 226, 202)), img, haze.resize((W, H)))
    vig = Image.new("L", (W, H), 255)
    ImageDraw.Draw(vig).ellipse([-W * 0.12, -H * 0.2, W * 1.12, H * 1.15], fill=0)
    vig = vig.filter(ImageFilter.GaussianBlur(260 * S)).point(lambda v: int(v * 0.25))
    img = Image.composite(solid((60, 46, 30)), img, vig)
    grit = Image.frombytes("L", (W, H), rng.randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    grit = ImageOps.autocontrast(grit)
    img = ImageChops.add(img, Image.merge("RGB", [grit] * 3).point(lambda v: v // 22), 1, -6)
    img.save(OUT, quality=90)
    print(OUT)


if DAY:
    day()
    sys.exit(0)

# ---- Night: inside the ring.
rng = random.Random(33)
# The sinkhole is a cylinder of radius 1. The viewer stands inside it, C back
# from its axis, at height 0. A wall point is (th, h): its angle off straight
# ahead and its height. Everything below is placed in those terms.
C, F, HZ = 0.75, 0.427 * W, 0.45 * H
T = 0.46 * W                      # texture pixels per unit of wall
TH, TOP = 1.56, 0.95  # the wall drawn: angles -TH..TH, heights BOT..TOP
BOT = min(-1.95, -(H - HZ) / F * (1 + C) - 0.1)  # a tall picture sees further down
TW_, TH_ = int(2 * TH * T), int((TOP - BOT) * T)

def tx(th): return (th + TH) * T
def ty(h): return (TOP - h) * T
def project(th, h, r=1.0):
    z = C + r * math.cos(th)
    return W / 2 + F * r * math.sin(th) / z, HZ - F * h / z
def scale(th, r=1.0): return F / (C + r * math.cos(th))

# ---- The wall, unrolled.
size = (TW_, TH_)
height = noise(rng, size, [(22, 4, 6), (48, 12, 3), (26, 26, 2)])
k = int(26 * S)
bulk = ImageChops.subtract(height, ImageChops.offset(height, -k, -k // 2), 0.5, 128)
bulk = bulk.filter(ImageFilter.GaussianBlur(5 * S))
grit = noise(rng, size, [(900, 700, 1), (420, 260, 1)])
tone = Image.blend(bedded(rng, size, (int(2 * TH * T / S), int((TOP - BOT) * T / S))), bulk, 0.48)
tone = Image.blend(tone, grit, 0.13)
tone = tone.point(lambda v: max(0, min(255, int((v - 128) * 1.25 + 124))))
dark = ImageOps.colorize(tone, "#05070c", "#3b465e", "#161c2a")
moonlit = ImageOps.colorize(tone, "#1a2334", "#d4deec", "#6d7c96")
warm = ImageOps.colorize(tone, "#1c0e06", "#e7a45a", "#844f22")

def rim(th):
    return 0.70 + 0.035 * math.sin(th * 3.1 + 1) + 0.016 * math.sin(th * 11 + 2) + 0.008 * math.sin(th * 37)
rim_pts = []
jit = random.Random(5)
step = 0
for i in range(900):
    th = -TH + 2 * TH * i / 899
    if jit.random() < 0.05: step = jit.uniform(-0.03, 0.012)
    rim_pts.append((th, rim(th) + step + jit.uniform(-0.0025, 0.0025)))
alpha = Image.new("L", size, 0)
ImageDraw.Draw(alpha).polygon([(tx(a), ty(b)) for a, b in rim_pts] + [(TW_, TH_), (0, TH_)], fill=255)

# Moonlight comes over the left rim, so it reaches down the right wall: the
# rim's shadow on a cylinder falls as the chord across it.
MOON, RISE = -1.78, math.tan(math.radians(31))
lit = Image.new("L", size, 0)
edge_pts = []
for i in range(400):
    th = -TH + 2 * TH * i / 399
    reach = 2 * math.cos(th - MOON - math.pi) * RISE
    low = rim(th) - max(0, reach) + 0.02 * math.sin(th * 23) * (reach > 0) + 0.012 * math.sin(th * 51)
    edge_pts.append((tx(th), ty(low)))
ImageDraw.Draw(lit).polygon(edge_pts + [(TW_, 0), (0, 0)], fill=255)
lit = lit.filter(ImageFilter.GaussianBlur(6 * S))
face = Image.new("L", (64, 1))
for i in range(64):
    th = -TH + 2 * TH * i / 63
    face.putpixel((i, 0), int(255 * max(0.0, min(1.0, 0.15 + 0.95 * math.cos(th - MOON - math.pi)))))
lit = ImageChops.multiply(lit, face.resize(size, Image.BICUBIC))

# ---- The city, carved in: galleries on tiers, with rock left between runs.
recess = Image.new("L", size, 0)
rd = ImageDraw.Draw(recess)     # cut into the rock
shade = Image.new("L", size, 0)
sd = ImageDraw.Draw(shade)       # shadow cast on it
paint = Image.new("RGB", size, (0, 0, 0))
pd = ImageDraw.Draw(paint)
pmask = Image.new("L", size, 0)
pm = ImageDraw.Draw(pmask)       # lit windows
glow = Image.new("L", size, 0)
gd = ImageDraw.Draw(glow)
shelves = []
AMBER = ["#7a3d12", "#c8741f", "#ffb347", "#ffd38a", "#ffe9c0"]

def opening(x0, y0, x1, y1, arch, v):
    """A lit doorway or window: the light pools low, and the jamb on one side is in shade."""
    w, hh = x1 - x0, y1 - y0
    r = min(w / 2, hh / 2) if arch else 0
    if arch: pm.pieslice([x0, y0, x1, y0 + 2 * r], 180, 360, fill=255)
    pm.rectangle([x0, y0 + r, x1, y1], fill=255)
    n = max(1, min(48, int(hh / max(1, 1.6 * S))))
    for i in range(n):
        pd.rectangle([x0 - 1, y0 + hh * i / n, x1 + 1, y0 + hh * (i + 1) / n + 1],
                     fill=ramp(AMBER, v * (0.30 + 0.85 * (i + 0.5) / n)))
    if w > 9 * S:
        pd.rectangle([x0 - 1, y0, x0 + w * 0.13, y1], fill=ramp(AMBER, v * 0.18))
        if rng.random() < 0.16:  # someone standing in the light
            c = x0 + w * rng.uniform(0.35, 0.75)
            q = min(w * 0.055, hh * 0.05)
            t = hh * rng.uniform(0.30, 0.38)
            ink = ramp(AMBER, v * 0.10)
            pd.polygon([(c - q * 0.7, y1 - t * 0.8), (c + q * 0.7, y1 - t * 0.8), (c + q * 1.3, y1),
                        (c - q * 1.3, y1)], fill=ink)
            pd.ellipse([c - q * 0.75, y1 - t, c + q * 0.75, y1 - t * 0.74], fill=ink)
    gd.rectangle([x0 - 2 * S, y0 + hh * 0.3, x1 + 2 * S, y1 + 6 * S], fill=int(50 + 190 * v))

def density(th, h):
    a = 0.5 + 0.28 * math.sin(th * 4.3 + h * 5 + 0.6) + 0.22 * math.sin(th * 9.1 - h * 8 + 2)
    return a - 0.5 * max(0, h - 0.30) / 0.3

def gallery(th0, th1, floor, gh, style):
    """A cave cut back into the rock: a level floor, a rough roof that comes down at both ends."""
    x0, x1, y1 = tx(th0), tx(th1), ty(floor)
    L = x1 - x0
    gp = gh * T
    roof = []
    n = max(8, int(L / (16 * S)))
    bump = 0
    for i in range(n + 1):
        t = i / n
        bump = bump * 0.7 + rng.uniform(-0.05, 0.05)
        roof.append((x0 + L * t, y1 - gp * (math.sin(math.pi * min(1, max(0, t))) ** 0.30 * 0.93 + bump)))
    rd.polygon([(x0, y1)] + roof + [(x1, y1)], fill=245)
    sd.polygon([(x0, y1), (x1, y1), (x1 - 0.1 * gp, y1 + gp * 0.6), (x0 + 0.25 * gp, y1 + gp * 0.7)], fill=200)
    x = x0 + gp * 0.45
    end = x1 - gp * 0.4
    mood = rng.choice([0.28, 0.42, 0.55, 0.7, 0.9])
    left = rng.randint(3, 9)
    while x < end:
        left -= 1
        if left < 0:  # a pier of rock, then another hall with its own light
            left = rng.randint(2, 9)
            mood = rng.choice([0.2, 0.42, 0.55, 0.75, 0.95])
            style = rng.choice(["arcade", "slits", "slits", "ribbon"])
            p = gp * rng.uniform(0.25, 0.9)
            a = x + gp * 0.1
            L2, R2 = [], []
            for i in range(9):
                f = 0.24 * abs(i / 8 - 0.42) ** 1.6 * gp
                L2.append((a - f + rng.uniform(-2.5, 2.5) * S, y1 - gp * 1.08 * i / 8))
                R2.append((a + p + f + rng.uniform(-2.5, 2.5) * S, y1 - gp * 1.08 * i / 8))
            rd.polygon(L2 + R2[::-1], fill=0)
            x += p + gp * 0.35
        if style == "arcade":
            w = gp * rng.uniform(0.24, 0.40)
            gap = w * rng.uniform(0.35, 0.6)
            top = rng.uniform(0.30, 0.38)
            low = 0
        elif style == "slits":
            w = gp * rng.uniform(0.07, 0.12)
            gap = w * rng.uniform(0.9, 1.6)
            top = rng.uniform(0.30, 0.38)
            low = 0.16
            if rng.random() < 0.16: gap += gp * 0.5
        else:
            w = gp * rng.uniform(0.35, 0.9)
            gap = gp * 0.06
            top = 0.48
            low = 0.2
        if x + w > end: break
        if rng.random() < 0.80:
            v = max(0.10, min(1, mood * rng.uniform(0.5, 1.25)))
            opening(x, y1 - gp * (1 - top), x + w, y1 - gp * low, style != "ribbon", v)
        x += w + gap
    shelves.append((th0 - 0.015, th1 + 0.015, floor, rng.uniform(0.018, 0.055)))

floor = 0.50
while floor > BOT + 0.1:
    th = -TH + rng.uniform(0, 0.1)
    gh = rng.uniform(0.070, 0.112)
    while th < TH:
        run = rng.uniform(0.16, 0.62)
        if density(th + run / 2, floor) > 0.33 or rng.random() < 0.08:
            gallery(th, min(TH, th + run), floor + rng.uniform(-0.006, 0.006), gh * rng.uniform(0.86, 1.08),
                    rng.choice(["arcade", "arcade", "slits", "slits", "ribbon"]))
            th += run + rng.uniform(0.025, 0.06)
        else:
            th += rng.uniform(0.06, 0.2)
    floor -= gh * 0.5 + rng.uniform(0.095, 0.14)

# Hanging halls: rock left standing as the tiers were cut, flared where it
# leaves a ledge and tapering to a point several tiers down.
towers = Image.new("RGB", size, (0, 0, 0))
tmask = Image.new("L", size, 0)
halls = []
def tower(th, h0, h1, hw):
    cx = tx(th)
    y0, y1 = ty(h0), ty(h1)
    n = 60
    prof = []
    ph = rng.uniform(0, 6)
    for i in range(n + 1):
        t = i / n
        flare = 0.80 + 0.75 * (1 - min(1, t / 0.13)) ** 2 + 0.16 * math.sin(min(1, t / 0.7) * math.pi)
        w = hw * flare * max(0.02, 1 - t ** 2.6) ** 0.9 * (1 + 0.045 * math.sin(t * 17 + ph))
        prof.append((y0 + (y1 - y0) * t, w * T))
    halls.append((th, h0, h1, [w / T for _, w in prof]))
    poly = [(cx - w, y) for y, w in prof] + [(cx + w, y) for y, w in reversed(prof)]
    sd.polygon([(x + 0.35 * hw * T, y + 0.25 * hw * T) for x, y in poly], fill=215)
    ImageDraw.Draw(tmask).polygon(poly, fill=255)
    ImageDraw.Draw(recess).polygon(poly, fill=0)
    ImageDraw.Draw(pmask).polygon(poly, fill=0)
    td = ImageDraw.Draw(towers)
    for (ya, wa), (yb, wb) in zip(prof, prof[1:]):
        for j in range(56):
            u = -1 + 2 * j / 56
            l = max(0, math.cos((u + 0.38) * 1.25)) ** 1.3 * 0.95 + 0.04
            rib = 0.80 if j % 7 == 0 else 1.06 if j % 7 == 1 else 1
            v = int(225 * l * rib * (0.8 + 0.2 * (ya - y0) / (y1 - y0)))
            td.polygon([(cx + wa * u, ya), (cx + wa * (u + 0.037), ya), (cx + wb * (u + 0.037), yb + 1),
                        (cx + wb * u, yb + 1)], fill=(v, v, v))
    shelves.append((th - hw * 1.75, th + hw * 1.75, h0, 0.045))
    y = y0 + (y1 - y0) * 0.13
    while y < y0 + (y1 - y0) * 0.86:
        t = (y - y0) / (y1 - y0)
        w = prof[int(t * n)][1]
        wh = 0.020 * T * rng.uniform(0.8, 1.3)
        td.line([(cx - w, y + wh * 1.5), (cx + w, y + wh * 1.5)], fill=(50, 50, 50), width=max(1, int(3 * S)))
        c = max(2, int(w / (11 * S)))
        mood = rng.choice([0, 0.3, 0.5, 0.75, 1])
        if not mood:
            y += wh * 3
            continue
        for j in range(c):
            u = -0.8 + 1.6 * (j + 0.5) / c
            if rng.random() < 0.66:
                ww = 3.1 * S * math.sqrt(max(0.1, 1 - u * u))
                opening(cx + w * u - ww, y, cx + w * u + ww, y + wh, True, mood * rng.uniform(0.6, 1.1))
        y += wh * rng.uniform(2.0, 3.4)
# (angle, top, bottom, half-width)
for th, h0, h1, hw in [(-1.23, 0.30, -0.62, 0.085), (-1.04, -0.06, -0.62, 0.045), (-0.74, 0.12, -0.50, 0.060),
                       (-0.36, -0.03, -0.42, 0.036), (0.14, -0.22, -0.66, 0.040), (0.52, 0.18, -0.46, 0.055),
                       (0.93, 0.02, -0.72, 0.070), (1.10, 0.36, -0.16, 0.050), (1.33, 0.06, -0.85, 0.085)]:
    tower(th, h0, h1, hw)

# Each is (angle, height, radius, gap to the wall).
PLATFORMS = [(0.20, -0.44, 0.065, 0.03), (-0.42, -0.56, 0.08, 0.03), (0.66, -0.60, 0.11, 0.05),
             (-0.86, -0.30, 0.13, 0.05), (1.05, -0.20, 0.13, 0.05)]
for th, h, rad, _ in PLATFORMS:  # each one's shadow, thrown down and to the right
    sd.ellipse([tx(th - rad * 0.9 + 0.05), ty(h - 0.05), tx(th + rad * 1.25 + 0.05), ty(h - 0.05 - rad * 1.5)],
               fill=235)

# ---- Light the unrolled wall.
def spread(m, r): return m.filter(ImageFilter.GaussianBlur(r * S))
wall = Image.composite(moonlit, dark, lit)
tg = ImageOps.grayscale(towers)
tl = ImageChops.multiply(ImageChops.add(tg, Image.new("L", size, 18)), tone.point(lambda v: 150 + int(v * 0.32)))
tow = Image.composite(ImageOps.colorize(tl, "#0e1420", "#dbe4f0", "#5c6b85"),
                      ImageOps.colorize(tl, "#030509", "#56617a", "#1b2231"), lit)
sh = ImageChops.subtract(spread(shade, 12), tmask)
wall = Image.composite(Image.new("RGB", size, (6, 8, 13)), wall, sh.point(lambda v: int(v * 0.72)))
wall.paste(tow, mask=tmask.filter(ImageFilter.GaussianBlur(0.8 * S)))
near_glow = spread(glow, 16)
wide = spread(glow, 70)
wall = Image.composite(warm, wall, ImageChops.add(near_glow.point(lambda v: int(v * 0.80)),
                                                  wide.point(lambda v: int(v * 0.62))))
inner = ImageChops.multiply(recess.filter(ImageFilter.GaussianBlur(1.5 * S)), ImageChops.invert(tmask))
rec = Image.composite(Image.new("RGB", size, rgb("#6b3d18")), Image.new("RGB", size, rgb("#090b11")),
                      near_glow.point(lambda v: int(v * 0.55)))
wall = Image.composite(rec, wall, inner)
wall = Image.composite(paint, wall, pmask.filter(ImageFilter.GaussianBlur(0.7 * S)))

# ---- Wrap it: within one screen column the wall is linear in height, so each
# strip is one exact quad.
def mesh(im, k):
    out = []
    n = min(378, W)
    def src(x):
        a = math.atan((x - W / 2) / F)
        th = a + math.asin(C * math.sin(a))
        z = C + math.cos(th)
        return tx(th) * k, (TOP - HZ * z / F) * T * k, (TOP - (HZ - H) * z / F) * T * k
    for i in range(n):
        x0, x1 = round(W * i / n), round(W * (i + 1) / n)
        (u0, a0, b0), (u1, a1, b1) = src(x0), src(x1)
        out.append(((x0, 0, x1, H), (u0, a0, u0, b0, u1, b1, u1, a1)))
    return im.transform((W, H), Image.MESH, out, Image.BICUBIC)
def wrap(im):
    """Full texture near the edges, a half-size one for the far wall, so small windows don't alias."""
    half = im.resize((TW_ // 2, TH_ // 2), Image.LANCZOS)
    m = Image.new("L", (64, 1))
    for i in range(64): m.putpixel((i, 0), int(255 * max(0, min(1, (abs(i - 31.5) / 31.5 - 0.45) / 0.3))))
    return Image.composite(mesh(im, 1), mesh(half, 0.5), m.resize((W, H), Image.BICUBIC))

img = Image.new("RGB", (W, H))
d = ImageDraw.Draw(img)
for y in range(H): d.line([(0, y), (W, y)], fill=ramp(["#060915", "#101a33", "#2b3a5c"], y / (H * 0.24)))
for _ in range(900):
    x, y = rng.random() * W, rng.random() * H * 0.3
    v = rng.random() ** 3
    r = (0.6 + 1.5 * v) * S
    d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((70, 80, 110), (235, 240, 255), v))
img = Image.composite(wrap(wall), img, wrap(alpha))

# ---- What stands out from the wall, far to near, in the same perspective.
class Proud:
    """Draws over a picture at double size, in the picture's own coordinates, for clean edges."""
    def __init__(self, img):
        self.img, self.big = img, img.resize((W * 2, H * 2))
        self.mask = Image.new("L", self.big.size, 0)
        self.pens = [(ImageDraw.Draw(self.big), None), (ImageDraw.Draw(self.mask), 255)]

    def put(self, shape, at, fill, **kw):
        at = [v * 2 for p in at for v in (p if isinstance(p, tuple) else (p,))]
        for pen, ink in self.pens:
            getattr(pen, shape)(at, fill=ink or fill, **kw)

    def polygon(self, at, fill): self.put("polygon", at, fill)
    def ellipse(self, at, fill): self.put("ellipse", at, fill)
    def rectangle(self, at, fill): self.put("rectangle", at, fill)
    def line(self, at, fill, width): self.put("line", at, fill, width=width * 2)

    def done(self):
        drawn = self.mask.resize((W, H), Image.BOX).point(lambda v: 255 if v else 0)
        return Image.composite(self.big.resize((W, H), Image.LANCZOS), self.img, drawn)

d = Proud(img)
def is_lit(th, h):
    return h > rim(th) - 2 * max(0, math.cos(th - MOON - math.pi)) * RISE and math.cos(th - MOON - math.pi) > 0.1
def shelf(a, b, h, dp, cl=False, cr=False):
    li = is_lit((a + b) / 2, h)
    top = rgb("#9aa8c0") if li else rgb("#3a4256")
    front = rgb("#5c6a84") if li else rgb("#1b2130")
    under = rgb("#07090e")
    n = max(6, int((b - a) * 90))
    r = random.Random(int(a * 1e4) ^ int(h * 1e4))
    A = [a + (b - a) * i / n for i in range(n + 1)]
    def taper(t):  # thin out at a free end, stay full where a hall covers it
        lo = 1 if cl else min(1, t / 0.12)
        hi = 1 if cr else min(1, (1 - t) / 0.12)
        return max(0.0, min(lo, hi)) ** 0.6
    D = [1 - dp * taper(i / n) * r.uniform(0.88, 1.06) for i in range(n + 1)]
    K = [0.014 + r.uniform(-0.003, 0.004) for _ in A]
    back = [project(t, h if h < 0 else h - c, 1) for t, c in zip(A, K)]  # its top edge at the wall, or its bottom one
    frnt = [project(t, h, q) for t, q in zip(A, D)]
    low = [project(t, h - c * (1 if 0 < i < n else 0), q) for i, (t, q, c) in enumerate(zip(A, D, K))]
    if h < 0: d.polygon(back + frnt[::-1], fill=top)
    else: d.polygon(back + low[::-1], fill=under)
    d.polygon(frnt + low[::-1], fill=front)
    d.line(frnt, fill=lerp(top, (255, 196, 120), 0.35), width=max(1, int(1.6 * S)))
def cut(a, b, h):
    """A ledge runs behind the hanging halls: the spans of it left in view."""
    spans = [(a, b)]
    for th, h0, h1, ws in halls:
        if h1 < h < h0 - 0.012:
            w = ws[int((h0 - h) / (h0 - h1) * 60)]
            nxt = []
            for p, q in spans:
                if q <= th - w or p >= th + w:
                    nxt.append((p, q))
                    continue
                if p < th - w: nxt.append((p, th - w))
                if q > th + w: nxt.append((th + w, q))
            spans = nxt
    return spans
for a, b, h, dp in sorted(shelves, key=lambda s: min(abs(s[0]), abs(s[1]))):
    for p, q in cut(max(a, -1.52), min(b, 1.52), h):
        if q - p > 0.09: shelf(p, q, h, dp, p > a + 1e-6, q < b - 1e-6)

def disc(th, r0, h, rad, n=72):
    """Points of a level disc of radius rad centred r0 out from the axis."""
    cx, cz = r0 * math.sin(th), C + r0 * math.cos(th)
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, z = cx + rad * math.cos(t), cz + rad * math.sin(t)
        out.append((W / 2 + F * x / z, HZ - F * h / z))
    return out
def hull(points):
    p = sorted(set(points))
    def half(q):
        o = []
        for a in q:
            while len(o) > 1 and (o[-1][0]-o[-2][0])*(a[1]-o[-2][1]) - (o[-1][1]-o[-2][1])*(a[0]-o[-2][0]) <= 0: o.pop()
            o.append(a)
        return o
    return half(p)[:-1] + half(p[::-1])[:-1]
glows = Image.new("L", (W, H), 0)
ggd = ImageDraw.Draw(glows)
def platform(th, h, rad, out):
    """A landing platform reaching out from the wall on a bracket of rock."""
    r0 = 1 - rad - out
    li = is_lit(th, h)
    s = scale(th, r0)
    top = rgb("#a9b6ca") if li else rgb("#8d8078")
    side = rgb("#5b6880") if li else rgb("#4a4048")
    dk = rgb("#07090e")
    # A bracket of rock left standing under it, narrowing down into the wall.
    for u0, u1, c in ((-0.46, 0.0, 0.75), (0.0, 0.46, 0.25)):
        pts = [project(th + u0 * rad, h - rad * 0.2, r0), project(th + u1 * rad, h - rad * 0.2, r0)]
        for i in range(9):
            t = i / 8
            pts.append(project(th + u1 * rad * (1 - t) ** 1.5, h - rad * (0.2 + 1.5 * t), r0 + (1 - r0) * t ** 0.55))
        for i in range(8, -1, -1):
            t = i / 8
            pts.append(project(th + u0 * rad * (1 - t) ** 1.5, h - rad * (0.2 + 1.5 * t), r0 + (1 - r0) * t ** 0.55))
        d.polygon(pts, fill=lerp(dk, side, c))
    d.polygon(hull(disc(th, r0, h - 0.016, rad) + disc(th, r0, h - 0.016 - rad * 0.28, rad * 0.5)), fill=dk)
    # The walkway back to the wall.
    w = rad * 0.2
    d.polygon([project(th - w, h, 1), project(th + w, h, 1), project(th + w, h, r0 + rad * 0.8),
               project(th - w, h, r0 + rad * 0.8)], fill=lerp(top, side, 0.4))
    d.polygon(hull(disc(th, r0, h, rad) + disc(th, r0, h - 0.018, rad)), fill=side)
    if h < 0:
        d.polygon(disc(th, r0, h, rad), fill=top)
        d.polygon(disc(th, r0, h, rad * 0.86), fill=lerp(top, side, 0.16))
        d.polygon(disc(th, r0, h, rad * 0.5), fill=lerp(top, side, 0.42))
        d.polygon(disc(th, r0, h, rad * 0.44), fill=lerp(top, side, 0.22))
        # A watch hut on the walkway side, its window lit.
        q = rad * 0.17
        a = project(th - q, h, r0 + rad * 0.62)
        b = project(th + q, h, r0 + rad * 0.62)
        t = s * rad * 0.34
        d.rectangle([a[0], a[1] - t, b[0], b[1]], fill=lerp(side, dk, 0.35))
        d.rectangle([a[0] - t * 0.12, a[1] - t * 1.12, b[0] + t * 0.12, a[1] - t * 0.92], fill=top)
        d.rectangle([a[0] + t * 0.2, a[1] - t * 0.7, b[0] - t * 0.2, a[1] - t * 0.3], fill=rgb("#ffc670"))
        ggd.ellipse([a[0] - t, a[1] - t * 1.3, b[0] + t, a[1] + t * 0.8], fill=130)
    for x, y in disc(th, r0, h - 0.004, rad * 0.97, 14):
        q = s * 0.0042
        d.ellipse([x - q, y - q * 0.8, x + q, y + q * 0.8], fill=rgb("#ffdca0"))
        ggd.ellipse([x - q * 3, y - q * 3, x + q * 3, y + q * 3], fill=150)

img = d.done()
bloom = wrap(wide)
img = Image.composite(Image.new("RGB", (W, H), rgb("#e8923a")), img, bloom.point(lambda v: int(v * 0.20)))

# Distance: the far wall sinks into blue air, and mist lies in the bottom.
hz = Image.new("L", (96, 1))
for i in range(96):
    a = math.atan((i / 95 - 0.5) * W / F)
    th = a + math.asin(C * math.sin(a))
    z = C + math.cos(th)
    hz.putpixel((i, 0), int(255 * 0.44 * max(0, min(1, (z - 1.0) / 0.75)) ** 1.1))
hz = ImageChops.multiply(hz.resize((W, H), Image.BICUBIC), spread(wrap(alpha), 2))
img = Image.composite(Image.new("RGB", (W, H), rgb("#1d2840")), img, hz)
mist = Image.new("L", (1, 128))
for i in range(128): mist.putpixel((0, i), int(255 * max(0, (i / 127 - 0.60) / 0.40) ** 1.5 * 0.85))
puff = noise(rng, (W, H), [(5, 14, 3), (9, 30, 2), (20, 50, 1)]).point(lambda v: 120 + int(v * 0.53))
mist = ImageChops.multiply(mist.resize((W, H), Image.BICUBIC), puff)
img = Image.composite(Image.new("RGB", (W, H), rgb("#4c6280")), img, mist)
d = Proud(img)
for p in PLATFORMS:
    platform(*p)
img = d.done()
img = Image.composite(Image.new("RGB", (W, H), rgb("#ffb347")), img, spread(glows, 9).point(lambda v: int(v * 0.5)))
vig = Image.new("L", (W, H), 255)
ImageDraw.Draw(vig).ellipse([-W * 0.14, -H * 0.2, W * 1.14, H * 1.2], fill=0)
img = Image.composite(Image.new("RGB", (W, H)), img, spread(vig, 240).point(lambda v: int(v * 0.45)))
g = Image.frombytes("L", (W, H), rng.randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
img = ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 26), 1, -5)
img.save(OUT, quality=90)
print(OUT)
