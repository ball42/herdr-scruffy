// scripts/demo/stage.py: the README shots' plan. --dry-run prints it and calls no Herdr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const stage = (...flags) => {
  const env = { ...process.env };
  delete env.HERDR_APP_HOME;
  return spawnSync("python3", ["-I", join(ROOT, "scripts/demo/stage.py"), ...flags], { encoding: "utf8", env });
};
const plan = () => JSON.parse(stage("--dry-run").stdout);

test("stage: weather-app with two Claudes first, one of them on a permission ask", () => {
  const p = plan();
  assert.equal(p[0].space, "weather-app");
  assert.equal(p[0].agents.length, 2);
  assert.ok(p[0].agents.some((a) => a.state === "blocked" && a.extra.perm));
});

test("stage: each Claude has a context reading and a model, from more than one family", () => {
  const agents = plan().flatMap((s) => s.agents);
  for (const a of agents) {
    assert.ok(Number.isInteger(a.ctx) && a.ctx >= 5 && a.ctx <= 95, `${a.title} ctx ${a.ctx}`);
    assert.match(a.model.id, /^claude-(opus|sonnet|haiku)-/, a.title);
    assert.ok(a.model.name, a.title);
  }
  assert.ok(new Set(agents.map((a) => a.model.id.split("-")[1])).size >= 2, "more than one model family");
});

test("stage: an unknown flag, or no test window named, stops before anything runs", () => {
  assert.match(stage("--preview").stderr, /unknown argument --preview \(use --dry-run\)/);
  assert.match(stage().stderr, /set HERDR_APP_HOME/);
});
