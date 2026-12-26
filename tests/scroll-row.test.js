// The row a scroll key brings into view, in the key sheet, the update dialog and a Run card's preview: an arrow moves
// the list a row at least, from any place the wheel can leave it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./support/gpui-stub.js";
import { scrollRow } from "../herdr/mods/kit-keys/scroll-row.js";
import { buildSheet, flatten, heightsOf } from "../herdr/mods/kit-keys/keys.js";
import { bodyRows, rowHeights as updateHeights } from "../herdr/mods/kit-update/update.js";

const { previewRows, rowHeights: previewHeights } = await import("../herdr/mods/kit-preview/preview.js");
const change = (n) => ({ text: "x".repeat(n), pr: null });
const LISTS = {
  "the update dialog": updateHeights(bodyRows({
    kind: "ready", steps: [], groups: [60, 10, 130, 200, 20].map((n, i) => ({ name: `v${i}`, changes: [change(n), change(12), change(n * 2), change(30)] })),
  })),
  "a Run card's preview": previewHeights(previewRows([1, 2, 3, 4].map((step) => ({ step, of: 4, label: `Step ${step}`, command: ["cd ~/x", "make " + "y".repeat(90 * step), "", "make test", "true"].join("\n") })))),
  "the key sheet": heightsOf(flatten(buildSheet([]))),
};

/** Where the list is after `key`, pressed at `offset`: Herdr moves a revealed row the least it can. `zoom` is Herdr's. */
function after(key, heights, offset, viewport, zoom = 1) {
  const real = heights.map((h) => h * zoom);
  const content = real.reduce((a, b) => a + b, 0);
  const row = scrollRow(key, heights, { offset, viewport, content });
  const top = real.slice(0, row).reduce((a, b) => a + b, 0);
  if (top < offset) return top;
  return Math.max(offset, top + real[row] - viewport);
}

test("one arrow press moves the list a row or more from any offset, short of its ends, in all three", () => {
  for (const [name, heights] of Object.entries(LISTS)) for (const zoom of [1, 1.25]) {
    const viewport = 220 * zoom;
    const end = heights.reduce((a, b) => a + b, 0) * zoom - viewport;
    const least = Math.min(...heights) * zoom;
    assert.ok(end > 2 * least, `${name} scrolls`);
    for (let from = 0; from <= end; from++) {
      const down = after("down", heights, from, viewport, zoom) - from;
      assert.ok(down >= Math.min(least, end - from) - 1, `${name}: down from ${from} moved ${down}`);
      const up = from - after("up", heights, from, viewport, zoom);
      assert.ok(up >= Math.min(least, from) - 1, `${name}: up from ${from} moved ${up}`);
    }
  }
});

test("the rows of the ticket: 30 px each in a 400 px window, from 15 px down", () => {
  const rows = Array(40).fill(30);
  assert.ok(after("down", rows, 15, 400) - 15 >= 30);
  assert.ok(15 + 300 - after("up", rows, 315, 400) >= 30);
});

test("a key that doesn't scroll, or a list with nothing in it, gives no row", () => {
  const area = { offset: 0, viewport: 100, content: 300 };
  for (const key of ["enter", "tab", "toString", ""]) assert.equal(scrollRow(key, [100, 100, 100], area), null, key);
  for (const key of ["down", "home", "end"]) assert.equal(scrollRow(key, [], { offset: 0, viewport: 0, content: 0 }), null, key);
});

test("scroll-row.js is one file: every mod that scrolls with it has the same copy", () => {
  const read = (mod) => readFileSync(new URL(`../herdr/mods/${mod}/scroll-row.js`, import.meta.url), "utf8");
  for (const mod of ["kit-update", "kit-preview"]) assert.equal(read(mod), read("kit-keys"), `copy kit-keys/scroll-row.js over ${mod}/scroll-row.js`);
});
