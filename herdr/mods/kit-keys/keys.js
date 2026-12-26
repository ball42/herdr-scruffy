// kit-keys' pure logic: the key sheet's rows (Herdr's keys() sorted into the
// kit's, the rail's and Herdr's own groups), keycap text, the typed filter and
// scrolling. No herdr globals here; main.js draws and wires it.
import { RAIL_KEYS } from "./rail-keys.js";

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
  "layout.switch:scruffy": "Switch to scruffy",
};

/** An action of the kit: in its table, or of herdr-signals or any mod named kit-<something>. */
export function isKitAction(action) {
  return Object.hasOwn(KIT_LABELS, String(action ?? "")) || /^(herdr-signals|kit-[a-z0-9-]+)\./.test(String(action ?? ""));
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

const side = (left, right, up, down) => ({ left, right, up, down });
const SIDES = side("on the left", "on the right", "above", "below");

/**
 * Herdr's own actions in plain words: by the whole action, or by its name with the words for its value
 * (a function; what it can't say, undefined, is left to the humanised name).
 */
const HERDR_LABELS = {
  "space.new": "New space", "space.close": "Close the space", "space.rename": "Rename the space", "space.next": "Next space", "space.prev": "Previous space",
  "tab.new": "New tab", "tab.close": "Close the tab", "tab.rename": "Rename the tab", "tab.next": "Next tab", "tab.prev": "Previous tab",
  "tab.settle": "Put the tab away: it keeps running", "tab.unsettle": "Bring a tab back that was put away",
  "pane.split:right": "Split the pane: a new one on the right", "pane.split:down": "Split the pane: a new one below",
  "pane.close": "Close the pane", "pane.zoom": "Show only this pane, or all of them again", "pane.rename": "Rename the pane",
  "agent.next": "Next agent", "agent.prev": "Previous agent",
  "terminal": "Leave this key to the program in the terminal", "terminal.open": "New terminal", "terminal.search": "Find in the terminal",
  "terminal.copy": "Copy", "terminal.paste": "Paste", "terminal.paste_image": "Paste a picture",
  "terminal.select_all": "Select everything in the terminal", "terminal.clear_selection": "Clear the selection",
  "send:\x1bb": "Move back a word", "send:\x1bf": "Move forward a word", "send:\x17": "Delete the word before the cursor",
  "send:\x01": "Go to the start of the line", "send:\x05": "Go to the end of the line", "send:\x15": "Delete back to the start of the line",
  "layout.switch": "Switch to the next layout", "layout.toggle:sidebar": "Show or hide the sidebar", "layout.reset": "Put the layout back as it shipped",
  "mod.open:picker": "Go to a tab, space or agent",
  "app.quit": "Quit Herdr", "app.hide": "Hide Herdr", "app.hide_others": "Hide other apps", "app.show_all": "Show all apps", "app.restart": "Restart Herdr",
  "app.reset": "Set your layout and keys aside, for Herdr's own screen",
  "app.palette": "Find any command by name", "app.settings": "Open Settings", "app.help": "Show Herdr's own list of keys", "app.welcome": "Show the welcome again",
  "app.whats_new": "Show what's new in Herdr", "app.feedback": "Send feedback about Herdr", "app.check_updates": "Check for a newer Herdr", "app.update": "Restart into the new Herdr",
  "app.zoom_in": "Make everything bigger", "app.zoom_out": "Make everything smaller", "app.zoom_reset": "Back to normal size",
  "window.close": "Close the window", "window.minimize": "Minimize the window", "window.maximize": "Maximize the window, or back",
};
const HERDR_VALUES = {
  "space.select": (n) => `Go to space ${n}`, "tab.select": (n) => `Go to tab ${n}`, "agent.select": (n) => `Go to agent ${n}`,
  "pane.go": (d) => SIDES[d] && `Go to the pane ${SIDES[d]}`,
  "pane.swap": (d) => SIDES[d] && `Swap with the pane ${SIDES[d]}`,
  "pane.resize": (d) => SIDES[d] && `Move the pane's edge ${d}`,
  "layout.switch": (name) => `Switch to ${name}`,
  "mod.open": (name) => `Open ${name}`,
  "app.theme": (name) => `Use the ${name} theme`,
};
/** The same while sharing, with the value a name the person chose. */
const HIDDEN_VALUES = { "layout.switch": "Switch to a layout of yours", "mod.open": "Open an add-on", "app.theme": "Use a theme of yours", send: "Type your own text" };

const split = (action) => { const i = action.indexOf(":"); return i < 0 ? [action, ""] : [action.slice(0, i), action.slice(i + 1)]; };

/** Herdr's own words for `action` from the tables, or undefined. */
function tableWords(action) {
  if (Object.hasOwn(HERDR_LABELS, action)) return HERDR_LABELS[action];
  const [name, value] = split(action);
  return value && Object.hasOwn(HERDR_VALUES, name) ? HERDR_VALUES[name](value) : undefined;
}

/** Whether a table has words for `action`, so it isn't the humanised guess. */
export const hasWords = (action) => tableWords(action) !== undefined;

/** Herdr's own action in plain words: the tables', "send:x" as the text it types, else the name humanised. */
export function herdrLabel(action) {
  const words = tableWords(action);
  if (words) return words;
  const [name, value] = split(action);
  if (name === "send") return "Type " + JSON.stringify(value);
  return value ? `${sentence(name)} ${value}` : sentence(name);
}

/** Whether an action says nothing the person named: a table's own words, a number or a direction, or no value at all. */
function shareable(action) {
  if (Object.hasOwn(HERDR_LABELS, action) || isKitAction(action)) return true;
  return /^(|\d+|left|right|up|down)$/.test(split(action)[1]) && !action.startsWith("send:");
}

/**
 * What keys() leaves out of a binding written as {command, args}: a map from its section and chord to
 * {command, value}, for one that has a single plain argument, from keys.json's text. Empty for a file it can't read.
 */
export function namedArgs(text) {
  const out = new Map();
  let file = null;
  try { file = JSON.parse(text); } catch { /* the sheet does without */ }
  for (const [section, bound] of Object.entries(file ?? {})) {
    for (const [chord, b] of Object.entries(bound ?? {})) {
      const values = typeof b?.command === "string" ? Object.values(b.args ?? {}) : [];
      if (values.length === 1 && ["string", "number"].includes(typeof values[0])) out.set(placeOf(section, chord), { command: b.command, value: values[0] });
    }
  }
  return out;
}
/** A binding with arguments, which Herdr's keys() may give whole as JSON: "command:value" for one plain argument, else the command. */
function unpacked(action) {
  if (!action.startsWith("{")) return action;
  let b = null;
  try { b = JSON.parse(action); } catch { /* shown as it came */ }
  if (typeof b?.command !== "string") return action;
  const values = Object.values(b.args ?? {});
  return values.length === 1 && ["string", "number"].includes(typeof values[0]) ? `${b.command}:${values[0]}` : b.command;
}
const placeOf = (section, chord) => `${scopeOf(section)} ${chordCaps(chord).join("")}`;

const HERDR_GROUPS = [
  ["Spaces", /^space\./],
  ["Tabs", /^tab\./],
  ["Panes", /^pane\./],
  ["Agents", /^agent\./],
  ["Terminal", /^terminal(\.|$)|^send:/],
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
 * section's name. Empty sections go. `share` (share mode) hides the names a binding holds: the text a `send:` key
 * types, a layout's or a mod's. `named` is namedArgs()'s map. Each section is {title, rows}, each row
 * {label, scope, caps: [[cap, ...], ...], chords}.
 */
export function buildSheet(list, query = "", share = false, named = new Map()) {
  const full = (k) => {
    const n = named.get(placeOf(k.section, k.keys));
    return n && n.command === k.action ? { ...k, action: `${k.action}:${n.value}` } : k;
  };
  const hidden = []; // sharing: each action with a name in it becomes its number here, so neither the row nor the filter can say it
  const hide = (k) => {
    if (!share || shareable(k.action)) return k;
    if (!hidden.includes(k.action)) hidden.push(k.action);
    return { ...k, action: `${split(k.action)[0]}:#${hidden.indexOf(k.action) + 1}` };
  };
  const label = (action) => {
    const [name, value] = split(action);
    return share && value.startsWith("#") ? HIDDEN_VALUES[name] ?? herdrLabel(name) : herdrLabel(action);
  };
  const all = (Array.isArray(list) ? list : []).filter((k) => k && typeof k.action === "string" && typeof k.keys === "string").map((k) => ({ ...k, action: unpacked(k.action) })).map(full).map(hide);
  const kit = all.filter((k) => isKitAction(k.action));
  const rest = all.filter((k) => !isKitAction(k.action));
  const sections = [{ title: "Scruffy", rows: merge(kit, kitLabel) }];
  sections.push({ title: "On the rail", rows: RAIL_KEYS.map((r) => { const chords = r.shown ?? r.keys; return { action: "", label: r.label, scope: "", chords, caps: chords.map(chordCaps), rail: true }; }) });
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

export const keysStart = () => ({ query: "" });

const heightOf = (it) => (it.kind === "head" ? HEAD_H : ROW_H);
const PAGE = 0.8; // of the window, a page key's step

/**
 * The item (its place in the flat list) a scroll key asks Herdr's handle to reveal. The handle only reveals an item,
 * with the least movement, so this picks the first one that far past the edge: an arrow moves the list a row at
 * least, from wherever it is (the wheel's scrolling included). `offset`, `viewport` and `content` are the
 * area's, in window px; `last` is the previous answer, {row, offset}: while the list hasn't moved since, the next
 * item on, so a quick second press counts too.
 * @param way "up", "down", "pageup", "pagedown", "home" or "end"
 */
export function scrollRow(way, items, { offset, viewport, content }, last = null) {
  const end = items.length - 1;
  if (way === "home" || end < 0) return 0;
  if (way === "end") return end;
  const scale = (content || 1) / items.reduce((h, it) => h + heightOf(it), 0); // Herdr's zoom
  const down = way === "down" || way === "pagedown";
  const by = way.startsWith("page") ? viewport * PAGE : HEAD_H * scale;
  const slack = 0.5; // px, for sizes that aren't whole
  let y = 0;
  let row = down ? end : 0;
  for (let i = 0; i <= end; i++) {
    const bottom = y + heightOf(items[i]) * scale;
    if (down && bottom >= offset + viewport + by - slack) { row = i; break; }
    if (!down && y <= offset - by + slack) row = i;
    y = bottom;
  }
  if (last && last.offset === offset) row = down ? Math.max(row, last.row + 1) : Math.min(row, last.row - 1);
  return Math.max(0, Math.min(end, row));
}

const SCROLL = { down: "down", "ctrl-n": "down", up: "up", "ctrl-p": "up", pagedown: "pagedown", pageup: "pageup", home: "home", end: "end" };

/**
 * One key press. `ev` is {keystroke, key_char}. Typing edits the query and backspace deletes; the arrows, page keys,
 * home and end give the way to `scroll` (scrollRow's), else null; escape or cmd-. closes. Other keys change nothing.
 * @returns {{state: {query: string}, scroll: string|null, close: boolean, handled: boolean}}
 */
export function keysStep(state, ev) {
  const ks = ev?.keystroke ?? "";
  const step = (over) => ({ state, scroll: null, close: false, handled: true, ...over });
  if (ks === "escape" || ks === "cmd-.") return step({ close: true });
  if (Object.hasOwn(SCROLL, ks)) return step({ scroll: SCROLL[ks] });
  if (ks === "backspace") return step({ state: { query: state.query.slice(0, -1) } });
  const ch = ev?.key_char;
  if (typeof ch === "string" && ch.length === 1 && ch >= " " && !/^(ctrl|cmd|alt)-/.test(ks)) return step({ state: { query: state.query + ch } });
  return step({ handled: false });
}
