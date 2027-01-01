// Runs an add-on mod's main.js under Node: maps `herdr`, `gpui-kit` and
// `gpui-base` to stubs. The herdr stub's state is `host` (shared values, live
// agents, an exec fake, logs); the clock is `host.now`.
import { registerHooks } from "node:module";
import { refuseOwner } from "./task-owner.js";
import { bindKeys } from "./keymap.js";

export const host = {
  now: 0,
  shared: {},
  sets: [], // [key, value] in setShared order
  agents: [],
  panes: [],
  terminals: [], // terminals()
  terminalRows: null, // (terminal, from, count) => what terminalRows() answers; null is a terminal no view shows
  overlays: [],
  closed: [],
  notes: [],
  files: {},
  writes: [],
  holdRead: null, // awaited with the path after a readTextFile has its text, to play a slow read
  beforeWrite: null, // called with the path before a writeTextFile compares, to play another writer
  settings: {}, // settings()
  fonts: [], // fonts(): the font families on this Mac
  onRun: null, // called with (action, args) before run() acts; a throw is run()'s
  execs: [], // [command, args]
  exec: async () => ({ code: 0, stdout: "", stderr: "" }),
  openOverlay: null, // a function to replace the default
  layout: null, // the shown layout's tree, for layout()
  layouts: [], // layouts()
  layoutOptions: {}, // layoutOptions(): what was chosen in Settings, Look
  runs: [], // [action, args] for run()
  themeJson: "{}", // theme()
  themes: [], // themes()
  onInputFocus: null, // called with an InputState that asks for the keyboard (dialog-window.js)
  props: {}, // props()
  agentOrders: [], // each setAgentOrder() list, in call order
  badges: [], // each setBadge() text, in call order
  checking: false, // checking()
  spaces: [], // spaces()
  machines: [], // machines()
  hcs: [], // each hc() argument list
  keys: [], // keys()
  focused: null, // focused()
  window: null, // what window() says besides being active
  programs: [], // knownAgents()
  programsFail: false,
  updates: null, // updates()
  programsGate: null, // a promise knownAgents() waits for
};

globalThis.__herdrHost = host;

const HERDR = `
const h = globalThis.__herdrHost;
export const home = () => "/home/test";
export const shared = (k) => h.shared[k];
export const setShared = (k, v) => { h.shared[k] = v; h.sets.push([k, v]); return null; };
export const agents = () => h.agents;
export const panes = () => h.panes;
export const terminals = () => h.terminals;
export const terminalRows = (t, from, count) => (h.terminalRows ? h.terminalRows(t, from, count) : null);
export const exec = (cmd, args, options) => { h.execs.push([cmd, args]); return h.exec(cmd, args, options); };
// With on (another machine), the file is host.files["<machine>:<path>"].
export const readTextFile = async (p, o) => {
  const k = o?.on ? o.on + ":" + p : p;
  const text = k in h.files ? h.files[k] : null;
  if (h.holdRead) await h.holdRead(p);
  return text;
};
// As Herdr's: rejects when the file isn't what the caller last read.
export const writeTextFile = async (p, text, expected) => {
  if (h.beforeWrite) h.beforeWrite(p);
  if ((p in h.files ? h.files[p] : null) !== expected) throw new Error("stale snapshot: " + p);
  h.files[p] = text; h.writes.push(p); return null;
};
export const notify = (n) => { h.notes.push(n); return "n"; };
export const openOverlay = (spec) => { if (h.openOverlay) return h.openOverlay(spec); h.overlays.push(spec); return "ov" + h.overlays.length; };
export const appHome = () => "/app";
export const layout = () => h.layout;
export const layouts = () => h.layouts;
export const layoutOptions = () => h.layoutOptions;
export const run = (a, args) => { h.runs.push([a, args]); if (h.onRun) h.onRun(a, args); if (a === "layout.set") h.layout = args.layout; return null; };
// nextCommand and watchFolder never resolve: main.js loops on them, so a resolving stub would spin. A test that needs a command or a folder event must not rely on them.
export const nextCommand = () => { h.commandWaits = (h.commandWaits ?? 0) + 1; return new Promise(() => {}); };
export const watchFolder = () => new Promise(() => {});
export const focused = () => h.focused;
export const setAgentOrder = (list) => { h.agentOrders.push(list); return null; };
export const settings = () => h.settings;
export const fonts = () => h.fonts;
export const spaces = () => h.spaces;
export const machines = () => h.machines;
export const hc = async (args) => { h.hcs.push(args); return { code: 1, stdout: "", stderr: "" }; };
export const window = () => ({ active: true, ...h.window });
export const theme = () => JSON.parse(h.themeJson);
export const themes = () => h.themes;
export const props = () => h.props;
export const closeOverlay = (id) => { h.closed.push(id); return null; };
export const setBadge = (text) => { h.badges.push(text); return null; };
export const checking = () => h.checking;
export const knownAgents = async () => { if (h.programsGate) await h.programsGate; if (h.programsFail) throw new Error("no"); return h.programs; };
export const keys = () => h.keys;
export const updates = () => h.updates;
`;

const GPUI = `
export class View {}
// Elements record their builder calls ([name, ...args]) in .calls; when runs its callback when the condition holds.
function make(across) {
  const calls = [];
  const p = new Proxy({}, { get: (_, k) => {
    if (k === "calls") return calls;
    if (k === "across") return across;
    if (k === "when") return (c, fn) => (c ? fn(p) : p);
    // As Herdr's own, too: a view that adds nothing as a child isn't drawn at all.
    if (k === "child") return (c) => { if (c === null || c === undefined || typeof c === "boolean") throw new TypeError("child(value) expects an element, a string, or an entity from cx.new(...)"); calls.push([k, c]); return p; };
    // As Herdr's own: anything but a handle from cx.focus_handle() throws.
    if (k === "track_focus") return (h) => { if (!h || typeof h !== "object" || Array.isArray(h.calls) || typeof h.focus !== "function") throw new TypeError("track_focus(handle) expects a FocusHandle from cx.focus_handle(), not a name or an element"); calls.push([k, h]); return p; };
    return (...a) => { calls.push([k, ...a]); return p; };
  } });
  return p;
}
const el = () => make(false);
export const image = (p) => el().image_path(p);
export const ScrollHandle = { new: () => ({ scrolled: [], released: false, at: 0, left: 0, view: 200, wide: 0, size: 200, offset() { return { x: this.left, y: this.at }; }, viewport_size() { return { width: this.wide, height: this.view }; }, content_size() { return { width: 0, height: this.size }; }, scroll_to_item(i) { this.scrolled.push(i); }, release() { this.released = true; return true; } }) };
export const div = el;
export const svg = (p) => el().svg_path(p);
export const h_flex = () => make(true); // .across: its children sit side by side
export const v_flex = el;
export const Avatar = { new: el };
// Used by kit-rail's open card (expand.js); only imported, never driven here.
export const Input = { new: (state) => el().input_box(1).input_state(state) }; // its lines of text, for layout.js, and whose
// A text box's state: its value and its events. fire() plays one, as a person typing would.
export const InputState = { new: (options = {}) => ({
  text: options.value ?? "", options, on_: {}, released: false,
  value() { return this.text; },
  set_value(v) { this.text = v; },
  on(event, fn) { (this.on_[event] ??= []).push(fn); return true; },
  fire(event, cx) { for (const fn of this.on_[event] ?? []) fn({}, cx); },
  focus() { globalThis.__herdrHost.onInputFocus?.(this); },
  blur() {},
  release() { this.released = true; return true; },
}) };
export const Textarea = { new: () => el().input_box(3) };
export const TextareaState = { new: el };
export const Scrollbar = { new: el, vertical: el };
export const VirtualListScrollHandle = { new: el };
export const v_virtual_list = (...a) => el().virtual_list(...a);
export const AvatarImage = { new: (...a) => { const e = el(); e.src(...a); return e; } };
export const AvatarFallback = { new: el };
export const TextView = { markdown: el };
export const PathBuilder = { fill: el };
export const Background = { linear_gradient: el };
// Herdr's runtime has a global window too, which paints paths.
globalThis.window ??= { paint_path: (path) => el().path(path) };
`;

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "herdr") return { url: "data:text/javascript," + encodeURIComponent(HERDR), shortCircuit: true };
    if (spec === "gpui-kit" || spec === "gpui-base") return { url: "data:text/javascript," + encodeURIComponent(GPUI), shortCircuit: true };
    return next(spec, ctx);
  },
});

/** A fake cx: timers fire as the clock advances; spawned tasks are collected for `settle`. */
export function fakeCx() {
  const timers = [];
  const tasks = [];
  const add = (timer) => {
    timers.push(timer);
    return { cancel() { const i = timers.indexOf(timer); if (i >= 0) timers.splice(i, 1); } };
  };
  const cx = {
    notifies: 0,
    notify() { cx.notifies++; },
    bind_keys: bindKeys,
    focus_handle() { return { focused: false, focus() { this.focused = true; }, blur() { this.focused = false; }, is_focused() { return this.focused; } }; },
    spawn(fn, opts) { refuseOwner(opts); tasks.push(Promise.resolve().then(() => fn(cx))); return { cancel() {} }; },
    timer: {
      every(ms, fn, opts) { refuseOwner(opts); return add({ due: host.now + ms, every: ms, fn }); },
      after(ms, fn, opts) { refuseOwner(opts); return add({ due: host.now + ms, every: 0, fn }); },
    },
    /** Lets every spawned task (and the ones they spawn) finish. */
    async settle() {
      for (let i = 0; i < 20; i++) {
        const batch = tasks.splice(0);
        await Promise.all(batch);
        await new Promise((r) => setImmediate(r));
        if (!tasks.length) return;
      }
    },
    /** The Mac sleeps for `ms`: the clock moves on and no timer fires, each due as long after waking as it was before. */
    sleep(ms) {
      host.now += ms;
      for (const t of timers) t.due += ms;
    },
    async advance(ms) {
      const end = host.now + ms;
      for (;;) {
        const t = timers.filter((x) => x.due <= end).sort((a, b) => a.due - b.due)[0];
        if (!t) break;
        host.now = t.due;
        if (t.every) t.due += t.every; else timers.splice(timers.indexOf(t), 1);
        t.fn(cx);
        await cx.settle();
      }
      host.now = end;
    },
  };
  return cx;
}

/** Resets the host for a fresh mod start. */
export function resetHost() {
  Object.assign(host, {
    now: 1_000_000, shared: {}, sets: [], agents: [], panes: [], terminals: [], terminalRows: null, overlays: [], closed: [], notes: [], files: {}, writes: [], holdRead: null, beforeWrite: null, settings: {}, fonts: [], onRun: null, execs: [],
    exec: async () => ({ code: 0, stdout: "", stderr: "" }), openOverlay: null, layout: null, layouts: [], layoutOptions: {}, runs: [], themeJson: "{}", themes: [], onInputFocus: null, agentOrders: [], badges: [], checking: false, spaces: [], machines: [], hcs: [], keys: [], window: null, updates: null, programs: [], programsFail: false, programsGate: null,
  });
}
