// kit-keys' pure logic: the key sheet's rows (Herdr's keys() sorted into the
// kit's, the rail's and Herdr's own groups), keycap text, the typed filter and
// the cursor. No herdr globals here; main.js draws and wires it.

export const ROW_H = 32;
export const HEAD_H = 30;
export const HEADER = 78; // px: the heading and the query line
export const PAD = 12;
export const LIST_H = 400;

/** The dialog's exact size in px. Keep equal to strip-fit.js KEYS_DIALOG (a test checks it). */
export function dialogSize() {
  return { width: 660, height: HEADER + LIST_H + 2 * PAD };
}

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

/** The kit's actions in plain words, matching the README's key table. */
export const KIT_LABELS = {
  "herdr-signals.view-toggle": "Show the grid, or leave the grid",
  "herdr-signals.view-focus": "Show the focus view",
  "herdr-signals.view-grid": "Show the grid",
  "herdr-signals.scenes": "Open the scene picker: type a name to find a scene",
  "herdr-signals.scene-next": "Next scene",
  "herdr-signals.scene-prev": "Previous scene",
  "herdr-signals.spot-next": "Spotlight the next agent",
  "herdr-signals.spot-prev": "Spotlight the previous agent",
  "herdr-signals.grid-all": "Show every space's agents in the grid",
  "herdr-signals.urgent": "Go to the most urgent agent",
  "herdr-signals.focus": "Focus mode: hold back finished agents",
  "herdr-signals.settle": "Settle the agent you're in",
  "herdr-signals.jump": "Jump to an agent by name",
  "herdr-signals.share": "Share mode: hide names",
  "herdr-signals.keys": "Show this key sheet",
  "herdr-signals.check-update": "Check for updates",
  "herdr-signals.rail": "Show or hide the agent rail",
  "kit-rail.reach": "Put the keyboard on the rail, or back in the terminal",
};

/** An action of the kit (herdr-signals, or any mod named kit-<something>). */
export function isKitAction(action) {
  return /^(herdr-signals|kit-[a-z0-9-]+)\./.test(String(action ?? ""));
}

const sentence = (s) => { const t = s.replace(/[._-]+/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : s; };

/** A kit action in plain words: the table's, else "Press the <id> button" for an add-on's press-<id>, else the command's own name humanised. */
export function kitLabel(action) {
  if (KIT_LABELS[action]) return KIT_LABELS[action];
  const cmd = String(action).replace(/^[^.]*\./, "");
  const press = /^press-(.+)$/.exec(cmd);
  if (press) return `Press the ${press[1].replace(/[._-]+/g, " ")} button`;
  return sentence(cmd);
}

/** Herdr's own action in words, as its help list does: "tab.new" is "tab new", "pane.go:left" is "pane go left", "send:x" is type "x". */
export function herdrLabel(action) {
  if (action.startsWith("send:")) return "type " + JSON.stringify(action.slice(5));
  const [name, arg] = action.split(":");
  const words = name.replace(/[._]/g, " ");
  return arg ? `${words} ${arg}` : words;
}

/** The rail's own keys, while it has the keyboard: moving about it (kit-rail/main.js `key`), then an open card's (expand.js `key`, multi-ui.js). Static. */
export const RAIL_KEYS = [
  { chords: ["up", "down"], label: "Move between agents" },
  { chords: ["tab", "shift-tab"], label: "Go through the agent's buttons: Run, Copy, Show (the whole command), Snooze and the rest" },
  { chords: ["enter"], label: "Open the agent's card, or press the button you're on" },
  { chords: ["escape"], label: "Close the open card (or clear the ticked cards), then back to the terminal" },
  { chords: ["escape"], label: "On a Run card shown whole: fold it again" },
  { chords: ["enter"], label: "In an open card: send the answer or reply" },
  { chords: ["]"], label: "Open the next agent that needs you" },
  { chords: ["1–9"], label: "In an open card: pick that option of a permission or menu (No opens a box for the reason)" },
  { chords: ["up", "down"], label: "In an open menu: move between its questions" },
];

const HERDR_GROUPS = [
  ["Spaces", /^space\./],
  ["Tabs", /^tab\./],
  ["Panes", /^pane\./],
  ["Agents", /^agent\./],
  ["Terminal", /^terminal\.|^send:/],
  ["Window", /./],
];

/** Where a binding applies: nothing for global, else the layout's name ("layout:scruffy" is "scruffy"). */
export function scopeOf(section) {
  if (!section || section === "global") return "";
  return String(section).replace(/^layout:/, "");
}

/** Rows for one list of bindings, one per action and scope, its chords merged in the order given. */
function merge(list, label) {
  const by = new Map();
  for (const k of list) {
    const scope = scopeOf(k.section);
    const id = `${k.action} | ${scope}`;
    let r = by.get(id);
    if (!r) { r = { action: k.action, label: label(k.action), scope, chords: [] }; by.set(id, r); }
    if (k.keys && !r.chords.includes(k.keys)) r.chords.push(k.keys);
  }
  return [...by.values()].map((r) => ({ ...r, caps: r.chords.map(chordCaps) }));
}

const textOf = (r, title) => [title, r.label, r.scope, r.action, ...(r.chords ?? [])].join(" ").toLowerCase();

/**
 * The sheet's sections from Herdr's keys() list, in order: "Scruffy" (the kit's
 * actions), "On the rail" (static), then Herdr's own groups. `query` keeps the
 * rows where every typed word is in the label, the chord, the action or the
 * section's name. Empty sections go. `share` (share mode) hides the text a `send:` key types. Each section is {title, rows}, each row
 * {label, scope, caps: [[cap, ...], ...], chords}.
 */
export function buildSheet(list, query = "", share = false) {
  const typed = []; // sharing: each text a key types becomes its number here, so neither the row nor the filter can say it
  const hide = (k) => {
    if (!share || !k.action.startsWith("send:")) return k;
    if (!typed.includes(k.action)) typed.push(k.action);
    return { ...k, action: `send:${typed.indexOf(k.action) + 1}` };
  };
  const label = (action) => (share && action.startsWith("send:") ? "type your own text" : herdrLabel(action));
  const all = (Array.isArray(list) ? list : []).filter((k) => k && typeof k.action === "string" && typeof k.keys === "string").map(hide);
  const kit = all.filter((k) => isKitAction(k.action));
  const rest = all.filter((k) => !isKitAction(k.action));
  const sections = [{ title: "Scruffy", rows: merge(kit, kitLabel) }];
  sections.push({ title: "On the rail", rows: RAIL_KEYS.map((r) => ({ action: "", label: r.label, scope: "", chords: r.chords, caps: r.chords.map(chordCaps), rail: true })) });
  const seen = new Set();
  for (const [title, re] of HERDR_GROUPS) {
    const mine = rest.filter((k) => !seen.has(k) && re.test(k.action) && (seen.add(k) || true));
    sections.push({ title, rows: merge(mine, label) });
  }
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return sections
    .map((s) => ({ title: s.title, rows: s.rows.filter((r) => { const text = textOf(r, s.title); return words.every((w) => text.includes(w)); }) }))
    .filter((s) => s.rows.length > 0);
}

/** The sheet as one flat list for scrolling: a head item then its rows. */
export function flatten(sections) {
  const out = [];
  for (const s of sections) {
    out.push({ kind: "head", title: s.title, count: s.rows.length });
    for (const r of s.rows) out.push({ kind: "row", ...r });
  }
  return out;
}

export const keysStart = () => ({ query: "", top: 0 });

const PAGE = 8;

/**
 * One key press. `ev` is {keystroke, key_char}; `count` the flat list's length.
 * Typing edits the query (and returns to the top); up and down scroll a line,
 * pageup and pagedown a page, home and end jump; backspace deletes; escape or
 * cmd-. closes. Other keys change nothing.
 * @returns {{state: {query: string, top: number}, close: boolean, handled: boolean}}
 */
export function keysStep(state, ev, count) {
  const ks = ev?.keystroke ?? "";
  const last = Math.max(0, count - 1);
  const keep = (next) => ({ state: next, close: false, handled: true });
  if (ks === "escape" || ks === "cmd-.") return { state, close: true, handled: true };
  if (ks === "down" || ks === "ctrl-n") return keep({ ...state, top: Math.min(state.top + 1, last) });
  if (ks === "up" || ks === "ctrl-p") return keep({ ...state, top: Math.max(state.top - 1, 0) });
  if (ks === "pagedown") return keep({ ...state, top: Math.min(state.top + PAGE, last) });
  if (ks === "pageup") return keep({ ...state, top: Math.max(state.top - PAGE, 0) });
  if (ks === "home") return keep({ ...state, top: 0 });
  if (ks === "end") return keep({ ...state, top: last });
  if (ks === "backspace") return keep({ query: state.query.slice(0, -1), top: 0 });
  const ch = ev?.key_char;
  if (typeof ch === "string" && ch.length === 1 && ch >= " " && !/^(ctrl|cmd|alt)-/.test(ks)) return keep({ query: state.query + ch, top: 0 });
  return { state, close: false, handled: false };
}
