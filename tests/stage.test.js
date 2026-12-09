// scripts/demo/stage.py: the README plan, and --preview's six Claudes in one
// space for the gallery grid. --dry-run prints the plan and calls no Herdr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const plan = (...flags) => {
  const env = { ...process.env };
  delete env.HERDR_APP_HOME;
  return JSON.parse(execFileSync("python3", ["-I", join(ROOT, "scripts/demo/stage.py"), ...flags, "--dry-run"], { encoding: "utf8", env }));
};

test("stage --preview: six Claudes in weather-app, every state", () => {
  const p = plan("--preview");
  assert.equal(p[0].space, "weather-app");
  const states = p[0].agents.map((a) => a.state).sort();
  assert.deepEqual(states, ["blocked", "blocked", "done", "idle", "working", "working"]);
  const blocked = p[0].agents.filter((a) => a.state === "blocked");
  assert.ok(blocked.some((a) => a.extra.perm), "one permission ask");
  assert.ok(blocked.some((a) => a.extra.card === "decide"), "one decide card");
});

test("stage --preview: no empty tile, and more spaces follow", () => {
  const p = plan("--preview");
  for (const a of p[0].agents) assert.ok(a.lines.length >= 6, `${a.title}: ${a.lines.length} lines`);
  assert.ok(p.length >= 3);
  for (const s of p.slice(1)) assert.ok(s.agents.length >= 1, s.space);
});

test("stage: the README plan is unchanged, weather-app with two first", () => {
  const p = plan();
  assert.equal(p[0].space, "weather-app");
  assert.equal(p[0].agents.length, 2);
});
