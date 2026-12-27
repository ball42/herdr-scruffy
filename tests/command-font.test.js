// A command is drawn in the terminal's font. When Herdr's settings name a font this Mac hasn't got, the terminal falls
// back to the JetBrains Mono that ships with Herdr, and an element would fall back to the interface font: so the kit
// asks for JetBrains Mono by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { commandFont } = await import("../herdr/mods/kit-rail/look.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { default: KitPreview } = await import("../herdr/mods/kit-preview/main.js");
const { default: KitScenes } = await import("../herdr/mods/kit-scenes/main.js");

const HERE = ["Geist", "Helvetica", "Menlo"];
const pick = (name, fonts = HERE) => commandFont({ font_family: name }, () => fonts);

test("a font this Mac has is used, whatever its capitals", () => {
  assert.equal(pick("Menlo"), "Menlo");
  assert.equal(pick("menlo"), "Menlo");
});

test("a font this Mac hasn't got gives way to the monospaced one the terminal falls back to", () => {
  assert.equal(pick("No Such Mono"), "JetBrains Mono");
  assert.equal(pick(undefined), "JetBrains Mono");
  assert.equal(pick("  "), "JetBrains Mono");
  assert.equal(commandFont(null, () => HERE), "JetBrains Mono");
});

test("the fonts that ship with Herdr are always there, listed or not", () => {
  assert.equal(pick("Geist Mono"), "Geist Mono");
  assert.equal(pick("JetBrains Mono"), "JetBrains Mono");
});

test("with no list to go by, the settings' name stands", () => {
  assert.equal(pick("Some Mono", []), "Some Mono");
  assert.equal(pick("Some Mono", null), "Some Mono");
  assert.equal(commandFont({ font_family: "Some Mono" }, () => { throw new Error("no"); }), "Some Mono");
});

const COMMAND = "npm test";
const agent = () => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null,
  runs: [{ id: "r1", label: "Test", command: COMMAND, state: null }], snoozed: null, model: null,
});
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
/** The font of each element whose own text is `text`. */
const fontsOf = (root, text) => walk(root).filter((e) => e.calls.some(([k, v]) => k === "child" && v === text))
  .map((e) => e.calls.filter(([k]) => k === "font_family").at(-1)?.[1]);

function draw(View, props, shared = {}) {
  resetHost();
  host.settings = { font_family: "Font No Mac Has", ui_font_family: "Geist" };
  host.fonts = HERE;
  host.props = props;
  host.panes = [{ pane: "p1", terminal: "t1", tab: "b1", cwd: "/home/test/code" }];
  Object.assign(host.shared, { "herdr-kit": { agents: [agent()], current_space: "s1" }, ...shared });
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {}, is_focused: () => false, release() {} });
  const v = new View();
  v.init({}, cx);
  v.width = 500;
  return { v, cx, root: () => v.render(cx) };
}

test("on the rail, a card's command and the missing-hooks command are monospaced with a font no Mac has", () => {
  const u = draw(Rail, {}, { "kit.hooks": { folder: "~/code/kit" } });
  const root = u.root();
  assert.deepEqual(fontsOf(root, COMMAND), ["JetBrains Mono"]);
  assert.deepEqual(fontsOf(root, "./install.sh --hooks"), ["JetBrains Mono"]);
});

test("in the preview too", () => {
  const u = draw(KitPreview, { overlay: "ov1", address: "t1", steps: [{ id: "r1", label: "Test", command: COMMAND }] });
  assert.deepEqual(fontsOf(u.root(), COMMAND), ["JetBrains Mono"]);
});

test("every mod asks commandFont: none reads the settings' font name itself", () => {
  const mods = new URL("../herdr/mods/", import.meta.url);
  const asks = [];
  for (const mod of readdirSync(mods)) for (const f of readdirSync(new URL(`${mod}/`, mods))) {
    if (!f.endsWith(".js")) continue;
    const code = readFileSync(new URL(`${mod}/${f}`, mods), "utf8");
    if (f !== "look.js") assert.ok(!/settings\(\)\??\.font_family/.test(code), `${mod}/${f} reads settings().font_family`);
    if (f !== "look.js" && /commandFont\(settings\(\), fonts\)/.test(code)) asks.push(`${mod}/${f}`);
  }
  assert.deepEqual(asks.sort(), ["kit-preview/main.js", "kit-rail/main.js", "kit-scenes/main.js"]);
  assert.ok(KitScenes);
});
