// Herdr's own light/dark setting (settings.json `appearance`), read and edited as text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readAppearance, setAppearance } from "../herdr/mods/herdr-signals/appearance.js";

const BAD = "herdr-signals: Herdr's settings.json isn't valid JSON: fix it first";

test("readAppearance: light or dark when set, else the system's", () => {
  assert.deepEqual(readAppearance(null), { mode: "system", problem: null });
  assert.deepEqual(readAppearance('{"zoom":1}'), { mode: "system", problem: null });
  assert.deepEqual(readAppearance('{"appearance":"dark"}'), { mode: "dark", problem: null });
  assert.deepEqual(readAppearance('{"appearance":"light"}'), { mode: "light", problem: null });
  assert.deepEqual(readAppearance('{"appearance":"blue"}'), { mode: "system", problem: null });
  assert.deepEqual(readAppearance("{"), { mode: "system", problem: BAD });
});

test("setAppearance: changes the one key and keeps the rest", () => {
  assert.deepEqual(JSON.parse(setAppearance('{"zoom":1.1,"appearance":"dark"}', "system").text), { zoom: 1.1 });
  assert.deepEqual(JSON.parse(setAppearance('{"zoom":1.1}', "light").text), { zoom: 1.1, appearance: "light" });
  assert.equal(setAppearance(null, "dark").text, '{\n  "appearance": "dark"\n}\n');
});

test("setAppearance: writes nothing when there is nothing to change, or the file or mode is bad", () => {
  assert.equal(setAppearance(null, "system").text, null);
  assert.equal(setAppearance('{"appearance":"dark"}', "dark").text, null);
  assert.deepEqual(setAppearance("[]", "light"), { text: null, problem: BAD });
  assert.deepEqual(setAppearance("{", "light"), { text: null, problem: BAD });
  assert.deepEqual(setAppearance("{}", "blue"), { text: null, problem: null });
});
