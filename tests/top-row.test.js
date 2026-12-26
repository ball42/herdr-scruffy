// An add-on's top row on the rail: the needs-you look it can ask for, the one button it keeps, and where the keyboard is (the Resume row's too).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { TONES } = await import("../herdr/mods/kit-rail/look.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const WHITE = "#ffffff";
const NEEDS = TONES.tatooine.dark.orange;
const T = 1_000_000_000;
const top = (more = {}) => ({ id: "tide", text: "Tide Table down", sub: "failing for 15 days", side: "503", press: "app:tide", top: true, ...more });
const agent = (address) => ({
  address, name: address, space: "s1", space_name: "S", status: "working", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, group: "g",
});
const LINES = { agents: [agent("t1")], lines: [{ address: "t1", text: "One" }] };

/** Every element under `el`, itself first. */
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
/** The ids from the rail down to the button of `label`: what Herdr knows an element by. */
function pathTo(el, label, path = []) {
  if (Array.isArray(el)) { for (const x of el) { const p = pathTo(x, label, path); if (p) return p; } return null; }
  if (!Array.isArray(el?.calls)) return null;
  const id = call(el, "id");
  const here = id === undefined ? path : [...path, id];
  if (call(el, "role") === "button" && call(el, "accessibility_label")?.includes(label)) return here;
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") { const p = pathTo(x, label, here); if (p) return p; }
  return null;
}
/** The style calls an element's focus makes. */
function focusCalls(el) {
  const calls = [];
  const s = new Proxy({}, { get: (_, k) => (...a) => { calls.push([k, ...a]); return s; } });
  call(el, "focus")?.(s);
  return calls;
}

function draw(model) {
  resetHost();
  host.now = T;
  host.themeJson = JSON.stringify({ foreground: WHITE, background: "#000000", chrome: "#101010", raised: "#202020", border: "#303030", muted: "#a0a0a0", dim: "#808080", hover: "#404040", selected: "#505050", accent: "#58a6ff" });
  host.shared["kit.scene"] = "tatooine";
  host.shared["herdr-kit"] = { current_space: "s1", agents: [], rows: [], ...model };
  const r = new Rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  r.init({}, cx);
  return r.render(cx);
}

test("a row that asks for it wears the needs-you border and mark, its words still there", () => {
  const root = draw({ rows: [top({ needs: "✕" })] });
  const card = byId(root, "top-tide");
  assert.deepEqual([call(card, "border"), call(card, "border_color")], [2, NEEDS]);
  assert.deepEqual(words(card), ["✕", "Tide Table down", "503", "failing for 15 days"]);
  const marked = walk(card).filter((e) => call(e, "text_color") === NEEDS);
  assert.deepEqual(marked.map((e) => call(e, "child")), ["✕"], "the mark alone is coloured");
  assert.equal(call(byId(root, "top-head-tide"), "accessibility_label"), "✕ Tide Table down, failing for 15 days, 503");
});

test("an ordinary row keeps the plain border, and neither counts as an agent that needs you", () => {
  const card = byId(draw({ rows: [top()] }), "top-tide");
  assert.deepEqual([call(card, "border"), call(card, "border_color")], [1, "#303030"]);
  const root = draw({ rows: [top({ needs: "✕" })] });
  assert.ok(!walk(root).some((e) => /^Needs you|^alert-arrow/.test(call(e, "accessibility_label") ?? call(e, "id") ?? "")), "no arrow points at it");
  assert.ok(!words(root).includes("✋"));
});

test("its border is inside its size: both looks put the words in the same place", () => {
  const inset = (needs) => {
    const root = draw({ rows: [top({ needs })] });
    const head = byId(root, "top-head-tide");
    return ["px", "py"].map((p) => call(byId(root, "top-tide"), "border") + call(head, "border") + call(head, p));
  };
  assert.deepEqual(inset(undefined), [11, 9]);
  assert.deepEqual(inset("✕"), [11, 9]);
});

test("the row's button keeps one identity as its first agent line comes and its last one goes", () => {
  const without = pathTo(draw({ rows: [top()] }), "Tide Table down");
  const withLines = pathTo(draw({ agents: LINES.agents, rows: [top({ lines: LINES.lines })] }), "Tide Table down");
  assert.ok(byId(draw({ agents: LINES.agents, rows: [top({ lines: LINES.lines })] }), "top-line-t1"), "the line is drawn");
  assert.ok(without.includes("top-head-tide"));
  assert.deepEqual(without, withLines);
});

test("the keyboard on a top row or a Resume row draws the rail's focus border, and nothing moves", () => {
  const ended = { address: "t8", space: "s1", space_name: "S", name: "beta", app: "claude-code", ended: T - 240_000, turns: 86, starting: false };
  const cases = {
    "plain row": byId(draw({ rows: [top()] }), "top-head-tide"),
    "needs-you row": byId(draw({ rows: [top({ needs: "✕" })] }), "top-head-tide"),
    "row with lines": byId(draw({ agents: LINES.agents, rows: [top({ lines: LINES.lines })] }), "top-head-tide"),
    "agent line": byId(draw({ agents: LINES.agents, rows: [top({ lines: LINES.lines })] }), "top-line-t1"),
    "Resume row": byId(draw({ resume: [ended] }), "resume-t8"),
  };
  for (const [name, el] of Object.entries(cases)) {
    assert.equal(call(el, "tab_index"), 0, name);
    assert.deepEqual(focusCalls(el), [["border_color", WHITE]], `${name}: a colour on a border that is always there`);
    assert.deepEqual([call(el, "border"), call(el, "border_color")], [1, "#00000000"], name);
    assert.ok(!call(el, "border_dashed") && !el.calls.some(([k]) => k === "border_dashed"), `${name}: a solid ring`);
  }
});


test("Tab reaches a clickable row under No agent on these: a name, the rail's focus border, and Enter presses it", () => {
  const loose = (more) => ({ id: "fix", text: "Fix the flaky test", sub: "To do · 2 d", ...more });
  const root = draw({ rows: [loose({ press: "job:fix" }), loose({ id: "doc", url: "https://example.com/doc" }), loose({ id: "note" })] });
  const el = byId(root, "loose-fix");
  assert.deepEqual([call(el, "role"), call(el, "accessibility_label"), call(el, "tab_index")], ["button", "Fix the flaky test, To do · 2 d", 0]);
  assert.deepEqual(focusCalls(el), [["border_color", WHITE]], "a colour on a border that is always there");
  assert.deepEqual([call(el, "border"), call(el, "border_color")], [1, "#00000000"]);
  // Enter on a Tab stop is its click.
  call(el, "on_click")({}, { stop_propagation() {} });
  assert.deepEqual(host.shared["kit.addon.press"], { id: "job:fix", at: T });
  const link = byId(root, "loose-doc");
  assert.deepEqual([call(link, "role"), call(link, "tab_index")], ["button", 0]);
  let opened = null;
  call(link, "on_click")({}, { open_url: (u) => { opened = u; } });
  assert.equal(opened, "https://example.com/doc");
  const plain = byId(root, "loose-note");
  assert.deepEqual([call(plain, "role"), call(plain, "tab_index"), call(plain, "on_click")], [undefined, undefined, undefined], "a row with nothing to do is no stop");
});

test("a clickable loose row's words sit where they did before it had a border", () => {
  const root = draw({ rows: [{ id: "fix", text: "Fix", press: "job:fix" }, { id: "note", text: "Note" }] });
  const inset = (el) => ["px", "py"].map((p) => (call(el, "border") ?? 0) + call(el, p));
  assert.deepEqual(inset(byId(root, "loose-fix")), inset(byId(root, "loose-note")));
  assert.deepEqual(inset(byId(root, "loose-note")), [10, 4]);
});

test("Tab reaches the Resume row's ✕: a name, the rail's focus border, and Enter on it leaves the agent ended", () => {
  for (const [asleep, label] of [[false, "Leave beta ended"], [true, "Forget beta: its session stays saved"]]) {
    const ended = { address: "t8", space: "s1", space_name: "S", name: "beta", app: "claude-code", ended: T - 240_000, turns: 86, starting: false, asleep };
    const x = byId(draw({ resume: [ended] }), "resume-x-t8");
    assert.deepEqual([call(x, "role"), call(x, "accessibility_label"), call(x, "tab_index")], ["button", label, 0]);
    assert.deepEqual(focusCalls(x), [["border_color", WHITE]]);
    let stopped = false;
    call(x, "on_click")({}, { stop_propagation() { stopped = true; } });
    assert.deepEqual(host.shared["kit.resumeWant"], { address: "t8", leave: true, at: T }, "Enter on the ✕ never resumes it");
    assert.ok(stopped, "and the row under it never hears the press");
  }
});
