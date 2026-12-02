// kit-keys' main.js under a stubbed Herdr: it reads keys() live, filters as you type, and closes on esc or cmd-.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitKeys } = await import("../herdr/mods/kit-keys/main.js");

const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", accent: "#4488ff" });
const LIST = [
  { section: "global", keys: "cmd-shift-k", action: "herdr-signals.jump" },
  { section: "global", keys: "cmd-.", action: "herdr-signals.keys" },
  { section: "global", keys: "cmd-t", action: "tab.new" },
];

function start({ checking = false } = {}) {
  resetHost();
  host.themeJson = THEME;
  host.props = { overlay: "ov1" };
  host.keys = LIST;
  host.checking = checking;
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {} });
  cx.stop_propagation = () => {};
  const view = new KitKeys();
  view.init({}, cx);
  return { view, cx };
}
const type = (view, cx, text) => { for (const ch of text) view.key({ keystroke: ch, key_char: ch }, cx); };

test("kit-keys lists the kit's keys, the rail's and Herdr's, live from keys()", () => {
  const { view } = start();
  const titles = view.items().filter((i) => i.kind === "head").map((i) => i.title);
  assert.deepEqual(titles, ["Scruffy", "On the rail", "Tabs"]);
  host.keys = [...LIST, { section: "global", keys: "cmd-shift-d", action: "herdr-signals.press-day" }];
  assert.ok(view.items().some((i) => i.label === "Press the day button"));
});

test("kit-keys: typing filters, escape closes and clears its open flag", () => {
  const { view, cx } = start();
  assert.equal(host.shared["kit.keysOpen"], "ov1");
  type(view, cx, "jump");
  assert.deepEqual(view.items().filter((i) => i.kind === "row").map((i) => i.label), ["Jump to a Claude by name"]);
  view.key({ keystroke: "escape" }, cx);
  assert.deepEqual(host.closed, ["ov1"]);
  assert.equal(host.shared["kit.keysOpen"], null);
});

test("kit-keys: cmd-. closes it too", () => {
  const { view, cx } = start();
  view.key({ keystroke: "cmd-.", key_char: "." }, cx);
  assert.deepEqual(host.closed, ["ov1"]);
});

test("kit-keys renders without throwing, with and without matches", () => {
  const { view, cx } = start();
  assert.ok(view.render(cx));
  type(view, cx, "zzz");
  assert.ok(view.render(cx));
});

test("kit-keys while herdr-app is checking: init sets nothing and render draws an empty sheet", () => {
  const { view, cx } = start({ checking: true });
  assert.deepEqual(host.sets, []);
  assert.ok(view.render(cx));
});

test("kit-keys: a closing sheet leaves a newer sheet's open flag alone", async () => {
  const { view } = start();
  assert.equal(host.shared["kit.keysOpen"], "ov1");
  host.shared["kit.keysOpen"] = "ov2"; // a newer sheet opened before this one's close ran
  await view.close();
  assert.equal(host.shared["kit.keysOpen"], "ov2");
});
