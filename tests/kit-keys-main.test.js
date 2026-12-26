// kit-keys' main.js under a stubbed Herdr: it reads keys() live, filters as you type, and closes on esc or cmd-.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Port } from "./support/layout.js";
import { call, walk } from "./support/dialog-window.js";
import { kitKeys } from "../scripts/merge-config.js";

const { default: KitKeys } = await import("../herdr/mods/kit-keys/main.js");

const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", accent: "#4488ff" });
const LIST = [
  { section: "global", keys: "cmd-shift-k", action: "herdr-signals.jump" },
  { section: "global", keys: "cmd-.", action: "herdr-signals.keys" },
  { section: "global", keys: "cmd-t", action: "tab.new" },
];

function start({ checking = false, files = {} } = {}) {
  resetHost();
  Object.assign(host.files, files);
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
  assert.deepEqual(view.items().filter((i) => i.kind === "row").map((i) => i.label), ["Jump to an agent by name"]);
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

test("kit-keys: every arrow press moves the list a row or more, from wherever the wheel left it, and page, home and end go further", () => {
  const { view, cx } = start();
  host.keys = Array.from({ length: 40 }, (_, i) => ({ section: "global", keys: `cmd-${i}`, action: `${i % 2 ? "tab" : "pane"}.thing:${i}` }));
  const port = new Port(400);
  // The rows as laid out: the area's own height is the window on them.
  const area = () => ({ calls: walk(view.render(cx)).find((e) => call(e, "id") === "kit-keys-scroll").calls.filter(([c]) => c !== "h") });
  const height = () => { const p = new Port(0); p.draw(area(), []); p.top = 0; return [...p.at.values()].reduce((m, b) => Math.max(m, b.y + b.h), 0); };
  view.scroll.view = 400;
  view.scroll.size = height();
  const end = view.scroll.size - 400;
  assert.ok(end > 400, "the list is longer than two windows");
  const press = (ks) => {
    view.scroll.scrolled = [];
    view.scroll.at = port.top;
    const was = port.top;
    view.key({ keystroke: ks }, cx);
    port.draw(area(), view.scroll.scrolled);
    return port.top - was;
  };
  for (const from of [0, 5, 17, 31, 200, 333]) {
    port.top = from;
    for (let i = 0; i < 8; i++) { const by = press("down"); assert.ok(by >= 30 && by < 70, `down from ${port.top - by} moved ${by}`); }
  }
  while (port.top < end) { const left = end - port.top; assert.ok(press("down") >= Math.min(30, left)); }
  assert.equal(press("down"), 0);
  for (const from of [end, end - 7, end - 21, 300]) {
    port.top = from;
    for (let i = 0; i < 8; i++) { const by = -press("up"); assert.ok(by >= 30 && by < 70, `up from ${port.top + by} moved ${by}`); }
  }
  while (port.top > 0) { const left = port.top; assert.ok(-press("up") >= Math.min(30, left)); }
  const page = press("pagedown");
  assert.ok(page >= 300 && page <= 400, `a page moved ${page}`);
  press("end");
  assert.equal(port.top, end);
  press("home");
  assert.equal(port.top, 0);
});

test("kit-keys: two presses before the list has moved go two rows, and typing goes back to the top", () => {
  const { view, cx } = start();
  view.scroll.view = 100;
  view.scroll.size = 30 + 32 * 2 + 30 + 32 * 10 + 30 + 32;
  view.key({ keystroke: "down" }, cx);
  view.key({ keystroke: "down" }, cx);
  const [one, two] = view.scroll.scrolled;
  assert.ok(two > one);
  view.scroll.scrolled = [];
  type(view, cx, "a");
  assert.equal(view.scroll.scrolled.at(-1), 0);
  view.key({ keystroke: "backspace" }, cx);
  assert.equal(view.scroll.scrolled.length, 2, "an emptied filter goes to the top too");
  assert.equal(view.scroll.scrolled.at(-1), 0);
});

test("kit-keys reads what a named binding is for from keys.json, and the sheet stands without the file", async () => {
  const both = [{ section: "global", keys: "cmd-shift-l", action: "layout.switch" }, { section: "global", keys: "cmd-shift-s", action: "layout.switch" }];
  const labels = (view) => view.items().map((i) => i.label);
  const { view, cx } = start({ files: { "/app/keys.json": JSON.stringify(kitKeys()) } });
  host.keys = both;
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.ok(labels(view).includes("Switch to scruffy"));
  assert.ok(labels(view).includes("Switch to the next layout"));
  assert.ok(cx.notifies > 0);
  const bare = start();
  host.keys = both;
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.ok(!labels(bare.view).includes("Switch to scruffy"));
});
