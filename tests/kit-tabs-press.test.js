// A tab is selected on the release of its own press. A press that a menu or a view change kept from it selects nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { walk, call } from "./support/dialog-window.js";

test("a release over a tab whose press never came does nothing; its own press and release select it", async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
  resetHost();
  host.themeJson = JSON.stringify({ background: "#000000", foreground: "#ffffff", chrome: "#000000", raised: "#222222", muted: "#aaaaaa", border: "#444444", hover: "#333333" });
  const tab = (id, active) => ({ id, name: id, active, status: null, terminals: [] });
  host.spaces = [{ id: "s1", active: true, name: "S", tabs: [tab("a", true), tab("b", false)] }];
  const v = new KitTabs();
  const cx = fakeCx();
  v.init({}, cx);
  const b = () => walk(v.render(cx)).find((e) => call(e, "id") === "tab-b");
  const fire = (el, op, e = {}) => el.calls.find(([k, x]) => k === op && x === "left")[2](e, { stop_propagation() {}, notify() {} });
  fire(b(), "on_mouse_up");
  assert.deepEqual(host.runs.filter(([c]) => c.startsWith("tab.")), []);
  fire(b(), "on_mouse_down", { click_count: 1 });
  fire(b(), "on_mouse_up");
  assert.deepEqual(host.runs.filter(([c]) => c.startsWith("tab.")), [["tab.select", { id: "b" }]]);
});
