// Two quick clicks: the first changes the view, and the second must do nothing on the screen that just came up.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, walk } from "./support/dialog-window.js";

const { ClickGuard, HOLD_MS, LATE_MS } = await import("../herdr/mods/herdr-signals/click-guard.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");

function clock(at = 1000) { const c = { at }; return [c, new ClickGuard(() => c.at)]; }

test("clicks do nothing for 0.3 seconds from when the new view shows, then work", () => {
  assert.equal(HOLD_MS, 300);
  const [c, g] = clock();
  g.drawn("grid"); g.shown("grid"); c.at += 5000;
  assert.equal(g.holds("grid"), false);
  g.drawn("focus");
  assert.equal(g.holds("focus"), true, "drawn, not told of yet");
  assert.equal(g.holds("grid"), false, "a click on the old screen still goes to it");
  c.at += 200; g.shown("focus");
  for (const [ms, held] of [[0, true], [299, true], [300, false], [5000, false]]) {
    const at = c.at; c.at += ms;
    assert.equal(g.holds("focus"), held, `${ms} ms`);
    c.at = at;
  }
  c.at += 250; g.drawn("focus"); g.shown("focus"); c.at += 50;
  assert.equal(g.holds("focus"), false, "a redraw or a resize of the same view starts nothing again");
});

test("a view that never says it has shown can't freeze the window, and another layout holds nothing", () => {
  const [c, g] = clock();
  g.drawn("focus");
  c.at += LATE_MS;
  assert.equal(g.holds("focus"), false);
  for (const v of [null, undefined, "lab"]) { g.drawn(v); assert.equal(g.holds(v), false); }
});

test("the strip stops a press anywhere in the window while the new view is fresh, and only then", () => {
  resetHost();
  const real = Date.now;
  Date.now = () => host.now;
  try {
    host.props = {};
    host.themeJson = JSON.stringify({ background: "#000000", foreground: "#ffffff", chrome: "#000000", muted: "#aaaaaa", border: "#444444" });
    const v = new Signals();
    const cx = fakeCx();
    v.init({}, cx);
    v.stripPx = 1400;
    const draw = (view) => { host.shared["kit.view"] = view; return walk(v.render(cx)).find((e) => call(e, "id") === `clicks-${view}`); };
    const press = (el) => { let stopped = false; call(el, "on_mouse_down_out")({}, { stop_propagation() { stopped = true; } }); return stopped; };
    const shows = (el) => call(el, "on_size_change")({ width: 1, height: 1 }, { notify() {} });
    const grid = draw("grid"); shows(grid); host.now += 1000;
    assert.equal(press(grid), false);
    const focus = draw("focus");
    assert.equal(press(grid), false, "the old screen's press still queues");
    shows(focus); host.now += 299;
    assert.equal(press(focus), true);
    host.now += 1;
    assert.equal(press(focus), false);
    assert.ok(!focus.calls.some(([k]) => /key/.test(k)), "keys are never held");
    v.retired = true;
    assert.equal(draw("focus"), undefined, "a retired copy guards nothing");
  } finally { Date.now = real; }
});
