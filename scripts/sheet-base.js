// The newer base (the default where Herdr has it; config look.base says otherwise): Herdr 0.1.19 rebuilt its main layout
// around one surface, the "sheet", which holds the panes and the Files panel. This gives that tree the classic build's nodes and look, so the rest of
// make-layout runs on it as it is: the empty row under the sheet becomes the status row, the panes are rounded cards with
// gaps, and Herdr's own choices go (options.js declares the kit's). The sheet's fills and corners stay here, and dress.js
// clears them. make-layout.js gives the
// sidebar's blocks to kit-spaces. Pure.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const find = (n, id) => (!isObj(n) ? null : n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);

// The classic main layout's look (tests/sheet-base.test.js holds the two builds to the same).
const ROOT_LOOK = { background: "canvas", terminal_padding: [14, 12], divider: { width: 1, color: "border" } };
const EDGE = 8; // around the panes, and between them, the Files panel and the rail
const CARDS = {
  gap: EDGE, radius: 10, background: "background", lone: true,
  border: { width: 1, color: "border" }, focus: { width: 1, color: "accent" },
};
const HEADER = { height: 30, position: "top", reveal: "always" };
const STATUS_PX = 28;

const PARTS = ["sidebar", "tabs", "work-body", "sheet", "work-bottom"];

/** Whether `tree` is Herdr's newer main layout, with every part fromSheet uses. */
export function isSheetMain(tree) {
  return isObj(tree) && PARTS.every((id) => find(tree, id)) && isObj(find(find(tree, "sheet"), "main")?.content?.pane);
}

/** A copy of Herdr's newer main layout (isSheetMain) with the classic one's status row and look. */
export function fromSheet(main) {
  const out = { ...JSON.parse(JSON.stringify(main)), ...JSON.parse(JSON.stringify(ROOT_LOOK)) };
  delete out.options;
  find(out, "sidebar").background = "chrome";

  const bottom = find(out, "work-bottom");
  for (const k of Object.keys(bottom)) delete bottom[k];
  Object.assign(bottom, { id: "status", type: "block", size: { px: STATUS_PX }, content: { mod: "workspace-status" } });

  // One edge all round and one gap, as the classic body has, so Herdr's margins at the sheet's sides take no room.
  Object.assign(find(out, "work-body"), { padding: EDGE, gap: EDGE });
  for (const id of ["sheet-left-margin", "sheet-right-margin"]) {
    const margin = find(out, id);
    if (margin) margin.hidden = true;
  }
  const sheet = find(out, "sheet");
  sheet.gap = EDGE;
  delete sheet.divider;

  const { content } = find(sheet, "main");
  const { content: header } = content.pane.header ?? {};
  content.pane = { ...JSON.parse(JSON.stringify(CARDS)), header: { content: header ?? { mod: "pane" }, ...HEADER } };

  // Files and Changes draw their own card again: `bare` leaves that to the sheet's fill.
  const panel = find(sheet, "panel");
  if (panel) {
    delete panel.padding;
    for (const id of ["files", "changes"]) {
      const c = find(panel, id)?.content;
      if (!isObj(c?.props)) continue;
      delete c.props.bare;
      if (!Object.keys(c.props).length) delete c.props;
    }
  }
  return out;
}

// Rows nobody can drag. Their height is Herdr's, and two of them have another one on the other base under the same id.
const FIXED = ["tabs", "sidebar-top", "sidebar-footer"];

/**
 * `clicks` (node id -> fields) for a build on the sheet base or not. On the sheet, FIXED rows lose the size the last
 * build had, so a rebuild takes a height Herdr has changed since. A classic build after one on the sheet drops them
 * too, and shows a hidden sidebar, since the classic layout has no button that brings it back.
 */
export function fitClicks(clicks, sheet) {
  // "sidebar-top" is in the newer layout alone, in both views.
  if (!sheet && !Object.prototype.hasOwnProperty.call(clicks, "sidebar-top")) return clicks;
  const out = { ...clicks };
  for (const id of FIXED) {
    if (!isObj(out[id])) continue;
    const { size, ...rest } = out[id];
    out[id] = rest;
  }
  if (!sheet && isObj(out.sidebar)) {
    const { hidden, ...rest } = out.sidebar;
    out.sidebar = rest;
  }
  return out;
}
