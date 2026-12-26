// The rail's card for an agent that stopped without finishing, its reply, Open and Leave it, and the ↻ Resume row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { railRows } = await import("../herdr/mods/kit-rail/here.js");
const { railAgents, railList } = await import("../herdr/mods/herdr-signals/rail-order.js");
const { agoText, quoted } = await import("../herdr/mods/kit-rail/stuck.js");
const { blockKind, canAnswer, kindLabel } = await import("../herdr/mods/kit-rail/answer.js");
const { decisionOf } = await import("../herdr/mods/kit-rail/decisions.js");
const { maskModel } = await import("../herdr/mods/kit-rail/look.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const MIN = 60_000;
const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, group: "g", ...over,
});
const stuck = (over = {}) => agent({ status: "done", said: "The tests pass.\nMay I push?", attention: { kind: "blocked", since: 1_000_000 - 6 * MIN, pulse: true }, stopped: { since: 1_000_000 - 6 * MIN, words: "May I push?" }, ...over });
const ended = (over = {}) => ({ address: "t8", space: "s1", space_name: "S", name: "beta", app: "claude-code", ended: 1_000_000 - 4 * MIN, turns: 86, starting: false, ...over });

/** Every element under `el`, itself first. */
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
const byId = (el, id) => walk(el).find((e) => e.calls.some(([k, v]) => k === "id" && v === id));
const call = (el, name) => el?.calls.find(([k]) => k === name);
const click = (el, cx) => call(el, "on_click")[1]({ click_count: 1 }, Object.assign(cx, { stop_propagation() {} }));

function rail(model) {
  resetHost();
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", chrome: "#101010", raised: "#202020", border: "#303030", muted: "#a0a0a0", dim: "#808080", hover: "#404040", selected: "#505050", accent: "#58a6ff" });
  host.shared["herdr-kit"] = { current_space: "s1", agents: [], rows: [], ...model };
  host.shared["kit.railList"] = railList(model.agents, "spaces", null, null).list; // as herdr-signals does
  const cx = fakeCx();
  const r = new Rail();
  r.init({}, fakeCx());
  return { r, cx, draw: () => r.render(cx) };
}

test("a grouped agent that stopped is back on the rail; one that finished isn't", () => {
  assert.deepEqual(railAgents([agent(), stuck({ address: "t2" })]).map((a) => a.address), ["t2"]);
});

test("its card says so in words, quotes its last ones and offers a reply, Open and Leave it", () => {
  const { draw } = rail({ agents: [stuck()] });
  const said = words(draw());
  for (const w of ["■", "alpha", "stopped without finishing, 6 min ago", "“May I push?”", "Reply to alpha…", "Open", "Leave it"]) assert.ok(said.includes(w), w);
  assert.ok(!said.some((w) => w.startsWith("waiting ")), "not twice");
});

test("the reply box opens the card to type in; Leave it settles the agent; Open goes to it", async () => {
  const { r, cx, draw } = rail({ agents: [stuck()] });
  click(byId(draw(), "stuck-leave-t1"), cx);
  assert.deepEqual(host.shared["kit.settle"], { t1: { at: host.now } });
  click(byId(draw(), "stuck-open-t1"), cx);
  assert.ok(host.runs.some(([, a]) => a?.terminal === "t1") || host.shared["kit.spotlight"] === "t1" || host.shared["kit.gridFocus"]?.address === "t1");
  click(byId(draw(), "stuck-reply-t1"), cx);
  assert.equal(r.answer.open.address, "t1");
  const open = words(draw());
  for (const w of ["stopped without finishing, 6 min ago", "Send ⏎", "Open", "Leave it"]) assert.ok(open.includes(w), w);
  host.shared["kit.settle"] = {};
  click(byId(draw(), "stuck-leave-t1"), cx);
  assert.equal(r.answer.open, null, "Leave it closes the open card");
  assert.ok(host.shared["kit.settle"].t1);
});

test("an agent on another machine has no reply box", () => {
  const { draw } = rail({ agents: [stuck({ address: "box/t1" })] });
  assert.equal(byId(draw(), "stuck-reply-box/t1"), undefined);
  assert.ok(byId(draw(), "stuck-open-box/t1"));
});

test("it takes a reply whether or not it asked, and the log keeps its last words", () => {
  const a = stuck();
  assert.equal(blockKind(a, null), "reply");
  assert.equal(canAnswer("reply", a, null), true);
  assert.equal(kindLabel("reply", a, null), null, "not a question");
  assert.equal(blockKind({ ...a, stopped: null }, null), null);
  assert.deepEqual(decisionOf("reply", a, {}, "Yes"), { kind: "reply", question: "May I push?", answer: "Yes" });
});

test("times and quotes", () => {
  const at = 10_000_000;
  assert.deepEqual([0, 59_000, 60_000, 60 * MIN, 65 * MIN].map((ms) => agoText(at - ms, at)), ["just now", "just now", "1 min ago", "1 h ago", "1 h 5 min ago"]);
  assert.equal(quoted("  "), null);
  assert.equal(Array.from(quoted("😀".repeat(500))).length, 182);
});

test("an ended agent sits at the foot of its space's tray; a space with nobody left keeps a tray for it", () => {
  const agents = [agent({ address: "a" }), agent({ address: "b" }), agent({ address: "c", space: "s2" })];
  const { rows, rowOf } = railRows(agents, { resume: [ended(), ended({ address: "t9", space: "s3" }), ended({ address: "t7", space: "s2" })] });
  assert.deepEqual(rows.map((r) => [r.kind, r.a.address, r.tray.pos]), [
    ["claude", "a", "first"], ["claude", "b", "mid"], ["resume", "t8", "last"], ["claude", "c", "first"], ["resume", "t7", "last"], ["resume", "t9", "only"]]);
  assert.deepEqual(rowOf, { a: 0, b: 1, c: 3 });
  assert.deepEqual(railRows([], { resume: [ended()] }).rows.map((r) => r.kind), ["resume"]);
});

test("the ↻ Resume row says when it ended and how long it is; a press asks for it, its ✕ for its end", () => {
  const { cx, draw } = rail({ resume: [ended()] });
  const el = draw();
  assert.ok(words(el).includes("↻ Resume beta"));
  assert.ok(words(el).includes("ended 4 min ago · 86 turns"));
  assert.ok(walk(byId(el, "resume-t8")).some((e) => call(e, "border_dashed")));
  click(byId(el, "resume-t8"), cx);
  assert.deepEqual(host.shared["kit.resumeWant"], { address: "t8", leave: false, at: host.now });
  click(byId(el, "resume-x-t8"), cx);
  assert.equal(host.shared["kit.resumeWant"].leave, true);
  host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], resume: [ended({ starting: true, turns: null })] };
  const going = draw();
  assert.ok(words(going).includes("↻ Resuming beta…") && words(going).includes("ended 4 min ago"));
  assert.equal(call(byId(going, "resume-t8"), "on_click"), undefined);
});

test("share mode hides an ended agent's name and a stopped one's words", () => {
  const m = maskModel({ agents: [stuck()], tabs: {}, rows: [], resume: [ended()] }, true);
  assert.ok(!JSON.stringify(m).includes("beta") && !JSON.stringify(m).includes("push"));
  assert.equal(m.resume[0].name, "agent 1");
  assert.equal(m.agents[0].stopped.since, 1_000_000 - 6 * MIN);
});
