import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// Herdr won't let a mod import from another mod's folder, so look.js is
// copied into each kit mod. kit-rail's copy is the source.
test("the bars' ink (bars.js) is one file in the three mods that draw a bar", () => {
  const src = readFileSync(new URL("../herdr/mods/herdr-signals/bars.js", import.meta.url), "utf8");
  for (const mod of ["kit-tabs", "kit-spaces"]) assert.equal(readFileSync(new URL(`../herdr/mods/${mod}/bars.js`, import.meta.url), "utf8"), src, `${mod}/bars.js drifted`);
});

test("the text widths (text-px.js) are one file in the two mods that fit words to a width", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/text-px.js`, import.meta.url), "utf8");
  assert.equal(read("kit-rail"), read("kit-pane"), "kit-rail/text-px.js drifted");
});

test("kit look.js copies match kit-rail", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-rail/look.js", import.meta.url), "utf8");
  for (const mod of ["kit-pane", "kit-tabs", "kit-scenes", "kit-jump", "kit-keys", "kit-spaces", "kit-update", "kit-preview"]) {
    assert.equal(readFileSync(new URL(`../herdr/mods/${mod}/look.js`, import.meta.url), "utf8"), src, `${mod}/look.js drifted`);
  }
  // The private add-ons' copies (private/mods), when private/ is there.
  for (const mod of ["kit-day"]) {
    const url = new URL(`../private/mods/${mod}/look.js`, import.meta.url);
    if (existsSync(url)) assert.equal(readFileSync(url, "utf8"), src, `private ${mod}/look.js drifted`);
  }
});
