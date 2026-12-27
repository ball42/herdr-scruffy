import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { KIT_LABELS, PAD, buildSheet, chordCaps, dialogSize, flatten, hasWords, herdrLabel, isKitAction, keysStart, keysStep, kitLabel, namedArgs, scopeOf } from "../herdr/mods/kit-keys/keys.js";
import { RAIL_KEYS, isKey, keyAt } from "../herdr/mods/kit-rail/rail-keys.js";
import { textPx } from "../herdr/mods/kit-pane/text-px.js";
import { KEYS_DIALOG } from "../herdr/mods/herdr-signals/strip-fit.js";
import { kitKeys } from "../scripts/merge-config.js";

const k = (keys, action, section = "global") => ({ section, keys, action });

test("dialog size matches what herdr-signals opens", () => {
  assert.deepEqual(dialogSize(), KEYS_DIALOG);
});

test("chordCaps: modifiers in the system's order, then the key", () => {
  assert.deepEqual(chordCaps("cmd-shift-k"), ["⇧", "⌘", "K"]);
  assert.deepEqual(chordCaps("cmd-alt-]"), ["⌥", "⌘", "]"]);
  assert.deepEqual(chordCaps("ctrl-alt-shift-cmd-a"), ["⌃", "⌥", "⇧", "⌘", "A"]);
  assert.deepEqual(chordCaps("cmd-."), ["⌘", "."]);
  assert.deepEqual(chordCaps("cmd--"), ["⌘", "-"]);
  assert.deepEqual(chordCaps("opt-left"), ["⌥", "←"]);
  assert.deepEqual(chordCaps("enter"), ["↩"]);
  assert.deepEqual(chordCaps("escape"), ["⎋"]);
  assert.deepEqual(chordCaps("cmd-f5"), ["⌘", "F5"]);
  assert.deepEqual(chordCaps("pagedown"), ["⇟"]);
  assert.deepEqual(chordCaps(""), []);
});

test("labels: the kit's table, a press-<id> button, a humanised unknown", () => {
  assert.equal(kitLabel("herdr-signals.jump"), "Jump to an agent by name");
  assert.equal(kitLabel("herdr-signals.keys"), "Show this key sheet");
  assert.equal(kitLabel("herdr-signals.press-day"), "Press the day button");
  assert.equal(kitLabel("kit-private.open_thing"), "Open thing");
  assert.equal(herdrLabel("tab.new"), "New tab");
  assert.equal(herdrLabel("pane.go:left"), "Go to the pane on the left");
  assert.equal(herdrLabel("send:ls"), 'Type "ls"');
  assert.equal(scopeOf("global"), "");
  assert.equal(scopeOf("layout:scruffy"), "scruffy");
  assert.ok(isKitAction("herdr-signals.x") && isKitAction("kit-private.press-day") && !isKitAction("tab.new") && !isKitAction("kit.x"));
});

test("every key the kit installs has a table label, so none falls to the humanised guess", () => {
  const actions = Object.values(kitKeys()).flatMap((s) => Object.values(s)).filter((a) => typeof a === "string" && isKitAction(a));
  assert.ok(actions.length >= 10);
  for (const a of actions) assert.ok(KIT_LABELS[a], a);
  assert.ok(actions.includes("herdr-signals.keys"));
});

test("buildSheet: Scruffy first, then the rail, then Herdr's groups in order, each empty one dropped", () => {
  const list = [
    k("cmd-t", "tab.new"), k("cmd-n", "space.new"), k("cmd-d", "pane.split:right"), k("cmd-1", "agent.select:1"),
    k("cmd-k", "terminal.clear"), k("cmd-q", "app.quit"),
    k("cmd-shift-k", "herdr-signals.jump"), k("cmd-.", "herdr-signals.keys"), k("cmd-shift-g", "herdr-signals.view-toggle", "layout:scruffy"),
    k("cmd-shift-d", "herdr-signals.press-day"),
  ];
  const sheet = buildSheet(list);
  assert.deepEqual(sheet.map((s) => s.title), ["Scruffy", "On the rail", "Spaces", "Tabs", "Panes", "Agents", "Terminal", "Window"]);
  assert.deepEqual(sheet[0].rows.map((r) => r.label), ["Jump to an agent by name", "Show this key sheet", "Show the grid, or leave the grid", "Press the day button"]);
  assert.equal(sheet[0].rows[2].scope, "scruffy");
  assert.deepEqual(sheet[0].rows[0].caps, [["⇧", "⌘", "K"]]);
  assert.equal(sheet[7].rows[0].label, "Quit Herdr");
  assert.deepEqual(buildSheet([]).map((s) => s.title), ["On the rail"]);
  assert.deepEqual(buildSheet(null).map((s) => s.title), ["On the rail"]);
});

test("buildSheet: two keys for one action share a row; the same action in two scopes does not", () => {
  const sheet = buildSheet([k("cmd-t", "tab.new"), k("cmd-alt-t", "tab.new"), k("cmd-shift-s", "herdr-signals.scenes", "layout:scruffy"), k("cmd-shift-s", "herdr-signals.scenes", "layout:other")]);
  const tabs = sheet.find((s) => s.title === "Tabs");
  assert.equal(tabs.rows.length, 1);
  assert.deepEqual(tabs.rows[0].caps, [["⌘", "T"], ["⌥", "⌘", "T"]]);
  assert.equal(sheet[0].rows.length, 2);
});

test("buildSheet: the filter needs every word, in the label, chord, scope or section", () => {
  const list = [k("cmd-shift-k", "herdr-signals.jump"), k("cmd-t", "tab.new"), k("cmd-shift-g", "herdr-signals.view-toggle", "layout:scruffy")];
  const rows = (q) => buildSheet(list, q).flatMap((s) => s.rows.map((r) => r.label));
  assert.deepEqual(rows("jump"), ["Jump to an agent by name"]);
  assert.deepEqual(rows("shift-k"), ["Jump to an agent by name"]);
  assert.deepEqual(rows("JUMP agent"), ["Jump to an agent by name"]);
  assert.deepEqual(rows("scruffy grid"), ["Show the grid, or leave the grid"]);
  assert.deepEqual(rows("tabs"), ["New tab"]);
  assert.deepEqual(rows("zzz"), []);
  assert.ok(rows("esc").some((l) => /Close the open card/.test(l)));
});

const railFile = (name, mod = "kit-rail") => readFileSync(new URL(`../herdr/mods/${mod}/${name}`, import.meta.url), "utf8");

test("the rail's keys are one list: the sheet has the rail's own copy", () => {
  assert.equal(railFile("rail-keys.js", "kit-keys"), railFile("rail-keys.js"), "copy kit-rail/rail-keys.js over kit-keys/rail-keys.js");
  const rail = buildSheet([]).find((s) => s.title === "On the rail");
  assert.deepEqual(rail.rows.map((r) => r.label), RAIL_KEYS.map((r) => r.label));
  assert.deepEqual(rail.rows.find((r) => /pick that option/.test(r.label)).chords, ["1–9"]);
});

// A row (main.js `item`): the list's PAD and the row's 10 px both sides, a 12 px gap, then the keycaps, with "or" between two.
const ROOM = dialogSize().width - 2 * PAD - 2 * 10 - 12;
const capPx = (c) => Math.max(22, textPx(c, 12) + 2 * 6 + 2);
const chordsPx = (caps) => caps.reduce((w, chord) => w + chord.reduce((x, c) => x + capPx(c), 0) + 3 * (chord.length - 1), 0) + (caps.length - 1) * (2 * 8 + textPx("or", 11));

test("every line under On the rail reads whole beside its keys, with a tenth to spare for another font", () => {
  for (const r of buildSheet([]).find((s) => s.title === "On the rail").rows) {
    const px = textPx(r.label, 13) * 1.1, room = ROOM - chordsPx(r.caps);
    assert.ok(px <= room, `${Math.round(px)} px in ${Math.round(room)}: ${r.label}`);
  }
});

test("the rail's handlers take every key from that list, and use every row of it", () => {
  const used = new Set();
  for (const name of readdirSync(new URL("../herdr/mods/kit-rail/", import.meta.url)).filter((f) => f.endsWith(".js") && f !== "rail-keys.js")) {
    const src = railFile(name).replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    assert.doesNotMatch(src, /\b(ks|keystroke|key_char)\s*(\)\s*)?[!=]==?\s*["'`(]|\.test\((e\.)?(ks|keystroke)\)|keystroke:\s*["'`]/, `${name} names a key itself: add it to rail-keys.js`);
    for (const m of src.matchAll(/\b(?:isKey|keyAt|keysOf)\("([^"]+)"/g)) used.add(m[1]);
  }
  // A row the window itself answers (Enter on a focused button is a click) has no handler here, and says so.
  assert.deepEqual([...used].sort(), RAIL_KEYS.filter((r) => !r.window).map((r) => r.id).sort());
  assert.throws(() => isKey("no-such-row", "x"));
  assert.equal(isKey("next", "]"), true);
  assert.equal(isKey("next", "["), false);
  assert.equal(keyAt("pick", "3"), 2);
});

test("Herdr's own actions read in plain words", () => {
  const said = {
    "pane.split:right": "Split the pane: a new one on the right", "pane.go:up": "Go to the pane above", "tab.select:3": "Go to tab 3",
    "space.select:9": "Go to space 9", "agent.next": "Next agent", "app.quit": "Quit Herdr", "mod.open:picker": "Go to a tab, space or agent",
    "mod.open:kessel": "Open kessel", "layout.toggle:sidebar": "Show or hide the sidebar", "layout.switch": "Switch to the next layout",
    "layout.switch:mine": "Switch to mine", "send:\x1bb": "Move back a word", "terminal": "Leave this key to the program in the terminal",
    "pane.new_thing:odd": "Pane new thing odd",
  };
  for (const [action, words] of Object.entries(said)) assert.equal(herdrLabel(action), words);
});

test("every key Herdr ships with has words of its own, none the humanised guess", () => {
  const args = { "pane.split": ["right", "down"], "pane.go": ["left", "right", "up", "down"], "pane.swap": ["left", "right", "up", "down"], "pane.resize": ["left", "right", "up", "down"], "tab.select": ["1", "9"], "space.select": ["1", "9"], "mod.open": ["picker"], "layout.toggle": ["sidebar"] };
  const plain = ["app.reset", "app.quit", "app.hide", "app.hide_others", "app.palette", "app.settings", "app.help", "app.zoom_in", "app.zoom_out", "app.zoom_reset", "tab.new", "tab.close", "tab.next", "tab.prev", "tab.rename",
    "space.new", "space.next", "space.prev", "space.rename", "agent.next", "agent.prev", "layout.switch", "pane.close", "pane.zoom", "window.minimize",
    "terminal.select_all", "terminal.search", "terminal.copy", "terminal.paste", "terminal.paste_image", "send:\x1bb", "send:\x1bf", "send:\x17", "send:\x01", "send:\x05", "send:\x15"];
  for (const a of [...plain, ...Object.entries(args).flatMap(([n, l]) => l.map((x) => `${n}:${x}`))]) assert.ok(hasWords(a), a);
  assert.ok(!hasWords("pane.new_thing:odd"));
});

test("cmd-shift-s reads as switching to scruffy, apart from the plain layout key", () => {
  const list = [k("cmd-shift-l", "layout.switch"), k("cmd-shift-s", "layout.switch"), k("cmd-t", "tab.new")];
  const file = JSON.stringify(kitKeys());
  const sheet = buildSheet(list, "", false, namedArgs(file));
  assert.deepEqual(sheet[0].rows.map((r) => [r.label, r.chords]), [["Switch to scruffy", ["cmd-shift-s"]]]);
  assert.deepEqual(sheet.find((s) => s.title === "Window").rows.map((r) => [r.label, r.chords]), [["Switch to the next layout", ["cmd-shift-l"]]]);
  // A file that isn't there, or isn't JSON, only loses the name.
  for (const bad of [null, "{", "[]", '{"global": 3}', '{"global": {"cmd-shift-s": null}}']) assert.equal(namedArgs(bad).size, 0);
  // The file's word counts only for the command keys() reports there.
  assert.equal(buildSheet([k("cmd-shift-s", "tab.new")], "", false, namedArgs(file))[0].title, "On the rail");
});

// As Herdr 0.1.21 reports one, seen in a window: the whole binding as JSON, not the command alone.
test("a binding Herdr reports as JSON reads as its command and value, sharing too", () => {
  const json = (command, args) => JSON.stringify({ command, args });
  const list = [k("cmd-shift-s", json("layout.switch", { name: "scruffy" })), k("cmd-1", json("tab.select", { index: 2 })), k("cmd-2", json("tab.new", { name: "a", folder: "/b" })), k("cmd-3", json("layout.switch", { name: "acme" }))];
  for (const named of [new Map(), namedArgs(JSON.stringify(kitKeys()))]) {
    const rows = buildSheet(list, "", false, named).flatMap((s) => s.rows).filter((r) => !r.rail);
    assert.deepEqual(rows.map((r) => [r.label, r.chords[0]]), [["Switch to scruffy", "cmd-shift-s"], ["Go to tab 2", "cmd-1"], ["New tab", "cmd-2"], ["Switch to acme", "cmd-3"]]);
  }
  assert.equal(buildSheet(list)[0].rows[0].label, "Switch to scruffy", "in the kit's own section");
  assert.doesNotMatch(JSON.stringify(buildSheet(list, "", true)), /acme|\/b|\{\\"/);
  for (const odd of ["{", "{}", '{"command":3}', "[1]"]) assert.doesNotThrow(() => buildSheet([k("cmd-9", odd)]));
});

test("sharing: a name inside a binding is hidden, the kit's own and Herdr's plain ones stay", () => {
  const list = [k("cmd-1", "space.new:acme"), k("cmd-2", "layout.switch:acme"), k("cmd-3", "mod.open:acme"), k("cmd-4", "app.theme:acme"), k("cmd-5", "tab.select:5"), k("cmd-6", "layout.switch:scruffy"), k("cmd-7", "send:\x1bb"), k("cmd-8", "mod.open:zed")];
  const text = JSON.stringify(buildSheet(list, "", true));
  assert.doesNotMatch(text, /acme|zed/);
  assert.deepEqual(buildSheet(list, "acme", true), []);
  for (const words of ["Go to tab 5", "Switch to scruffy", "Move back a word"]) assert.ok(text.includes(words), words);
  assert.equal(buildSheet(list, "open", true).flatMap((s) => s.rows).filter((r) => /add-on/.test(r.label)).length, 2, "two hidden names are still two keys");
});

test("flatten: a head then its rows", () => {
  const items = flatten(buildSheet([k("cmd-t", "tab.new")]));
  assert.deepEqual(items.map((i) => i.kind), ["head", ...RAIL_KEYS.map(() => "row"), "head", "row"]);
  assert.equal(items[0].count, RAIL_KEYS.length);
});

test("keysStep: typing filters, backspace deletes", () => {
  let r = keysStep({ query: "" }, { keystroke: "j", key_char: "j" });
  assert.deepEqual(r, { state: { query: "j" }, scroll: null, close: false, handled: true });
  r = keysStep(r.state, { keystroke: "backspace" });
  assert.equal(r.state.query, "");
  r = keysStep(keysStart(), { keystroke: "cmd-c", key_char: "c" });
  assert.equal(r.handled, false);
});

test("keysStep: arrows, page keys, home and end scroll and leave the filter", () => {
  for (const [ks, way] of [["up", "up"], ["ctrl-p", "up"], ["down", "down"], ["ctrl-n", "down"], ["pagedown", "pagedown"], ["pageup", "pageup"], ["home", "home"], ["end", "end"]]) {
    assert.deepEqual(keysStep({ query: "a" }, { keystroke: ks }), { state: { query: "a" }, scroll: way, close: false, handled: true });
  }
});

test("keysStep: escape and cmd-. close", () => {
  assert.equal(keysStep(keysStart(), { keystroke: "escape" }, 5).close, true);
  assert.equal(keysStep(keysStart(), { keystroke: "cmd-." , key_char: "."}, 5).close, true);
});

test("cmd-alt-u checks for updates, everywhere, and says so on the sheet", () => {
  assert.equal(kitKeys().global["cmd-alt-u"], "herdr-signals.check-update");
  assert.equal(kitLabel("herdr-signals.check-update"), "Check for updates");
});

test("the scene picker's key says that typing finds a scene there", () => {
  assert.equal(kitLabel("herdr-signals.scenes"), "Open the scene picker: type a name to find a scene");
});

test("the scene cycle keys say what they do", () => {
  assert.equal(kitLabel("herdr-signals.scene-next"), "Next scene");
  assert.equal(kitLabel("herdr-signals.scene-prev"), "Previous scene");
});
