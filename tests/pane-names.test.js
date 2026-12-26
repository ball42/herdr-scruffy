// A Run card's terminal, a Run all's and a log's are named after their card, so
// several at once can be told apart. The new pane is the one the split added,
// found by the pane list before and after, never the focused one; when it can't
// be told for certain it stays unnamed.
import { host, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const look = await import("../herdr/mods/kit-rail/look.js");
const { PANE_NAME_MAX, paneName, runPaneName, logPaneName, newPanes, claimTab, runCard, openRunLog } = look;
const N = await import("../herdr/mods/herdr-signals/pane-names.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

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
  const { argv } = h.calls.find(([a]) => a === "pane.split")[1];
  assert.deepEqual(want, [{ tab: "b1", before: ["p1"], name: "▶ deploy", argv, at: host.now }]);
  host.shared["kit.paneNames"] = want;
  host.panes = [...h.list];
  const sig = new Signals();
  Signals.prototype.namePanes.call(sig);
  assert.deepEqual(host.runs, [], "still not there: it waits");
  assert.deepEqual(host.shared["kit.paneNames"], want);
  // One split by hand in that tab, listed before the run's: not the run's to name.
  host.panes = [...h.list, { pane: "p8", terminal: "t8", tab: "b1" }];
  host.terminals = [{ address: "t8", argv: ["/bin/zsh", "-l"] }];
  host.now += 1000;
  Signals.prototype.namePanes.call(sig);
  assert.deepEqual(host.runs, [], "the split made by hand keeps its own name");
  assert.deepEqual(host.shared["kit.paneNames"], want, "and the run's is still looked for");
  host.panes = [...host.panes, { pane: "p9", terminal: "t9", tab: "b1" }];
  host.terminals = [...host.terminals, { address: "t9", argv: ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", ...argv] }];
  host.now += 1000;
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

test("nameStep: a wait names only the terminal running its own command", () => {
  const w = { tab: "b1", before: ["p1"], name: "▶ x", argv: ["zsh", "-lc", "make x"], at: 1000 };
  const pane = (n, tab = "b1") => ({ pane: `p${n}`, terminal: `t${n}`, tab });
  const step = (panes, terminals, wait = w) => N.nameStep([wait], [pane(1), ...panes], terminals, 2000);
  const own = (n) => ({ address: `t${n}`, argv: w.argv });
  assert.deepEqual(step([pane(9)], [own(9)]), { renames: [{ pane: "p9", name: "▶ x" }], left: [] });
  assert.deepEqual(step([pane(8), pane(9)], [{ address: "t8", argv: ["zsh", "-l"] }, own(9)]).renames, [{ pane: "p9", name: "▶ x" }]);
  assert.deepEqual(step([pane(9), pane(10)], [own(9), own(10)]), { renames: [], left: [] }, "two of the same: no guess");
  // A terminal that can't be told is never named: another command, no command listed, not listed at all.
  for (const list of [[{ address: "t9", argv: ["zsh", "-lc", "make y"] }], [{ address: "t9" }], [], null]) {
    assert.deepEqual(step([pane(9)], list), { renames: [], left: [w] }, JSON.stringify(list));
  }
  assert.deepEqual(step([pane(9)], [own(9)], { ...w, argv: undefined }).renames, [], "a wait from before an update");
});

test("claimTab: a name already waiting in the tab makes it busy; old waits go", () => {
  const a = { tab: "b1", before: ["p1"], name: "▶ a", at: 1000 };
  const c = { tab: "b2", before: ["p2"], name: "▶ c", at: 2000 };
  assert.deepEqual(claimTab([a, c], "b1", 2000), { busy: true, rest: [c] });
  assert.deepEqual(claimTab([a, c], "b3", 2000), { busy: false, rest: [a, c] });
  assert.deepEqual(claimTab([a], "b1", 1000 + N.PANE_NAME_FOR), { busy: false, rest: [] });
  assert.deepEqual(N.claimTab([a], "b1", 1000 + N.PANE_NAME_FOR), { busy: false, rest: [] });
});

test("a second split while a name still waits in the tab: neither pane is named, not even when one shows up", () => {
  resetHost();
  host.now = 1_797_000_000_000;
  const h = stub("focus", "later");
  runCard("t1", [{ id: "a", label: "first", command: "ls" }], h);
  assert.equal(h.store["kit.paneNames"].length, 1);
  host.now += 3000;
  // Herdr lists the first run's pane only now, after the second split.
  h.run = ((run) => (a, args) => { const r = run(a, args); if (a === "pane.split") h.list.push({ pane: "p9", terminal: "t9", tab: "b1" }); return r; })(h.run);
  runCard("t1", [{ id: "b", label: "second", command: "ls" }], h);
  assert.deepEqual(renames(h), [], "p9 is the first run's, not the second's");
  assert.equal(h.store["kit.paneNames"], null, "and the first's wait is given up");
  // The same for a split of the user's own from the pane header, and from the grid's handoff.
  host.shared["kit.paneNames"] = [{ tab: "b1", before: ["p1"], name: "▶ first", at: host.now }];
  host.shared["kit.afterView"] = { view: "focus", address: "t1", argv: ["ls"], name: "▶ second" };
  host.shared["kit.viewWant"] = null;
  host.panes = [{ ...AGENT }];
  host.onRun = (a) => { if (a === "pane.split") host.panes.push({ pane: "p9", terminal: "t9", tab: "b1" }); };
  Signals.prototype.runAfter.call(new Signals(), "focus");
  assert.deepEqual(host.runs.map(([a]) => a), ["agent.focus", "pane.split"]);
  assert.equal(host.shared["kit.paneNames"], null);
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

test("herdr-signals' copies of newPanes and claimTab match look.js's, and each poll names what waits", () => {
  for (const f of ["newPanes", "claimTab"]) assert.equal(N[f].toString(), look[f].toString(), f);
  assert.equal(N.PANE_NAME_FOR, look.PANE_NAME_FOR);
  const src = readFileSync(new URL("../herdr/mods/herdr-signals/main.js", import.meta.url), "utf8");
  const poll = src.slice(src.indexOf("  poll(cx) {"), src.indexOf("\n  }\n", src.indexOf("  poll(cx) {")));
  assert.match(poll, /this\.namePanes\(\)/);
});
