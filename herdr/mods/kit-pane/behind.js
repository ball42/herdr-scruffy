// What a grid tile hides: the terminals in its agent's tab that the grid
// doesn't show (a Run card's split, a log, any other shell), and the words for
// the tile's Open button. Pure: kit-pane/main.js reads panes() and draws.

/**
 * The terminals behind a tile, or null when there are none.
 * @param panes Herdr's panes()
 * @param me the tile's own pane
 * @param shown the addresses the grid shows (tiles, cards and chips: every agent)
 * @param runs the agent's Run cards; a running one counts toward `running`
 * @returns {{count, running, names}|null}
 */
export function behindTile(panes, me, shown = [], runs = []) {
  if (!me?.tab) return null;
  const others = (Array.isArray(panes) ? panes : [])
    .filter((p) => p && p.tab === me.tab && p.pane !== me.pane && p.terminal && !shown.includes(p.terminal));
  if (!others.length) return null;
  const live = (Array.isArray(runs) ? runs : []).filter((r) => r?.state?.state === "running").length;
  return { count: others.length, running: Math.min(others.length, live), names: others.map((p) => p.name || p.title || "terminal") };
}

/** The button's words: "▶ 2 terminals · Open", "▶ 1 terminal · 1 running · Open". */
export function behindText(b) {
  const n = `${b.count} terminal${b.count === 1 ? "" : "s"}`;
  return ["▶ " + n, b.running ? `${b.running} running` : null, "Open"].filter(Boolean).join(" · ");
}

/** The same in a tile too narrow for the words: "▶ 2 · Open" (its tooltip and label keep them). */
export function behindShort(b) {
  return `▶ ${b.count} · Open`;
}

/** The button's tooltip: the terminals by name (only their count while sharing), where it goes and the view key. */
export function behindTip(b, who, key, share) {
  const list = share ? [] : b.names.map((n) => `  ${n}`);
  const go = `Opens the focus view on ${share ? "this agent" : who}, with them showing`;
  return [behindText(b).replace(/ · Open$/, " behind this tile"), ...list, "", key ? `${go} (${key} switches views)` : go].join("\n");
}
