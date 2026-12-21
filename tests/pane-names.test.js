// A Run card's terminal, a Run all's and a log's are named after their card, so
// several at once can be told apart. The new pane is the one the split added,
// found by the pane list before and after, never the focused one; when it can't
// be told for certain it stays unnamed.
import { host, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const look = await import("../herdr/mods/kit-rail/look.js");
const { PANE_NAME_MAX, paneName, runPaneName, logPaneName, newPanes, queueName, runCard, openRunLog } = look;
const N = await import("../herdr/mods/herdr-signals/pane-names.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");

const realNow = Date.now;
Date.now = () => host.now;
test.after(() => { Date.now = realNow; });

const AGENT = { pane: "p1", terminal: "t1", tab: "b1", cwd: "/w", focused: true };
const OTHER = { pane: "p2", terminal: "t2", tab: "b2", cwd: "/x", focused: false };

/**
 * A stub h over a live pane list. `appear`: what a split adds to it, "now"
 * (one pane, at once), "later" (nothing yet), or "two" (it and another).
 */
function stub(view = "focus", appear = "now") {
  const list = [{ ...AGENT }, { ...OTHER }];
  const calls = [], store = { "kit.view": view };
  let n = 0;
  return {
    list, calls, store,
    panes: () => list,
    shared: (k) => store[k] ?? null,
    setShared: (k, v) => { store[k] = v; },
    notify() {},
    run(a, args) {
      calls.push([a, args]);
      if (a !== "pane.split") return null;
      const tab = list.find((p) => p.pane === args.pane).tab;
      if (appear === "now" || appear === "two") list.push({ pane: `p${9 + n++}`, terminal: "t9", tab, cwd: "/w", focused: false });
      if (appear === "two") list.push({ pane: "p77", terminal: "t77", tab, cwd: "/w", focused: false });
      return null;
    },
  };
}
const renames = (h) => h.calls.filter(([a]) => a === "pane.rename").map(([, x]) => x);

test("paneName: one line, cut to fit with …, the head and tail kept whole", () => {
  assert.equal(runPaneName([{ label: "deploy\nthe site" }]), "▶ deploy the site");
  assert.equal(runPaneName([{ label: "build" }, { label: "ship" }, { label: "tag" }]), "▶ build (3 steps)");
  assert.equal(logPaneName("deploy the site", "/r/x.log"), "Log: deploy the site");
  assert.equal(logPaneName("", "/r/run-x.log"), "Log: run-x.log", "no label: the log's file name");
  const long = "x".repeat(200);
  for (const name of [runPaneName([{ label: long }]), runPaneName([{ label: long }, { label: "b" }]), logPaneName(long, "/l")]) {
    assert.equal([...name].length, PANE_NAME_MAX, name);
    assert.ok(!name.includes("\n"));
  }
  assert.match(runPaneName([{ label: long }, { label: "b" }]), /^▶ x+… \(2 steps\)$/);
  assert.equal(runPaneName([{ label: "  " }]), "▶ Run");
  assert.equal(runPaneName("ls"), null, "a bare command has no card label");
  assert.equal(paneName("Log: ", "a  \t b"), "Log: a b");
});

test("newPanes: only terminals the split added, in the agent's tab", () => {
  const before = ["p1"];
  const now = [AGENT, OTHER, { pane: "p9", terminal: "t9", tab: "b1" }, { pane: "m1", terminal: null, mod: "files", tab: "b1" }, { pane: "p8", terminal: "t8", tab: "b2" }];
  assert.deepEqual(newPanes(before, now, "b1"), ["p9"]);
  assert.deepEqual(newPanes(["p1", "p9"], now, "b1"), []);
});

test("▶ Run from the focus view names the pane its split added, not the focused one", () => {
  const h = stub();
  assert.equal(runCard("t1", [{ id: "k", label: "deploy the site", command: "ls" }], h), true);
  assert.deepEqual(h.calls.map(([a]) => a), ["agent.focus", "pane.split", "pane.rename"]);
  assert.deepEqual(renames(h), [{ pane: "p9", name: "▶ deploy the site" }]);
});

test("▶ Run all names it after the first step and how many", () => {
  const h = stub();
  runCard("t1", [{ id: "a", label: "build", command: "a", step: 1, of: 2 }, { id: "b", label: "ship", command: "b", step: 2, of: 2 }], h);
  assert.deepEqual(renames(h), [{ pane: "p9", name: "▶ build (2 steps)" }]);
});

test("the log viewer is named after its card, from the focus view", () => {
  const h = stub();
  assert.equal(openRunLog("t1", "/r/x.log", h, "deploy the site"), true);
  assert.deepEqual(renames(h), [{ pane: "p9", name: "Log: deploy the site" }]);
});

test("two new panes in the tab: neither is named, and nothing is left to name later", () => {
  const h = stub("focus", "two");
  runCard("t1", [{ id: "k", label: "x", command: "ls" }], h);
  assert.deepEqual(renames(h), []);
  assert.equal(h.store["kit.paneNames"] ?? null, null);
});

test("a split Herdr hasn't listed yet is named on herdr-signals' next poll, or never", () => {
  resetHost();
  host.now = 1_797_000_000_000;
  const h = stub("focus", "later");
  runCard("t1", [{ id: "k", label: "deploy", command: "ls" }], h);
  assert.deepEqual(renames(h), [], "nothing to name yet, and no guess");
  const want = h.store["kit.paneNames"];
  assert.deepEqual(want, [{ tab: "b1", before: ["p1"], name: "▶ deploy", at: host.now }]);
  host.shared["kit.paneNames"] = want;
  host.panes = [...h.list];
  const sig = new Signals();
  Signals.prototype.namePanes.call(sig);
  assert.deepEqual(host.runs, [], "still not there: it waits");
  assert.deepEqual(host.shared["kit.paneNames"], want);
  host.panes = [...h.list, { pane: "p9", terminal: "t9", tab: "b1" }];
  host.now += 2000;
  Signals.prototype.namePanes.call(sig);
  assert.deepEqual(host.runs, [["pane.rename", { pane: "p9", name: "▶ deploy" }]]);
  assert.equal(host.shared["kit.paneNames"], null);
  // One that never shows up is given up, unnamed.
  host.runs = [];
  host.shared["kit.paneNames"] = want;
  host.panes = [AGENT];
  host.now = want[0].at + N.PANE_NAME_FOR;
  Signals.prototype.namePanes.call(sig);
  assert.deepEqual(host.runs, []);
  assert.equal(host.shared["kit.paneNames"], null);
});

test("queueName: a newer wait in the same tab replaces the older; old ones go", () => {
  const a = { tab: "b1", before: ["p1"], name: "▶ a", at: 1000 };
  const b = { tab: "b1", before: ["p1"], name: "▶ b", at: 2000 };
  const c = { tab: "b2", before: ["p2"], name: "▶ c", at: 2000 };
  assert.deepEqual(queueName([a, c], b, 2000), [c, b]);
  assert.deepEqual(queueName([a], c, 1000 + N.PANE_NAME_FOR), [c]);
  assert.deepEqual(N.queueName([a], c, 1000 + N.PANE_NAME_FOR), [c]);
});

test("from the grid the name rides with the handoff, and herdr-signals names the split", () => {
  for (const [open, name] of [
    [(h) => runCard("t1", [{ id: "k", label: "deploy", command: "ls" }], h), "▶ deploy"],
    [(h) => openRunLog("t1", "/r/x.log", h, "deploy"), "Log: deploy"],
  ]) {
    resetHost();
    host.now = 1_797_000_000_000;
    const h = stub("grid");
    open(h);
    assert.deepEqual(h.calls, [], "the grid splits nothing itself");
    assert.equal(h.store["kit.afterView"].name, name);
    Object.assign(host.shared, h.store, { "kit.viewWant": null });
    host.panes = h.list;
    host.onRun = (a, args) => { if (a === "pane.split") host.panes.push({ pane: "p9", terminal: "t9", tab: "b1" }); };
    Signals.prototype.runAfter.call(new Signals(), "focus");
    assert.deepEqual(host.runs.map(([a]) => a), ["agent.focus", "pane.split", "pane.rename"]);
    assert.deepEqual(host.runs.at(-1)[1], { pane: "p9", name });
  }
});

test("a rename Herdr refuses leaves the run started", () => {
  const h = stub();
  const run = h.run;
  h.run = (a, args) => { if (a === "pane.rename") throw new Error("no"); return run(a, args); };
  assert.equal(runCard("t1", [{ id: "k", label: "x", command: "ls" }], h), true);
  assert.equal(h.store["kit.runLaunch"]?.["t1:k"]?.why, undefined);
});

test("herdr-signals' copies of newPanes and queueName match look.js's, and each poll names what waits", () => {
  for (const f of ["newPanes", "queueName"]) assert.equal(N[f].toString(), look[f].toString(), f);
  assert.equal(N.PANE_NAME_FOR, look.PANE_NAME_FOR);
  const src = readFileSync(new URL("../herdr/mods/herdr-signals/main.js", import.meta.url), "utf8");
  const poll = src.slice(src.indexOf("  poll(cx) {"), src.indexOf("\n  }\n", src.indexOf("  poll(cx) {")));
  assert.match(poll, /this\.namePanes\(\)/);
});
