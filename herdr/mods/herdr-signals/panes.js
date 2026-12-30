// The focus view's panes on Herdr's newer main layout, as Settings, Look, Panes says: "cards", rounded with gaps, or
// "sheet" (One sheet), square with a thin line between them, a veil on the panes without the keyboard, and the tab bar
// right above, so kit-tabs can join the selected tab to its pane (its join.js reads the veil here to know).
// herdr-signals writes the look into the tree. It isn't the choice's own `set`: Herdr's docs name no veil among the
// fields a choice may set, and a layout with one bad choice doesn't load. The grid has its own tiles and stays as it is. Pure.

const EDGE = 8; // around the panes, and between them, the Files panel and the rail
const line = (color) => ({ width: 1, color });

/** The cards, which are the classic main layout's (scripts/sheet-base.js builds with them). */
export const CARDS = {
  body: { padding: EDGE, gap: EDGE },
  pane: { gap: EDGE, radius: 10, background: "background", lone: true, border: line("border"), focus: line("accent") },
  header: { height: 30, position: "top", reveal: "always" },
};

/** How much of the theme's background is laid over a pane without the keyboard: Herdr's own, and words still read under it (tests/one-sheet.test.js). */
export const VEIL = 0.15;
const SHEET = { gap: 0, radius: 0, lone: true, border: line("border"), focus: line("accent"), focus_lone: false, veil: VEIL };
// With no picture the panes are solid, so what shows in a 1 px gap is the line, and a lone pane needs none under its tab.
const SOLID = { gap: 1, background: "background", border: line("background") };

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const find = (n, id) => (!isObj(n) ? null : n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);
const clone = (v) => JSON.parse(JSON.stringify(v));

/** Whether `tree` is Herdr's newer main layout, in either view. The classic one has no such block. */
export const isNewer = (tree) => find(tree, "sidebar-top") !== null;

/**
 * Lays the panes of `tree` (in place) as `panes` says. `tree` may be laid either way already, as the shown one is:
 * Cards writes only over One sheet, so a tree that is Cards is left alone.
 */
export function layPanes(tree, { panes, picture }) {
  if (!isNewer(tree)) return;
  const main = find(tree, "sheet") && find(tree, "main");
  const pane = isObj(main?.content?.pane) ? main.content.pane : null;
  const body = find(tree, "work-body");
  const one = panes === "sheet" && pane !== null;
  // No room above the panes, for the tab. Herdr takes one number for top and bottom, so they reach the status bar too.
  if (one) Object.assign(body, { padding: [0, EDGE] });
  else if (Array.isArray(body?.padding)) Object.assign(body, clone(CARDS.body));
  if (!pane || (!one && pane.veil === undefined)) return;
  const { header } = pane;
  main.content.pane = {
    ...clone(one ? { ...SHEET, ...(picture ? {} : SOLID) } : CARDS.pane),
    ...(header ? { header: { ...header, height: one ? 32 : CARDS.header.height } } : {}),
  };
  if (one && !picture) main.background = "border";
}
