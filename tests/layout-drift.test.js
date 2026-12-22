import { test } from "node:test";
import assert from "node:assert/strict";
import { LAYOUT_NOTE, canonical, layoutChanged } from "../herdr/mods/herdr-signals/layout.js";

const main = '{"id":"root","type":"column","children":[{"id":"status","type":"block"}]}';

test("layout: same content, other key order or spacing, is not a change", () => {
  assert.equal(layoutChanged(main, canonical(JSON.parse(main))), false);
  assert.equal(layoutChanged('{ "type": "column", "children": [{"type":"block","id":"status"}], "id": "root" }', main), false);
});

test("layout: a real change is flagged", () => {
  assert.equal(layoutChanged('{"id":"root","type":"row","children":[]}', main), true);
  assert.equal(layoutChanged('{"id":"root","type":"column","children":[{"id":"status","type":"block"},{"id":"x"}]}', main), true);
});

test("layout: missing or unreadable files are never flagged", () => {
  assert.equal(layoutChanged(main, null), false, "installed before the check existed");
  assert.equal(layoutChanged(null, main), false);
  assert.equal(layoutChanged('{"id":', main), false, "half-written main.json");
});

test("layout: canonical sorts keys at every level and keeps array order", () => {
  assert.equal(canonical({ b: [2, { d: 1, c: 0 }], a: null }), '{"a":null,"b":[2,{"c":0,"d":1}]}');
  assert.match(LAYOUT_NOTE, /install\.sh/);
});

test("windowLate: only the time past one poll counts, and only inside the pass", async () => {
  const { windowLate } = await import("../herdr/mods/herdr-signals/layout.js");
  assert.equal(windowLate(null, 1000, 5000, 2000), 0, "no earlier look");
  assert.equal(windowLate(1000, 1000, 3000, 2000), 0, "on time");
  assert.equal(windowLate(1000, 1000, 21_000, 2000), 18_000);
  assert.equal(windowLate(1000, 11_000, 21_000, 2000), 8000, "the stretch before the pass began isn't its own");
  assert.equal(windowLate(9000, 1000, 5000, 2000), 0, "a clock set back");
});

test("recoveredAppend: appends, caps at 10, migrates an old object, ignores junk", async () => {
  const { recoveredAppend, RECOVERED_KEEP } = await import("../herdr/mods/herdr-signals/layout.js");
  const r = (n) => ({ at: n, stuck: "poll", ran_ms: 1 });
  assert.deepEqual(recoveredAppend(undefined, r(1)), [r(1)]);
  assert.deepEqual(recoveredAppend([r(1)], r(2)), [r(1), r(2)]);
  assert.deepEqual(recoveredAppend(r(1), r(2)), [r(1), r(2)]);
  assert.deepEqual(recoveredAppend(["x", null, 5, [1], r(1)], r(2)), [r(1), r(2)]);
  assert.deepEqual(recoveredAppend("junk", r(2)), [r(2)]);
  let list;
  for (let i = 1; i <= 13; i++) list = recoveredAppend(list, r(i));
  assert.equal(list.length, RECOVERED_KEEP);
  assert.equal(list[0].at, 4);
  assert.equal(list[9].at, 13);
});
