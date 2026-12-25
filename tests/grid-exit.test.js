// The way back out of the grid: a tile says what terminals wait behind it, with an Open
// button that takes the keyboard, and the strip's grid button always says "focus" with its key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { behindTile, behindText, behindTip } = await import("../herdr/mods/kit-pane/behind.js");
const { chordCaps, sheetKey, viewKey, viewTip } = await import("../herdr/mods/herdr-signals/view-key.js");
const keysJs = await import("../herdr/mods/kit-keys/keys.js");
const { buttonTexts } = await import("../herdr/mods/herdr-signals/strip-fit.js");

function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);

const ME = { pane: "p1", terminal: "t1", tab: "tab1", cwd: "/home/test/repo", title: "claude", name: null, status: "idle", program: { name: "claude", agent: true } };
const RUN = { pane: "p2", terminal: "t2", tab: "tab1", title: "zsh", name: "▶ Build the site", status: null, program: { name: "zsh", shell: true } };
const SHELL = { pane: "p3", terminal: "t3", tab: "tab1", title: "zsh", name: null, status: null, program: { name: "zsh", shell: true } };
const running = { label: "Build the site", command: "npm run build", state: { state: "running", terminal: "t2", since: 1 } };

function agent(over = {}) {
  return {
    address: "t1", name: "alpha-repo", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
    attention: { kind: null }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null, model: null,
    ...over,
  };
}

function tile({ panes, agents = [agent()], view = "grid", props = "t1", viewKey: vk = "⇧⌘G" }) {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  host.props = props;
  host.panes = panes;
  host.shared["herdr-kit"] = { agents };
  host.shared["kit.view"] = view;
  if (vk) host.shared["kit.viewKey"] = vk;
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  return v.render(cx);
}

test("behindTile: none, one running Run, and two terminals", () => {
  assert.equal(behindTile([ME], ME, ["t1"], []), null, "alone in its tab");
  assert.deepEqual(behindTile([ME, RUN], ME, ["t1"], [running]), { count: 1, running: 1, names: ["▶ Build the site"] });
  assert.deepEqual(behindTile([ME, RUN, SHELL], ME, ["t1"], []), { count: 2, running: 0, names: ["▶ Build the site", "zsh"] });
});

test("behindTile leaves out other tabs, mod panes and agents the grid shows", () => {
  const otherTab = { ...SHELL, tab: "tab2" };
  const modPane = { pane: "p4", terminal: null, mod: "kit-rail", tab: "tab1", title: "kit-rail" };
  const otherAgent = { ...SHELL, pane: "p5", terminal: "t5", program: { name: "claude", agent: true } };
  assert.equal(behindTile([ME, otherTab, modPane, otherAgent], ME, ["t1", "t5"], []), null);
  assert.equal(behindTile([ME, RUN], null, [], []), null, "no pane of its own");
  // Two runs that name one terminal are one terminal running.
  assert.equal(behindTile([ME, RUN], ME, ["t1"], [running, running]).running, 1);
});

test("behindTile counts only the runs in the tile's own tab, and leaves the count out when it can't tell", () => {
  const at = (terminal, label = "Build the site") => ({ label, command: "x", state: { state: "running", terminal, since: 1 } });
  const elsewhere = { ...RUN, pane: "p8", terminal: "t8", tab: "tab2" };
  const count = (panes, runs) => behindTile(panes, ME, ["t1"], runs).running;
  assert.equal(count([ME, SHELL, elsewhere], [at("t8")]), 0, "a run in a tab of its own isn't this tile's shell");
  assert.equal(count([ME, RUN, SHELL, elsewhere], [at("t2"), at("t8", "Deploy")]), 1, "one here, one elsewhere");
  assert.equal(count([ME, SHELL], [at("t99")]), 0, "a terminal Herdr no longer lists");
  assert.equal(count([ME, RUN], [{ ...at("t2"), state: { state: "done", exit: 0, terminal: "t2" } }]), 0);
  // A run that didn't say its terminal ("unknown" from its script) goes by the name runCard gave its pane.
  for (const none of [null, undefined, "unknown", "studio/unknown"]) {
    assert.equal(count([ME, RUN, SHELL], [at(none)]), 1, `${none}: its pane is named here`);
    assert.equal(count([ME, SHELL, elsewhere], [at(none)]), 0, `${none}: its pane is named in another tab`);
    assert.equal(count([ME, RUN, elsewhere], [at(none)]), 0, `${none}: two panes with its name, so no guess`);
    assert.equal(count([ME, RUN, SHELL], [at("t2"), at(none, "Deploy")]), 0, `${none}: one can't be placed, so no count at all`);
  }
  // Share mode masks the label; the pane keeps the real name.
  assert.equal(count([ME, RUN], [{ label: "Run 1", state: at(null).state, real: at(null) }]), 1);
});

test("behindText: a glyph, a count in words and Open", () => {
  assert.equal(behindText({ count: 1, running: 1 }), "▶ 1 terminal · 1 running · Open");
  assert.equal(behindText({ count: 2, running: 0 }), "▶ 2 terminals · Open");
});

test("behindTip names the terminals and the key, and only the count while sharing", () => {
  const b = { count: 2, running: 0, names: ["▶ Build the site", "zsh"] };
  const tip = behindTip(b, "alpha-repo", "⇧⌘G", false);
  assert.match(tip, /▶ Build the site/);
  assert.match(tip, /zsh/);
  assert.match(tip, /focus view/);
  assert.match(tip, /⇧⌘G/);
  const shared = behindTip(b, "alpha-repo", "⇧⌘G", true);
  assert.ok(!shared.includes("Build the site"), "share mode hides the card label");
  assert.ok(!behindTip(b, "alpha-repo", null, false).includes("()"), "no key, no empty brackets");
});

test("a grid tile with nothing behind it shows no Open button", () => {
  const el = tile({ panes: [ME] });
  assert.equal(byId(el, "kp-behind-p1"), undefined);
  assert.ok(!words(el).some((w) => w.includes("terminal")));
});

test("a grid tile with a running Run says so, and its button is a Tab stop whose click opens the focus view on it", () => {
  const el = tile({ panes: [ME, RUN], agents: [agent({ runs: [running] })] });
  const b = byId(el, "kp-behind-p1");
  assert.ok(b, "the button is there without a hover");
  assert.ok(words(b).includes("▶ 1 terminal · 1 running · Open"));
  assert.deepEqual([call(b, "role"), call(b, "tab_index")], ["button", 0]);
  assert.match(call(b, "accessibility_label"), /1 terminal/);
  assert.match(call(b, "tooltip"), /⇧⌘G/);
  assert.equal(typeof call(b, "focus"), "function", "a focus border for the keyboard");
  // Enter on a Tab stop is its click.
  call(b, "on_click")({}, { stop_propagation() {} });
  assert.deepEqual(host.shared["kit.afterView"], { view: "focus", address: "t1" });
  assert.equal(host.shared["kit.viewWant"], "focus");
});

test("a grid tile whose agent has a Run going in another tab doesn't call its own shell running", () => {
  const other = { ...RUN, terminal: "t8", pane: "p8", tab: "tab2" };
  const el = tile({ panes: [ME, SHELL, other], agents: [agent({ runs: [{ ...running, state: { ...running.state, terminal: "t8" } }] })] });
  assert.ok(words(byId(el, "kp-behind-p1")).includes("▶ 1 terminal · Open"));
});

test("a grid tile with two terminals counts both", () => {
  const el = tile({ panes: [ME, RUN, SHELL] });
  assert.ok(words(byId(el, "kp-behind-p1")).includes("▶ 2 terminals · Open"));
});

test("the focus view's pane header has no Open button: the terminals are already showing", () => {
  const el = tile({ panes: [ME, RUN, SHELL], props: { pane: "p1" }, view: "focus" });
  assert.equal(byId(el, "kp-behind-p1"), undefined);
});

test("the strip's button out of the grid is a word at every width, not an icon alone", () => {
  for (const level of ["full", "short", "icons"]) assert.equal(buttonTexts(level, "Hoth", true).view, "▣ leave grid", level);
  assert.equal(buttonTexts("icons", "Hoth", false).view, "▦", "into the grid it may be the glyph alone");
});

test("viewKey reads the view key from Herdr's keys(), as keycaps", () => {
  assert.equal(viewKey([{ section: "layout:scruffy", keys: "cmd-shift-g", action: "herdr-signals.view-toggle" }]), "⇧⌘G");
  assert.equal(viewKey([{ section: "global", keys: "cmd-k", action: "agent.next" }]), null);
  assert.equal(viewKey(null), null);
  assert.equal(sheetKey([{ section: "layout:scruffy", keys: "cmd-.", action: "herdr-signals.keys" }]), "⌘.");
  assert.equal(sheetKey([]), null);
});

test("viewTip says where the button goes and its key", () => {
  assert.equal(viewTip(true, "⇧⌘G"), "Leave the grid for the focus view (⇧⌘G)");
  assert.equal(viewTip(false, "⇧⌘G"), "Show the grid (⇧⌘G)");
  assert.equal(viewTip(true, null), "Leave the grid for the focus view");
});

test("view-key.js's chordCaps is kit-keys' own", () => {
  assert.equal(chordCaps.toString(), keysJs.chordCaps.toString());
  const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const consts = (s) => s.match(/^const (MODS|MOD_ALIAS|KEY_CAPS) = [\s\S]*?;\n/gm).join("");
  assert.equal(consts(src("../herdr/mods/herdr-signals/view-key.js")), consts(src("../herdr/mods/kit-keys/keys.js")));
});
