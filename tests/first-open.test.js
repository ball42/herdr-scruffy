// What the rail says after a first install: the empty rail, and the missing-hooks card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { contrast } from "../herdr/mods/herdr-signals/colour.js";
import { words } from "./support/ink.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));

const agent = (address) => ({
  address, name: `n-${address}`, space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null,
});
const calls = (el, k) => el.calls.filter((c) => c[0] === k).map((c) => c[1]);
const last = (el, k) => calls(el, k).at(-1);
function walk(el, out = []) {
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [k, a] of el.calls) if (k === "child" || k === "children") for (const x of Array.isArray(a) ? a : [a]) walk(x, out);
  return out;
}

function rail(model, shared = {}, theme = "tatooine-night") {
  resetHost();
  host.props = {};
  host.themeJson = JSON.stringify(PANELS[theme]);
  Object.assign(host.shared, { "kit.scene": theme.replace(/-(night|day)$/, ""), "herdr-kit": model, "kit.sheetKey": "⌘.", ...shared });
  const win = { on: null };
  const cx = fakeCx();
  Object.assign(cx, { focus_handle: () => ({ focus() { win.on = this; }, is_focused() { return win.on === this; }, release() {} }), stop_propagation() {}, copied: [], write_to_clipboard(x) { cx.copied.push(x); } });
  const r = new Rail();
  const spawn = cx.spawn;
  cx.spawn = () => {};
  r.init({}, cx);
  cx.spawn = spawn;
  const u = { r, cx, win };
  u.draw = () => { u.root = r.render(cx); return u; };
  u.byId = (id) => walk(u.root).find((e) => last(e, "id") === id);
  u.text = (el = u.root) => walk(el).flatMap((x) => calls(x, "child").filter((c) => typeof c === "string"));
  u.press = (id) => { last(u.byId(id), "on_click")({}, cx); u.draw(); };
  return u.draw();
}
const EMPTY = { agents: [], current_space: "s1" };
const ONE = { agents: [agent("t1")], current_space: "s1" };
const HOOKS = { "kit.hooks": { folder: "~/code/kit" } };

test("the empty rail says an agent started in a terminal shows up there, and points at the key sheet", () => {
  const u = rail(EMPTY);
  const said = u.text(u.byId("rail-first")).join(" ");
  for (const w of [/No agents yet/, /Start one in any terminal/, /shows up on this rail by itself/, /⌘\. Every key/, /Pick a scene/]) assert.match(said, w);
  u.press("first-keys");
  assert.deepEqual(host.runs.at(-1).filter(Boolean), ["herdr-signals.keys"]);
  u.press("first-scene");
  assert.deepEqual(host.runs.at(-1).filter(Boolean), ["herdr-signals.scenes"]);
});

test("the empty rail: no key bound still offers the sheet, and before the first look it claims nothing", () => {
  assert.ok(rail(EMPTY, { "kit.sheetKey": null }).text().includes("⌨ Every key"));
  const early = rail(undefined);
  assert.equal(early.byId("rail-first"), undefined);
  assert.ok(early.text().includes("Looking for agents…"));
  assert.equal(rail(ONE).byId("rail-first"), undefined);
});

test("the empty rail by keyboard: the rail's key lands on its first button", () => {
  const u = rail(EMPTY);
  u.r.command("reach", u.cx);
  u.draw();
  assert.equal(last(u.byId("first-keys"), "track_focus"), u.win.on);
  assert.equal(last(u.byId("first-keys"), "accessibility_label"), "Show every key");
});

test("the missing-hooks card shows the command, copies it, and goes on Not now", async () => {
  const u = rail(ONE, HOOKS);
  const said = u.text(u.byId("rail-hooks"));
  assert.ok(said.includes("⚠ Claude Code hooks are off"));
  assert.ok(said.includes("In ~/code/kit, run:"));
  assert.ok(said.includes("./install.sh --hooks"), "read without hovering");
  u.press("hooks-copy");
  assert.deepEqual(u.cx.copied, ["./install.sh --hooks"]);
  assert.ok(u.text(u.byId("rail-hooks")).includes("✓ Copied"));
  u.press("hooks-away");
  assert.equal(host.shared["kit.hooksAway"], true);
  assert.equal(u.byId("rail-hooks"), undefined);
  assert.ok(u.byId("tray-t1"), "the agents stay");
});

test("commands are drawn in the terminal's font: settings() gives a mod settings.json's `font` as font_family", () => {
  const u = rail({ ...ONE, agents: [{ ...agent("t1"), runs: [{ id: "r", label: "Build", command: "make", state: null }] }] }, HOOKS);
  const fontOf = (text) => last(walk(u.root).find((e) => calls(e, "child").includes(text)), "font_family");
  assert.equal(fontOf("./install.sh --hooks"), "JetBrains Mono", "no name given: Herdr's own default");
  host.settings = { font_family: "Example Mono", ui_font_family: "Example Sans" };
  u.r.width = 600;
  u.draw();
  assert.equal(fontOf("./install.sh --hooks"), "Example Mono");
  assert.equal(fontOf("make"), "Example Mono");
});

test("the missing-hooks card: only on the full rail while an agent runs and the hooks are off, its buttons Tab stops", () => {
  assert.equal(rail(ONE).byId("rail-hooks"), undefined);
  assert.equal(rail(ONE, { ...HOOKS, "kit.hooksAway": true }).byId("rail-hooks"), undefined);
  assert.equal(rail(EMPTY, HOOKS).byId("rail-hooks"), undefined);
  const u = rail(ONE, HOOKS);
  for (const id of ["hooks-copy", "hooks-away"]) {
    assert.equal(last(u.byId(id), "tab_index"), 0);
    assert.ok(last(u.byId(id), "track_focus"));
    assert.ok(last(u.byId(id), "accessibility_label"));
  }
  const shared = rail(ONE, { ...HOOKS, "kit.share": true });
  assert.ok(shared.text(shared.byId("rail-hooks")).includes("In the herdr-scruffy folder, run:"), "share mode hides the folder");
});

test("both cards read 4.5:1 in every scene, night and day, over a solid rail and over a picture", () => {
  for (const [name, t] of Object.entries(PANELS)) for (const [chrome, bg] of [[t.chrome, t.chrome], ["#00000000", "#000000"], ["#00000000", "#ffffff"]]) {
    for (const [model, id] of [[EMPTY, "rail-first"], [ONE, "rail-hooks"]]) {
      const u = rail(model, HOOKS, name);
      host.themeJson = JSON.stringify({ ...t, chrome });
      u.draw();
      const drawn = words(u.byId(id), { bg, ink: t.foreground, opacity: 1 });
      assert.ok(drawn.length >= 5);
      assert.deepEqual(drawn.filter((w) => w.ratio < 4.5).map((w) => `${name}: ${w.text} ${w.ratio}`), []);
    }
  }
  assert.ok(contrast("#ffffff", "#000000") > 20);
});
