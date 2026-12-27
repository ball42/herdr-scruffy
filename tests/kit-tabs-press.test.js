// A tab is selected by a click, once, whoever makes it. A press that a menu or a view change kept from it selects nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { walk, call } from "./support/dialog-window.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
const EVENT = { stop_propagation() {}, notify() {} };

function bar() {
  resetHost();
  host.themeJson = JSON.stringify({ background: "#000000", foreground: "#ffffff", chrome: "#000000", raised: "#222222", muted: "#aaaaaa", border: "#444444", hover: "#333333" });
  const tab = (id, active) => ({ id, name: id, active, status: null, terminals: [] });
  host.spaces = [{ id: "s1", active: true, name: "S", tabs: [tab("a", true), tab("b", false), tab("c", false)] }];
  const v = new KitTabs();
  const cx = fakeCx();
  v.init({}, cx);
  const at = (id) => walk(v.render(cx)).find((e) => call(e, "id") === id);
  const fire = (id, op, e = {}) => at(id).calls.find(([k, x]) => k === op && x === "left")?.[2](e, EVENT);
  const click = (id) => call(at(id), "on_click")({ click_count: 1 }, EVENT);
  return {
    at, fire, click,
    /** The pointer's press on `from` let go over `to`: Herdr clicks an element only when both were on it. */
    press(from, to = from, count = 1) { fire(from, "on_mouse_down", { click_count: count }); fire(to, "on_mouse_up"); if (from === to) click(from); },
    runs: () => host.runs.splice(0).filter(([c]) => c.startsWith("tab.")),
  };
}

test("a release over a tab whose press never came does nothing; its own press and release select it once", () => {
  const u = bar();
  u.fire("tab-b", "on_mouse_up");
  assert.deepEqual(u.runs(), []);
  u.press("tab-b");
  assert.deepEqual(u.runs(), [["tab.select", { id: "b" }]]);
});

test("a click that isn't the pointer's selects a tab, and closes it from its ✕", () => {
  const u = bar();
  u.click("tab-b");
  assert.deepEqual(u.runs(), [["tab.select", { id: "b" }]]);
  u.click("close-a");
  assert.deepEqual(u.runs(), [["tab.close", { id: "a" }]]);
});

test("a tab dragged onto another moves there, either way, and nothing is selected", () => {
  const u = bar();
  u.press("tab-a", "tab-c");
  assert.deepEqual(u.runs(), [["tab.move", { id: "a", index: 3 }]]);
  u.press("tab-c", "tab-a");
  assert.deepEqual(u.runs(), [["tab.move", { id: "c", index: 1 }]]);
});

test("a tab dragged after the list changed is still the one that was pressed", () => {
  const u = bar();
  u.fire("tab-b", "on_mouse_down", { click_count: 1 });
  host.spaces[0].tabs.shift();
  u.fire("tab-b", "on_mouse_up");
  assert.deepEqual(u.runs(), [], "it only moved up a place itself");
  u.fire("tab-b", "on_mouse_down", { click_count: 1 });
  host.spaces[0].tabs.shift();
  u.fire("tab-c", "on_mouse_up");
  assert.deepEqual(u.runs(), [], "the pressed tab is gone");
});

test("a double click opens Herdr's rename box, and a middle press has no act of the kit's", () => {
  const u = bar();
  u.press("tab-b");
  u.press("tab-b", "tab-b", 2);
  assert.deepEqual(u.runs(), [["tab.select", { id: "b" }], ["tab.rename", { id: "b" }], ["tab.select", { id: "b" }]]);
  assert.ok(!u.at("tab-b").calls.some(([, x]) => x === "middle"));
});
