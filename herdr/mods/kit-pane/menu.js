// The ⋯ menu of a title bar: what is in it and where it opens. The bar itself never changes under the pointer, so
// its actions are words in a menu below it. Pure: menu-view.js draws it, main.js opens it.

/** The menu's sizes in px: its width, a row, the line between two groups with its margins, its padding, and its distance from the ⋯. */
export const MENU = { W: 252, ROW: 30, LINE: 9, PAD: 5, UNDER: 4 };

const SNOOZE = [["15m", "Snooze for 15 minutes"], ["1h", "Snooze for 1 hour"], ["done", "Snooze until done"]];

/**
 * The menu's groups of {id, glyph, label, hint?}. Close is last, in a group of its own.
 * @param m {tile, agent: whether the kit follows it, snoozed, focused: snoozed by focus mode, which isn't ended here, settled: put away (it counts as snoozed too),
 *   pinned, lit: this tile is the spotlight, opening: its Open already waits for the focus view, zoomed, viewKey}
 */
export function menuGroups(m) {
  const snooze = !m.agent ? [] : m.settled ? [{ id: "unsettle", glyph: "✓", label: "Unsettle" }] : m.snoozed && !m.focused ? [{ id: "end-snooze", glyph: "☀", label: "End snooze" }]
    : SNOOZE.map(([c, label]) => ({ id: `snooze-${c}`, glyph: "zz", label }));
  const rest = m.tile ? [
    [{ id: "pin", glyph: "⚲", label: m.pinned ? "Unpin" : "Pin" },
      { id: "spotlight", glyph: m.lit ? "▦" : "⤢", label: m.lit ? "Back to the grid" : "Spotlight" },
      ...(m.opening ? [] : [{ id: "open", glyph: "↗", label: "Open in the focus view", hint: m.viewKey ?? undefined }])],
  ] : [
    [{ id: "split-right", icon: "split-right", label: "Split right" },
      { id: "split-down", icon: "split-down", label: "Split down" },
      { id: "zoom", icon: m.zoomed ? "unzoom" : "zoom", label: m.zoomed ? "Unzoom" : "Zoom" }],
    [{ id: "close", icon: "close", label: "Close" }],
  ];
  return [snooze, ...rest].filter((g) => g.length);
}

/**
 * What a right-click on a tab or a space offers while sharing (look.js shareMenu): Herdr's own menu less the rows that
 * open a box with real names in it. Those say why they do nothing (`off`).
 */
export function shareGroups(kind) {
  const off = (id, what) => ({ id: `off-${id}`, glyph: "◍", label: `${what} off while sharing`, off: true });
  const close = [{ id: "close", icon: "close", label: kind === "tab" ? "Close tab" : "Close space" }];
  return kind === "tab" ? [[{ id: "new-tab", glyph: "+", label: "New tab" }], [off("rename", "Rename is")], close]
    : [[off("rename", "Rename is"), off("worktrees", "Worktrees are")], close];
}

/** How tall the menu is, px. */
export const menuHeight = (groups) => 2 * MENU.PAD + groups.reduce((h, g) => h + g.length * MENU.ROW, 0) + (groups.length - 1) * MENU.LINE;

/**
 * What openOverlay takes to open it: under the ⋯ whose box is `bounds` (window px, as Herdr's events report it), their
 * right edges in line. A box nobody has reported yet leaves it to Herdr, which opens a popup at the pointer.
 */
export function menuSpec(bounds, groups, props, zoom = 1) {
  const at = bounds ? { x: Math.max(0, bounds.x + bounds.width - MENU.W * zoom), y: bounds.y + bounds.height + MENU.UNDER * zoom } : null;
  return { mod: "kit-pane", kind: "popup", width: MENU.W, height: menuHeight(groups), ...(at ? { at } : {}), props };
}
