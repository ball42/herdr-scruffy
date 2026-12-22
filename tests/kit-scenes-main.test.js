// kit-scenes' main.js under a stubbed Herdr: the second page, its button and keys, the declined tag.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitScenes } = await import("../herdr/mods/kit-scenes/main.js");

const tile = (key, status) => ({ key, label: key, thumbs: { dark: "d.png", light: "l.png" }, needs: { dark: "#ffe5de", light: "#aa3300" }, asks: "x", ...(status ? { status } : {}) });
const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777" });

function start({ scenes = [tile("a"), tile("b", "declined")], scene = "a" } = {}) {
  resetHost();
  host.themeJson = THEME;
  host.props = { overlay: "ov1" };
  host.shared["kit.scenes"] = scenes;
  host.shared["kit.scene"] = scene;
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {} });
  const view = new KitScenes();
  view.init({}, cx);
  return { view, cx };
}

// Every element reachable from the render, flattened.
function walk(el, out = []) {
  if (!el || typeof el !== "object" || !Array.isArray(el.calls) || out.includes(el)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const a of args.flat()) walk(a, out);
  return out;
}
const byId = (root, id) => walk(root).find((e) => e.calls.some(([k, v]) => k === "id" && v === id));
const texts = (root) => walk(root).flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");

const call = (el, name) => el.calls.find(([k]) => k === name);
const TWO = [tile("a"), tile("c"), tile("t1", "trial"), tile("d1", "declined")];

test("kit-scenes: with no extra scenes there is one page: no page button, and the hint omits it", () => {
  const { view, cx } = start({ scenes: [tile("a"), tile("c")] });
  const root = view.render(cx);
  assert.equal(byId(root, "scene-page"), undefined);
  assert.ok(texts(root).includes("arrows move · enter picks · a appearance · r rotate · n/d preview · esc closes"));
  // p changes nothing, and the key handler leaves it alone.
  let stopped = 0;
  view.key({ keystroke: "p" }, { ...cx, stop_propagation() { stopped++; } });
  assert.equal(view.state.page, 0);
  assert.equal(stopped, 0);
});

test("kit-scenes: page 1 shows the core scenes; the page button is named, a Tab stop with a focus ring", () => {
  const { view, cx } = start({ scenes: TWO });
  const root = view.render(cx);
  assert.deepEqual(view.tiles.map((t) => t.key), ["a", "c"]);
  assert.ok(byId(root, "scene-a") && byId(root, "scene-c"));
  assert.equal(byId(root, "scene-t1"), undefined);
  const btn = byId(root, "scene-page");
  assert.ok(btn, "a button with an id");
  assert.ok(call(btn, "role") && call(btn, "role")[1] === "button");
  assert.equal(call(btn, "accessibility_label")[1], "Scenes page 1 of 2: show more scenes");
  assert.equal(call(btn, "tab_index")[1], 0);
  assert.ok(call(btn, "focus"), "a focus ring");
  assert.ok(texts(root).includes("page 1 of 2"));
  assert.ok(texts(root).some((t) => t.includes("more scenes")));
  assert.ok(texts(root).some((t) => t.includes("p page")));
});

test("kit-scenes: the page button shows page 2, trial before declined, and back again", () => {
  const { view, cx } = start({ scenes: TWO });
  call(byId(view.render(cx), "scene-page"), "on_click")[1]({}, cx);
  assert.equal(view.state.page, 1);
  assert.deepEqual(view.tiles.map((t) => t.key), ["t1", "d1"]);
  const root = view.render(cx);
  assert.ok(byId(root, "scene-t1") && byId(root, "scene-d1-declined"));
  assert.equal(byId(root, "scene-a"), undefined);
  assert.ok(texts(root).includes("page 2 of 2"));
  assert.equal(call(byId(root, "scene-page"), "accessibility_label")[1], "Scenes page 2 of 2: show core scenes");
  call(byId(root, "scene-page"), "on_click")[1]({}, cx);
  assert.equal(view.state.page, 0);
});

test("kit-scenes: Enter with the page button focused is left to the button: no scene is picked, and its press flips the page", () => {
  const { view, cx } = start({ scenes: TWO });
  view.handle.is_focused = () => false; // Tab moved the keyboard onto the button
  let stopped = 0;
  view.key({ keystroke: "enter" }, { ...cx, stop_propagation() { stopped++; } });
  assert.equal(stopped, 0, "the key goes on to the button");
  assert.equal(host.shared["kit.sceneWant"] ?? null, null, "no scene is picked");
  assert.deepEqual(host.closed, [], "the picker stays open");
  call(byId(view.render(cx), "scene-page"), "on_click")[1]({}, cx);
  assert.equal(view.state.page, 1);
});

test("kit-scenes: p, pagedown and pageup flip the page; enter on page 2 picks that page's scene", () => {
  const { view, cx } = start({ scenes: TWO });
  let stopped = 0;
  const kcx = { ...cx, stop_propagation() { stopped++; } };
  view.key({ keystroke: "p" }, kcx);
  assert.equal(view.state.page, 1);
  assert.equal(stopped, 1);
  view.key({ keystroke: "pageup" }, kcx);
  assert.equal(view.state.page, 0);
  view.key({ keystroke: "pagedown" }, kcx);
  view.key({ keystroke: "down" }, kcx);
  assert.equal(view.state.index, 0, "page 2 has one row");
  view.key({ keystroke: "right" }, kcx);
  view.key({ keystroke: "enter" }, kcx);
  assert.equal(host.shared["kit.sceneWant"], "d1:auto");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("kit-scenes: it opens on the page of the shown scene", () => {
  const { view } = start({ scenes: TWO, scene: "d1" });
  assert.equal(view.state.page, 1);
  assert.equal(view.state.index, 1);
});

test("kit-scenes: a declined tile says declined in words, last in order; a shown declined tile keeps both words", () => {
  const { view, cx } = start({ scenes: [tile("d1", "declined"), tile("t1", "trial"), tile("s", "declined")], scene: "s" });
  assert.deepEqual(view.tiles.map((t) => t.key), ["t1", "d1", "s"]);
  const root = view.render(cx);
  assert.ok(byId(root, "scene-d1-declined"));
  assert.ok(byId(root, "scene-s-declined"));
  assert.equal(byId(root, "scene-t1-declined"), undefined);
  // Both words are drawn on a tile that is shown and declined: "declined" on the picture, "shown" in the label row.
  assert.ok(texts(root).includes("declined"));
  assert.ok(texts(root).includes("shown"), "shown keeps its word on a declined tile");
  const decl = byId(root, "scene-s-declined");
  assert.ok(decl.calls.some(([k]) => k === "absolute"), "the tag sits on the picture, not in the label row");
  const row = walk(root).find((e) => e.calls.some(([k, v]) => k === "id" && v === "scene-s"));
  assert.ok(!walk(row).some((e) => e.calls.some(([k, v]) => k === "child" && v === "declined") && !e.calls.some(([k]) => k === "absolute")), "no declined word in the label row");
});

test("kit-scenes: close releases the scroll handle", async () => {
  const { view } = start();
  const handle = view.scroll;
  await view.close();
  assert.equal(handle.released, true);
  assert.equal(view.scroll, null);
});

test("kit-scenes: kit.scenesOpen is up while the picker is, and a newer picker's flag is left alone", async () => {
  const { view, cx } = start();
  assert.equal(host.shared["kit.scenesOpen"], "ov1");
  view.press("escape", cx);
  assert.equal(host.shared["kit.scenesOpen"], null);
  const b = start();
  await b.view.close();
  assert.equal(host.shared["kit.scenesOpen"], null, "closed by Herdr");
  const c = start();
  host.shared["kit.scenesOpen"] = "ov2";
  await c.view.close();
  assert.equal(host.shared["kit.scenesOpen"], "ov2");
});

const withRows = (over = {}) => {
  const s = start();
  Object.assign(host.shared, { "kit.appearance": "dark", "kit.rotate": { choice: "off", minutes: 0 } }, over);
  return s;
};
const choice = (root, id) => byId(root, id);
const word = (el) => call(el, "child")[1];
const name = (el) => call(el, "accessibility_label")[1];

test("kit-scenes: the Appearance row shows Herdr's setting; each choice is a named Tab stop, the selected one marked by shape and word", () => {
  const { view, cx } = withRows();
  const root = view.render(cx);
  const [sys, light, dark] = ["system", "light", "dark"].map((k) => choice(root, `appearance-${k}`));
  assert.deepEqual([sys, light, dark].map(word), ["Follow Mac", "Light", "● Dark"]);
  assert.deepEqual([sys, light, dark].map(name), ["Appearance: Follow Mac", "Appearance: Light", "Appearance: Dark, selected"]);
  for (const el of [sys, light, dark]) {
    assert.equal(call(el, "role")[1], "button");
    assert.equal(call(el, "tab_index")[1], 0);
    assert.ok(call(el, "focus"), "a focus ring");
  }
  assert.notEqual(call(dark, "border_color")[1], call(light, "border_color")[1], "an outline too");
  assert.ok(texts(root).includes("all of Herdr"));
  assert.equal(byId(root, "mode-night"), undefined, "the old toggle is gone");
});

test("kit-scenes: choosing an appearance asks for it, shows it at once and leaves the picker open", async (t) => {
  const { view, cx } = withRows();
  // The picker's command loop never ends, so settle() can't wait for it; the choice runs out on the host's clock.
  cx.settle = async () => {};
  const real = Date.now;
  Date.now = () => host.now;
  t.after(() => { Date.now = real; });
  call(choice(view.render(cx), "appearance-system"), "on_click")[1]({}, cx);
  assert.equal(host.shared["kit.appearanceWant"], "system");
  assert.deepEqual(host.closed, []);
  assert.equal(word(choice(view.render(cx), "appearance-system")), "● Follow Mac", "before herdr-signals has written it");
  const before = cx.notifies;
  await cx.advance(3_500);
  assert.ok(cx.notifies > before, "it redraws on its own");
  assert.equal(word(choice(view.render(cx), "appearance-dark")), "● Dark", "it never landed, so the setting as it is");
});

test("kit-scenes: a and r step through their rows, from a choice still on its way too", () => {
  const { view, cx } = withRows({ "kit.rotate": { choice: "daily", minutes: 45 } });
  const kcx = { ...cx, stop_propagation() {} };
  view.key({ keystroke: "a" }, kcx);
  assert.equal(host.shared["kit.appearanceWant"], "system");
  view.key({ keystroke: "a" }, kcx);
  assert.equal(host.shared["kit.appearanceWant"], "light");
  view.key({ keystroke: "r" }, kcx);
  assert.equal(host.shared["kit.rotateWant"], "custom");
  view.key({ keystroke: "r" }, kcx);
  assert.equal(host.shared["kit.rotateWant"], "off");
  assert.deepEqual(host.closed, []);
});

test("kit-scenes: the Rotate row offers the config's interval only when there is one", () => {
  const { view, cx } = withRows();
  assert.equal(byId(view.render(cx), "rotate-custom"), undefined);
  host.shared["kit.rotate"] = { choice: "custom", minutes: 45 };
  const el = byId(view.render(cx), "rotate-custom");
  assert.equal(word(el), "● Every 45 min");
  assert.equal(name(el), "Rotate: Every 45 min, selected");
});

test("kit-scenes: a kept look is said beside the Appearance row", () => {
  const { view, cx } = withRows({ "kit.scenePin": "day" });
  assert.ok(texts(view.render(cx)).includes("this scene is kept in its day look"));
  host.shared["kit.scenePin"] = null;
  assert.ok(!texts(view.render(cx)).some((t) => t.includes("is kept in")));
});

test("kit-scenes: the pictures follow the look on screen until n or d is pressed", () => {
  const { view, cx } = withRows();
  const pics = () => walk(view.render(cx)).flatMap((e) => e.calls.filter(([k]) => k === "image_path").map(([, p]) => p));
  assert.ok(pics().every((p) => p === "d.png"));
  host.themeJson = THEME.replace("#101010", "#fafafa");
  assert.ok(pics().every((p) => p === "l.png"), "the window turned light");
  view.key({ keystroke: "n" }, { ...cx, stop_propagation() {} });
  assert.ok(pics().every((p) => p === "d.png"));
});

test("kit-scenes: Enter on a focused choice is the button's, not a scene pick; an arrow goes back to the scenes", () => {
  const { view, cx } = withRows();
  let root = false;
  view.handle.is_focused = () => root;
  view.handle.focus = () => { root = true; };
  const kcx = { ...cx, stop_propagation() {} };
  view.key({ keystroke: "enter" }, kcx);
  assert.equal(host.shared["kit.sceneWant"] ?? null, null);
  assert.deepEqual(host.closed, []);
  view.key({ keystroke: "right" }, kcx);
  view.key({ keystroke: "enter" }, kcx);
  assert.equal(host.shared["kit.sceneWant"], "a:auto");
});
