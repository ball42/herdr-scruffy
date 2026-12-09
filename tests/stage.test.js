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
  // A grid tile is about 27 columns wide in the gallery shot: longer lines wrap mid-word.
  for (const a of p[0].agents) for (const l of a.lines) assert.ok([...l].length <= 26, `${a.title}: "${l}"`);
  assert.ok(p.length >= 3);
  for (const s of p.slice(1)) assert.ok(s.agents.length >= 1, s.space);
});

test("stage --preview: each Claude has a context reading and a model", () => {
  for (const s of plan("--preview")) for (const a of s.agents) {
    assert.ok(Number.isInteger(a.ctx) && a.ctx >= 5 && a.ctx <= 95, `${a.title} ctx ${a.ctx}`);
    assert.match(a.model.id, /^(claude-(opus|sonnet|haiku)-|gpt-|gemini-)/, a.title);
    assert.ok(a.model.name, a.title);
  }
  const families = new Set(plan("--preview").flatMap((s) => s.agents.map((a) => a.model.id.split("-")[1])));
  assert.ok(families.size >= 2, "more than one model family");
});

test("stage --preview: the grid mixes providers, Claude, Codex and Antigravity", () => {
  const p = plan("--preview");
  const apps = new Set(p[0].agents.map((a) => a.app));
  assert.deepEqual([...apps].sort(), ["antigravity", "claude-code", "codex"]);
  for (const a of p.flatMap((s) => s.agents)) {
    if (a.app === "codex") assert.match(a.model.id, /^gpt-/, a.title);
    if (a.app === "claude-code") assert.match(a.model.id, /^claude-/, a.title);
    if (a.state === "blocked") assert.equal(a.app, "claude-code", `${a.title}: its card comes from Claude's hooks`);
  }
});

test("stage: the README plan is all Claude", () => {
  for (const s of plan()) for (const a of s.agents) assert.equal(a.app, "claude-code", a.title);
});

test("stage: the README plan is unchanged, weather-app with two first", () => {
  const p = plan();
  assert.equal(p[0].space, "weather-app");
  assert.equal(p[0].agents.length, 2);
});
