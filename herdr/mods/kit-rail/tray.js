// The rail's space trays: each space's heading and its Claudes sit in one
// rounded tray in the scene's accent (the shown theme's `accent`, so a day
// theme draws its own light one). Pure: the colours and sizes, no drawing.

/** A tray's corner radius, and the padding inside it. */
export const TRAY_RADIUS = 11;
export const TRAY_PAD = 7;
/** Space after a tray, and between a row and the next in the list's other rows. */
export const TRAY_GAP = 14;
export const ROW_GAP = 5;
/**
 * Top padding of the "No Claude on these" heading, so the gap above it stays 19 px as it was:
 * 14 under a row without a spacer (the row's own 5 px below makes 19), and 5 under a tray's last
 * row, whose spacer is already 14.
 */
export const LOOSE_HEAD_PT = 14;
export const LOOSE_HEAD_AFTER_TRAY = 5;
/** What a tray takes from a row's width: padding and edge on both sides. */
export const TRAY_H_PAD = TRAY_PAD * 2;
/** Edge width, the current tray's drawn half a pixel thicker (the padding gives it back). */
export const TRAY_EDGE = 1;
export const TRAY_EDGE_HERE = 1.5;

const FILL = 0.06;
const FILL_CURRENT = 0.11;
const HEX = /^#[0-9a-fA-F]{6}$/;
const alpha = (p) => Math.round(Math.max(0, Math.min(1, p)) * 255).toString(16).padStart(2, "0");

/** `hex` (#rrggbb) at `p` opacity as #rrggbbaa. */
export function withAlpha(hex, p) {
  return hex + alpha(p);
}

/**
 * What the rail's rows stand on: its own colour, or the theme's background where a picture
 * shows through the rail (herdr-signals/dress.js makes `chrome` clear there). Always solid,
 * so words on it read whatever the picture is.
 */
export function ground(t) {
  return [t?.chrome, t?.background].find((c) => HEX.test(c ?? "")) ?? "#000000";
}

/**
 * One tray's look from the theme: the accent (the foreground when the theme
 * has none), the edge at its alpha, the fill at its own over the ground (solid,
 * so no picture shows through), and the edge width. The
 * current space's tray is stronger on all three; it also keeps its ● (main.js),
 * so "current" never rests on colour.
 * @param t a theme() record
 * @param current whether this is the shown space
 */
export function trayLook(t, current) {
  const accent = HEX.test(t?.accent ?? "") ? t.accent : HEX.test(t?.foreground ?? "") ? t.foreground : "#888888";
  return {
    accent,
    edge: withAlpha(accent, current ? 0.8 : 0.3),
    fill: over(ground(t), accent, current ? FILL_CURRENT : FILL),
    border: current ? TRAY_EDGE_HERE : TRAY_EDGE,
    pad: TRAY_PAD - (current ? TRAY_EDGE_HERE : TRAY_EDGE),
  };
}

// Colour helpers, copies of herdr-signals/colour.js's contrast and linear mix (a mod can't import another mod's folder; tests/tray.test.js checks they agree).
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const unlin = (l) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const luma = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrastOf(a, b) {
  const [hi, lo] = [luma(a), luma(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` at opacity `p` over `under`, the way the tray's fill lands on the panel (blended in sRGB, as a translucent fill is). */
export function over(under, top, p) {
  const u = rgb(under), v = rgb(top);
  return toHex(u.map((c, i) => c + (v[i] - c) * p));
}

/** A blend from `a` toward `b` in linear RGB. */
export function toward(a, b, t) {
  const la = rgb(a).map(lin), lb = rgb(b).map(lin);
  return toHex(la.map((c, i) => unlin(c + (lb[i] - c) * t)));
}

/** The contrast the heading text aims for against its own fill (4.5 is the floor; the extra is margin). */
export const HEADING_CONTRAST = 4.6;
const NUDGE_STEP = 0.05;

/**
 * The heading's text colour: the accent, nudged toward the theme's foreground
 * only as far as it takes to reach HEADING_CONTRAST against the fill it sits on
 * (the accent at the tray's fill opacity, over the theme's background). An
 * accent that already reads is returned as it is, and the foreground itself is
 * the end of the nudge.
 * @param t a theme() record
 * @param current whether this is the current space's tray (the stronger fill)
 */
export function headingInk(t, current) {
  const { accent, fill } = trayLook(t, current);
  const bg = ground(t);
  const fg = HEX.test(t?.foreground ?? "") ? t.foreground : contrastOf("#000000", bg) > contrastOf("#ffffff", bg) ? "#000000" : "#ffffff";
  for (let k = 0; k <= 1 + 1e-9; k += NUDGE_STEP) {
    const ink = k === 0 ? accent : toward(accent, fg, Math.min(k, 1));
    if (contrastOf(ink, fill) >= HEADING_CONTRAST) return ink;
  }
  return fg;
}
