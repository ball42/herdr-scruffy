// The rail's ☾ Sleep pill on a finished Claude's card and its ☾ Wake row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { maskModel } = await import("../herdr/mods/kit-rail/look.js");
const realNow = Date.now;
Date.now = () => host.now;
test.after(() => { Date.now = realNow; });

const MIN = 60_000;
const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "done", tool: null, ctx_left: 80, app: "claude-code",
  attention: { kind: "done", since: 1_000_000 - MIN, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});
const asleep = (over = {}) => ({ address: "t8", space: "s1", space_name: "S", name: "beta", app: "claude-code", ended: 1_000_000 - 3 * 60 * MIN, asleep: true, turns: 86, starting: false, ...over });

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
  const cx = fakeCx();
  const r = new Rail();
  r.init({}, fakeCx());
  return { r, cx, draw: () => r.render(cx) };
}

test("a finished Claude's card shows ☾ Sleep on hover, and a press asks herdr-signals for it", () => {
  const { r, cx, draw } = rail({ agents: [agent({ can_sleep: true })] });
  assert.equal(byId(draw(), "rail-sleep-t1"), undefined, "not until hovered");
  r.hoverCard = "t1";
  const el = draw();
  assert.ok(words(el).includes("☾ Sleep"));
  click(byId(el, "rail-sleep-t1"), cx);
  assert.deepEqual(host.shared["kit.sleepWant"], { address: "t1", at: host.now });
});

test("no ☾ Sleep where herdr-signals doesn't offer it, nor in share mode", () => {
  let { r, draw } = rail({ agents: [agent()] });
  r.hoverCard = "t1";
  assert.equal(byId(draw(), "rail-sleep-t1"), undefined);
  ({ r, draw } = rail({ agents: [agent({ can_sleep: true })] }));
  host.shared["kit.share"] = true;
  r.share = true;
  r.hoverCard = "t1";
  assert.equal(byId(draw(), "rail-sleep-t1"), undefined);
});

test("the ☾ Wake row says when it went to sleep and how long it is; a press asks to wake it, its ✕ forgets it", () => {
  const { cx, draw } = rail({ resume: [asleep()] });
  const el = draw();
  assert.ok(words(el).includes("☾ Wake beta"));
  assert.ok(words(el).includes("went to sleep 3 h ago · 86 turns"));
  click(byId(el, "resume-t8"), cx);
  assert.deepEqual(host.shared["kit.resumeWant"], { address: "t8", leave: false, at: host.now });
  click(byId(el, "resume-x-t8"), cx);
  assert.equal(host.shared["kit.resumeWant"].leave, true);
  host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], resume: [asleep({ starting: true })] };
  assert.ok(words(draw()).includes("☾ Waking beta…"));
});

test("share mode hides a sleeping agent's name", () => {
  const m = maskModel({ agents: [], tabs: {}, rows: [], resume: [asleep()] }, true);
  assert.ok(!JSON.stringify(m).includes("beta"));
  assert.equal(m.resume[0].name, "agent 1");
});
