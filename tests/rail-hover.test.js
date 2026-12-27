// The buttons a rail row shows under the pointer go when the pointer does, also when Herdr never reports the leaving (a
// dialog lay over the row in between), and stay while the pointer is on the row.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const THEME = JSON.stringify({ foreground: "#ffffff", background: "#000000", chrome: "#101010", raised: "#202020", border: "#303030", muted: "#a0a0a0", dim: "#808080", hover: "#404040", selected: "#505050", accent: "#58a6ff", working: "#00aaff" });
const DONE = { status: "done", attention: { kind: "done", since: 1, pulse: false } };
const agent = (address, over = {}) => ({
  address, name: `n-${address}`, space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];

function rail(agents, props = {}) {
  resetHost();
  host.themeJson = THEME;
  host.props = props;
  host.shared["herdr-kit"] = { current_space: "s1", rows: [], agents };
  const cx = fakeCx();
  const r = new Rail();
  const spawn = cx.spawn;
  cx.spawn = () => {}; // init waits for commands for good
  r.init({}, cx);
  cx.spawn = spawn;
  const u = { r, cx };
  u.draw = () => { u.root = r.render(cx); };
  const row = (address) => walk(u.root).find((e) => call(e, "id") === `rail-${address}`);
  /** Herdr tells row `address` something; the rail draws again if it asked to. */
  const tell = (address, what, e) => { const was = cx.notifies; call(row(address), what)?.(e, cx); const asked = cx.notifies > was; if (asked) u.draw(); return asked; };
  u.hover = (address, on) => tell(address, "on_hover", on);
  u.over = (address) => tell(address, "on_mouse_move", {});
  u.moveTo = (address, x, y) => tell(address, "on_window_mouse_move", { position: { x, y }, bounds: { x: 10, y: 100, width: 200, height: 40 } });
  u.out = (address) => walk(u.root).some((e) => String(call(e, "id")).startsWith(`rail-zz-${address}-`));
  u.listening = () => walk(u.root).filter((e) => call(e, "on_window_mouse_move")).length;
  u.draw();
  return u;
}

for (const [kind, over, props] of [["a quiet row", {}, {}], ["a card", DONE, {}], ["a strip card", DONE, { strip: true }]]) {
  test(`${kind}: a leaving Herdr never reports still puts the buttons away, at the pointer's next move`, () => {
    const u = rail([agent("t1", over), agent("t2", over)], props);
    assert.equal(u.out("t1"), false);
    u.hover("t1", true);
    assert.equal(u.out("t1"), true);
    // A dialog opens and closes here, and no on_hover(false) comes.
    assert.equal(u.moveTo("t1", 400, 120), true);
    assert.equal(u.out("t1"), false);
  });

  test(`${kind}: the buttons stay while the pointer moves on the row, its very edges too`, () => {
    const u = rail([agent("t1", over)], props);
    u.hover("t1", true);
    for (const [x, y] of [[10, 100], [210, 140], [10, 140], [100, 120]]) assert.equal(u.moveTo("t1", x, y), false, `${x},${y}`);
    call(walk(u.root).find((e) => call(e, "id") === "rail-t1"), "on_window_mouse_move")({ position: { x: 900, y: 900 } }, u.cx);
    u.draw();
    assert.equal(u.out("t1"), true, "a move that can't say where the row is changes nothing");
    for (const [x, y] of [[8, 120], [212, 120], [100, 98], [100, 142]]) {
      u.hover("t1", true);
      u.moveTo("t1", x, y);
      assert.equal(u.out("t1"), false, `${x},${y}`);
    }
  });

  test(`${kind}: back on the row the buttons come out again, though Herdr thinks the pointer never left`, () => {
    const u = rail([agent("t1", over), agent("t2", over)], props);
    u.hover("t1", true);
    u.moveTo("t1", 400, 120);
    u.over("t1");
    assert.equal(u.out("t1"), true);
    u.over("t2");
    assert.deepEqual([u.out("t1"), u.out("t2")], [false, true], "one row at a time");
    u.hover("t1", false);
    assert.equal(u.out("t2"), true, "a late report from another row doesn't count");
  });
}

test("with nothing hovered the rail follows no pointer and runs no timer for it", () => {
  const u = rail([agent("t1"), agent("t2", DONE)]);
  let timers = 0;
  for (const how of ["every", "after"]) { const real = u.cx.timer[how]; u.cx.timer[how] = (...a) => { timers++; return real(...a); }; }
  assert.equal(u.listening(), 0);
  u.hover("t1", true);
  assert.equal(u.listening(), 1, "only the row it is on");
  u.hover("t1", false);
  assert.equal(u.listening(), 0);
  assert.equal(timers, 0);
});
