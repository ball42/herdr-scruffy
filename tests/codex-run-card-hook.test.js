import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildModel } from "../herdr/mods/herdr-signals/model.js";
import { resolveNames } from "../herdr/mods/herdr-signals/names.js";

const script = fileURLToPath(new URL("../codex/run-card-hook.mjs", import.meta.url));
const card = (label, command, step = "") => `**▶ Run${step}:** ${label}\n\n\`\`\`sh\n${command}\n\`\`\``;

function fixture(t, enabled = true) {
  const home = mkdtempSync(join(tmpdir(), "codex-run-cards-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const kit = join(home, ".config", "herdr-kit");
  const file = join(kit, "names", "t7.json");
  mkdirSync(kit, { recursive: true });
  writeFileSync(join(kit, "config.json"), JSON.stringify({ run_cards: enabled }));
  return {
    home,
    ran(id, exit, terminal = "t7") {
      mkdirSync(join(kit, "runstate"), { recursive: true });
      writeFileSync(join(kit, "runstate", `${terminal}-${id}.json`), JSON.stringify({ state: "done", exit }));
    },
    fire(event, fields = {}, terminal = "t7") {
      const result = spawnSync(process.execPath, [script], {
        env: { ...process.env, HOME: home, HC_TERMINAL_ID: terminal },
        input: JSON.stringify({ hook_event_name: event, session_id: "session-a", ...fields }),
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    },
    read: () => JSON.parse(readFileSync(file, "utf8")),
  };
}

test("Codex publishes numbered Run cards to the existing rail model", (t) => {
  const { fire, read } = fixture(t);
  const start = JSON.parse(fire("SessionStart"));
  assert.match(start.hookSpecificOutput.additionalContext, /\*\*▶ Run:\*\*/);
  fire("UserPromptSubmit", { turn_id: "turn-a", prompt: "Give me commands" });
  assert.equal(fire("Stop", {
    turn_id: "turn-a",
    transcript_path: null,
    last_assistant_message: `The build is ready.\n\n## Your action items\n\n${card("first", "pwd", " 1/2")}\n\n${card("second", "ls", " 2/2")}`,
  }), "");

  const agents = [{ address: "t7", tab: "tab", space: "space", status: "done" }];
  const { names } = resolveNames({ setByUs: {}, tabSeen: {} }, { agents, files: { t7: read() }, now: Date.now() });
  const row = buildModel(agents, names, {}, "space").agents[0];
  assert.equal(row.card, "run");
  assert.equal(row.said, "The build is ready.");
  assert.deepEqual(row.runs.map(({ command, step, of }) => [command, step, of]), [["pwd", 1, 2], ["ls", 2, 2]]);

  fire("SessionStart", { source: "compact" });
  fire("UserPromptSubmit", { agent_id: "subagent", prompt: "Subagent task" });
  assert.deepEqual(read().runs.map((r) => r.id), row.runs.map((r) => r.id));

  fire("UserPromptSubmit", { turn_id: "turn-b", prompt: '[herdr-kit] ▶ Run finished: "first" exited 0.' });
  assert.deepEqual(read().runs.map((r) => r.id), row.runs.map((r) => r.id));
  fire("Stop", { turn_id: "turn-b", last_assistant_message: card("next", "git status") });
  assert.deepEqual(read().runs.map((r) => r.command), ["pwd", "ls", "git status"]);

  fire("UserPromptSubmit", { turn_id: "turn-c", prompt: "New task" });
  fire("Stop", { turn_id: "turn-b", last_assistant_message: card("old", "cal") });
  assert.deepEqual(read().runs.map((r) => r.command), ["pwd", "ls", "git status"]);
  fire("Stop", { turn_id: "turn-c", last_assistant_message: null });
  assert.deepEqual(read().runs.map((r) => r.command), ["pwd", "ls", "git status"]);
  assert.equal(read().card, "run");
  fire("SessionStart", { session_id: "session-b" });
  fire("Stop", { turn_id: "turn-c", last_assistant_message: card("old", "pwd") });
  assert.equal(read().session_id, "session-b");
  assert.deepEqual(read().runs, []);
});

test("Codex Run cards stay across turns until they run clean or the session ends", (t) => {
  const { fire, read, ran } = fixture(t);
  fire("SessionStart");
  fire("UserPromptSubmit", { turn_id: "turn-a", prompt: "Give me commands" });
  fire("Stop", { turn_id: "turn-a", last_assistant_message: `${card("build", "make")}\n\n${card("check", "make check")}` });
  const [build, check] = read().runs.map((r) => r.id);

  // A second turn whose reply has no cards leaves the first turn's cards.
  fire("UserPromptSubmit", { turn_id: "turn-b", prompt: "Explain the build" });
  assert.deepEqual(read().runs.map((r) => r.id), [build, check]);
  assert.equal(read().card, "run");
  fire("Stop", { turn_id: "turn-b", last_assistant_message: "It compiles the sources." });
  assert.deepEqual(read().runs.map((r) => r.id), [build, check]);
  assert.equal(read().card, "run");

  // A third turn without a section adds its own card after the kept ones; one
  // posted again unchanged keeps its place and id.
  fire("UserPromptSubmit", { turn_id: "turn-c", prompt: "And tests?" });
  fire("Stop", { turn_id: "turn-c", last_assistant_message: `${card("test", "npm test")}\n\n${card("build", "make")}` });
  const runs = read().runs;
  assert.deepEqual(runs.map((r) => r.command), ["make", "make check", "npm test"]);
  assert.equal(runs[0].id, build);

  // A card that ran with exit 0 goes at the next real prompt; one that failed stays.
  const ids = Object.fromEntries(runs.map((r) => [r.command, r.id]));
  ran(ids["make check"], 0);
  ran(ids["npm test"], 1);
  fire("UserPromptSubmit", { turn_id: "turn-d", prompt: '[herdr-kit] ▶ Run finished: "check" exited 0.' });
  assert.deepEqual(read().runs.map((r) => r.command), ["make", "make check", "npm test"]);
  fire("Stop", { turn_id: "turn-d", last_assistant_message: "The check passed." });
  fire("UserPromptSubmit", { turn_id: "turn-e", prompt: "Next" });
  assert.deepEqual(read().runs.map((r) => r.command), ["make", "npm test"]);

  // The session ending clears them.
  fire("SessionStart", { session_id: "session-b" });
  assert.deepEqual(read().runs, []);
  assert.equal(read().card, null);
});

test("Codex hook does nothing when disabled or outside Herdr", (t) => {
  for (const [enabled, terminal] of [[false, "t7"], [true, ""], [true, "../t7"]]) {
    const { fire, read } = fixture(t, enabled);
    assert.equal(fire("SessionStart", {}, terminal), "");
    assert.throws(read, { code: "ENOENT" });
  }
});

test("A Codex action items section is the whole open set: a card it leaves out goes", (t) => {
  const { fire, read } = fixture(t);
  fire("SessionStart");
  fire("UserPromptSubmit", { turn_id: "turn-a", prompt: "Give me commands" });
  fire("Stop", { turn_id: "turn-a", last_assistant_message: `## Your action items\n\n${card("archive", "make archive", " 1/2")}\n\n${card("upload", "make upload", " 2/2")}` });
  assert.equal(read().runs.length, 2);
  fire("UserPromptSubmit", { turn_id: "turn-b", prompt: "The archive is blocked" });
  fire("Stop", { turn_id: "turn-b", last_assistant_message: `## Your action items\n\n${card("deploy", "make deploy")}` });
  assert.deepEqual(read().runs.map((r) => r.label), ["deploy"]);
});

test("A matching Run card in another terminal does not clear this one", (t) => {
  const { fire, ran, read } = fixture(t);
  fire("SessionStart");
  fire("UserPromptSubmit", { turn_id: "first", prompt: "Show me the command" });
  fire("Stop", {
    turn_id: "first",
    last_assistant_message: `## Your action items\n\n${card("Location", "pwd")}`,
  });
  const [run] = read().runs;
  ran(run.id, 0, "t8");
  fire("UserPromptSubmit", { turn_id: "second", prompt: "Keep going" });
  assert.deepEqual(read().runs, [run]);
});
