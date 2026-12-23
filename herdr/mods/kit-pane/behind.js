// What a grid tile hides: the terminals in its agent's tab that the grid
// doesn't show (a Run card's split, a log, any other shell), and the words for
// the tile's Open button. Pure: kit-pane/main.js reads panes() and draws.
import { realRun, runPaneName } from "./look.js";

/**
 * The terminal a running Run card is in, or null when that can't be told: the one
 * its script wrote, else ("unknown" without HC_TERMINAL_ID) the only pane with the
 * name runCard gives a lone card's. A step of a Run all has no name of its own.
 */
function runTerminal(run, panes) {
  const said = run.state.terminal;
  if (said && !/(^|\/)unknown$/.test(said)) return said;
  const name = runPaneName([realRun(run)]);
  const named = panes.filter((p) => p?.terminal && p.name === name);
  return named.length === 1 ? named[0].terminal : null;
}

/**
 * The terminals behind a tile, or null when there are none.
 * @param panes Herdr's panes()
 * @param me the tile's own pane
 * @param shown the addresses the grid shows (tiles, cards and chips: every agent)
 * @param runs the agent's Run cards. `running` is how many of the terminals here one runs in: a
 *   run in another tab doesn't count, and one that can't be placed leaves the count at 0 (not said)
 * @returns {{count, running, names}|null}
 */
export function behindTile(panes, me, shown = [], runs = []) {
  if (!me?.tab) return null;
  const all = Array.isArray(panes) ? panes : [];
  const others = all.filter((p) => p && p.tab === me.tab && p.pane !== me.pane && p.terminal && !shown.includes(p.terminal));
  if (!others.length) return null;
  const live = (Array.isArray(runs) ? runs : []).filter((r) => r?.state?.state === "running").map((r) => runTerminal(r, all));
  const running = live.includes(null) ? 0 : others.filter((p) => live.includes(p.terminal)).length;
  return { count: others.length, running, names: others.map((p) => p.name || p.title || "terminal") };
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

/** And in the narrowest: "▶ 2". */
export function behindCount(b) {
  return `▶ ${b.count}`;
}

/** The button's tooltip: the terminals by name (only their count while sharing), where it goes and the view key. */
export function behindTip(b, who, key, share) {
  const list = share ? [] : b.names.map((n) => `  ${n}`);
  const go = `Opens the focus view on ${share ? "this agent" : who}, with them showing`;
  return [behindText(b).replace(/ · Open$/, " behind this tile"), ...list, "", key ? `${go} (${key} switches views)` : go].join("\n");
}
