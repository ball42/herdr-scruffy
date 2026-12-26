// The header over a full-screen program (btop, vim): Herdr gives it the program's solid background
// (PaneInfo.program_background), which can be any colour at all. This works out a theme that reads on it. Pure.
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

const fills = (t) => [t.background, flat(t.hover, t.background)];
/** A state colour as a word's ink on this header: itself where it reads 4.5:1, else moved toward the text colour until it does. */
export const wordInk = (t, colour) => quietInk({ muted: colour, foreground: t.foreground }, fills(t));
