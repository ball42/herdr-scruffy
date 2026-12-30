import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// Herdr won't let a mod import from another mod's folder, so look.js is
// copied into each kit mod. kit-rail's copy is the source.
test("the bars' ink (bars.js) is one file in the three mods that draw a bar", () => {
  const src = readFileSync(new URL("../herdr/mods/herdr-signals/bars.js", import.meta.url), "utf8");
  for (const mod of ["kit-tabs", "kit-spaces"]) assert.equal(readFileSync(new URL(`../herdr/mods/${mod}/bars.js`, import.meta.url), "utf8"), src, `${mod}/bars.js drifted`);
});

test("a key's keycaps (shortcut.js) are one file in the two mods that show the palette's key", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/shortcut.js`, import.meta.url), "utf8");
  assert.equal(read("kit-spaces"), read("kit-tabs"), "kit-spaces/shortcut.js drifted");
});

test("putting the sidebar away and back (sidebar.js) is one file in the two mods with a button for it", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/sidebar.js`, import.meta.url), "utf8");
  assert.equal(read("kit-spaces"), read("kit-tabs"), "kit-spaces/sidebar.js drifted");
});

test("a header's colours (program.js) are one file in the mod that draws it and the one that joins a tab to it", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/program.js`, import.meta.url), "utf8");
  assert.equal(read("kit-tabs"), read("kit-pane"), "kit-tabs/program.js drifted");
});

test("the text widths (text-px.js) are one file in the two mods that fit words to a width", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/text-px.js`, import.meta.url), "utf8");
  assert.equal(read("kit-rail"), read("kit-pane"), "kit-rail/text-px.js drifted");
});

test("sayToast is one function in look.js and herdr-signals' launch.js", () => {
  const read = (f) => /export const TOASTS_SAID[^]*?\n}\n/.exec(readFileSync(new URL(`../herdr/mods/${f}`, import.meta.url), "utf8"))?.[0];
  assert.ok(read("kit-rail/look.js"));
  assert.equal(read("herdr-signals/launch.js"), read("kit-rail/look.js"));
});

test("a mod that posts notifications does it through sayToast, so kit-toast can show their words while sharing", () => {
  for (const mod of ["herdr-signals", "kit-rail", "kit-pane", "kit-preview", "kit-tabs"]) {
    const src = readFileSync(new URL(`../herdr/mods/${mod}/main.js`, import.meta.url), "utf8");
    assert.match(src, /notify as post\b/, mod);
    assert.match(src, /const notify = \(n\) => sayToast\(n, \{ shared, setShared, notify: post \}\);/, mod);
  }
});

test("the mods adapted from Herdr's own keep its licence beside them", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-spaces/LICENSE", import.meta.url), "utf8");
  for (const mod of ["kit-tabs", "kit-toast"]) assert.equal(readFileSync(new URL(`../herdr/mods/${mod}/LICENSE`, import.meta.url), "utf8"), src, mod);
});

test("kit look.js copies match kit-rail", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-rail/look.js", import.meta.url), "utf8");
  for (const mod of ["kit-pane", "kit-tabs", "kit-scenes", "kit-jump", "kit-keys", "kit-spaces", "kit-update", "kit-preview", "kit-toast"]) {
    assert.equal(readFileSync(new URL(`../herdr/mods/${mod}/look.js`, import.meta.url), "utf8"), src, `${mod}/look.js drifted`);
  }
  // The private add-ons' copies (private/mods), when private/ is there.
  for (const mod of ["kit-day"]) {
    const url = new URL(`../private/mods/${mod}/look.js`, import.meta.url);
    if (existsSync(url)) assert.equal(readFileSync(url, "utf8"), src, `private ${mod}/look.js drifted`);
  }
});
