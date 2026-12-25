// The grid button's key in keycaps, for the tooltips that leave the grid
// (the strip's button, a tile's Open). herdr-signals reads Herdr's keys() each
// poll and publishes the result as kit.viewKey. Pure: no herdr globals.

// chordCaps and its tables are a copy of kit-keys/keys.js's (tests/grid-exit.test.js checks).
const MODS = [["ctrl", "⌃"], ["alt", "⌥"], ["shift", "⇧"], ["cmd", "⌘"]];
const MOD_ALIAS = { opt: "alt", option: "alt", meta: "cmd", super: "cmd", control: "ctrl", command: "cmd" };
const KEY_CAPS = {
  enter: "↩", return: "↩", escape: "⎋", esc: "⎋", tab: "⇥", space: "␣", backspace: "⌫", delete: "⌦",
  up: "↑", down: "↓", left: "←", right: "→", pageup: "⇞", pagedown: "⇟", home: "↖", end: "↘",
};

/**
 * One chord as macOS keycaps, modifiers first in the system's order
 * (⌃ ⌥ ⇧ ⌘): "cmd-shift-k" gives ["⇧", "⌘", "K"], "cmd-alt-]" ["⌥", "⌘", "]"],
 * "enter" ["↩"]. A "-" key ("cmd--") is kept as the key.
 */
export function chordCaps(chord) {
  let rest = String(chord ?? "").trim();
  const mods = new Set();
  for (;;) {
    const m = /^([a-z]+)-(.+)$/i.exec(rest);
    if (!m) break;
    const name = MOD_ALIAS[m[1].toLowerCase()] ?? m[1].toLowerCase();
    if (!MODS.some(([n]) => n === name)) break;
    mods.add(name);
    rest = m[2];
  }
  const caps = MODS.filter(([n]) => mods.has(n)).map(([, c]) => c);
  const lower = rest.toLowerCase();
  if (rest) caps.push(KEY_CAPS[lower] ?? (/^f\d{1,2}$/.test(lower) ? lower.toUpperCase() : rest.length === 1 ? rest.toUpperCase() : rest));
  return caps;
}

/** The key bound to `action` as keycaps, "⇧⌘G", from Herdr's keys() list; null when it isn't bound. */
export function keyFor(list, action) {
  const b = (Array.isArray(list) ? list : []).find((k) => k?.action === action && k.keys);
  if (!b) return null;
  return String(b.keys).trim().split(/\s+/).map((c) => chordCaps(c).join("")).join(" ");
}

/** The view key's keycaps. */
export const viewKey = (list) => keyFor(list, "herdr-signals.view-toggle");

/** The key sheet's keycaps: the empty rail points at it. */
export const sheetKey = (list) => keyFor(list, "herdr-signals.keys");

/** The keycaps of the keys that do what a click on a strip count does (strip.js stripCounts); null for one that isn't bound. */
export const countKeys = (list) => ({
  urgent: keyFor(list, "herdr-signals.urgent"), ask: keyFor(list, "herdr-signals.next-ask"), ready: keyFor(list, "herdr-signals.next-ready"),
});

/** The strip's view button tooltip: where it goes, and its key when bound. */
export function viewTip(grid, key) {
  const where = grid ? "Leave the grid for the focus view" : "Show the grid";
  return key ? `${where} (${key})` : where;
}
