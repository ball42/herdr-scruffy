// A machine Herdr can't reach: its agents say so and count as nothing, and are themselves again when it is back.
// Every machine here is made up: machines(), agents(), exec and hc are the stub's.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { downList, downStep, holdRows, parseMachines, readDown, sinceText, withReasons } = await import("../herdr/mods/herdr-signals/machines-down.js");
const { deckAsks, dockCount, summary } = await import("../herdr/mods/herdr-signals/policy.js");
const { gridAddresses, gridSpec } = await import("../herdr/mods/herdr-signals/grid.js");
const { orderRail } = await import("../herdr/mods/herdr-signals/rail-order.js");
const { maskModel, runStatus } = await import("../herdr/mods/kit-rail/look.js");
const { stateWords } = await import("../herdr/mods/kit-rail/stops.js");
const { jumpRows, STATES } = await import("../herdr/mods/kit-jump/jump.js");

const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; console.log = realLog; });

const T = new Date(2026, 11, 24, 15, 40).getTime();
const up = [{ name: null, layout: "ready" }, { name: "studio", layout: "ready" }];
const down = [{ name: null, layout: "ready" }, { name: "studio", layout: "unavailable" }];
const loading = [{ name: null, layout: "ready" }, { name: "studio", layout: "loading" }];

test("downStep: since when, kept while it loads again, gone when it is back or removed; this computer never", () => {
  const a = downStep({}, down, T);
  assert.equal(a.studio.since, T);
  assert.equal(downStep(a, down, T + 9e5).studio.since, T);
  assert.equal(downStep(a, loading, T + 9e5).studio.since, T);
  assert.deepEqual(downStep({}, loading, T), {}, "a first read isn't an outage");
  assert.deepEqual(downStep(a, up, T + 9e5), {});
  assert.deepEqual(downStep(a, [{ name: null, layout: "unavailable" }], T), {});
});

test("nothing is said until Herdr's own list was asked, nor while that says connected; its reason comes with it", () => {
  const a = downStep({}, down, T);
  assert.equal(downList(a, T), null);
  const ls = (m) => parseMachines(JSON.stringify({ machines: [m] }));
  assert.equal(downList(withReasons(a, ls({ name: "studio", state: "connected" })), T), null);
  assert.deepEqual(downList(withReasons(a, ls({ name: "studio", state: "unreachable", why: "ssh:\n timed out" })), T), [{ machine: "studio", since: T, when: "3:40p", why: "ssh: timed out" }]);
  for (const junk of ["", "{", "[]", '{"machines":3}', '{"machines":[null,{"name":4}]}']) assert.equal(downList(withReasons(a, parseMachines(junk)), T)[0].why, null, junk);
  assert.equal(sinceText(T, T + 86_400_000), "Thu 3:40p");
  const kept = readDown([{ machine: "studio", since: T, when: "3:40p", why: "x" }, null, { machine: 3 }]);
  assert.deepEqual(downList(kept, T), [{ machine: "studio", since: T, when: "3:40p", why: "x" }], "a reload keeps since when");
});

const row = (address, status, space = "s") => ({ address, status, space, tab: `tab-${address}`, focused: false });
test("holdRows: the last rows stay in place whether or not Herdr goes on listing them", () => {
  const all = [row("t1", "working"), row("attic/t3", "done"), row("studio/t2", "blocked")];
  const machines = [{ name: null, layout: "ready" }, { name: "attic", layout: "unavailable" }, { name: "studio", layout: "ready" }];
  const ready = holdRows(all, {}, machines.map((m) => ({ ...m, layout: "ready" })), {}, T);
  assert.deepEqual(ready.rows, all);
  const d = withReasons(downStep({}, machines, T), {});
  for (const [now, gone] of [[all.map((a) => (a.address === "attic/t3" ? { ...a, status: "idle" } : a)), undefined], [[all[0], all[2]], true]]) {
    const { rows } = holdRows(now, ready.kept, machines, d, T);
    assert.deepEqual(rows.map((a) => a.address), ["t1", "attic/t3", "studio/t2"]);
    assert.equal(rows[1].status, "done");
    assert.deepEqual([rows[1].away.machine, rows[1].away.gone], ["attic", gone]);
    assert.ok(!rows[0].away && !rows[2].away);
  }
});

const agent = (address, status) => ({ address, status, since: null, focused: false, tab: "tab-" + address, tab_name: "x", tab_named: false, space: "s-" + address, space_name: "S", pane: "p-" + address, seq: 1, app: "claude-code", title: "x" });
const HOME = "/home/far/.config/herdr-kit";

/** herdr-signals with an agent here and one on "studio", which has a Run going. */
async function start(status = "blocked", card = { card: "decide", ask: { text: "May I push?" } }) {
  resetHost();
  host.now = T;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.machines = up;
  host.files = {
    "/home/test/.config/herdr-kit/config.json": JSON.stringify({ update_check: false, away_toast: false, run_cards: true }),
    [`studio:${HOME}/names/t12.json`]: JSON.stringify({ name: "far work", at: 1, session_id: "far-1", ...card, runs: [{ id: "k1", label: "deploy", command: "make" }] }),
    [`studio:${HOME}/runstate/t12-k1.json`]: JSON.stringify({ state: "running", terminal: "t40", at: T / 1000 - 60 }),
  };
  host.agents = [agent("t1", "idle"), agent("studio/t12", status)];
  host.terminals = [{ address: "studio/t12" }, { address: "studio/t40" }];
  host.exec = async (cmd, _args, o) => {
    if (o?.on && host.machines !== up) throw new Error("unreachable");
    if (o?.on !== "studio" || cmd !== "sh") return { code: 0, stdout: "", stderr: "" };
    return { code: 0, stdout: `@names ${HOME}/names\n1.5 1 ${HOME}/names/t12.json\n@runstate ${HOME}/runstate\n1.5 1 ${HOME}/runstate/t12-k1.json\n@ctx ${HOME}/ctx\n@model ${HOME}/model\n`, stderr: "" };
  };
  console.log = () => {};
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = { layout: "scruffy" };
  view.init({}, cx);
  await cx.settle();
  await cx.advance(12_000);
  return { cx, view };
}
const model = () => host.shared["herdr-kit"];
const far = () => model().agents.find((a) => a.address === "studio/t12");

test("while a machine is down its agent says so, waits on nobody, works on nothing and runs nothing; then it is itself again", async () => {
  for (const listed of [true, false]) {
    const { cx } = await start();
    assert.equal(far().attention.kind, "blocked");
    assert.equal(far().runs[0].state.state, "running");
    assert.equal(host.hcs.length, 0, "with every machine up, Herdr is asked nothing");
    const was = far().attention.since;
    host.machines = down;
    if (!listed) { host.agents = [host.agents[0]]; host.terminals = []; }
    await cx.advance(6000);
    const a = far();
    assert.ok(a, "its card stays");
    assert.equal(a.status, "away");
    assert.equal(a.away.machine, "studio");
    assert.match(a.away.when, /^3:40p$/);
    assert.equal(a.name, "far work");
    assert.match(a.said, /May I push\?/, "what it asked can still be read");
    assert.deepEqual([a.attention.kind, a.card, a.ask, a.tool], [null, null, null, null]);
    assert.equal(a.runs[0].state.state, "away");
    assert.equal(runStatus(a.runs[0].state).text, "? can't tell");
    const s = summary(model().agents);
    assert.deepEqual([s.blocked, s.done, s.top, s.agents.map((x) => x.address)], [0, 0, null, ["t1"]]);
    assert.equal(dockCount(model().agents), 0);
    assert.equal(deckAsks(model().agents, null).count, 0);
    assert.deepEqual(orderRail(model().agents, "active").map((x) => x.address), ["t1", "studio/t12"]);
    assert.equal(model().tabs["tab-studio/t12"].kind, null);
    assert.equal(host.shared["kit.machinesDown"][0].machine, "studio");
    host.machines = up;
    if (!listed) { host.agents = [host.agents[0], agent("studio/t12", "blocked")]; host.terminals = [{ address: "studio/t12" }, { address: "studio/t40" }]; }
    await cx.advance(6000);
    assert.equal(host.shared["kit.machinesDown"], null);
    assert.equal(far().away, undefined);
    assert.equal(far().attention.kind, "blocked");
    assert.equal(far().attention.since, was, "it has been waiting all along");
    assert.equal(far().runs[0].state.state, "running");
  }
});

test("Herdr is asked for its reason every 10 s at most, and only while a machine is down", async () => {
  const { cx } = await start("working", {});
  host.machines = down;
  await cx.advance(60_000);
  assert.ok(host.hcs.length >= 5 && host.hcs.length <= 7, String(host.hcs.length));
  assert.ok(host.hcs.every((a) => a.join(" ") === "machine ls --json"));
  host.machines = up;
  await cx.advance(4000);
  const n = host.hcs.length;
  await cx.advance(60_000);
  assert.equal(host.hcs.length, n);
});

test("an agent Herdr no longer lists has no tile in the grid and no turn in its keys, but keeps its card and chip", () => {
  const live = { address: "t1", space: "s", attention: { kind: null } };
  const gone = { address: "studio/t2", space: "s", attention: { kind: null }, away: { machine: "studio", when: "3:40p", gone: true } };
  const g = gridSpec([gone, live], "s");
  assert.deepEqual([g.tiles.map((a) => a.address), g.chips.map((a) => a.address)], [["t1"], ["studio/t2"]]);
  assert.deepEqual(gridSpec([gone, live], "s", [], "t1").cards.map((a) => a.address), ["studio/t2"]);
  assert.deepEqual(gridAddresses([gone, live], "s"), ["t1"]);
});

// ---- what the rail draws ----
const last = (el, k) => el?.calls.filter(([n]) => n === k).at(-1)?.[1];
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const awayRow = (over = {}) => ({
  address: "studio/t2", name: "bravo", space: "s", space_name: "S", status: "away", away: { machine: "studio", since: T, when: "3:40p", why: "ssh timed out", wanted: true }, tool: null, ctx_left: 40,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: "I pushed it.", hint: null, pr: null, asks: [], snoozed: null, model: null,
  runs: [{ id: "a", label: "Deploy", command: "make", state: { state: "away", terminal: "studio/t9", log: "/x", since: T } }, { id: "b", label: "Check", command: "make check", state: null }], ...over,
});
function draw(a, props = {}, more = {}) {
  resetHost();
  host.now = T;
  host.props = props;
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#333333", selected: "#444444", border: "#444444", accent: "#8fbf6a" });
  host.shared = { "herdr-kit": { agents: [{ ...awayRow(), address: "t1", name: "alpha", status: "idle", away: undefined, runs: [], said: null, space: "s0" }, a], current_space: "s" }, "kit.gridAll": true, ...more };
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {}, is_focused: () => false, release() {} });
  const r = new Rail();
  r.init({}, cx);
  const all = walk(r.render(cx));
  const words = all.flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");
  return { r, cx, all, words, byId: (id) => all.find((e) => last(e, "id") === id) };
}

test("the rail says it in words over the space's agents, on a strip card and on a chip, with Herdr's reason on hover", () => {
  for (const props of [{}, { strip: true }, { compact: true }]) {
    const d = draw(awayRow(), props);
    const line = d.all.find((e) => last(e, "child") === "⊘ can't reach studio since 3:40p");
    assert.ok(line, `${JSON.stringify(props)}: ${d.words.join(" | ")}`);
    assert.match(last(line, "tooltip"), /ssh timed out/);
  }
  const d = draw(awayRow());
  assert.ok(d.words.includes("⊘"), "and a mark on its row");
  assert.ok(d.words.some((w) => /I pushed it/.test(w)), "its last words can be read");
  assert.ok(!d.all.some((e) => /^run-(go|log|all)-/.test(last(e, "id") ?? "")), "no Run or log to press");
  assert.ok(d.words.includes("? can't tell"));
  assert.ok(d.byId("run-cp-studio/t2-b") || d.byId("run-pv-studio/t2-b"), "its command can still be read or copied");
  assert.ok(!d.all.some((e) => e.calls.some(([k]) => k === "spin")), "nothing turns");
});

test("its state is spoken, the picker marks it, and share mode keeps the machine's name", () => {
  assert.match(stateWords(awayRow()), /can't reach studio since 3:40p/);
  const s = STATES[jumpRows([awayRow()])[0].state];
  assert.deepEqual([s.glyph, s.word], ["⊘", "offline"]);
  const masked = maskModel({ agents: [awayRow()], tabs: {}, rows: [] }, true).agents[0];
  assert.doesNotMatch(JSON.stringify(masked.away), /studio|ssh/);
});

test("a click on one with no terminal to open says why, and asks Herdr for nothing", () => {
  const d = draw(awayRow({ away: { machine: "studio", since: T, when: "3:40p", why: null, gone: true } }), { compact: true });
  last(d.byId("chip-studio/t2"), "on_click")({}, d.cx);
  assert.equal(host.runs.length, 0);
  assert.match(host.notes[0].title, /Can't reach studio/);
});
