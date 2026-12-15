// The CI workflows use action versions whose own code runs on Node 24: GitHub
// deprecated Node 20 for actions, and an older major puts a warning on every run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../.github/workflows/", import.meta.url);
const flows = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)).map((f) => [f, readFileSync(new URL(f, DIR), "utf8")]);

// The first major of each action whose action.yml says `using: node24`.
const NODE24 = { "actions/checkout": 5, "actions/setup-node": 5 };

test("every action a workflow uses runs on Node 24", () => {
  const uses = flows.flatMap(([f, t]) => [...t.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)].map((m) => [f, m[1]]));
  assert.ok(uses.length > 0);
  for (const [f, use] of uses) {
    const [, name, major] = use.match(/^([^@]+)@v(\d+)/) ?? [];
    assert.ok(NODE24[name], `${f}: ${use} isn't in NODE24; check its action.yml, then add it`);
    assert.ok(Number(major) >= NODE24[name], `${f}: ${use} targets a deprecated Node; use v${NODE24[name]} or newer`);
  }
});

// Without Pillow the gallery picture's drawing test skips, and a stale preview.png passes.
test("the test workflow installs Pillow before npm test", () => {
  const t = flows.find(([f]) => f === "test.yml")[1];
  const pillow = t.search(/^\s*run: python3 -m pip install .*\bPillow\b/m);
  assert.ok(pillow > 0 && pillow < t.search(/^\s*- run: npm test$/m));
});
