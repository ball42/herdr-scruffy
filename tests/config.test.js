import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONFIG_PLACE, OTHER_KEYS, configChanged, configNote, nearestKey, readConfig, readKeyList, reloadConfig, unknownKeys, unknownProblem, validArrowMode, valueProblem } from "../herdr/mods/herdr-signals/config.js";

const D = { poll_ms: 1500, readme_tabs: false };

test("readConfig: no config.json (a gallery copy) runs on the defaults, quietly", () => {
  assert.deepEqual(readConfig(null, D), { cfg: D, problem: null });
});

test("readConfig: the file's keys win over the defaults", () => {
  assert.deepEqual(readConfig('{"readme_tabs": true}', D).cfg, { poll_ms: 1500, readme_tabs: true });
});

test("readConfig: junk or a non-object runs on the defaults and says so", () => {
  for (const [t, why] of [["{", /isn't valid JSON/], ["[1]", /isn't a JSON object/], ["null", /isn't a JSON object/], ["3", /isn't a JSON object/]]) {
    const r = readConfig(t, D);
    assert.deepEqual(r.cfg, D);
    assert.match(r.problem.text, why);
    assert.match(r.problem.text, /the defaults are used/);
    assert.equal(r.problem.short, "config.json broken, defaults used");
  }
});

test("readConfig: the defaults object is never shared or changed", () => {
  const r = readConfig(null, D);
  r.cfg.poll_ms = 1;
  assert.equal(D.poll_ms, 1500);
});

test("readConfig keeps alert_colors, and its default is {}", () => {
  const defaults = { alert_colors: {} };
  assert.deepEqual(readConfig('{"alert_colors":{"needs":"#ffd84d"}}', defaults).cfg.alert_colors, { needs: "#ffd84d" });
  assert.deepEqual(readConfig("{}", defaults).cfg.alert_colors, {});
});

test("configChanged is true only when the text changed", () => {
  assert.equal(configChanged(undefined, "{}"), true);
  assert.equal(configChanged("{}", "{}"), false);
  assert.equal(configChanged("{}", '{"a":1}'), true);
  assert.equal(configChanged("{}", null), true);
  assert.equal(configChanged(null, null), false);
});

test("reloadConfig: a reload that can't parse keeps the last good config and names it", () => {
  const good = readConfig('{"addons":["kit-jira"]}', { addons: [] }).cfg;
  const bad = reloadConfig(good, '{"addons": [', { addons: [] });
  assert.deepEqual(bad.cfg, good);
  assert.match(bad.problem.text, /isn't valid JSON, so your last settings are kept/);
  assert.equal(bad.problem.short, "config.json broken, last settings kept");
  assert.doesNotMatch(bad.problem.text, /default/);
  const gone = reloadConfig(good, null, { addons: [] });
  assert.deepEqual(gone.cfg, good);
  assert.equal(gone.problem, null);
  const fixed = reloadConfig(good, '{"addons":["kit-rail"]}', { addons: [] });
  assert.deepEqual(fixed.cfg.addons, ["kit-rail"]);
  assert.equal(fixed.problem, null);
});

test("reloadConfig: the first read is readConfig's", () => {
  assert.deepEqual(reloadConfig(null, null, { a: 1 }), readConfig(null, { a: 1 }));
  assert.deepEqual(reloadConfig(null, "{", { a: 1 }), readConfig("{", { a: 1 }));
});

test("validArrowMode: the default, a known mode, and a bad one named", () => {
  assert.deepEqual(validArrowMode(undefined), { mode: "scroll-switch", problem: null });
  assert.deepEqual(validArrowMode("scroll"), { mode: "scroll", problem: null });
  assert.deepEqual(validArrowMode("switch"), { mode: "switch", problem: null });
  assert.deepEqual(validArrowMode("jump"), { mode: "scroll-switch", problem: 'alert_arrow: "jump" isn\'t scroll-switch, scroll or switch' });
  assert.equal(validArrowMode(3).mode, "scroll-switch");
  assert.equal(validArrowMode({}).problem, "alert_arrow: an object isn't scroll-switch, scroll or switch");
  assert.equal(validArrowMode(["scroll"]).problem, "alert_arrow: a list isn't scroll-switch, scroll or switch");
});

test("reloadConfig: poll_ms and run_cards keep their start values; other keys apply", () => {
  const first = reloadConfig(undefined, '{"poll_ms": 2000, "run_cards": false, "alert_arrow": "scroll"}', {}).cfg;
  const next = reloadConfig(first, '{"poll_ms": 500, "run_cards": true, "alert_arrow": "switch"}', {}).cfg;
  assert.equal(next.poll_ms, 2000);
  assert.equal(next.run_cards, false);
  assert.equal(next.alert_arrow, "switch");
});

test("reloadConfig: broken from the start and still broken says the defaults, not the last settings", () => {
  const first = reloadConfig(null, "{", D);
  const next = reloadConfig(first.cfg, "{{", D, false);
  assert.match(next.problem.text, /the defaults are used/);
  assert.deepEqual(next.cfg, D);
});

const KNOWN = ["rail_order", "alert_colors", "poll_ms", "gh", "deck", "past_sessions_command", "look"];

test("unknownKeys: a misspelt key is named with the nearest real one; one like nothing has no suggestion", () => {
  assert.deepEqual(unknownKeys(["rail_order", "rail_ordr", "alert_colours", "banana"], KNOWN), [
    { key: "rail_ordr", near: "rail_order" }, { key: "alert_colours", near: "alert_colors" }, { key: "banana", near: null },
  ]);
  assert.equal(nearestKey("railOrder", KNOWN), "rail_order");
  assert.equal(nearestKey("poll-ms", KNOWN), "poll_ms");
  assert.equal(nearestKey("dcek", KNOWN), "deck");
  assert.equal(nearestKey("go", KNOWN), null, "two letters are like anything");
});

test("unknownKeys: a note to oneself isn't a setting gone wrong", () => {
  assert.deepEqual(unknownKeys(["//", "_note", "$schema", "# deck"], KNOWN), []);
});

test("unknownProblem: short on the strip, whole in the tooltip", () => {
  assert.deepEqual(unknownProblem({ key: "rail_ordr", near: "rail_order" }), {
    short: "config: rail_ordr? Try rail_order", text: "rail_ordr isn't a setting, so it does nothing. Did you mean rail_order?",
  });
  assert.equal(unknownProblem({ key: "banana", near: null }).short, "config: no setting banana");
  const long = unknownProblem({ key: "past_session_command", near: "past_sessions_command" });
  assert.equal(long.short, "config: no setting past_session_command");
  assert.match(long.text, /Did you mean past_sessions_command\?/);
  assert.ok(unknownProblem({ key: "x".repeat(200), near: null }).short.length <= 45);
});

test("configNote: a glyph and a few words, how many more, and every message with the file's path in the tooltip", () => {
  assert.equal(configNote([null, null]), null);
  const n = configNote([null, unknownProblem({ key: "banana", near: null }), valueProblem("rail_order", "rail_order: \"x\" isn't spaces or active")]);
  assert.equal(n.text, "⚠ config: no setting banana (+1 more)");
  assert.equal(n.icons, "⚠ config");
  assert.deepEqual(n.tip.split("\n"), ["banana isn't a setting, so it does nothing.", "rail_order: \"x\" isn't spaces or active", CONFIG_PLACE]);
  assert.equal(valueProblem("rail_order", null), null);
  const many = configNote(Array.from({ length: 20 }, (_, i) => unknownProblem({ key: `banana${i}`, near: null })));
  assert.equal(many.tip.split("\n").length, 10);
  assert.match(many.tip, /and 12 more/);
});

test("readKeyList: an add-on's list of names, or null", () => {
  assert.deepEqual(readKeyList('["a_key","b_key"]'), ["a_key", "b_key"]);
  for (const t of ["{", "{}", "[1]", null]) assert.equal(readKeyList(t), null);
});

test("every key of the example config, and every one in the settings page's table, is known", () => {
  const main = readFileSync(new URL("../herdr/mods/herdr-signals/main.js", import.meta.url), "utf8");
  const defaults = [.../^const DEFAULTS = \{\n([\s\S]*?)^\};/m.exec(main)[1].matchAll(/^  ([a-z_]+):/gm)].map((m) => m[1]);
  const jira = readKeyList(readFileSync(new URL("../herdr/mods/kit-jira/config-keys.json", import.meta.url), "utf8"));
  const known = [...defaults, ...OTHER_KEYS, ...jira];
  const example = Object.keys(JSON.parse(readFileSync(new URL("../config.example.json", import.meta.url), "utf8")));
  assert.deepEqual(unknownKeys(example, known), []);
  const table = [...readFileSync(new URL("../docs/settings.md", import.meta.url), "utf8").matchAll(/^\| `([a-z_]+)(?:\.[a-z_]+)?` \|/gm)].map((m) => m[1]);
  assert.ok(table.length > 30);
  assert.deepEqual(unknownKeys(table, known), []);
});
