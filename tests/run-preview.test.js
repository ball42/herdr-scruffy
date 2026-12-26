// Reading a Run before it runs: a card on its own unfolds on the rail, a numbered set opens in a dialog
// (kit-preview). Opening and closing either runs nothing, and what is shown is what Copy copies and Run runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { boundKey } from "./support/keymap.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { default: KitPreview } = await import("../herdr/mods/kit-preview/main.js");
const { PREVIEW_MAX_H, previewSize, readLabel, showLabel } = await import("../herdr/mods/kit-rail/unfold.js");
const { runKey, runPlace, runText, runTextAll } = await import("../herdr/mods/kit-rail/look.js");
const { previewRows, previewView } = await import("../herdr/mods/kit-preview/preview.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const CMD = "cd ~/code/weather-app\n# test first\n\nnpm test -- radar\n  --reporter dot";
const ONE = { id: "r1", label: "Test and build", command: CMD, state: null };
const SET = [
  { id: "s1", label: "Install", command: "npm ci\nnpm test", step: 1, of: 3, state: null },
  { id: "s2", label: "Build", command: "npm run build", step: 2, of: 3, state: null },
  { id: "s3", label: "Open the page", command: "open https://staging.example.com", step: 3, of: 3, state: null },
];
const CLEAN = { state: "done", exit: 0 };
const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [ONE], snoozed: null, model: null, ...over,
});
const PANE = { pane: "p1", terminal: "t1", tab: "b1", cwd: "/home/test/code/weather-app" };

function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const texts = (root) => walk(root).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
/** The command lines drawn under `root`, a blank one as "". */
const shownText = (root, re) => walk(root).filter((e) => re.test(call(e, "id") ?? "")).map((e) => call(e, "child").replace(/^\xa0$/, "")).join("\n");

function windowed(make) {
  const win = { on: null };
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() { win.on = this; }, is_focused() { return win.on === this; }, release() {} });
  cx.stop_propagation = () => {};
  cx.copied = null;
  cx.write_to_clipboard = (s) => { cx.copied = s; };
  const spawn = cx.spawn;
  cx.spawn = () => {};
  const v = make(cx);
  cx.spawn = spawn;
  const u = { v, cx, win, root: null };
  u.draw = () => { u.root = v.render(cx); return u.root; };
  u.byId = (id) => walk(u.root).find((e) => call(e, "id") === id);
  u.stops = () => walk(u.root).filter((e) => call(e, "tab_index") === 0);
  u.names = () => u.stops().map((e) => call(e, "accessibility_label"));
  u.named = (re) => u.stops().find((e) => re.test(call(e, "accessibility_label")));
  u.at = () => { const e = u.stops().find((x) => win.on && call(x, "track_focus") === win.on); return e ? call(e, "accessibility_label") : null; };
  u.press = (re) => { const e = u.named(re); assert.ok(e, `no button ${re} among ${u.names().join(" | ")}`); call(e, "on_click")({ click_count: 1 }, cx); u.draw(); };
  // A Tab the dialog didn't bind takes the keyboard out of it, to whatever is behind.
  u.key = (ks) => { if (!/tab$/.test(ks)) call(u.root, "on_key_down")({ keystroke: ks }, cx); else if (!boundKey(u.root, ks, cx)) win.on = null; u.draw(); };
  u.focus = (re) => call(u.named(re), "track_focus").focus();
  u.draw();
  return u;
}
function start(runs, { shared = {}, props = {}, panes = [PANE], over = {} } = {}) {
  resetHost();
  host.props = props;
  host.panes = panes;
  host.focused = { terminal: "t1", pane: "p1" };
  Object.assign(host.shared, { "herdr-kit": { agents: [agent({ runs, ...over })], current_space: "s1" }, ...shared });
}
function rail(runs, o = {}) {
  start(runs, o);
  return windowed((cx) => { const r = new Rail(); r.init({}, cx); r.width = o.width ?? 500; return r; });
}
function dialog(steps, o = {}) {
  start(o.runs ?? steps, { ...o, props: { overlay: "ov9", address: "t1", steps: steps.map((r) => ({ ...r, state: undefined })) } });
  return windowed((cx) => { const d = new KitPreview(); d.init({}, cx); return d; });
}
const publish = (runs, over = {}) => { host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: [agent({ runs, ...over })] }; };
const splits = () => host.runs.filter(([k]) => k === "pane.split");
/** Nothing started: no split, no launch mark, no view change. */
const nothingRan = () => { assert.deepEqual(splits(), []); assert.ok(!host.sets.some(([k]) => ["kit.runLaunch", "kit.afterView", "kit.viewWant"].includes(k))); };
/** The whole of `text` is in the script the split runs. */
const ran = (text) => splits().at(-1)[1].argv[2].includes(text);

test("one text for the preview, Copy and Run, the real one behind a masked card", () => {
  assert.equal(runText(ONE), CMD);
  assert.equal(runText({ command: "command hidden", real: ONE }), CMD);
  assert.equal(runTextAll(SET), "npm ci\nnpm test\nnpm run build\nopen https://staging.example.com");
});

test("where a run goes: the agent's pane, its folder and its machine", () => {
  assert.deepEqual(runPlace("t1", [PANE]), { pane: PANE, cwd: PANE.cwd, machine: null });
  assert.equal(runPlace("studio/t1", [{ ...PANE, terminal: "studio/t1" }]).machine, "studio");
  assert.equal(runPlace("t2", [PANE]), null);
});

test("the button's words: a count where there is room, its glyph where there isn't", () => {
  assert.equal(showLabel(CMD, true), "▸ All 5 lines");
  assert.equal(showLabel(CMD, false), "▸ 5");
  assert.equal(showLabel("make", true), "▸ Show");
  assert.equal(showLabel("make", false), "▸");
  assert.equal(readLabel(3, true), "⤢ Read all 3");
  assert.equal(readLabel(3, false), "⤢ Read");
});

test("a folded card stays compact: the first working line, and a button that says how much more there is", () => {
  const u = rail([ONE]);
  assert.equal(call(u.byId("run-cmd-t1-r1"), "child"), "npm test -- radar …");
  assert.ok(texts(u.root).includes("▸ All 5 lines"));
  assert.equal(u.byId("run-full-t1-r1"), undefined);
  assert.ok(u.named(/^Show the whole command of Test and build, 5 lines, alpha$/));
});

test("unfolded, the card shows every line as it is, the terminal it opens under and the folder; Hide has the keyboard, and nothing ran", () => {
  const u = rail([ONE]);
  u.v.byKeys = true;
  u.focus(/^Show the whole command/);
  u.press(/^Show the whole command/);
  assert.equal(shownText(u.root, /^run-line-t1-r1-/), CMD);
  const said = texts(u.byId("run-full-t1-r1"));
  for (const w of ["Runs in a new terminal under", "alpha", "Folder", "~/code/weather-app"]) assert.ok(said.includes(w), w);
  assert.match(u.at(), /^Hide the whole command of Test and build/);
  assert.equal(u.byId("run-cmd-t1-r1"), undefined, "the preview line gives way to the whole");
  nothingRan();
  u.press(/^Hide the whole command/);
  assert.equal(u.byId("run-full-t1-r1"), undefined);
  assert.match(u.at(), /^Show the whole command/);
  nothingRan();
});

test("opened with the mouse, Hide takes the keyboard, and folding gives it back to the terminal", () => {
  const u = rail([ONE]);
  u.v.byKeys = false;
  u.press(/^Show the whole command/);
  assert.match(u.at(), /^Hide the whole command/);
  assert.deepEqual(host.runs, []);
  u.press(/^Hide the whole command/);
  assert.deepEqual(host.runs, [["pane.focus", { pane: "p1" }]]);
});

test("esc on a button of an unfolded card folds that card and stays on the rail; esc again leaves", () => {
  const u = rail([ONE]);
  u.v.byKeys = true;
  u.focus(/^Show the whole command/);
  u.press(/^Show the whole command/);
  u.focus(/^Copy the command/);
  u.key("escape");
  assert.equal(u.byId("run-full-t1-r1"), undefined);
  assert.match(u.at(), /^Show the whole command/);
  assert.deepEqual(host.runs, []);
  u.key("escape");
  assert.equal(host.runs.at(-1)[0], "pane.focus");
});

test("Copy and Run in an unfolded card use the text shown", () => {
  const u = rail([ONE]);
  u.press(/^Show the whole command/);
  const text = shownText(u.root, /^run-line-t1-r1-/);
  u.press(/^Copy the command/);
  assert.equal(u.cx.copied, text);
  nothingRan();
  u.press(/^Run Test and build/);
  assert.equal(splits().length, 1);
  assert.ok(ran(text));
  assert.ok(ran("/home/test/code/weather-app"), "in the folder shown");
});

test("a card that ran clean can be read again, and still asks before it runs again", () => {
  const u = rail([{ ...ONE, state: CLEAN }]);
  u.press(/^Show the whole command/);
  assert.equal(shownText(u.root, /^run-line-t1-r1-/), CMD);
  u.press(/^Run again: Test and build/);
  nothingRan();
  assert.ok(u.named(/^Cancel running Test and build again/));
  u.press(/^Yes, run Test and build again/);
  assert.equal(splits().length, 1);
});

test("a new card starts folded, and an unfolded one whose agent's pane closed says it can't run", () => {
  const u = rail([ONE]);
  u.press(/^Show the whole command/);
  host.panes = [];
  u.draw();
  assert.ok(texts(u.root).some((x) => /pane is gone/.test(x)));
  publish([{ ...ONE, id: "r2", command: "rm x" }]);
  u.draw();
  assert.equal(walk(u.root).filter((e) => /^run-full-/.test(call(e, "id") ?? "")).length, 0);
});

test("a remote agent's card names its machine", () => {
  const u = rail([ONE], { over: { address: "studio/t1" }, panes: [{ ...PANE, terminal: "studio/t1", cwd: "/srv/app" }] });
  u.press(/^Show the whole command/);
  const said = texts(u.byId("run-full-studio/t1-r1"));
  assert.ok(said.includes("on studio") && said.includes("/srv/app"));
});

test("share mode shows no command and offers no preview", () => {
  const u = rail([ONE, ...SET]);
  u.press(/^Show the whole command/);
  host.shared["kit.share"] = true;
  u.draw();
  assert.ok(!u.names().some((n) => /whole command|Read /.test(n)));
  assert.ok(!texts(u.root).some((x) => /npm|weather/.test(x)));
});

test("a set's button opens the dialog with every step, sized for them, and runs nothing", () => {
  const u = rail(SET);
  u.press(/^Read all 3 steps before you run them, alpha$/);
  assert.equal(host.overlays.length, 1);
  const o = host.overlays[0];
  assert.deepEqual([o.mod, o.kind, o.props.address], ["kit-preview", "dialog", "t1"]);
  assert.deepEqual(o.props.steps.map((s) => [s.id, s.label, s.command, s.step, s.of]), SET.map((s) => [s.id, s.label, s.command, s.step, s.of]));
  assert.deepEqual({ width: o.width, height: o.height }, previewSize(SET));
  assert.ok(!u.named(/^Show the whole command/), "a set's steps don't unfold one by one");
  nothingRan();
});

test("the dialog's height follows its steps, up to a limit", () => {
  const long = SET.map((s) => ({ ...s, command: "echo\n".repeat(60) }));
  assert.ok(previewSize(SET).height < PREVIEW_MAX_H);
  assert.equal(previewSize(long).height, PREVIEW_MAX_H);
  assert.ok(previewSize([{ ...SET[0], command: "x".repeat(400) }]).height > previewSize([SET[0]]).height, "a wrapped line counts");
});

test("in the grid's short row of cards a single card opens the dialog too", () => {
  const u = rail([ONE], { props: { strip: true } });
  u.press(/^Show the whole command/);
  assert.equal(host.overlays[0].mod, "kit-preview");
  assert.equal(u.byId("run-full-t1-r1"), undefined);
});

test("before a restart has loaded kit-preview, the button says so", () => {
  const u = rail(SET);
  host.openOverlay = () => { throw new Error("no mod kit-preview"); };
  u.press(/^Read all 3 steps/);
  assert.match(host.notes.at(-1).body, /Restart Herdr/);
  nothingRan();
});

test("closing the dialog puts a keyboard that opened it back on its button", () => {
  const u = rail(SET);
  u.v.byKeys = true;
  u.focus(/^Read all 3/);
  u.press(/^Read all 3/);
  u.win.on = null; // the dialog had it
  u.v.command("focus", u.cx);
  assert.match(u.at(), /^Read all 3/);
});

test("Herdr gives the terminal the keyboard as the dialog closes: the rail takes it back to the button, once, and only when keys opened it", async () => {
  const d = dialog(SET);
  await d.v.close();
  const shut = host.sets.findLast(([k]) => k === "kit.previewShut");
  assert.ok(shut?.[1], "the dialog says it closed, however it was closed");
  for (const byKeys of [true, false]) {
    const u = rail(SET);
    u.v.byKeys = byKeys;
    u.focus(/^Read all 3/);
    u.press(/^Read all 3/);
    u.win.on = null;
    host.shared["kit.previewShut"] = shut[1];
    u.draw();
    assert.equal(u.at(), null, "not before Herdr's own hand-over");
    await u.cx.advance(100);
    u.draw();
    if (byKeys) assert.match(u.at(), /^Read all 3/); else assert.equal(u.at(), null);
    u.win.on = null;
    u.draw();
    await u.cx.advance(100);
    assert.equal(u.at(), null, "taken back once");
  }
});

test("the dialog shows each step in order with its whole text, where they run and in which folder", () => {
  const d = dialog(SET);
  assert.equal(shownText(d.root, /^preview-line-/), runTextAll(SET));
  const said = texts(d.root);
  for (const w of ["1/3", "2/3", "3/3", "Install", "Build", "Open the page", "3 steps, in order, in one new terminal under", "alpha", "~/code/weather-app", "· stops at the first failure"]) assert.ok(said.includes(w), w);
  assert.ok(said.indexOf("1/3") < said.indexOf("2/3") && said.indexOf("2/3") < said.indexOf("3/3"));
});

test("the dialog opens on Close; Tab goes round its own buttons, and esc or Close ends it with nothing run", () => {
  const d = dialog(SET);
  assert.match(d.at(), /^Close without running/);
  const round = [];
  for (let i = 0; i < 3; i++) { d.key("tab"); round.push(d.at()); }
  assert.deepEqual(round, ["Copy all 3 commands", "Run all 3 steps", "Close without running"]);
  d.key("shift-tab");
  assert.equal(d.at(), "Run all 3 steps");
  d.key("escape");
  assert.deepEqual(host.closed, ["ov9"]);
  nothingRan();
  const e = dialog(SET);
  e.press(/^Close/);
  assert.deepEqual(host.closed, ["ov9"]);
  nothingRan();
});

test("every button in the dialog has a role, a name and a focus ring", () => {
  const d = dialog(SET);
  assert.equal(d.stops().length, 3);
  for (const e of d.stops()) {
    assert.equal(call(e, "role"), "button");
    assert.ok(call(e, "accessibility_label"));
    const seen = {};
    const s = new Proxy({}, { get: (_, k) => (v) => { seen[k] = v ?? true; return s; } });
    call(e, "focus")(s);
    assert.ok(seen.border_2 && "border_color" in seen);
  }
});

test("Copy all and Run all in the dialog use the text shown, in order; Run closes it", () => {
  const d = dialog(SET);
  d.press(/^Copy all 3/);
  assert.equal(d.cx.copied, shownText(d.root, /^preview-line-/));
  nothingRan();
  d.press(/^Run all 3/);
  assert.equal(splits().length, 1);
  for (const s of SET) assert.ok(ran(s.command));
  assert.deepEqual(host.closed, ["ov9"]);
});

test("a set that ran clean asks before it runs again", () => {
  const d = dialog(SET, { runs: SET.map((s) => ({ ...s, state: CLEAN })) });
  d.press(/^Run all 3/);
  nothingRan();
  assert.deepEqual(host.closed, []);
  d.press(/^Yes, run all 3 steps again/);
  assert.equal(splits().length, 1);
});

test("a run Herdr refused keeps the dialog open and says why", () => {
  const d = dialog(SET);
  host.onRun = (a) => { if (a === "pane.split") throw new Error("no"); };
  d.press(/^Run all 3/);
  assert.deepEqual(host.closed, []);
  assert.ok(texts(d.root).some((x) => /couldn't open a terminal/.test(x)));
});

test("steps the agent replaced, hid or is running can be read and copied, not run", () => {
  const d = dialog(SET);
  const cases = [
    [[{ ...SET[0], id: "n1", command: "rm -rf build" }, SET[1], SET[2]], {}, /posted other steps/],
    [[SET[0], SET[2]], {}, /posted other steps/],
    [SET, { "kit.runsDismissed": { [runKey("t1", SET[1])]: true } }, /step 2 dismissed/],
    [[{ ...SET[0], state: { state: "running", since: 1 } }, SET[1], SET[2]], {}, /running/],
  ];
  for (const [runs, shared, why] of cases) {
    delete host.shared["kit.runsDismissed"];
    Object.assign(host.shared, shared);
    publish(runs);
    d.draw();
    assert.ok(!d.named(/^Run all/), String(why));
    assert.ok(texts(d.root).some((x) => why.test(x)), String(why));
    assert.equal(shownText(d.root, /^preview-line-/), runTextAll(SET), "the text stays what it was");
  }
  host.shared["herdr-kit"] = { agents: [] };
  d.draw();
  assert.ok(texts(d.root).some((x) => /agent is gone/.test(x)));
  nothingRan();
});

test("a Run button that goes while it has the keyboard leaves it on Close", async () => {
  const d = dialog(SET);
  d.focus(/^Run all 3/);
  publish([SET[0]]);
  d.draw();
  await d.cx.advance(1);
  d.draw();
  assert.match(d.at(), /^Close without running/);
});

test("a single card in the dialog says so in the singular, and runs alone", () => {
  const d = dialog([ONE]);
  assert.deepEqual(d.names(), ["Close without running", "Copy the command", "Run Test and build"]);
  assert.ok(texts(d.root).includes("Runs in a new terminal under"));
  d.press(/^Run Test/);
  assert.ok(ran(CMD));
});

test("sharing hides the dialog's names and commands, and leaves only Close", () => {
  const d = dialog(SET);
  host.shared["kit.share"] = true;
  d.draw();
  assert.deepEqual(d.names(), ["Close without running"]);
  assert.ok(!texts(d.root).some((x) => /npm|alpha|weather|Install/.test(x)));
});

test("the arrows scroll the dialog, and the keyboard stays on its button", () => {
  const d = dialog(SET);
  d.v.scroll.view = 40;
  d.v.scroll.size = 400;
  d.key("down");
  assert.equal(d.v.scroll.scrolled.length, 1);
  d.key("end");
  assert.equal(d.v.scroll.scrolled.at(-1), previewRows(SET).length - 1);
  assert.match(d.at(), /^Close/);
});

test("while herdr-app is checking, the dialog's init touches nothing", () => {
  start(SET);
  host.checking = true;
  const waits = host.commandWaits ?? 0;
  const cx = fakeCx();
  const d = new KitPreview();
  d.init({}, cx);
  d.render(cx);
  assert.deepEqual([host.sets, host.runs, host.commandWaits ?? 0], [[], [], waits]);
  assert.equal(d.handles.close.focused, false);
});

test("previewView never offers a run for a part of a set", () => {
  start([SET[1]]);
  const v = previewView({ address: "t1", steps: [SET[1]], model: host.shared["herdr-kit"], panes: [PANE], home: "/home/test" });
  assert.equal(v.canRun, false);
});

test("scrollTo is kit-update's own", () => {
  const fn = (p) => /export function scrollTo[\s\S]*?\n\}\n/.exec(readFileSync(new URL(p, import.meta.url), "utf8"))[0];
  assert.equal(fn("../herdr/mods/kit-preview/preview.js"), fn("../herdr/mods/kit-update/update.js"));
});

test("a run from the dialog is marked on a card that has run before, so the rail holds its button", () => {
  const failed = { state: "done", exit: 1, terminal: "t9", since: 5, ended: 6 };
  const d = dialog([ONE], { runs: [{ ...ONE, state: failed }] });
  d.press(/^Run Test/);
  const u = windowed((cx) => { host.props = {}; const r = new Rail(); r.init({}, cx); r.width = 500; return r; });
  assert.ok(texts(u.root).includes("starting…"));
  assert.ok(!u.named(/^(Run|Retry) Test/), "a second press can't start it twice");
  const e = dialog([ONE], { runs: [{ ...ONE, state: failed }] });
  host.onRun = (a) => { if (a === "pane.split") throw new Error("no"); };
  e.press(/^Run Test/);
  assert.ok(texts(e.root).some((x) => /couldn't open a terminal/.test(x)));
});

test("Hide gives the keyboard to the terminal you are in now, and never takes it from an open card", () => {
  const u = rail([ONE]);
  u.press(/^Show the whole command/);
  u.win.on = null; // a click into another terminal
  host.focused = { terminal: "t5", pane: "p5" };
  u.press(/^Hide the whole command/);
  assert.deepEqual(host.runs, [["pane.focus", { pane: "p5" }]]);
  const w = rail([ONE]);
  w.press(/^Show the whole command/);
  w.v.answer.open = { address: "zz" };
  w.v.fold(runKey("t1", ONE), true);
  assert.deepEqual(host.runs, []);
});

test("characters that hide or reorder text are spelled out in a preview; Copy keeps the text", () => {
  const odd = "echo ok \u{202e}fdr- mr\rx\u{200b}y\xa0z";
  const u = rail([{ ...ONE, command: odd }]);
  u.press(/^Show the whole command/);
  assert.equal(shownText(u.root, /^run-line-t1-r1-/), "echo ok ⟨U+202E⟩fdr- mr⟨U+000D⟩x⟨U+200B⟩y⟨U+00A0⟩z");
  u.press(/^Copy the command/);
  assert.equal(u.cx.copied, odd);
});

test("letters and marks that draw nothing are spelled out too, on the card and in the dialog; Copy keeps the text", () => {
  const odd = "echo \u{3164}a\u{115f}b\u{fe0f}c";
  const seen = "echo ⟨U+3164⟩a⟨U+115F⟩b⟨U+FE0F⟩c";
  const u = rail([{ ...ONE, command: odd }]);
  u.press(/^Show the whole command/);
  assert.equal(shownText(u.root, /^run-line-t1-r1-/), seen);
  u.press(/^Copy the command/);
  assert.equal(u.cx.copied, odd);
  const d = dialog([{ ...ONE, command: odd }]);
  assert.ok(texts(d.root).includes(seen));
  d.press(/^Copy/);
  assert.equal(d.cx.copied, odd);
});

test("every character Unicode says to ignore is spelled out, and ordinary text of any script isn't", () => {
  const drawn = (command) => { const u = rail([{ ...ONE, command }]); u.press(/^Show the whole command/); return shownText(u.root, /^run-line-t1-r1-/); };
  const ignored = [];
  for (let c = 0x80; c <= 0xe0fff; c++) if (/\p{Default_Ignorable_Code_Point}/u.test(String.fromCodePoint(c))) ignored.push(c);
  assert.ok(ignored.length > 4000);
  assert.equal(drawn(ignored.map((c) => String.fromCodePoint(c)).join("")), ignored.map((c) => `⟨U+${c.toString(16).toUpperCase().padStart(4, "0")}⟩`).join(""));
  const plain = "echo 'café 한국어 日本語 עברית ⠿ ✓ 🚀'\t| wc -c";
  assert.equal(drawn(plain), plain);
});

test("while a run can't be pressed its place is held, so Run never appears under the pointer", () => {
  const going = { state: "running", since: 1 };
  const d = dialog([ONE], { runs: [{ ...ONE, state: going }] });
  assert.ok(d.byId("preview-run-held") && !d.named(/^Run /));
  const u = rail([{ ...ONE, state: going }]);
  u.press(/^Show the whole command/);
  assert.ok(u.byId("run-held-t1-r1"));
  publish([ONE]);
  u.draw();
  assert.ok(!u.byId("run-held-t1-r1") && u.named(/^Run Test/));
});
