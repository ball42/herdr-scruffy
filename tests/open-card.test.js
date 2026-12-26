// The rail's open card: how often it reads the terminal, and where a double-click goes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { terminal } from "./support/terminal.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { spotClick } = await import("../herdr/mods/kit-rail/land.js");

const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});

/** A view shows terminal `t` (support/terminal.js) at `address`. */
function see(address, t) {
  host.terminals = [{ address, rows: t.height }];
  host.panes = [{ terminal: address, scroll: t.scroll }];
  host.terminalRows = (a, from, count) => (a === address ? t.rows(from, count) : null);
}

/**
 * A rail whose card for `a` is open. `state` is what `hc get` answers and `screen()` what `hc read` does.
 * `shown` is a terminal a view shows, `rows` its height by `hc get`.
 * A redraw syncs the card, as the rail's render does. Past 60 calls `hc get` agrees with the model, so a loop ends and can be counted.
 */
async function opened(a, { state = a.status, screen = () => "$ ", focused = null, shown = null, rows = undefined } = {}) {
  resetHost();
  if (shown) see(a.address, shown);
  host.focused = focused;
  host.shared["herdr-kit"] = { agents: [a] };
  host.exec = async (_cmd, args) => {
    const what = args[args.indexOf("hc") + 1];
    const said = host.execs.length > 60 ? host.shared["herdr-kit"].agents[0].status : state;
    return { code: 0, stderr: "", stdout: what === "get" ? JSON.stringify({ status: { app: "claude-code", state: said }, rows }) : screen() };
  };
  const cx = fakeCx();
  const r = new Rail();
  r.init({}, fakeCx()); // its own cx: init waits for key commands for good, which settle() would too
  let drawn = 0;
  cx.notify = () => { drawn++; r.answer.sync(host.shared["herdr-kit"].agents, cx); };
  r.answer.remember = () => {};
  r.answer.expand(a, cx);
  await cx.settle();
  await cx.advance(1);
  return { r, cx, reads: () => host.execs.length, drawn: () => drawn };
}

// Herdr calls a finished agent idle once someone has looked at it; hc goes on saying done.
test("a finished agent you have looked at is read once when its card opens, not over and over", async () => {
  const { r, cx, reads } = await opened(agent(), { state: "done" });
  assert.equal(reads(), 2, "one hc get and one hc read");
  await cx.advance(1900);
  assert.equal(reads(), 2, "and nothing more until the next 2 s screen read");
  assert.equal(r.answer.open.shown.state, "done");
});

test("each new status still gets its one read", async () => {
  const a = agent();
  const { r, cx, reads } = await opened(a, { state: "done" });
  const before = reads();
  host.shared["herdr-kit"] = { agents: [{ ...a, status: "working" }] };
  r.answer.sync(host.shared["herdr-kit"].agents, cx);
  await cx.advance(1);
  assert.equal(reads() - before, 2, "one hc get and one hc read");
});

test("typing in the open card's own terminal doesn't redraw the rail", async () => {
  let typed = "$ ";
  const { cx, drawn, reads } = await opened(agent(), { screen: () => typed, focused: { terminal: "t1" } });
  const [d, n] = [drawn(), reads()];
  for (let i = 0; i < 5; i++) { typed += "x"; await cx.advance(2000); }
  assert.equal(drawn(), d);
  assert.equal(reads(), n, "nor is the screen read");
});

test("the card's screen still follows a terminal you aren't in", async () => {
  let out = "line 1";
  const { r, cx } = await opened(agent(), { screen: () => out, focused: { terminal: "t9" } });
  out = "line 1\nline 2";
  await cx.advance(2000);
  assert.deepEqual(r.answer.open.tail, ["line 1", "line 2"]);
});

test("a blocked agent's prompt is read even in its own terminal", async () => {
  const { cx, reads } = await opened(agent({ status: "blocked", attention: { kind: "blocked" } }), { focused: { terminal: "t1" } });
  const n = reads();
  await cx.advance(2000);
  assert.equal(reads() - n, 1);
});

test("spotClick: spotlights from the focus view, the grid, another spotlight and another space", () => {
  const grid = (o) => ({ view: "grid", space: "s1", spotlight: null, tiles: ["t1", "t2"], ...o });
  assert.deepEqual(spotClick("t1", "s1", { view: "focus" }), { grid: "t1", spot: true });
  assert.deepEqual(spotClick("t1", "s1", {}), { grid: "t1", spot: true }, "no view yet counts as focus");
  assert.deepEqual(spotClick("t1", "s1", grid()), { spotlight: "t1" }, "even when it has a tile");
  assert.deepEqual(spotClick("t1", "s1", grid({ spotlight: "t2", tiles: ["t2"] })), { spotlight: "t1" });
  assert.deepEqual(spotClick("o1", "s2", grid()), { grid: "o1", spot: true });
});

test("a double-click on a rail card asks for the spotlight and puts the keyboard there", async () => {
  const a = agent({ status: "blocked", attention: { kind: "blocked" } });
  const press = (shared) => {
    resetHost();
    Object.assign(host.shared, { "herdr-kit": { agents: [a] }, ...shared });
    const cx = fakeCx();
    const r = new Rail();
    r.init({}, cx);
    r.answer.clicked(a, { click_count: 2 }, cx);
  };
  press({ "kit.view": "focus" });
  assert.equal(host.shared["kit.gridFocus"].address, "t1");
  assert.equal(host.shared["kit.gridFocus"].spot, true);
  assert.equal(host.shared["kit.viewWant"], "grid");
  press({ "kit.view": "grid", "kit.grid": { space: "s1", spotlight: null, tiles: ["t1", "t2"] } });
  assert.equal(host.shared["kit.spotlight"], "t1");
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { terminal: "t1" }]);
});

// Reading the screen inside Herdr starts no program; hc is asked only where Herdr has no view of the terminal.
const asked = () => host.execs.map(([, args]) => args[args.indexOf("hc") + 1]);
const LINES = Array.from({ length: 80 }, (_, i) => `line ${i + 1}`);

for (const address of ["t1", "mini/t7"]) {
  test(`a card for ${address} says the same words with a view and without, and a view starts no hc read`, async () => {
    const t = terminal([...LINES, "z".repeat(95), "日本語 done"], { height: 30 });
    const a = agent({ address });
    const plain = await opened(a, { screen: () => t.hcRead(40), focused: { terminal: "t9" } });
    await plain.cx.advance(6000);
    const words = plain.r.answer.open.tail;
    assert.deepEqual(asked(), ["get", "read", "read", "read", "read"]);
    const seen = await opened(a, { screen: () => assert.fail("no hc read"), focused: { terminal: "t9" }, shown: t });
    await seen.cx.advance(6000);
    assert.deepEqual(asked(), ["get"], "one program to open the card, none to follow its screen");
    assert.equal(words.length, 15);
    assert.deepEqual(seen.r.answer.open.tail, words);
    assert.equal(seen.r.answer.open.error, null);
  });
}

test("the screen's height is taken from hc get where Herdr's own lists don't say", async () => {
  const t = terminal([" Do you want to proceed?", " ❯ 1. Yes", "   2. No", ...LINES], { height: 20 });
  const a = agent({ status: "blocked", attention: { kind: "blocked" }, perm: { tool: "Bash", detail: "npm test" } });
  const { r, cx } = await opened(a, { shown: { ...t, height: undefined, scroll: null }, rows: 20, screen: () => assert.fail("no hc read") });
  await cx.advance(2000);
  assert.deepEqual(asked(), ["get"]);
  assert.equal(r.answer.open.tail.at(-1), "line 80");
  assert.equal(r.answer.open.perm, null, "a prompt far above the screen isn't found");
});

test("a view that goes while the card is open: its screen is followed by hc from then on", async () => {
  const { r, cx } = await opened(agent(), { screen: () => "from hc", focused: { terminal: "t9" }, shown: terminal(LINES) });
  assert.equal(r.answer.open.tail.at(-1), "line 80");
  host.terminalRows = null;
  await cx.advance(2000);
  assert.deepEqual(asked(), ["get", "read"]);
  assert.deepEqual(r.answer.open.tail, ["from hc"]);
});

test("a prompt's options come from the view's screen", async () => {
  const t = terminal([" Bash command", "   npm test", " Do you want to proceed?", " ❯ 1. Yes", "   2. No"]);
  const a = agent({ status: "blocked", attention: { kind: "blocked" }, perm: { tool: "Bash", detail: "npm test" } });
  const { r } = await opened(a, { shown: t });
  assert.deepEqual(r.answer.open.perm.options.map((o) => o.label), ["Yes", "No"]);
  assert.deepEqual(asked(), ["get"]);
});

test("closing a card leaves you in the terminal you have gone to since, not the one you opened it from", async () => {
  const { r, cx } = await opened(agent(), { focused: { terminal: "t8", pane: "p8" } });
  r.answer.back = { terminal: "t8", pane: "p8" };
  r.answer.collapse(cx, true);
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p8" }], "the keyboard goes back to it");
  r.answer.back = { terminal: "t8", pane: "p8" };
  r.answer.expand(agent(), cx);
  host.focused = { terminal: "t9", pane: "p9" }; // a click on another tab
  r.answer.collapse(cx, true);
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p9" }]);
  r.answer.back = { terminal: "t8", pane: "p8" };
  r.answer.expand(agent(), cx);
  host.focused = null; // Herdr can't say
  r.answer.collapse(cx, true);
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p8" }]);
});
