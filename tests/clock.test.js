// A stubbed clock is put back when the process ends, never in a top-level after() hook: under --test-name-pattern Node
// runs that hook before the tests it picked, so one test run by name ran on the real clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("no test file puts the clock back in a top-level after() hook", () => {
  const dir = new URL("./", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".test.js"));
  assert.deepEqual(files.filter((f) => /^(?:test\.)?after\((?:(?!^\S).|\n(?!\S))*Date\.now = /m.test(readFileSync(new URL(f, dir), "utf8"))), []);
});
