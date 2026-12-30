// The header's colours: a theme whose every word reads on it. Usually its fill is the theme's background; over a
// full-screen program (btop, vim) Herdr gives it the program's solid background (PaneInfo.program_background), which
// can be any colour at all. kit-pane's copy is the source; kit-tabs holds the same file for the tab that joins its pane (tests/look.test.js). Pure.
import { flat, isLight, quietInk } from "./look.js";

const HEX = /^#[0-9a-fA-F]{6}$/;
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const luminance = (h) => {
  const [r, g, b] = channels(h).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast of two #rrggbb colours. */
export const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The program's background as the header may use it, or null for the header's own fill. */
export const programFill = (pane) => (HEX.test(pane?.program_background ?? "") ? pane.program_background.toLowerCase() : null);

/**
 * `t` redrawn for a header on `bg`: its text colour where that reads, else white or black (one of them always reads
 * 4.5:1); its quiet colours taken toward it until they do; and a hover that moves away from the text, so pointing at
 * a button never costs contrast. The line under the header is `bg` too, so header and program are one surface.
 */
export function programTheme(t, bg) {
  const own = [t.foreground, t.background].find((c) => HEX.test(c ?? "") && ratio(c, bg) >= 4.5);
  const foreground = own ?? (ratio("#ffffff", bg) >= ratio("#000000", bg) ? "#ffffff" : "#000000");
  const hover = `${ratio("#ffffff", foreground) < ratio("#000000", foreground) ? "#000000" : "#ffffff"}33`;
  const out = { ...t, background: bg, chrome: bg, foreground, hover };
  const ink = (c) => quietInk({ muted: c, foreground }, fills(out));
  return { ...out, muted: ink(t.muted), dim: ink(t.dim), working: ink(t.working), border: flat(`${foreground}55`, bg) };
}

const isHex = (c) => HEX.test(c ?? "");
const fills = (t) => [t.background, flat(t.hover, t.background)].filter(isHex);
// What a quiet word sits on in the usual header: the header, a hovered button, and the unknown model's chip (clear over a picture).
const quietFills = (t) => [...fills(t), t.chrome].filter(isHex);

/** `t` for the usual header, on the theme's own background: only its quiet colours change, each as far toward the text colour as it needs to read 4.5:1. */
export function headerTheme(t) {
  const ink = (c) => quietInk({ muted: c, foreground: t.foreground }, quietFills(t));
  return { ...t, muted: ink(t.muted), dim: ink(t.dim) };
}

const OVER_QUIET = 1.1; // how much better the needs-you words read than the quiet ones: some scenes' colour is hard to tell from grey with deuteranopia

/** The needs-you colour as a word's ink on the usual header (`t` from headerTheme): moved toward the text colour until it stands out from every quiet word there. */
export function needsInk(t, colour) {
  const on = fills(t);
  if (!isHex(colour) || !isHex(t.foreground)) return colour;
  const least = on.map((f) => OVER_QUIET * Math.max(4.5, ...[t.muted, t.dim].filter(isHex).map((c) => ratio(c, f))));
  for (let i = 0; i < 20; i++) {
    const c = flat(`${t.foreground}${Math.round((255 * i) / 20).toString(16).padStart(2, "0")}`, colour);
    if (on.every((f, n) => ratio(c, f) >= least[n])) return c;
  }
  return t.foreground;
}

/** A state colour as a word's ink on this header: itself where it reads 4.5:1, else moved toward the text colour until it does. */
export const wordInk = (t, colour) => quietInk({ muted: colour, foreground: t.foreground }, fills(t));
