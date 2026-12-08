// The rail's space trays: each space's heading and its Claudes sit in one
// rounded tray in the scene's accent (the shown theme's `accent`, so a day
// theme draws its own light one). Pure: the colours and sizes, no drawing.

/** A tray's corner radius, and the padding inside it. */
export const TRAY_RADIUS = 11;
export const TRAY_PAD = 7;
/** Space between trays: the list's own gap is 5, so a tray after the first adds this. */
export const TRAY_GAP_EXTRA = 9;
/** Edge width, the current tray's drawn half a pixel thicker (the padding gives it back). */
export const TRAY_EDGE = 1;
export const TRAY_EDGE_HERE = 1.5;

const HEX = /^#[0-9a-fA-F]{6}$/;
const alpha = (p) => Math.round(Math.max(0, Math.min(1, p)) * 255).toString(16).padStart(2, "0");

/** `hex` (#rrggbb) at `p` opacity as #rrggbbaa. */
export function withAlpha(hex, p) {
  return hex + alpha(p);
}

/**
 * One tray's look from the theme: the accent (the foreground when the theme
 * has none), the edge and fill at their alphas, and the edge width. The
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
    fill: withAlpha(accent, current ? 0.11 : 0.06),
    border: current ? TRAY_EDGE_HERE : TRAY_EDGE,
    pad: TRAY_PAD - (current ? TRAY_EDGE_HERE : TRAY_EDGE),
  };
}
