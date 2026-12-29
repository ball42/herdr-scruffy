// The keyboard in the kit's dialogs: Tab and Shift-Tab go round a dialog's own buttons and never out of it, a
// button that goes leaves the keyboard in the dialog, and esc closes it from every place Tab reaches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { windowed } from "./support/dialog-window.js";

const load = async (mod) => (await import(`../herdr/mods/${mod}/main.js`)).default;
const KitScenes = await load("kit-scenes");
const KitKeys = await load("kit-keys");
const KitJump = await load("kit-jump");
const KitUpdate = await load("kit-update");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", accent: "#4488ff" });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const tile = (key, status) => ({ key, label: key, thumbs: { dark: "d.png", light: "l.png" }, needs: { dark: "#ffe5de", light: "#aa3300" }, asks: "x", ...(status ? { status } : {}) });
const SHA = "a".repeat(40);
const READY = `root=/home/test/kit\nfrom=v0.1.59\nto=v0.1.60\ntarget=${SHA}\ntotal=1\ngroup=v0.1.60\nchange=One\n`;
const STATE = "/home/test/.config/herdr-kit/update-state";

function open(View, shared = {}, props = {}) {
  resetHost();
  host.themeJson = THEME;
  host.props = { overlay: "ov1", ...props };
  Object.assign(host.shared, shared);
  const cx = fakeCx();
  cx.settle = flush; // the command loop never ends
  return windowed(cx, () => { const v = new View(); v.init({}, cx); return v; }, flush);
}
const scenes = () => open(KitScenes, { "kit.scenes": [tile("a"), tile("b"), tile("c", "trial")], "kit.scene": "a" });
const sheet = () => open(KitKeys);
const jump = () => open(KitJump, { "herdr-kit": { agents: [{ address: "t1", name: "api", space: "s1", space_name: "S", status: "idle" }, { address: "t2", name: "docs", space: "s1", space_name: "S", status: "idle" }] } });
const update = async () => {
  const u = open(KitUpdate, {}, { root: "/home/test/kit", script: "/kit/update.sh" });
  host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args[3] === "show" ? READY : host.files[STATE] ?? "" });
  return u;
};

const ALL = { "kit-scenes": scenes, "kit-keys": sheet, "kit-jump": jump, "kit-update": update };

for (const [name, make] of Object.entries(ALL)) {
  test(`${name}: Tab and Shift-Tab go round its own buttons, and esc closes it from each of them`, async () => {
    const u = await make();
    const names = [...new Set(await u.go("tab", 40))];
    assert.ok(names.every((n) => n === "(dialog)" || !n.startsWith("(")), names.join(" | "));
    // The same places, the other way round.
    const back = [...new Set(await u.go("shift-tab", 40))];
    assert.deepEqual([...back].sort(), [...names].sort());
    for (const n of names) {
      const v = await make();
      for (let i = 0; i < 40 && v.at() !== n; i++) await v.key("tab");
      assert.equal(v.at(), n);
      await v.key("escape");
      assert.deepEqual(host.closed, ["ov1"], `esc from ${n}`);
    }
  });
}

test("the scene picker's round: its search box, buttons and setting choices in order, then the scenes again", async () => {
  const u = await scenes();
  const seen = await u.go("tab", 30);
  const lap = seen.slice(0, seen.indexOf("(dialog)") + 1);
  assert.equal(lap[0], "Find a scene by name");
  assert.match(lap[1], /^Favorite: /);
  assert.match(lap.at(-2), /^Rotate: /);
  assert.deepEqual(seen.slice(lap.length), seen.slice(0, seen.length - lap.length), "round again, the same");
  // Back on the scenes, the arrows and Enter pick as before.
  while (u.at() !== "(dialog)") await u.key("tab");
  await u.key("down");
  await u.key("enter");
  assert.equal(host.shared["kit.sceneWant"]?.split(":")[0], "b");
});

test("on the key sheet Tab goes to its esc button and back to the filter, where typing filters", async () => {
  const u = await sheet();
  assert.deepEqual(await u.go("tab", 3), ["Close the key sheet", "(dialog)", "Close the key sheet"]);
  await u.key("shift-tab");
  u.v.key({ keystroke: "x", key_char: "x" }, u.v.cx ?? { notify() {}, stop_propagation() {} });
  assert.equal(u.v.state.query, "x");
});

test("the jump picker has no buttons: Tab stays, moves nothing and types nothing", async () => {
  const u = await jump();
  assert.deepEqual(await u.go("tab", 3), ["(dialog)", "(dialog)", "(dialog)"]);
  assert.deepEqual(await u.go("shift-tab", 2), ["(dialog)", "(dialog)"]);
  assert.equal(u.v.state.query, "");
  assert.equal(u.v.state.index, 0);
});

test("the update dialog: the button that started the update goes, and the keyboard stays in the dialog", async () => {
  const u = await update();
  const names = [...new Set(await u.go("tab", 6))];
  assert.ok(names.includes("Update"), names.join(" | "));
  while (u.at() !== "Update") await u.key("tab");
  await u.key("enter");
  assert.equal(u.byId("update-update"), undefined, "it is updating");
  assert.equal(u.at(), "(dialog)");
  await u.key("escape");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("a button id drawn twice is followed once, and more buttons than handles all stay drawn", async () => {
  const { DialogKeys } = await import("../herdr/mods/kit-scenes/dialog-keys.js");
  const { div } = await import("gpui-kit");
  let on = null;
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() { on = this; }, is_focused() { return on === this; } }) };
  const keys = new DialogKeys(cx, "Made", { buttons: 2 });
  const tracked = (el) => el.calls.find(([k]) => k === "track_focus")?.[1];
  const draw = (...ids) => { const els = ids.map((id) => keys.button(div(), id)); keys.shut(div(), cx); return els.map(tracked); };
  const [a, again, b, c] = draw("a", "a", "b", "c");
  assert.ok(a && b && a !== b);
  assert.deepEqual([again, c], [undefined, undefined]);
  b.focus();
  assert.deepEqual(draw("b", "c"), [b, a], "b keeps its own, c takes the one a left");
  assert.equal(on, b);
  assert.deepEqual(draw("d"), [a], "the handle with the keyboard is lent to nobody");
});

test("dialog-keys.js is one file: every dialog that steps with it has the same copy", () => {
  const mods = new URL("../herdr/mods/", import.meta.url);
  const src = readFileSync(new URL("kit-scenes/dialog-keys.js", mods), "utf8");
  for (const mod of readdirSync(mods)) {
    const url = new URL(`${mod}/dialog-keys.js`, mods);
    if (existsSync(url)) assert.equal(readFileSync(url, "utf8"), src, `copy kit-scenes/dialog-keys.js over ${mod}/dialog-keys.js`);
  }
});

test("every dialog the kit opens binds Tab itself", () => {
  const mods = new URL("../herdr/mods/", import.meta.url);
  const opened = new Set();
  for (const mod of readdirSync(mods)) for (const f of readdirSync(new URL(`${mod}/`, mods)).filter((x) => x.endsWith(".js"))) {
    for (const [, m] of readFileSync(new URL(`${mod}/${f}`, mods), "utf8").matchAll(/mod: "(kit-[a-z-]+)", kind: "(?:dialog|popup)"/g)) opened.add(m);
  }
  assert.deepEqual([...opened].sort(), ["kit-jump", "kit-keys", "kit-pane", "kit-preview", "kit-scenes", "kit-tabs", "kit-update"]);
  for (const m of opened) assert.ok(["main.js", "menu-view.js"].some((f) => existsSync(new URL(`${m}/${f}`, mods)) && /bind_keys|new DialogKeys\(/.test(readFileSync(new URL(`${m}/${f}`, mods), "utf8"))), m);
});
