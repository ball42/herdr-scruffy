"""Render an original maelstrom wallpaper: a slow spiral of violet and teal
gas wound round a dark well, gold dust strung along its arms and a thin gold
ring at the well's lip, stars behind. With --day, the rim of a terraced spice
mine, its haul road winding down under the same spiral, paled by daylight.

Usage: python3 scripts/kessel.py [--day] OUT.jpg [WIDTH HEIGHT]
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
rng = random.Random(21)

P = dict(
    ground=("#120c1e", "#05030a"),
    gas=["#4e3290", "#17716c", "#7a3c9c"],
    dust="#ffcf5c",
    well="#000000",
    ring="#ffd27a",
    grain=5,
)
CX, CY = W * 0.56, H * 0.47
TILT = 0.58           # the disc seen at a slant
ROT = -0.22           # and turned a little


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def solid(c):
    return Image.new("RGB", (W, H), c)


def at(angle, radius):
    """A point on the tilted, turned disc."""
    x, y = math.cos(angle) * radius, math.sin(angle) * radius * TILT
    return CX + x * math.cos(ROT) - y * math.sin(ROT), CY + x * math.sin(ROT) + y * math.cos(ROT)


# ---- Day: on the rim of a spice mine, an open pit whose one haul road winds
# down it the way the spiral winds overhead. Runs and exits before the night
# code below. Drawn at double size and scaled down.
def day():
    w, h = W * 2, H * 2
    u1 = w / 6048                       # one unit of line width
    f, cx, hz = 0.62 * w, 0.50 * w, 0.40 * h
    eye = 36.0                          # the viewer's height over the rim
    lx, ly, lz = -0.62, 0.66, -0.42     # the sun, to the left and a little behind
    grid = random.Random(29).randbytes(65536)

    def lerp(a, b, t):
        t = max(0.0, min(1.0, t))
        return tuple(int(p + (q - p) * t) for p, q in zip(a, b))

    def smooth(a, b, v):
        t = max(0.0, min(1.0, (v - a) / (b - a)))
        return t * t * (3 - 2 * t)

    def field(x, y):
        """Smooth value noise, 0 to 1."""
        i, j = math.floor(x), math.floor(y)
        a, b = x - i, y - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        i0, i1, j0, j1 = i & 255, (i + 1) & 255, (j & 255) << 8, ((j + 1) & 255) << 8
        top = grid[i0 + j0] + (grid[i1 + j0] - grid[i0 + j0]) * a
        return (top + (grid[i0 + j1] + (grid[i1 + j1] - grid[i0 + j1]) * a - top) * b) / 255

    def fbm(x, y, octaves):
        total, k, norm = 0, 1, 0
        for _ in range(octaves):
            total += k * field(x, y)
            norm += k
            x, y, k = x * 2.07 + 13.7, y * 2.07 + 5.1, k * 0.5
        return total / norm

    def project(x, y, z):
        return cx + f * x / z, hz - f * (y - eye) / z

    air, dust = rgb("#dcc6b4"), rgb("#d9b48c")
    ochre, rust, cream, plum = rgb("#c8914f"), rgb("#a5603a"), rgb("#e8d0a0"), rgb("#86565c")
    dark, steel, steel_dark, gold = rgb("#4a3036"), rgb("#b9aaa0"), rgb("#54464c"), rgb("#d9a441")

    def haze(z, y=0.0):
        """Dust in the air: more with distance, and more down in the pit."""
        return min(0.96, 1 - math.exp(-max(0, z - 40) * 0.00125) * (1 - 0.46 * smooth(-18, -118, y)))

    # ---- The sky, and the spiral in it: the night's three arms, paled by daylight.
    def sky():
        n = 1260
        m = max(2, round(n * h / w))
        im = Image.new("RGB", (n, m))
        px = im.load()
        stops = [rgb("#8487b4"), rgb("#aca4c0"), rgb("#d8c2b8"), rgb("#ecd6b4")]
        sx, sy, line = 0.585 * n, (hz / w - 0.165) * n, hz / h * m
        ct, st = math.cos(-0.16), math.sin(-0.16)
        violet, teal, pale = rgb("#6f5c9e"), rgb("#4f8a8c"), rgb("#f6e2bc")
        for j in range(m):
            t = max(0.0, 1 - (line - j) / (0.36 * n)) * 3 if j < line else 3
            k = min(2, int(t))
            base = lerp(stops[k], stops[k + 1], t - k)
            for i in range(n):
                px[i, j] = base
                if j >= line:
                    continue
                dx, dy = (i - sx) / n, (j - sy) / n
                a, b = dx * ct - dy * st, (dx * st + dy * ct) / 0.40
                r = math.hypot(a, b)
                if r > 0.95 or r < 1e-4:
                    continue
                stir = fbm(a * 7 + 9, b * 7 + 3, 4) - 0.5
                turn = (math.atan2(b, a) - math.log(r / 0.02) * 1.9 + 0.85 * stir) * 3 / (2 * math.pi)
                arm = turn - math.floor(turn)
                body = math.exp(-((arm - 0.5) / 0.21) ** 2) * (0.62 + 0.8 * fbm(a * 16 + 40, b * 16, 3))
                fade = smooth(0.95, 0.25, r) * smooth(0.0, 0.05, r) * smooth(-0.01, 0.10, (line - j) / n)
                which = math.floor(turn) % 3
                col = violet if which == 0 else teal if which == 1 else lerp(violet, teal, 0.45)
                c = lerp(base, col, 0.74 * body * fade)
                c = lerp(c, pale, 0.40 * fade * math.exp(-((arm - 0.74) / 0.07) ** 2) * smooth(0.45, 0.65, fbm(a * 30, b * 30 + 5, 2) + 0.1))
                px[i, j] = lerp(c, pale, 0.50 * math.exp(-((r - 0.036) / 0.016) ** 2))
        im = im.resize((w, h), Image.BICUBIC)
        well = Image.new("L", (w // 4, h // 4), 0)
        ex, ey, er = sx / n * w / 4, sy / n * w / 4, 0.0235 * w / 4
        ImageDraw.Draw(well).ellipse([ex - er, ey - er * 0.42, ex + er, ey + er * 0.42], fill=190)
        return Image.composite(Image.new("RGB", (w, h), rgb("#4a4068")), im, well.filter(ImageFilter.GaussianBlur(5 * u1)).resize((w, h), Image.BICUBIC))

    # ---- The pit: benches and walls on one helix round (PX, PZ).
    px0, pz0, size, bench, step, turns = 46.0, 262.0, 212.0, 17.0, 12.5, 9

    def edge(a):
        """The rim's distance from the middle at angle a."""
        return size * (1 + 0.16 * (field(math.cos(a) * 1.7 + 5, math.sin(a) * 1.7 + 9) - 0.5) + 0.05 * (field(math.cos(a) * 6 + 5, math.sin(a) * 6 + 3) - 0.5))

    def level(s, a):
        """The ground's height s metres in from the rim at angle a, and whether it is a wall."""
        way = (a / (2 * math.pi)) % 1.0
        if s < 0:
            out = min(1.0, -s / 60)
            heap = 0.35 + 1.3 * fbm(math.cos(a) * 75 + 111, math.sin(a) * 75 + s * 0.35 + 90, 1)
            return 1.9 * heap * math.exp(-((s + 4) / 3.2) ** 2) + 5 * out * (fbm(math.cos(a) * (size - s) * 0.012 + 8, math.sin(a) * (size - s) * 0.012 + 50, 3) - 0.5), False
        v = s / bench - way
        k = math.floor(v)
        t = v - k
        high, low = min(0.0, -(k + way) * step), -(k + 1 + way) * step
        bottom = -turns * step
        if t < 0.70:
            return max(bottom, high), False
        return max(bottom, high + (low - high) * (t - 0.70) / 0.30), high > bottom

    def spot(s, a, rough=1.0):
        rough *= smooth(0.0, 0.12, abs(math.remainder(a + math.pi / 2, 2 * math.pi)))      # none at the seam
        y, wall = level(s, a)
        r = edge(a) - s
        rough *= smooth(0.0, 4.0, s)
        if rough:
            r += rough * (2.6 * (fbm(a * 26, y * 0.05 + 3, 3) - 0.5) + 1.2 * (field(a * 120, y * 0.30) - 0.5))
            y += rough * 0.8 * (field(a * 90, s * 0.4) - 0.5)
        return px0 + r * math.cos(a) * 1.12, y, pz0 + r * math.sin(a), wall

    def strata(y, a):
        """The rock's colour by height: beds of ochre, rust, cream and plum, gently folded."""
        b = y * 0.115 + 1.1 * fbm(a * 2.2 + 4, 1.5, 2) + 9
        v = field(b, 2.5) + 0.35 * (field(b * 3.7, 7.5) - 0.5)
        return lerp(lerp(plum, rust, v / 0.30), lerp(ochre, cream, (v - 0.55) / 0.35), smooth(0.28, 0.56, v))

    items = []                                  # everything that stands in the picture, by distance

    def ground():
        angles, a = [], -math.pi / 2            # the seam is under the near rim, out of sight
        while a < 1.5 * math.pi:                # finer on the side near the viewer
            angles.append(a)
            near = min(a + math.pi / 2, 1.5 * math.pi - a)
            a += 0.0040 / (1 + 3.5 * math.exp(-(near / 0.42) ** 2))
        angles.append(1.5 * math.pi)
        outer, s = [], -2600.0
        while s < -0.8:
            outer.append(s)
            s += max(0.8, -s * 0.04)
        outer.append(-0.01)
        cuts = [0.0, 0.14, 0.28, 0.42, 0.56, 0.699, 0.745, 0.79, 0.835, 0.88, 0.925, 0.97, 0.999]
        inner = [k + c for k in range(-1, turns + 1) for c in cuts]

        def spoke(a):
            """The mesh's points at angle a: its benches keep to the helix, so their edges run true."""
            return [spot(s, a) for s in outer] + [spot(max(0.0, (v + a / (2 * math.pi)) * bench), a) for v in inner]
        rings = outer + inner
        walls = [False] * len(outer) + [v % 1 > 0.69 for v in inner]
        prev = spoke(angles[0])
        for a0, a1 in zip(angles, angles[1:]):
            line = spoke(a1)
            for k in range(len(rings) - 1):
                p, q, r, t = prev[k], prev[k + 1], line[k + 1], line[k]
                if min(p[2], q[2], r[2], t[2]) < 11:
                    continue
                x = (p[0] + r[0]) / 2
                z = (p[2] + r[2]) / 2
                if abs(x) > 0.53 * w / f * z + 12:
                    continue
                e, g = [q[i] - p[i] for i in range(3)], [t[i] - p[i] for i in range(3)]
                nx, ny, nz = e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]
                m = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
                if ny < 0:
                    nx, ny, nz = -nx, -ny, -nz
                wall, lean = walls[k] and rings[k] % 1 < 0.99, (nx / m, ny / m, nz / m)
                if wall and 0.378 * (p[1] - eye) - 0.926 * (math.cos(a0) * p[0] + math.sin(a0) * p[2]) > 0:
                    wall, lean = False, (0, 1, 0)           # faces away from the viewer: where it peeks past the ground, it passes for ground
                items.append((z, 0, (p, q, r, t, lean, rings[k] if k < len(outer) else (rings[k] + a1 / (2 * math.pi)) * bench, (a0 + a1) / 2, wall)))
            prev = line
        items.append((pz0 + 60, 0, None))       # the pit's floor

    def slab(d, item):
        """One patch of ground."""
        if item is None:
            ring = [spot(size * 0.80 - 2, k * math.pi / 60) for k in range(120)]
            pts = [project(*p[:3]) for p in ring]
            d.polygon(pts, fill=lerp(rgb("#b98f66"), dust, 0.75))
            pool = [project(px0 - 6 + 25 * math.cos(k * math.pi / 40) * (1 + 0.3 * field(k * 0.2, 3)), ring[0][1], pz0 + 4 + 21 * math.sin(k * math.pi / 40)) for k in range(80)]
            d.polygon(pool, fill=lerp(rgb("#7fa8a4"), dust, 0.40))
            return
        p, q, r, t, n, s, a, wall = item
        y, z = (p[1] + r[1]) / 2, (p[2] + r[2]) / 2
        lam = max(0.0, n[0] * lx + n[1] * ly + n[2] * lz)
        facing = -math.cos(a) * lx - math.sin(a) * lz          # how far the wall above this bench turns to the sun
        if wall:
            rock = strata(y, a)
            even = max(0.0, 0.926 * facing + 0.378 * ly)       # the wall's own slope, without its roughness
            tone = 0.24 + 0.62 * even + 0.26 * lam + 0.50 * (fbm(a * 60, y * 0.10, 4) - 0.5)
            col = lerp(dark, rock, tone)
        elif s < 0:
            wx, wz = (p[0] + r[0]) / 2, (p[2] + r[2]) / 2
            tone = 0.42 + 0.72 * lam + 0.34 * (fbm(wx * 0.10, wz * 0.16, 4) - 0.5) + 0.16 * (fbm(wx * 0.012, wz * 0.02 + 7, 2) - 0.5)
            col = lerp(dark, lerp(rgb("#cf9f68"), cream, 0.7 * smooth(0.45, 0.70, fbm(wx * 0.03 + 5, wz * 0.05, 3))), tone)
        else:
            way = (s / bench - (a / (2 * math.pi)) % 1.0) % 1.0
            tone = 0.44 + 0.66 * lam + 0.24 * (fbm(a * 60, s * 0.5, 2) - 0.5)
            if facing < 0.15:                                  # in the shadow of the wall behind it
                tone -= 0.42 * smooth(0.50 - facing * 0.5, 0.05, way) * smooth(0.15, -0.25, facing) * smooth(1.0, 1.3, s / bench)
            for rut in (0.26, 0.40):
                tone -= 0.13 * math.exp(-((way - rut) / 0.035) ** 2)
            col = lerp(dark, rgb("#dcb27c"), tone)
        col = lerp(col, dust if y < -12 else air, haze(z, y))
        pts = [project(*c[:3]) for c in (p, q, r, t)]
        d.polygon(pts, fill=col, outline=col)

    # ---- What stands in the mine.
    def strut(d, a, b, thick, col, z, y):
        c = lerp(col, dust if y < -12 else air, haze(z, y))
        d.line([project(*a), project(*b)], fill=c, width=max(1, int(thick * f / z)))

    def derrick(d, x, y, z, tall, wide):
        """A lattice tower with a wheel at its head."""
        legs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        bays = 6

        def at(leg, k):
            g = wide * (1 - 0.72 * k / bays)
            return x + leg[0] * g, y + tall * k / bays, z + leg[1] * g
        for k in range(bays):
            for i, leg in enumerate(legs):
                nxt = legs[(i + 1) % 4]
                tone = steel if leg[0] < 0 else steel_dark
                strut(d, at(leg, k), at(leg, k + 1), 0.75, lerp(steel_dark, tone, 0.8), z, y)
                strut(d, at(leg, k), at(nxt, k + 1), 0.32, steel_dark, z, y)
                strut(d, at(leg, k + 1), at(nxt, k + 1), 0.42, lerp(steel_dark, steel, 0.5), z, y)
        hx, hy = project(x, y + tall + 1.2, z)
        g = 1.9 * f / z
        d.ellipse([hx - g, hy - g, hx + g, hy + g], outline=lerp(gold, air, haze(z, y)), width=max(1, int(0.45 * f / z)))

    def pipe(points, thick, col):
        """A pipe laid along points, in short lengths that each take their place by distance."""
        for k, (a, b) in enumerate(zip(points, points[1:])):
            items.append(((a[2] + b[2]) / 2 - 1.5, 1, ("pipe", a, b, thick, col, False)))
            if k % 4 == 0:
                items.append((a[2] - 3.0 - 2 * abs(a[2] - b[2]), 1, ("pipe", a, b, thick, col, True)))

    def length(d, a, b, thick, col, flange):
        z = (a[2] + b[2]) / 2
        y = (a[1] + b[1]) / 2
        (x0, y0), (x1, y1) = project(*a), project(*b)
        g = f * thick / z
        hue = lambda c: lerp(c, dust if y < -12 else air, haze(z, y))
        n = math.hypot(x1 - x0, y1 - y0) or 1
        nx, ny = -(y1 - y0) / n, (x1 - x0) / n
        if ny > 0:
            nx, ny = -nx, -ny
        bands = 24 if g > 14 * u1 else 5
        if not flange:                          # lengths overlap a little, so a bend has no gap
            ox, oy = (x1 - x0) / n * g * 0.35, (y1 - y0) / n * g * 0.35
            x0, y0, x1, y1 = x0 - ox, y0 - oy, x1 + ox, y1 + oy
        for q in range(bands):
            t0, t1 = q / bands * 2 - 1, (q + 1) / bands * 2 - 1
            lit = 0.16 + 0.95 * max(0.0, 0.80 * t0 + 0.50 * math.sqrt(max(0, 1 - t0 * t0)))
            if flange:
                break
            c = hue(lerp(lerp(col, dark, 0.72), lerp(col, cream, 0.45), lit))
            d.polygon([(x0 + nx * g * t0, y0 + ny * g * t0), (x1 + nx * g * t0, y1 + ny * g * t0), (x1 + nx * g * t1, y1 + ny * g * t1), (x0 + nx * g * t1, y0 + ny * g * t1)], fill=c)
        if flange:
            m = g * 1.28
            ux, uy = (x1 - x0) / n * max(1.5, g * 0.22), (y1 - y0) / n * max(1.5, g * 0.22)
            for q in range(bands):
                t0, t1 = q / bands * 2 - 1, (q + 1) / bands * 2 - 1
                lit = 0.14 + 0.95 * max(0.0, 0.80 * t0 + 0.50 * math.sqrt(max(0, 1 - t0 * t0)))
                d.polygon([(x0 - ux + nx * m * t0, y0 - uy + ny * m * t0), (x0 + ux + nx * m * t0, y0 + uy + ny * m * t0), (x0 + ux + nx * m * t1, y0 + uy + ny * m * t1), (x0 - ux + nx * m * t1, y0 - uy + ny * m * t1)],
                          fill=hue(lerp(dark, steel, lit)))

    def hauler(d, x, y, z, way):
        """An ore truck, and the dust behind it."""
        def box(x0, x1, y0, y1, col):
            (ax, ay), (bx, by) = project(x0, y0, z), project(x1, y1, z)
            d.rectangle([min(ax, bx), by, max(ax, bx), ay], fill=lerp(col, dust if y < -12 else air, haze(z, y) * 0.8))
        box(x - 3.4, x + 3.4, y + 1.0, y + 2.0, dark)
        box(x - 3.2 * way, x + 1.3 * way, y + 2.0, y + 4.2, gold)
        box(x + 1.6 * way, x + 3.4 * way, y + 1.6, y + 3.8, steel)
        for wx in (-2.2, 2.2):
            a, b = project(x + wx, y + 0.9, z)
            g = 1.0 * f / z
            d.ellipse([a - g, b - g, a + g, b + g], fill=lerp(dark, air, haze(z, y) * 0.8))

    def works(d):
        """The processing works on the far rim: drums, sheds and stacks."""
        z = 560.0
        hue = lambda c, t: lerp(lerp(dark, c, t), air, haze(z))
        r0 = random.Random(5)
        for back, count in ((700.0, 30), (625.0, 26)):          # sheds and towers behind
            far = lambda c, t: lerp(lerp(dark, c, t), air, haze(back) + 0.04)
            x = -250.0
            for _ in range(count):
                wide, tall = r0.uniform(8, 24), r0.choice((8, 11, 14, 18, 25, 34))
                body = r0.choice((steel, rgb("#b88a68"), rgb("#c9a27c")))
                d.polygon([project(x, -2, back), project(x + wide, -2, back), project(x + wide, tall, back), project(x, tall, back)], fill=far(body, 0.66))
                d.polygon([project(x, -2, back), project(x + wide * 0.35, -2, back), project(x + wide * 0.35, tall, back), project(x, tall, back)], fill=far(body, 0.84))
                d.polygon([project(x - 0.8, tall, back), project(x + wide + 0.8, tall, back), project(x + wide + 0.8, tall + 1.4, back), project(x - 0.8, tall + 1.4, back)], fill=far(cream, 0.90))
                if tall > 20:
                    strut(d, (x + wide / 2, tall, back), (x + wide / 2, tall + 14, back), 0.9, steel_dark, back, 0)
                x += wide + r0.choice((0, 1, 3, 9))
        for k in range(4):                                      # round tanks on legs
            x0, r = 92.0 + 21 * k, 8.5
            for lean in (-6, 0, 6):
                strut(d, (x0 + lean, -1, z), (x0 + lean, 9, z), 0.9, steel_dark, z, 0)
            (bx, by), g = project(x0, 13, z), r * f / z
            for q in range(14):
                t = q / 13
                e = g * (1 - t)
                ox, oy = -g * 0.34 * t, -g * 0.38 * t
                d.ellipse([bx + ox - e, by + oy - e, bx + ox + e, by + oy + e], fill=hue(steel, 0.34 + 0.75 * t))
        for xa, ya, xb, yb in ((-205, 2, -160, 30), (78, 2, 34, 32), (-118, 24, -86, 24), (-35, 22, -18, 22), (4, 30, 34, 14)):
            strut(d, (xa, ya, z), (xb, yb, z), 2.6, lerp(steel_dark, steel, 0.6), z, 0)          # conveyors
            strut(d, (xa, ya + 1.6, z), (xb, yb + 1.6, z), 0.8, cream, z, 0)
            for k in range(1, 5):
                x = xa + (xb - xa) * k / 5
                strut(d, (x, -1, z), (x, ya + (yb - ya) * k / 5, z), 0.6, steel_dark, z, 0)
        for x0, wide, tall, kind in ((-185, 26, 22, 0), (-150, 34, 15, 0), (-112, 22, 26, 0), (-86, 15, 21, 1), (-68, 15, 21, 1), (-50, 15, 21, 1), (-30, 30, 18, 0), (4, 18, 30, 0), (28, 44, 12, 0)):
            if kind:
                for q in range(16):
                    v0, v1 = q / 8 - 1, (q + 1) / 8 - 1
                    t = 0.22 + 0.85 * max(0.0, -v0 * 0.62 + math.sqrt(max(0, 1 - v0 * v0)) * 0.42)
                    d.polygon([project(x0 + wide / 2 * (1 + v0), -2, z), project(x0 + wide / 2 * (1 + v1), -2, z), project(x0 + wide / 2 * (1 + v1), tall, z), project(x0 + wide / 2 * (1 + v0), tall, z)], fill=hue(steel, t))
                top = [project(x0 + wide / 2 * (1 - math.cos(k * math.pi / 12)), tall + 3.0 * math.sin(k * math.pi / 12), z) for k in range(13)]
                d.polygon(top, fill=hue(steel, 0.95))
            else:
                d.polygon([project(x0, -2, z), project(x0 + wide, -2, z), project(x0 + wide, tall, z), project(x0, tall, z)], fill=hue(rgb("#b88a68"), 0.62))
                d.polygon([project(x0 - 1, tall, z), project(x0 + wide + 1, tall, z), project(x0 + wide - 4, tall + 4, z), project(x0 + 4, tall + 4, z)], fill=hue(cream, 0.85))
                for k in range(int(wide / 4)):
                    d.polygon([project(x0 + 2 + k * 4, 3, z), project(x0 + 3 + k * 4, 3, z), project(x0 + 3 + k * 4, tall - 3, z), project(x0 + 2 + k * 4, tall - 3, z)], fill=hue(rgb("#b88a68"), 0.30))
        for x0, tall, r in stacks:
            for q in range(8):
                v0, v1 = q / 4 - 1, (q + 1) / 4 - 1
                t = 0.20 + 0.85 * max(0.0, -v0 * 0.62 + math.sqrt(max(0, 1 - v0 * v0)) * 0.42)
                d.polygon([project(x0 + r * 1.35 * v0, 0, z), project(x0 + r * 1.35 * v1, 0, z), project(x0 + r * v1, tall, z), project(x0 + r * v0, tall, z)], fill=hue(steel, t))
            d.polygon([project(x0 - r * 1.2, tall - 4, z), project(x0 + r * 1.2, tall - 4, z), project(x0 + r * 1.2, tall - 1.5, z), project(x0 - r * 1.2, tall - 1.5, z)], fill=hue(rust, 0.9))

    stacks = [(-124.0, 66.0, 3.0), (-98.0, 84.0, 3.4), (-18.0, 72.0, 3.0), (16.0, 58.0, 2.6)]

    def plumes(im):
        """Steam from the stacks, leaning with the wind."""
        r0 = random.Random(12)
        m = Image.new("L", (w // 8, h // 8), 0)
        for x0, tall, _ in stacks:
            top, base = project(x0, tall, 560.0), f / 560.0
            for k in range(90):
                t = k / 89
                x = top[0] + (150 * t ** 1.35 + r0.gauss(0, 2 + 9 * t)) * base
                y = top[1] - (64 * t ** 0.75 + r0.gauss(0, 1.5 + 6 * t)) * base
                g = (3 + 17 * t) * base * r0.uniform(0.6, 1.2)
                puff = Image.new("L", m.size, 0)
                ImageDraw.Draw(puff).ellipse([(x - g) / 8, (y - g * 0.8) / 8, (x + g) / 8, (y + g * 0.8) / 8], fill=int(62 * (1 - t) ** 0.8))
                m = ImageChops.add(m, puff)
        return Image.composite(Image.new("RGB", (w, h), rgb("#f4e8dc")), im, m.filter(ImageFilter.GaussianBlur(7 * u1)).resize((w, h), Image.BICUBIC).point(lambda v: min(200, v)))

    def mesas(d):
        """Tablelands along the horizon, two ranks of them."""
        for k, (z, tall, col) in enumerate(((5200.0, 420.0, rgb("#a98f9c")), (3000.0, 190.0, rgb("#b08a7c")))):
            tops = []
            for i in range(901):
                x = (i / 900 - 0.5) * w / f
                v = fbm(x * (7 + 4 * k) + 3 + 9 * k, k * 4.1, 4)
                high = smooth(0.46, 0.53, v) * (0.62 + 0.5 * field(x * 3 + k * 7, 4)) + 0.20 * smooth(0.40, 0.47, v)
                tops.append(project(x * z, tall * high + 12, z))
            foot = hz + f * eye / z
            for i, ((xa, ya), (xb, yb)) in enumerate(zip(tops, tops[1:])):
                for q in range(8):
                    t = q / 8
                    c = lerp(col, cream, 0.20 + 0.55 * (field(q * 0.9 + k * 3, 1.5) - 0.4) + 0.35 * (fbm(i * 0.16, q * 0.25 + k * 9, 2) - 0.5))
                    d.polygon([(xa, ya + (foot - ya) * t), (xb, yb + (foot - yb) * t), (xb, foot), (xa, foot)], fill=lerp(c, air, 0.50 + 0.32 * t))
            d.rectangle([0, foot, w, h], fill=lerp(rgb("#cf9f68"), air, 0.85))

    img = sky()
    d = ImageDraw.Draw(img)
    mesas(d)
    ground()
    items.append((559.0, 1, ("works",)))
    # Pipes: a pair from the viewer's side over the rim, and one along each of three benches.
    for off, thick, col in ((0.0, 1.5, rgb("#b4643c")), (5.2, 1.1, rgb("#c9b59a"))):
        run = []
        for k in range(70):                     # over the rim, then down on trestles clear of the benches
            s, a = -34 + 2.7 * k, -1.98 + 0.0052 * k
            x, _, z, _ = spot(s, a, 0)
            y = 3.6 + 1.4 * math.exp(-((s + 4) / 9) ** 2) if s < 4 else 3.6 - 0.735 * (s - 4) * smooth(4, 16, s)
            run.append((x + off, y + thick, z + off * 0.3))
            if k % 5 == 2:
                foot = level(s, a)[0]
                for lean in (-1.6, 1.6):
                    items.append((z + 1.5, 1, ("strut", (x + off, y + thick, z), (x + off + lean, foot, z), 0.5, steel_dark, z, y)))
        pipe(run, thick, col)
    for turn, col in ((1.18, rgb("#c9b59a")), (3.18, rgb("#b4643c")), (5.18, rgb("#c9b59a"))):
        run = []
        for k in range(300):                    # from out of the picture on the right to behind the rim on the left
            a = -1.20 + 0.0164 * k
            x, y, z, _ = spot((turn + (a / (2 * math.pi)) % 1.0) * bench - (bench if a < 0 else 0), a, 0)
            run.append((x, y + 1.5, z))
        pipe([run[k] for k in range(0, 300, 2)], 0.8, col)
    for a, turn, tall in ((0.25, 0.30, 24), (0.95, 2.30, 26), (1.50, 0.32, 27), (2.05, 3.30, 24), (2.62, 1.30, 25), (2.95, 4.30, 20), (0.60, 5.30, 20)):
        x, y, z, _ = spot((turn + (a / (2 * math.pi)) % 1.0) * bench, a, 0)
        items.append((z - 4, 1, ("derrick", x, y - 0.5, z, tall, 4.6)))
    for a, turn, way in ((0.55, 1.42, 1), (1.22, 1.42, -1), (1.82, 2.42, 1), (2.30, 0.42, 1), (0.85, 4.42, -1), (2.75, 3.42, -1)):
        x, y, z, _ = spot((turn + (a / (2 * math.pi)) % 1.0) * bench, a, 0)
        items.append((z - 3, 1, ("hauler", x, y, z, way)))
    stones = random.Random(44)
    for _ in range(620):                        # loose rock on the near rim
        a = -math.pi / 2 + stones.gauss(0, 0.55)
        s = -stones.random() ** 1.5 * 70 - 1
        x, y, z, _ = spot(s, a, 0)
        if z > 12:
            g = 0.25 + 1.5 * stones.random() ** 4
            items.append((z - 1.5 - 2 * g, 1, ("stone", x, y, z, g, stones.random())))
    drawn = {"strut": lambda *v: strut(d, *v), "works": lambda: works(d), "derrick": lambda *v: derrick(d, *v), "hauler": lambda *v: hauler(d, *v), "pipe": lambda *v: length(d, *v)}

    def stone(x, y, z, g, key):
        bx, by = project(x, y, z)
        g *= f / z
        pts = [(bx + g * math.cos(k * 0.785 + key) * (0.8 + 0.4 * field(k + key * 90, 2)), by - g * 0.25 - g * 0.62 * math.sin(k * 0.785 + key) * (0.8 + 0.4 * field(k + key * 90, 5))) for k in range(8)]
        d.polygon([(px + g * 0.9, py * 0.25 + (by + g * 0.25) * 0.75) for px, py in pts], fill=lerp(lerp(dark, ochre, 0.40), air, haze(z)))
        d.polygon(pts, fill=lerp(lerp(dark, ochre, 0.55), air, haze(z)))
        d.polygon([((px - bx) * 0.72 + bx - g * 0.16, (py - by) * 0.72 + by - g * 0.18) for px, py in pts], fill=lerp(lerp(ochre, cream, 0.35 + 0.4 * key), air, haze(z)))
    drawn["stone"] = stone
    items.sort(key=lambda v: (-v[0], v[1]))
    for _, kind, what in items:
        if kind:
            drawn[what[0]](*what[1:])
        else:
            slab(d, what)
    img = plumes(img)
    img = img.resize((W, H), Image.LANCZOS)
    g = Image.frombytes("L", (W, H), random.Random(11).randbytes(W * H)).filter(ImageFilter.GaussianBlur(0.8))
    ImageChops.add(img, Image.merge("RGB", [ImageOps.autocontrast(g)] * 3).point(lambda v: v // 30), 1, -4).save(OUT, quality=90)
    print(OUT)


if DAY:
    day()
    sys.exit(0)

# ---- Ground: dark at the edges, a little lighter round the spiral.
reach = math.hypot(W, H) * 0.6
g = Image.radial_gradient("L").resize((int(reach * 2), int(reach * 2)))
fall = Image.new("L", (W, H), 255)
fall.paste(g.point(lambda v: min(255, int(v * 1.5))), (int(CX - reach), int(CY - reach)))
img = Image.composite(solid(rgb(P["ground"][1])), solid(rgb(P["ground"][0])), fall)
d = ImageDraw.Draw(img)
for _ in range(int(1000 * S * S) + 300):
    x, y = rng.random() * W, rng.random() * H
    v = rng.randint(80, 220)
    d.ellipse([x, y, x + 2 * S, y + 2 * S], fill=(v, v - 10, min(255, v + 25)))

# ---- Gas: soft blobs along three log-spiral arms, one mask per colour,
# blurred at two scales so the arms have both body and wisps.
ARMS, R0, GROW, TURNS = 3, 70 * S, 0.82, 2.0
masks = [Image.new("L", (W, H), 0) for _ in P["gas"]]
draws = [ImageDraw.Draw(m) for m in masks]
for arm in range(ARMS):
    for _ in range(int(5200 * S) + 600):
        t = rng.random() ** 0.8 * TURNS * 2 * math.pi
        a = t + arm * 2 * math.pi / ARMS + rng.gauss(0, 0.11)
        r = R0 * math.exp(GROW * t / math.pi) * rng.uniform(0.9, 1.12)
        x, y = at(a, r)
        s = (10 + r * 0.08) * rng.uniform(0.5, 1.6)
        k = (arm + (1 if t > TURNS * math.pi else 0) + (2 if rng.random() < 0.12 else 0)) % len(masks)
        draws[k].ellipse([x - s, y - s * TILT, x + s, y + s * TILT], fill=rng.randint(20, 70))
for m, col in zip(masks, P["gas"]):
    wide = m.filter(ImageFilter.GaussianBlur(60 * S))
    fine = m.filter(ImageFilter.GaussianBlur(10 * S))
    img = Image.composite(solid(rgb(col)), img, wide.point(lambda v: min(255, int(v * 1.7))))
    img = Image.composite(solid(rgb(col)), img, fine.point(lambda v: min(255, int(v * 1.1))))

# ---- Dust: fine gold specks strung along the arms, thicker toward the well.
dust = Image.new("L", (W, H), 0)
dd = ImageDraw.Draw(dust)
for _ in range(int(16000 * S) + 3000):
    arm = rng.randrange(ARMS)
    t = rng.random() ** 1.2 * TURNS * 2 * math.pi
    a = t + arm * 2 * math.pi / ARMS + rng.gauss(0, 0.1)
    r = R0 * math.exp(GROW * t / math.pi) * rng.uniform(0.95, 1.06)
    x, y = at(a, r)
    s = rng.uniform(0.8, 2.6) * S
    dd.ellipse([x - s, y - s, x + s, y + s], fill=rng.randint(120, 255))
img = Image.composite(solid(rgb(P["dust"])), img, dust.filter(ImageFilter.GaussianBlur(0.7 * S)))
img = Image.composite(solid(rgb(P["dust"])), img, dust.filter(ImageFilter.GaussianBlur(6 * S)).point(lambda v: int(v * 0.5)))

# ---- The well: a dark lens with a thin gold ring at its lip.
wr = 70 * S
well = Image.new("L", (W, H), 0)
ImageDraw.Draw(well).ellipse([CX - wr * 1.4, CY - wr * 0.85, CX + wr * 1.4, CY + wr * 0.85], fill=255)
img = Image.composite(solid(rgb(P["ring"])), img, well.filter(ImageFilter.GaussianBlur(26 * S)).point(lambda v: int(v * 0.55)))
img = Image.composite(solid(rgb(P["well"])), img, well.filter(ImageFilter.GaussianBlur(5 * S)))
ring = Image.new("L", (W, H), 0)
ImageDraw.Draw(ring).ellipse([CX - wr * 1.75, CY - wr * 1.0, CX + wr * 1.75, CY + wr * 1.0], outline=255, width=max(1, int(3 * S)))
img = Image.composite(solid(rgb(P["ring"])), img, ring.filter(ImageFilter.GaussianBlur(1.5 * S)))

# ---- Vignette and grain.
vig = Image.new("L", (W, H), 255)
ImageDraw.Draw(vig).ellipse([-W * 0.1, -H * 0.15, W * 1.1, H * 1.15], fill=0)
vig = vig.filter(ImageFilter.GaussianBlur(260 * S))
img = Image.composite(solid((0, 0, 0)), img, vig.point(lambda v: int(v * (0.6))))
noise = Image.effect_noise((W, H), 40).convert("RGB")
img = Image.blend(img, ImageChops.overlay(img, noise), P["grain"] / 30)

img.save(OUT, quality=90)
print(OUT)
