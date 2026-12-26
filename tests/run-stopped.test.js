// A Run card whose terminal was closed mid-run says so and can be run again.
// One that may still be going never does: a terminal without a pane, a list of
// terminals that can't be read, a result that isn't in yet.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SAVE_STOPPED, failedStamps, stopRuns } from "../herdr/mods/herdr-signals/stopped.js";
import { readRunState } from "../herdr/mods/herdr-signals/model.js";

const { goLabel, launchSet, launchStatus, runArgv, runStatus } = await import("../herdr/mods/kit-rail/look.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { default: Pane } = await import("../herdr/mods/kit-pane/main.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");

const HAS_ZSH = spawnSync("zsh", ["-c", "true"]).status === 0;
const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; console.log = realLog; });

const going = (over = {}) => ({ state: "running", exit: null, terminal: "t40", log: null, since: 1000, ended: null, ...over });
const both = [{ name: null, layout: "ready" }, { name: "studio", layout: "ready" }];
const live = (...a) => a.map((address) => ({ address, state: "live" }));
/** stopRuns over `looks`, one after another: each {terminals, panes, machines, readAt, now}; the last answer's states. */
function after(states, looks) {
  let r = { states, seen: {} };
  for (const l of looks) r = stopRuns(l.states ?? states, r.seen, { terminals: [], panes: [], machines: both, readAt: () => l.now, ...l }, l.now);
  return r.states;
}

test("stopRuns: a terminal known to be gone, and a state read after that, is a stopped run", () => {
  for (const [key, t] of [["t12-k1", "t40"], ["studio/t12-k1", "studio/t40"]]) {
    const states = { [key]: going({ terminal: t }) };
    const agent = key.slice(0, -3);
    const gone = { terminals: live(agent, "t1") };
    assert.equal(after(states, [{ ...gone, now: 10 }])[key].state, "running", "its result may still be on its way");
    assert.equal(after(states, [{ ...gone, now: 10 }, { ...gone, now: 20, readAt: () => 5 }])[key].state, "running", "the state is older than the gap");
    const s = after(states, [{ ...gone, now: 10 }, { ...gone, now: 20 }])[key];
    assert.deepEqual([s.state, s.since], ["stopped", 1000]);
    assert.equal(after(states, [{ ...gone, now: 10 }, { terminals: [...gone.terminals, { address: t, state: "finished" }], now: 20 }])[key].state, "stopped");
  }
});

test("stopRuns: a run whose terminal is open, or isn't known, is left as it is", () => {
  const states = { "studio/t12-k1": going({ terminal: "studio/t40" }) };
  const seen = live("studio/t12");
  for (const [why, look] of [
    ["open", { terminals: live("studio/t12", "studio/t40") }],
    ["open in a pane", { terminals: seen, panes: [{ terminal: "studio/t40" }] }],
    ["the machine can't be reached", { terminals: seen, machines: [both[0], { name: "studio", layout: "unavailable" }] }],
    ["the machine is loading", { terminals: seen, machines: [both[0], { name: "studio", layout: "loading" }] }],
    ["the machine isn't listed", { terminals: seen, machines: [] }],
    ["its terminals aren't in the list", { terminals: live("t1") }],
    ["no list", { terminals: null }],
  ]) assert.equal(after(states, [{ ...look, now: 10 }, { ...look, now: 20 }, { ...look, now: 30 }])["studio/t12-k1"], states["studio/t12-k1"], why);
  for (const terminal of [null, "unknown"]) {
    const s = { "t12-k1": going({ terminal }) };
    assert.equal(after(s, [10, 20, 30].map((now) => ({ terminals: live("t12"), now })))["t12-k1"].state, "running", "a run outside a known terminal");
  }
});

test("stopRuns: stopped stays stopped while the machine is away, and a new run starts over", () => {
  const states = { "studio/t12-k1": going({ terminal: "studio/t40" }) };
  const gone = { terminals: live("studio/t12") };
  const away = { terminals: [], machines: [both[0], { name: "studio", layout: "unavailable" }] };
  const looks = [{ ...gone, now: 10 }, { ...gone, now: 20 }, { ...away, now: 30 }];
  assert.equal(after(states, looks)["studio/t12-k1"].state, "stopped");
  const again = { "studio/t12-k1": going({ terminal: "studio/t41", since: 25_000 }) };
  assert.equal(after(states, [...looks, { ...away, states: again, now: 40 }])["studio/t12-k1"].state, "running");
  const done = { "studio/t12-k1": going({ state: "done", exit: 0, since: null, ended: 9000 }) };
  assert.equal(after(states, [...looks, { ...gone, states: done, now: 40 }])["studio/t12-k1"].state, "done", "its own result wins");
});

test("stopRuns: the steps after the stopped one never ran", () => {
  const states = {
    "t12-s1": going({ state: "done", exit: 0, since: null, ended: 1000 }),
    "t12-s2": going({ rest: ["s3", "s4", "s5"] }),
    "t12-s4": going({ state: "done", exit: 0, terminal: "t20", since: null, ended: 500 }), // an earlier Run all's
    "t12-s5": going({ state: "done", exit: 0, terminal: "t50", since: null, ended: 9000 }), // run by itself since
  };
  const look = { terminals: live("t12") };
  const out = after(states, [{ ...look, now: 10 }, { ...look, now: 20 }]);
  assert.deepEqual(["s1", "s2", "s3", "s4", "s5"].map((k) => out[`t12-${k}`].state), ["done", "stopped", "skipped", "skipped", "done"]);
  assert.deepEqual(after(states, [{ ...look, now: 10 }]), states, "nothing is said of them before that");
});

test("failedStamps: a file that couldn't be read is read again", () => {
  assert.deepEqual(failedStamps({ "a.json": 1, "b.json": 2, "c.json": 3 }, [["a.json", undefined], ["b.json", null]]), { "b.json": 2, "c.json": 3 });
});

test("the run script names the steps still to come while one runs", { skip: !HAS_ZSH }, () => {
  const home = mkdtempSync(join(tmpdir(), "kit-stop-"));
  try {
    mkdirSync(join(home, "bin"));
    const K = '"$HOME/.config/herdr-kit/runstate/t9-';
    const steps = ["s1", "s2", "s3"].map((id, i) => ({ id, label: id, command: `cp ${K}${id}.json" "$HOME/${id}"`, step: i + 1, of: 3 }));
    const r = spawnSync("/bin/zsh", ["-fc", runArgv(steps, home, { claude: "t9" })[2]], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { HOME: home, PATH: "/usr/bin:/bin", HC_TERMINAL_ID: "t42", TMPDIR: home } });
    assert.equal(r.status, 0, r.stderr);
    const mid = (f) => readRunState(JSON.parse(readFileSync(join(home, f), "utf8")));
    assert.deepEqual(mid("s1").rest, ["s2", "s3"]);
    assert.deepEqual(mid("s2").rest, ["s3"]);
    assert.equal("rest" in mid("s3"), false);
    const end = readRunState(JSON.parse(readFileSync(join(home, ".config/herdr-kit/runstate/t9-s1.json"), "utf8")));
    assert.deepEqual([end.state, end.exit, "rest" in end], ["done", 0, false]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  for (const rest of [[], ["../x"], "s2", [3]]) assert.equal("rest" in readRunState({ state: "running", at: 1, rest }), false);
});

test("runStatus: stopped has no clock, and the button is a retry", () => {
  const st = runStatus(going({ state: "stopped" }), 99_000);
  assert.deepEqual([st.text, st.tone, goLabel(st)], ["✗ stopped", "bad", "▶ Retry"]);
  assert.match(st.tip, /terminal closed/);
});

// --- the rail and the pane header ---

const THEME = JSON.stringify({ colors: {}, foreground: "#fff", background: "#000", accent: "#8fbf6a", border: "#444", chrome: "#111", dim: "#888", muted: "#aaa", hover: "#333", raised: "#222", selected: "#555" });
const last = (el, k) => el.calls.filter((c) => c[0] === k).map((c) => c[1]).at(-1);
const kids = (el) => el.calls.flatMap(([k, a]) => (k === "child" ? [a] : k === "children" && Array.isArray(a) ? a : [])).filter((x) => x?.calls);
const walk = (el) => [el, ...kids(el).flatMap(walk)];
const words = (el) => walk(el).map((x) => last(x, "child")).filter((x) => typeof x === "string");
const byId = (el, id) => walk(el).find((x) => last(x, "id") === id);

function shown(View, runs) {
  resetHost();
  host.now = 1_797_000_000_000;
  host.themeJson = THEME;
  host.panes = [{ pane: "p1", terminal: "t1", cwd: "/w" }];
  host.shared["kit.view"] = "focus";
  host.props = View === Pane ? { pane: "p1" } : {};
  host.shared["herdr-kit"] = { agents: [{ address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80, attention: { kind: null }, card: "run", ask: null, ask_text: null, hint: null, pr: null, runs, snoozed: null, model: null }], rows: [], tabs: {}, runOpen: null };
  const v = new View();
  const cx = Object.assign(fakeCx(), { stop_propagation() {} });
  v.init({}, fakeCx());
  return { cx, draw: () => v.render(cx), press(id) { last(byId(v.render(cx), id), "on_click")({}, cx); } };
}
const card = (id, state, more = {}) => ({ id, label: `label-${id}`, command: `command-${id}`, state, ...more });

test("a stopped card says so, stops its clock and offers the button; one still going has none", async () => {
  const r = shown(Rail, [card("a", going({ state: "stopped" }))]);
  const el = r.draw();
  const w = words(el);
  assert.ok(w.includes("✗ stopped") && w.some((x) => /terminal closed/.test(x)), w.join(" | "));
  assert.ok(!w.some((x) => /^running/.test(x)));
  assert.ok(byId(el, "run-go-t1-a"));
  const n = r.cx.notifies;
  await r.cx.advance(10_000);
  assert.equal(r.cx.notifies, n, "nothing ticks");
  r.press("run-go-t1-a");
  assert.equal(host.runs.filter(([a]) => a === "pane.split").length, 1);
  assert.ok(words(r.draw()).includes("starting…"), "a press answers as any other");
  const open = shown(Rail, [card("a", going({ since: 1_797_000_000_000 }))]).draw();
  assert.ok(words(open).includes("running 0:00"));
  assert.equal(byId(open, "run-go-t1-a"), undefined);
});

test("a stopped Run all: Run all is back, the stopped step retries, the later ones say skipped", () => {
  const set = [going({ state: "done", exit: 0, ended: 5 }), going({ state: "stopped" }), going({ state: "skipped" })].map((s, i) => card(`s${i + 1}`, s, { step: i + 1, of: 3 }));
  const el = shown(Rail, set).draw();
  for (const id of ["run-all-t1-seq-s1", "run-go-t1-s2", "run-go-t1-s3"]) assert.ok(byId(el, id), id);
  assert.deepEqual(words(el).filter((x) => /stopped|skipped/.test(x)), ["✗ stopped", "– skipped"]);
});

test("the pane header says it was stopped, with the button", () => {
  const el = shown(Pane, [card("a", going({ state: "stopped" }))]).draw();
  assert.ok(words(el).includes("✗ stopped"));
  assert.ok(byId(el, "kp-run-p1"));
});

test("a press on a stopped card waits for the new run, not the old state", () => {
  const r = card("a", going({ state: "stopped" }));
  const l = launchSet({}, "t1", [r], 5000);
  assert.equal(launchStatus(l, "t1", r, 6000).text, "starting…");
  assert.equal(launchStatus(l, "t1", card("a", going({ terminal: "t41", since: 6000 })), 7000), null);
});

// --- a running herdr-signals ---

const K = "/.config/herdr-kit";
const agent = (address) => ({ address, status: "idle", since: null, focused: false, tab: `tab-${address}`, tab_name: "x", tab_named: false, space: "s1", space_name: "S", pane: `p-${address}`, seq: 1, app: "claude-code", title: "x" });

/** herdr-signals over one agent with a Run all of s1, s2, s3 whose step s2 runs in t40, here or on studio. */
async function signals(remote) {
  resetHost();
  host.now = 1_797_000_000_000;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.machines = structuredClone(both);
  const at = remote ? "studio/" : "";
  const dir = remote ? `/far${K}` : `/home/test${K}`;
  const on = remote ? "studio:" : "";
  host.files[`/home/test${K}/config.json`] = JSON.stringify({ update_check: false, away_toast: false, run_cards: true });
  host.files[`${on}${dir}/names/t12.json`] = JSON.stringify({ name: "n", card: "run", runs: ["s1", "s2", "s3"].map((id, i) => ({ id, label: id, command: "true", step: i + 1, of: 3 })) });
  let stamp = 1;
  const set = (o) => { host.files[`${on}${dir}/runstate/t12-s2.json`] = JSON.stringify(o); stamp++; };
  set({ state: "running", exit: null, terminal: "t40", at: host.now / 1000, rest: ["s3"] });
  let down = false;
  host.files[`${on}${dir}/runstate/t12-junk.json`] = "{";
  const saves = [];
  host.exec = async (cmd, args, o) => {
    if (args[1] === SAVE_STOPPED) { saves.push({ on: o?.on ?? null, args: args.slice(3) }); return { code: 0, stdout: "", stderr: "" }; }
    if (o?.on === "studio") {
      if (down) throw new Error("unreachable");
      return { code: 0, stderr: "", stdout: `@names ${dir}/names\n1797000000.1 10 ${dir}/names/t12.json\n@runstate ${dir}/runstate\n1797000000.${stamp} 10 ${dir}/runstate/t12-s2.json\n1797000000.1 1 ${dir}/runstate/t12-junk.json\n@ctx ${dir}/ctx\n@model ${dir}/model\n` };
    }
    const ls = remote ? "" : cmd === "ls" && args.at(-1).endsWith("/runstate") ? "t12-s2.json\nt12-junk.json\n"
      : cmd === "find" && args[0].endsWith("/names") && args.includes("stat") ? `1797000000.1 10 ${dir}/names/t12.json\n` : "";
    return { code: 0, stdout: ls, stderr: "" };
  };
  host.agents = [agent("t1"), agent(`${at}t12`)];
  const open = (...more) => { host.terminals = live("t1", `${at}t12`, ...more.map((t) => `${at}${t}`)); };
  open("t40");
  console.log = () => {};
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = { layout: "scruffy" };
  view.init({}, cx);
  await cx.settle();
  await cx.advance(20_000);
  const runs = () => host.shared["herdr-kit"].agents.find((a) => a.address === `${at}t12`).runs.map((r) => r.state?.state ?? null);
  return { cx, set, open, runs, saves, bump() { stamp++; }, down: (v) => { down = v; host.machines[1].layout = v ? "unavailable" : "ready"; } };
}

for (const remote of [false, true]) {
  const where = remote ? "on another machine" : "here";
  test(`a run ${where} whose terminal is closed turns stopped, and its later steps skipped`, async () => {
    const s = await signals(remote);
    assert.deepEqual(s.runs(), [null, "running", null], "no pane, but its terminal is open");
    assert.deepEqual(s.saves, []);
    s.open();
    await s.cx.advance(30_000);
    assert.deepEqual(s.runs(), [null, "stopped", "skipped"]);
    // It is written down where the run was, for the note its agent's hook reads there.
    assert.ok(s.saves.length >= 1 && s.saves.length <= 4, `${s.saves.length} tries in 30 s`);
    assert.deepEqual(s.saves[0], { on: remote ? "studio" : null, args: ["t12-s2", "t40", "1797000000", "s3"] });
    const tries = s.saves.length;
    s.set({ state: "stopped", exit: null, terminal: "t40", at: 1_797_000_000, rest: ["s3"] });
    await s.cx.advance(30_000);
    assert.equal(s.runs()[1], "stopped");
    assert.ok(s.saves.length <= tries + 1, "once it is written, nothing more is");
  });

  test(`a run ${where} that ends as its terminal closes never shows as stopped`, async () => {
    const s = await signals(remote);
    const seen = new Set();
    s.set({ state: "done", exit: 0, terminal: "t40", at: host.now / 1000 });
    s.open();
    for (let i = 0; i < 30; i++) { await s.cx.advance(1000); seen.add(s.runs()[1]); }
    assert.deepEqual([...seen].filter((x) => x !== "running"), ["done"]);
    assert.deepEqual(s.saves, []);
  });
}

test("on another machine, a result that can't be read yet isn't taken for a stop", async () => {
  const s = await signals(true);
  host.files[`studio:/far${K}/runstate/t12-s2.json`] = "{";
  s.bump();
  s.open();
  await s.cx.advance(60_000);
  assert.deepEqual(s.runs(), [null, "running", null]);
  s.set({ state: "done", exit: 0, terminal: "t40", at: host.now / 1000 });
  await s.cx.advance(30_000);
  assert.deepEqual(s.runs(), [null, "done", null]);
});

test("another machine out of reach: whether the run still goes isn't known, and a closed terminal is told once it's back", async () => {
  const s = await signals(true);
  s.down(true);
  host.terminals = live("t1");
  await s.cx.advance(120_000);
  assert.deepEqual(s.runs(), [null, "away", null]);
  s.down(false);
  s.open();
  await s.cx.advance(30_000);
  assert.deepEqual(s.runs(), [null, "stopped", "skipped"]);
});
