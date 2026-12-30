// The selected tab with Panes set to One sheet (Settings, Look): it reaches down to its pane and takes the colour of the
// pane's header, so the two read as one. The idea is Herdr's shipped `sheet-tabs` mod's. Pure.
import { ORANGE, mark } from "./look.js";
import { headerTheme, programFill, programTheme, ratio } from "./program.js";
import { div } from "gpui-kit";

/** The joined tab's height: from the bar's bottom up, with the bar's 46 px leaving 8 above it. */
export const JOINED_PX = 38;

const find = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);

/** Whether the shown tree's panes are laid as One sheet: herdr-signals' panes.js is what gives them a veil. The grid has no such panes. */
export const isOneSheet = (root) => typeof find(find(root, "sheet"), "main")?.content?.pane?.veil === "number";

/**
 * The theme a joined tab is drawn with, on `background`: the header's own, or a full-screen program's when its pane is
 * the only one on screen. `panes` are the tab's.
 */
export function joinTheme(t, panes) {
  const shown = panes.find((p) => p.zoomed) ?? (panes.length === 1 ? panes[0] : null);
  const fill = programFill(shown);
  return fill ? programTheme(t, fill) : headerTheme(t);
}

/** A state's glyph on a joined tab. The needs-you one gets a plate where the program's colour would swallow it, as on the header. */
export function joinMark(kind, pulse, t) {
  if (kind !== "blocked" || !/^#[0-9a-f]{6}$/i.test(t.background) || ratio(ORANGE, t.background) >= 3) return mark(kind, pulse);
  return div().flex_none().rounded(3).bg(ratio(ORANGE, "#000000") > ratio(ORANGE, "#ffffff") ? "#000000" : "#ffffff").child(mark(kind, pulse));
}
