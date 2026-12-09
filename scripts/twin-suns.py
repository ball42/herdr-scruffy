"""Render an original twin-suns desert wallpaper. The night picture is the binary
sunset: two suns alike in size, one white and one pale gold, setting on the far
mesas, the sky warming from the skyline into a starry dusk, and the dunes lit
from the suns' side. With --day it is a bright morning at a canyon's mouth:
banded rock walls at the edges, and beyond them rolling sand running out to
rocky plateaus under the same pair of suns, high in a wide glare, for light mode.

Original artwork, drawn in code. Needs Pillow.
Usage: python3 scripts/twin-suns.py [--day] OUT.jpg [WIDTH HEIGHT]
"""

import math
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

DAY = "--day" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--day"]
W, H = (int(ARGS[1]), int(ARGS[2])) if len(ARGS) > 2 else (3024, 1964)
OUT = ARGS[0]
S = W / 3024  # scale for sizes drawn in 3024-wide pixels

# ---- Day: down a dry canyon wash toward the dunes. Runs and exits before the night code below.
DAY_SKY = [(0.0, "#7f93d6"), (0.30, "#a5a6e0"), (0.45, "#d0acd2"), (0.52, "#eab1a4"), (0.56, "#eda77c"), (1.0, "#e89e70")]
DAY_HAZE = "#e2b9b4"
DAY_LAYERS = [("#b98fb4", "#b087ab"), ("#d0927a", "#c4846e"), ("#b4747a", "#a6686e"),
              ("#b06e58", "#9f604c"), ("#8e5650", "#7e4a45"), ("#6c403f", "#5e3636")]
DAY_SUNS = [(255, 252, 246), (255, 226, 160)]
drng = random.Random(41)


def rgb_of(h):
    if isinstance(h, tuple):
        return h[:3]
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def mix(a, b, t):
    a, b = rgb_of(a), rgb_of(b)
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def new_layer(col=(0, 0, 0)):
    lay = Image.new("RGBA", (W, H), rgb_of(col) + (0,))
    return lay, ImageDraw.Draw(lay)


def sky_gradient(stops, horizontal=False):
    """Vertical gradient from (pos, colour) stops, pos as a frame fraction."""
    img = Image.new("RGBA", (W, H))
    st = [(p, rgb_of(c)) for p, c in stops]
    d = ImageDraw.Draw(img)
    n = W if horizontal else H
    for i in range(n):
        f = i / n
        col = st[-1][1]
        for (p0, c0), (p1, c1) in zip(st, st[1:]):
            if p0 <= f <= p1:
                col = mix(c0, c1, (f - p0) / max(p1 - p0, 1e-6))
                break
        if f < st[0][0]:
            col = st[0][1]
        if horizontal:
            d.line([(i, 0), (i, H)], fill=col + (255,))
        else:
            d.line([(0, i), (W, i)], fill=col + (255,))
    return img


def grad_fill(img, mask, top, bottom, y0, y1, ease=1.0):
    """Paste a vertical gradient through mask (L image)."""
    g = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(g)
    top, bottom = rgb_of(top), rgb_of(bottom)
    for y in range(H):
        t = min(1, max(0, (y - y0) / max(1, y1 - y0))) ** ease
        d.line([(0, y), (W, y)], fill=mix(top, bottom, t) + (255,))
    img.paste(g, (0, 0), mask)


def poly_mask(pts, blur=0):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return m


def soft_glow(img, x, y, r, c, a):
    c = rgb_of(c)
    for rr, aa, blur in ((r * 7, a // 6, 0.6), (r * 2.6, a // 2, 0.5), (r, a, 0.1)):
        g = Image.new("RGBA", (W, H), c + (0,))
        ImageDraw.Draw(g).ellipse([x - rr, y - rr, x + rr, y + rr], fill=c + (aa,))
        img.alpha_composite(g.filter(ImageFilter.GaussianBlur(max(1, rr * blur))))


def wash(img, col, alpha, mask=None):
    """Flat colour veil over the frame (or through a mask)."""
    lay = Image.new("RGBA", (W, H), rgb_of(col) + (alpha,))
    if mask is not None:
        a = Image.new("L", (W, H), 0)
        a.paste(alpha, (0, 0), mask)
        lay.putalpha(a)
    img.alpha_composite(lay)


def vfade(img, col, y0, y1, a0, a1):
    """A haze band whose alpha runs a0 -> a1 from y0 to y1 (frame px)."""
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    for y in range(H):
        t = min(1, max(0, (y - y0) / max(1, y1 - y0)))
        if y < y0:
            t = 0
        a = a0 + (a1 - a0) * t if y0 <= y <= y1 else (a0 if y < y0 else a1)
        d.line([(0, y), (W, y)], fill=int(a))
    lay = Image.new("RGBA", (W, H), rgb_of(col) + (0,))
    lay.putalpha(m)
    img.alpha_composite(lay)


def noise_line(x0, x1, base, amps, drng, step=6):
    """A wavy horizon line: list of (x, y). amps: [(amp, freq)]."""
    ph = [drng.uniform(0, 6.28) for _ in amps]
    pts = []
    for x in range(int(x0), int(x1) + step, step):
        u = x / W
        y = base + sum(a * math.sin(u * f + p) for (a, f), p in zip(amps, ph))
        pts.append((x, y))
    return pts


def blur(im, r):
    """Gaussian blur on premultiplied alpha, so transparent pixels don't bleed a dark fringe."""
    if im.mode != "RGBA":
        return im.filter(ImageFilter.GaussianBlur(r))
    return im.convert("RGBa").filter(ImageFilter.GaussianBlur(r)).convert("RGBA")


def suns(img, x, y):
    """The pair as at night: alike in size, white above-left and pale gold below-right, in a wide glare."""
    soft_glow(img, (x + 0.03) * W, (y + 0.03) * H, 0.12 * W, (255, 234, 190), 55)
    soft_glow(img, x * W, y * H, 0.021 * W, DAY_SUNS[0], 240)
    soft_glow(img, (x + 0.05) * W, (y + 0.06) * H, 0.02 * W, DAY_SUNS[1], 235)


def mesa(d, cx, base, w, h, col, drng):
    top = base - h
    slope = w * 0.12
    pts = [(cx - w / 2 - slope, base)]
    x = cx - w / 2
    pts.append((x, top + h * 0.15))
    while x < cx + w / 2:
        x += drng.uniform(8, 30) * S
        pts.append((min(x, cx + w / 2), top + drng.uniform(-3, 3) * S))
    pts += [(cx + w / 2, top + h * 0.15), (cx + w / 2 + slope, base)]
    d.polygon(pts, fill=col + (255,))


def rolling(img, base, amp, waves, top, bot, hk=0.0, crest=120):
    """A band of rolling sand: a smooth sum of long waves (cycles across the frame, weight,
    phase), lit on the slopes that face the suns (up and to the left) and shaded on the
    slopes that turn away, with a soft glow along the crests. Returns its top line."""
    step = 6
    xs = list(range(0, W + step, step))
    raw = [sum(wt * math.sin(2 * math.pi * f * x / W + ph) for f, wt, ph in waves) for x in xs]
    lo, hi = min(raw), max(raw)
    hs = [amp * (v - lo) / max(1e-6, hi - lo) for v in raw]
    top_pts = [(x, base - h) for x, h in zip(xs, hs)]
    m = poly_mask(top_pts + [(W, H), (0, H)], blur=1.2 * S)
    grad_fill(img, m, mix(top, DAY_HAZE, hk), mix(bot, DAY_HAZE, hk), base - amp, base + amp * 1.2)
    slopes = [(hs[min(len(hs) - 1, i + 1)] - hs[max(0, i - 1)]) / (2 * step) for i in range(len(hs))]
    smax = max(1e-6, max(abs(s) for s in slopes))
    lit, dark = Image.new("L", (W, H), 0), Image.new("L", (W, H), 0)
    ld, dd = ImageDraw.Draw(lit), ImageDraw.Draw(dark)
    depth = amp * 0.9 + 30 * S
    for x, h, s in zip(xs, hs, slopes):
        k = s / smax
        y0 = base - h
        if k > 0:  # rising to the right: the face looks left, toward the suns
            ld.line([(x, y0), (x, y0 + depth)], fill=int(255 * k ** 0.8), width=step)
        else:
            dd.line([(x, y0), (x, y0 + depth)], fill=int(255 * (-k) ** 0.8), width=step)
    fall = Image.new("L", (1, H), 0)
    for y in range(H):
        u = (y - (base - amp)) / max(1.0, depth + amp)
        fall.putpixel((0, y), int(255 * max(0.0, 1 - max(0.0, u)) ** 1.2) if y > base - amp - 4 else 255)
    fall = fall.resize((W, H))
    for mask, col, a in ((lit, (255, 242, 220), 110), (dark, (172, 108, 104), 90)):
        mm = ImageChops.multiply(ImageChops.multiply(mask.filter(ImageFilter.GaussianBlur(amp * 0.35 + 8 * S)), fall), m)
        lay = Image.new("RGBA", (W, H), col + (0,))
        lay.putalpha(mm.point(lambda v, a=a: int(v * a / 255 * (1 - hk * 0.6))))
        img.alpha_composite(lay)
    if crest:
        lay, d = new_layer((255, 246, 226))
        for i in range(len(xs) - 1):
            if slopes[i] > -smax * 0.15:
                d.line([top_pts[i], top_pts[i + 1]], fill=(255, 246, 226, int(crest * (1 - hk))), width=int(4 * S))
        img.alpha_composite(blur(lay, 3 * S))
    return top_pts


def plateau(img, cx, base, w, h, hk, seed):
    """A rocky mesa far off: banded rock, its left face in sun, its right face in shade."""
    r = random.Random(seed)
    lay, d = new_layer()
    mesa(d, cx, base, w, h, (255, 255, 255), r)
    m = lay.getchannel("A")
    grad_fill(img, m, mix("#c48a78", DAY_HAZE, hk), mix("#a86e66", DAY_HAZE, hk), base - h, base)
    strata(img, m, base - h, base, [mix(c, DAY_HAZE, hk) for c in ("#b47a6c", "#d09a84", "#9c6460")],
           random.Random(seed + 1), alpha=70)
    for x0, x1, col, a in ((cx - w / 2 - w * 0.12, cx - w * 0.18, (255, 226, 196), 90),
                           (cx + w * 0.2, cx + w / 2 + w * 0.12, (120, 70, 80), 80)):
        side = Image.new("L", (W, H), 0)
        ImageDraw.Draw(side).rectangle([x0, base - h - 10, x1, base], fill=a)
        side = ImageChops.multiply(side.filter(ImageFilter.GaussianBlur(w * 0.06)), m)
        sl = Image.new("RGBA", (W, H), col + (0,))
        sl.putalpha(side.point(lambda v: int(v * (1 - hk * 0.5))))
        img.alpha_composite(sl)
    rim = Image.new("RGBA", (W, H), (255, 236, 210, 0))
    edge = ImageChops.subtract(m, m.transform(m.size, Image.AFFINE, (1, 0, 0, 0, 1, -4 * S)))
    rim.putalpha(edge.point(lambda v: int(v * 0.6 * (1 - hk * 0.5))))
    img.alpha_composite(blur(rim, 1 * S))


def ripples(img, y0, y1, col, alpha, n, persp=True):
    lay, d = new_layer(col)
    for i in range(n):
        f = (i / n) ** (2.0 if persp else 1.0)
        y = y0 + (y1 - y0) * f
        amp = (2 + 18 * f) * S
        ph = drng.uniform(0, 6)
        pts = [(x, y + amp * math.sin(x / (90 + 400 * f) / S + ph)) for x in range(0, W + 10, 10)]
        d.line(pts, fill=rgb_of(col) + (int(alpha * (0.3 + 0.7 * f)),), width=max(1, int((1 + 4 * f) * S)))
    img.alpha_composite(blur(lay, 1.2 * S))


def rock(d, x, y, r, base, lit, drng, shadow=(100, 56, 48, 90)):
    n = drng.randint(6, 9)
    pts = []
    for i in range(n):
        a = math.pi + math.pi * i / (n - 1)
        rr = r * drng.uniform(0.7, 1.1)
        pts.append((x + math.cos(a) * rr * 1.2, y + math.sin(a) * rr * 0.9))
    d.ellipse([x - r * 0.4, y - r * 0.15, x + r * 2.6, y + r * 0.4], fill=shadow)
    d.polygon(pts + [(x + r * 1.2, y + r * 0.15), (x - r * 1.2, y + r * 0.15)], fill=rgb_of(base) + (255,))
    top = [p for p in pts if p[1] < y - r * 0.35] or pts[2:5]
    d.polygon(top + [(x + r * 0.2, y - r * 0.3), (x - r * 0.5, y - r * 0.25)], fill=rgb_of(lit) + (220,))


def strata(img, mask, y0, y1, cols, drng, slope=0.0, alpha=70):
    lay, d = new_layer()
    y = y0
    while y < y1:
        h = drng.uniform(14, 60) * S
        c = rgb_of(drng.choice(cols))
        pts = [(0, y), (W, y + slope * W), (W, y + slope * W + h), (0, y + h)]
        d.polygon(pts, fill=c + (drng.randint(alpha // 2, alpha),))
        y += h
    a = Image.new("L", (W, H), 0)
    a.paste(lay.getchannel("A"), (0, 0), mask)
    lay.putalpha(a)
    img.alpha_composite(blur(lay, 1.5 * S))


def day():
    img = sky_gradient(DAY_SKY[:3] + [(0.55, "#eab1a4"), (1.0, "#eda77c")])
    suns(img, 0.42, 0.13)
    # out of the canyon mouth: rocky plateaus far off over rolling sand
    plateau(img, W * 0.76, H * 0.545, 300 * S, 66 * S, 0.5, 23)
    plateau(img, W * 0.31, H * 0.54, 380 * S, 86 * S, 0.42, 22)
    plateau(img, W * 0.57, H * 0.535, 660 * S, 132 * S, 0.3, 21)
    vfade(img, DAY_HAZE, H * 0.47, H * 0.55, 0, 40)
    # the sand rolls toward us in long waves, each band larger and nearer
    for base, amp, waves, top, bot, hk in (
            (0.565, 0.018, [(1.3, 1, 0.4), (3.1, 0.4, 1.9)], "#ecc6a0", "#dcae8e", 0.4),
            (0.61, 0.03, [(1.1, 1, 2.2), (2.7, 0.45, 0.3)], "#efc9a2", "#ddaa86", 0.28),
            (0.67, 0.045, [(0.9, 1, 4.1), (2.2, 0.35, 1.2)], "#f2cda4", "#dfa882", 0.16),
            (0.75, 0.06, [(0.75, 1, 0.9), (1.9, 0.4, 3.3)], "#f5d2a8", "#e0a680", 0.06),
            (0.85, 0.075, [(0.6, 1, 2.8), (1.6, 0.35, 0.6)], "#f6d4aa", "#dea27c", 0.0)):
        rolling(img, H * base, H * amp, waves, top, bot, hk)
    ripples(img, H * 0.88, H * 1.0, "#fbe0c4", 60, 12)

    # canyon walls, banded; left wall in sun, right wall in shade
    def jag(xs, r):
        out = []
        for (x0, y0), (x1, y1) in zip(xs, xs[1:]):
            for k in range(8):
                t = k / 8
                j = r.uniform(-14, 14) * S if 0 < k else 0
                step = (r.uniform(0, 1) < 0.25) * r.uniform(10, 30) * S
                out.append((W * (x0 + (x1 - x0) * t) + j + step, H * (y0 + (y1 - y0) * t)))
        out.append((W * xs[-1][0], H * xs[-1][1]))
        return out

    def wall(side):
        rngw = random.Random(7 if side < 0 else 8)
        if side < 0:
            xs = [(0.0, -0.02), (0.09, 0.0), (0.13, 0.12), (0.14, 0.30), (0.18, 0.40), (0.19, 0.55), (0.23, 0.66),
                  (0.25, 0.72), (0.17, 0.86), (0.09, 1.02)]
            poly = [(0, 0)] + jag(xs, rngw) + [(0, H)]
        else:
            xs = [(1.0, -0.02), (0.91, 0.0), (0.87, 0.14), (0.86, 0.30), (0.82, 0.42), (0.81, 0.56), (0.77, 0.67),
                  (0.75, 0.73), (0.84, 0.87), (0.93, 1.02)]
            poly = [(W, 0)] + jag(xs, rngw) + [(W, H)]
        return poly
    for side, top, bot, cols, lit in ((-1, "#d4906e", "#a8644e", ["#e0a682", "#b8745a", "#c8866a", "#eab894"], True),
                                       (1, "#9e6464", "#7c4c4e", ["#a86e68", "#8a5656", "#b47a6e", "#946060"], False)):
        poly = wall(side)
        m = poly_mask(poly, blur=1 * S)
        grad_fill(img, m, top, bot, 0, H)
        strata(img, m, 0, H, cols, random.Random(3 if lit else 4), slope=0.03 * side * -1, alpha=80)
        # reflected light glows up from the sand onto the wall bases
        lay = Image.new("RGBA", (W, H), (255, 200, 160, 0))
        g = Image.new("L", (W, H), 0)
        gd = ImageDraw.Draw(g)
        for y in range(int(H * 0.5), H):
            gd.line([(0, y), (W, y)], fill=int(60 * (y - H * 0.5) / (H * 0.5)))
        a = Image.new("L", (W, H), 0)
        a.paste(g, (0, 0), m)
        lay.putalpha(a)
        img.alpha_composite(lay)
        # sunlit lip along the inner edge of the left wall
        if lit:
            lay, d = new_layer()
            d.line(poly[1:-1], fill=(255, 230, 200, 120), width=int(6 * S))
            img.alpha_composite(blur(lay, 3 * S))
    # warm bounce light on the shaded right wall's inner face, thrown off the sunlit sand
    bounce = poly_mask(wall(1), blur=1 * S)
    edge = Image.new("L", (W, H), 0)
    ImageDraw.Draw(edge).line(wall(1)[1:-1], fill=255, width=int(160 * S))
    edge = ImageChops.multiply(edge.filter(ImageFilter.GaussianBlur(60 * S)), bounce)
    lay = Image.new("RGBA", (W, H), (255, 178, 120, 0))
    lay.putalpha(edge.point(lambda v: int(v * 0.42)))
    img.alpha_composite(lay)
    # heat shimmer at the far mouth: faint wavering bright lines over the distant dunes
    lay, d = new_layer((255, 240, 225))
    for i in range(7):
        y = H * (0.525 + i * 0.008)
        y += H * 0.05
        pts = [(x, y + 2.5 * S * math.sin(x / (38 * S) + i * 1.7)) for x in range(int(W * 0.2), int(W * 0.8), 6)]
        d.line(pts, fill=(255, 240, 225, 46 - i * 5), width=max(1, int(2 * S)))
    img.alpha_composite(blur(lay, 2.2 * S))
    # a band of shade across the floor from the right wall
    sh = poly_mask([(W * 0.75, H * 0.73), (W * 0.84, H * 0.87), (W * 0.93, H), (W * 0.74, H), (W * 0.66, H * 0.86),
                    (W * 0.66, H * 0.74)], blur=80 * S)
    wash(img, "#8a5a5a", 70, sh)
    # boulders on the floor
    lay, d = new_layer()
    for x, y, r in ((0.36, 0.82, 46), (0.47, 0.76, 20), (0.62, 0.90, 64), (0.30, 0.94, 32), (0.56, 0.79, 15)):
        x, y, r = x * W, y * H, r * S
        rock(d, x, y, r, "#b47058", "#e8ae8c", drng, shadow=(130, 80, 70, 90))
    img.alpha_composite(blur(lay, 0.8 * S))
    return img


if DAY:
    final = day().convert("RGB")
    # Fine grain: a light blend of noise into the picture.
    noise = Image.effect_noise((W, H), 40).convert("L")
    noise = noise.point(lambda v: 128 + (v - 128) * 3 / 20)
    grained = Image.merge("RGB", [Image.blend(c, noise, 0.06) for c in final.split()])
    final = Image.blend(final, grained, 0.5)
    final.save(OUT, quality=90)
    print(OUT)
    sys.exit(0)

# ---- Night.
# Each palette: sky stops, stars (count per megapixel, brightness), the
# galaxy band (colour, strength), suns as (x, y, radius, colour) in frame
# fractions, glow strength, the haze far layers fade into, six layers far to
# near as (top, bottom) colours, the crest light on dunes, and grain.
# The binary sunset: both suns sit on the far mesas, the sky warms from the
# skyline up, and the land is lit from the suns' side.
DUSK = dict(
    sky=[(0.0, "#04060f"), (0.20, "#0a1029"), (0.33, "#1b1f47"), (0.41, "#3c2d5c"),
         (0.46, "#83465e"), (0.50, "#c4645c"), (0.53, "#e8866a"), (1.0, "#e8866a")],
    stars=(260, 255), galaxy=("#9a94cc", 0.45),
    suns=[(0.588, 0.428, 0.029, (255, 250, 242)), (0.66, 0.496, 0.028, (252, 208, 120))], glow=0.2,
    warm=(255, 128, 64),
    haze="#7c4452",
    layers=[("#7a4458", "#6a3a4c"), ("#9a5442", "#5e3236"), ("#6a3836", "#4a2830"),
            ("#7a3e34", "#3a2028"), ("#43262a", "#1e131c"), ("#160e16", "#08060a")],
    crest=(255, 176, 116, 90),
    grain=6,
)
P = DUSK
# How much each layer, far to near, fades into the haze.
FADE = [0.5, 0.36, 0.24, 0.13, 0.05, 0.0]
rng = random.Random(42)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def hexrgb(h):
    return tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))


def gradient(stops, height):
    """Vertical gradient column from (offset, hex) stops."""
    col = []
    stops = [(o, hexrgb(c)) for o, c in stops]
    for y in range(height):
        t = y / max(1, height - 1)
        for (o0, c0), (o1, c1) in zip(stops, stops[1:]):
            if o0 <= t <= o1:
                col.append(lerp(c0, c1, (t - o0) / max(1e-6, o1 - o0)))
                break
        else:
            col.append(stops[-1][1])
    return col


# Sky
sky = Image.new("RGB", (1, H))
for y, c in enumerate(gradient(P["sky"], H)):
    sky.putpixel((0, y), c)
img = sky.resize((W, H))

# Where the suns sit (the middle of the pair), and how much of their light a
# point catches: 1 at the suns, falling off wider than tall, 0 far away.
SUN_X = sum(s[0] for s in P["suns"]) / len(P["suns"]) * W
SUN_Y = 0.53 * H


def sun_light(x, y, rx=0.42, ry=0.3):
    d = math.hypot((x - SUN_X) / (rx * W), (y - SUN_Y) / (ry * H))
    return max(0.0, 1 - d) ** 1.6


def sun_light_map(rx=0.42, ry=0.3, peak=255):
    small = Image.new("L", (W // 8, H // 8))
    for yy in range(H // 8):
        for xx in range(W // 8):
            small.putpixel((xx, yy), int(peak * sun_light(xx * 8, yy * 8, rx, ry)))
    return small.resize((W, H), Image.BILINEAR)


# The sunset glow: a broad warm bloom over the skyline around the suns.
warm = Image.new("RGB", (W, H), tuple(int(c * 0.55) for c in P["warm"]))
img = ImageChops.add(img, ImageChops.multiply(warm, sun_light_map(0.55, 0.22).convert("RGB")))

# The galaxy: a soft diagonal band, thick with faint stars.
BAND_ANGLE = math.radians(-20)


def band_dist(x, y):
    """Distance from the galaxy's centre line, as a fraction of the height."""
    cx, cy = 0.5 * W, 0.2 * H
    return abs(-(x - cx) * math.sin(BAND_ANGLE) + (y - cy) * math.cos(BAND_ANGLE)) / H


if P["galaxy"]:
    col, strength = P["galaxy"]
    band = Image.new("L", (W, H))
    bd = ImageDraw.Draw(band)
    r = random.Random(9)
    for _ in range(int(W * H / 2500)):
        x, y = r.uniform(0, W), r.uniform(0, 0.36 * H)
        d = band_dist(x, y)
        if d < 0.12 and r.random() < 1 - d / 0.12:
            rr = r.uniform(0.004, 0.02) * W
            bd.ellipse([x - rr, y - rr, x + rr, y + rr], fill=int(255 * strength * r.uniform(0.1, 0.35)))
    band = band.filter(ImageFilter.GaussianBlur(W * 0.012))
    img = Image.composite(Image.new("RGB", (W, H), hexrgb(col)), img, band)

# Stars, denser along the galaxy, fading toward the horizon; the brightest glow.
if P["stars"]:
    per_mp, peak = P["stars"]
    stars = Image.new("RGB", (W, H))
    glow = Image.new("RGB", (W, H))
    sd, gd = ImageDraw.Draw(stars), ImageDraw.Draw(glow)
    horizon = 0.47 * H
    for _ in range(int(W * H / 1e6 * per_mp * 7)):
        x, y = rng.uniform(0, W), rng.uniform(0, horizon)
        d = band_dist(x, y)
        if d > 0.1 and rng.random() < 0.55:
            continue
        fade = (1 - y / horizon) ** 0.6 * (1 - sun_light(x, y, 0.5, 0.5)) ** 2
        b = int(peak * fade * rng.uniform(0.3, 1) ** 1.6)
        r = rng.choice([1, 1.2, 1.4, 1.8, 2.4, 3.2]) * W / 3024
        tint = rng.choice([(1, 1, 1.05), (1, 0.95, 0.85), (0.9, 0.95, 1.1)])
        c = tuple(min(255, int(b * t)) for t in tint)
        sd.ellipse([x - r, y - r, x + r, y + r], fill=c)
        if b > peak * 0.7 and r > 1.5:
            gr = r * 5
            gd.ellipse([x - gr, y - gr, x + gr, y + gr], fill=tuple(v // 3 for v in c))
    img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(W * 0.0025)))
    img = ImageChops.lighter(img, stars)

# Twin suns with soft glow
glow = Image.new("RGB", (W, H))
gd = ImageDraw.Draw(glow)
# Three blooms each: a wide flattened haze, a middle glow and a tight halo.
for k, (spread, flat, strength, soft) in enumerate([(13, 0.45, 0.5, 0.05), (4.5, 0.85, 0.4, 0.022), (1.6, 1.0, 0.35, 0.005)]):
    glow = Image.new("RGB", (W, H))
    gd = ImageDraw.Draw(glow)
    for cx, cy, r, col in P["suns"]:
        x, y, rr = cx * W, cy * H, r * W
        gd.ellipse([x - rr * spread, y - rr * spread * flat, x + rr * spread, y + rr * spread * flat],
                   fill=tuple(min(255, int(c * P["glow"] * strength)) for c in col))
    img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(W * soft)))
for cx, cy, r, col in P["suns"]:
    x, y, rr = cx * W, cy * H, r * W
    mask = Image.new("L", (W, H))
    ImageDraw.Draw(mask).ellipse([x - rr, y - rr, x + rr, y + rr], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(W * 0.0015))
    img = Image.composite(Image.new("RGB", (W, H), col), img, mask)


def ridge(base, amp, seed):
    r = random.Random(seed)
    phases = [(r.uniform(0, 6.28), r.uniform(0.6, 1.5)) for _ in range(3)]
    pts = []
    for x in range(0, W + 8, 8):
        y = base
        for i, (ph, k) in enumerate(phases):
            y += amp / (i + 1) * math.sin(x / W * math.pi * (i + 1) * k + ph)
        pts.append((x, y * H))
    return pts


def mesas(base, specs, seed):
    """A flat horizon with table-top mesas: (x, width, height) in frame fractions."""
    r = random.Random(seed)
    pts = []
    for x in range(0, W + 8, 8):
        y = base + 0.002 * math.sin(x / W * 40 + seed)
        for mx, mw, mh in specs:
            d = abs(x / W - mx)
            slope = mw * 0.18
            if d < mw - slope:
                y = min(y, base - mh + 0.002 * r.uniform(-1, 1))
            elif d < mw:
                y = min(y, base - mh * (1 - (d - (mw - slope)) / slope) ** 0.7)
        pts.append((x, y * H))
    return pts


def layer(points, top, bottom, fade, strata=False, crest=False):
    top = lerp(hexrgb(top), hexrgb(P["haze"]), fade)
    bottom = lerp(hexrgb(bottom), hexrgb(P["haze"]), fade)
    mask = Image.new("L", (W, H))
    ImageDraw.Draw(mask).polygon(points + [(W, H), (0, H)], fill=255)
    y0 = int(min(p[1] for p in points))
    fill = Image.new("RGB", (1, H))
    for y in range(H):
        t = max(0.0, (y - y0) / max(1, H - y0))
        fill.putpixel((0, y), lerp(top, bottom, min(1.0, t * 1.6)))
    fill = fill.resize((W, H))
    if strata:
        # Rock layers: faint darker bands across the mesa faces.
        sd = ImageDraw.Draw(fill)
        r = random.Random(y0)
        for k in range(14):
            yy = y0 + k * H * 0.006 + r.uniform(-2, 2)
            sd.line([(0, yy), (W, yy)], fill=lerp(top, bottom, 0.6), width=max(1, int(H * 0.0015)))
    img.paste(fill, (0, 0), mask)
    # The land away from the suns falls into shadow; near them it warms.
    shade = Image.new("RGB", (W, H), (0, 0, 0))
    lit = sun_light_map(0.6, 0.9, 255)
    away = ImageChops.invert(lit).point(lambda v: int(v * 0.45))
    img.paste(shade, (0, 0), ImageChops.multiply(mask, away))
    warmth = Image.new("RGB", (W, H), tuple(int(c * 0.22) for c in P["warm"]))
    img.paste(ImageChops.add(img, warmth), (0, 0), ImageChops.multiply(mask, lit.point(lambda v: int(v * 0.8))))
    if crest:
        # Rim light: crests and mesa tops catch the suns, brightest nearest them.
        line = Image.new("L", (W, H))
        ImageDraw.Draw(line).line(points, fill=200, width=max(2, int(H * 0.006)))
        line = ImageChops.multiply(line.filter(ImageFilter.GaussianBlur(H * 0.004)), sun_light_map(0.55, 1.0, 255))
        img.paste(Image.new("RGB", (W, H), P["crest"][:3]), (0, 0), line)


def haze_band(y, height, alpha):
    """A soft band of dust hanging over a layer's base."""
    m = Image.new("L", (W, H))
    md = ImageDraw.Draw(m)
    for yy in range(int(y - height), min(H, int(y + height * 0.3))):
        t = 1 - abs(yy - y) / height
        md.line([(0, yy), (W, yy)], fill=int(max(0.0, t) * alpha))
    return Image.composite(Image.new("RGB", (W, H), hexrgb(P["haze"])), img, m)


L = P["layers"]
layer(mesas(0.53, [(0.08, 0.075, 0.07), (0.42, 0.05, 0.045), (0.86, 0.09, 0.085)], 1), *L[0], FADE[0], strata=True)
img = haze_band(0.535 * H, 0.04 * H, 75)
layer(ridge(0.585, 0.018, 1), *L[1], FADE[1], crest=True)
layer(mesas(0.625, [(0.2, 0.06, 0.05), (0.71, 0.045, 0.035)], 2), *L[2], FADE[2], strata=True)
img = haze_band(0.63 * H, 0.04 * H, 45)
layer(ridge(0.70, 0.03, 2), *L[3], FADE[3], crest=True)
layer(ridge(0.81, 0.04, 3), *L[4], FADE[4], crest=True)
layer(ridge(0.92, 0.035, 4), *L[5], FADE[5])

# The light path: the suns' glow laid across the near dunes toward the viewer.
path = Image.new("L", (W, H))
ImageDraw.Draw(path).polygon([(SUN_X - 0.012 * W, 0.54 * H), (SUN_X + 0.012 * W, 0.54 * H),
                              (SUN_X + 0.14 * W, H), (SUN_X - 0.1 * W, H)], fill=255)
fall = Image.new("L", (1, H))
for y in range(H):
    fall.putpixel((0, y), int(120 * max(0.0, 1 - (y - 0.54 * H) / (0.46 * H)) ** 1.4) if y > 0.54 * H else 0)
path = ImageChops.multiply(path.filter(ImageFilter.GaussianBlur(W * 0.04)), fall.resize((W, H)))
img = Image.composite(ImageChops.add(img, Image.new("RGB", (W, H), P["warm"])), img, path)

# Film grain
noise = Image.effect_noise((W, H), P["grain"]).convert("RGB")
img = ImageChops.add(img, noise, scale=1.0, offset=-128)
img.save(OUT, quality=88, optimize=True, progressive=True)
print(OUT)
