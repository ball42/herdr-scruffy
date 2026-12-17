// The repo is a Claude Code plugin marketplace: a gallery install (herdr/RECIPE.md) gets the
// name hook through /plugin install, the same hook on the same events install.sh adds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEvent } from "../scripts/merge-config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

test("the marketplace lists one plugin, the repo itself", () => {
  const m = json(".claude-plugin/marketplace.json");
  assert.equal(m.name, "scruffyherdr");
  assert.ok(m.owner?.name);
  assert.deepEqual(m.plugins.map((p) => [p.name, p.source]), [["scruffyherdr", "./"]]);
  const p = json(".claude-plugin/plugin.json");
  assert.equal(p.name, "scruffyherdr");
  for (const k of ["homepage", "repository"]) assert.ok(p[k].endsWith("/herdr-scruffy"), k);
});

test("the plugin's hooks are install.sh's name hook: same script, same events, same fields", () => {
  const sh = readFileSync(join(ROOT, "install.sh"), "utf8");
  const events = sh.match(/^NAME_EVENTS=(.+)$/m)[1].split(",").map(parseEvent);
  const { hooks } = json("hooks/hooks.json");
  assert.deepEqual(Object.keys(hooks).sort(), events.map(({ ev }) => ev).sort());
  for (const { ev, async, timeout, onFailure, matcher } of events) {
    const h = { type: "command", command: 'node "${CLAUDE_PLUGIN_ROOT}/claude/name-hook.mjs"', async };
    if (timeout !== null) h.timeout = timeout;
    if (onFailure !== null) h.onFailure = onFailure;
    assert.deepEqual(hooks[ev], [{ ...(matcher ? { matcher } : {}), hooks: [h] }], ev);
  }
  assert.ok(existsSync(join(ROOT, "claude/name-hook.mjs")));
});

test("the recipe and the install page send gallery users to /plugin install", () => {
  for (const f of ["herdr/RECIPE.md", "docs/install.md"]) {
    const t = readFileSync(join(ROOT, f), "utf8");
    assert.ok(t.includes("/plugin marketplace add ball42/herdr-scruffy"), f);
    assert.match(t, /\/plugin install scruffyherdr@scruffyherdr/, f);
  }
});

// The kit was called scruffyherdr first. That name stays where installed copies look for it: the
// plugin's ID, the old layout file and the status line wrapper's mark (CLAUDE.md, The old name).
test("the old name is only where a machine reads it", () => {
  const r = spawnSync("git", ["grep", "--no-color", "-l", "scruffyherdr", "--", ":!tests"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split("\n").sort(), [
    ".claude-plugin/marketplace.json", ".claude-plugin/plugin.json", "CLAUDE.md", "claude/statusline.mjs", "docs/addons.md", "docs/install.md",
    "herdr/RECIPE.md", "herdr/mods/herdr-signals/scenes.js", "install.sh", "scripts/make-layout.js", "scripts/merge-config.js",
  ]);
  for (const f of ["docs/install.md", "herdr/RECIPE.md", "docs/addons.md"]) {
    for (const line of readFileSync(join(ROOT, f), "utf8").split("\n").filter((l) => l.includes("scruffyherdr"))) assert.match(line, /plugin/, f);
  }
});
