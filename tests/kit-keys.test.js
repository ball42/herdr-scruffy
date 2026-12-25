import { test } from "node:test";
import assert from "node:assert/strict";
import { KIT_LABELS, RAIL_KEYS, buildSheet, chordCaps, dialogSize, flatten, herdrLabel, isKitAction, keysStart, keysStep, kitLabel, scopeOf } from "../herdr/mods/kit-keys/keys.js";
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
  assert.equal(herdrLabel("tab.new"), "tab new");
  assert.equal(herdrLabel("pane.go:left"), "pane go left");
  assert.equal(herdrLabel("send:ls"), 'type "ls"');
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
  assert.equal(sheet[7].rows[0].label, "app quit");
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
  assert.deepEqual(rows("tabs"), ["tab new"]);
  assert.deepEqual(rows("zzz"), []);
  assert.ok(rows("esc").some((l) => /Close the open card/.test(l)));
});

test("the rail section lists only keys the rail's handlers have", () => {
  assert.deepEqual(RAIL_KEYS.map((r) => r.chords[0]), ["up", "tab", "enter", "escape", "escape", "enter", "]", "1–9", "up"]);
});

test("flatten: a head then its rows", () => {
  const items = flatten(buildSheet([k("cmd-t", "tab.new")]));
  assert.deepEqual(items.map((i) => i.kind), ["head", ...RAIL_KEYS.map(() => "row"), "head", "row"]);
  assert.equal(items[0].count, RAIL_KEYS.length);
});

test("keysStep: typing filters and returns to the top, backspace deletes", () => {
  let r = keysStep({ query: "", top: 5 }, { keystroke: "j", key_char: "j" }, 20);
  assert.deepEqual(r, { state: { query: "j", top: 0 }, close: false, handled: true });
  r = keysStep(r.state, { keystroke: "backspace" }, 20);
  assert.equal(r.state.query, "");
  r = keysStep(keysStart(), { keystroke: "cmd-c", key_char: "c" }, 20);
  assert.equal(r.handled, false);
});

test("keysStep: arrows and page keys scroll within the list", () => {
  const s = keysStart();
  assert.equal(keysStep(s, { keystroke: "up" }, 20).state.top, 0);
  assert.equal(keysStep(s, { keystroke: "down" }, 20).state.top, 1);
  assert.equal(keysStep(s, { keystroke: "pagedown" }, 20).state.top, 8);
  assert.equal(keysStep({ query: "", top: 19 }, { keystroke: "down" }, 20).state.top, 19);
  assert.equal(keysStep({ query: "", top: 9 }, { keystroke: "pageup" }, 20).state.top, 1);
  assert.equal(keysStep(s, { keystroke: "end" }, 20).state.top, 19);
  assert.equal(keysStep({ query: "", top: 9 }, { keystroke: "home" }, 20).state.top, 0);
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
