import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { indexRecords, modelChip, recordFor } from "../herdr/mods/herdr-signals/models.js";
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
    /** The same, for an agent that has closed since: the hook's parent is a process that ends with it. */
    closed(event, fields = {}, terminal = "t7") {
      const run = `process.exit(require("node:child_process").spawnSync(process.execPath, [${JSON.stringify(script)}], { stdio: "inherit" }).status)`;
      const result = spawnSync(process.execPath, ["-e", run], {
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

test("Codex startup model reaches the chip with run_cards off", (t) => {
  const f = fixture(t, false);
  const rollout = fileURLToPath(new URL("./fixtures/codex-rollout.jsonl", import.meta.url));
  const model = () => JSON.parse(readFileSync(join(f.home, ".config", "herdr-kit", "model", "t7"), "utf8"));
  assert.equal(f.fire("SessionStart", { model: "gpt-6.2-sol" }), "");
  const rec = model();
  assert.deepEqual(
    { app: rec.app, session: rec.session, id: rec.id, name: rec.name, provider: rec.provider },
    { app: "codex", session: "session-a", id: "gpt-6.2-sol", name: null, provider: "openai" },
  );
  assert.equal(typeof rec.at, "number");
  const models = { t7: rec };
  const record = recordFor(indexRecords(models), models, "t7", "codex", f.read().session_id);
  assert.equal(modelChip(record, "codex").label, "Codex gpt-6.2-sol");
  assert.deepEqual(f.read().runs, []);
  // The model on the input wins over the rollout.
  f.fire("Stop", { model: "gpt-7", transcript_path: rollout });
  assert.equal(model().id, "gpt-7");
  f.fire("Stop", { session_id: "old-session", model: "gpt-6" });
  assert.equal(model().id, "gpt-7");
});

test("Codex hook writes no model record for a subagent or a missing rollout", (t) => {
  const f = fixture(t, false);
  const rollout = fileURLToPath(new URL("./fixtures/codex-rollout.jsonl", import.meta.url));
  const file = join(f.home, ".config", "herdr-kit", "model", "t7");
  f.fire("UserPromptSubmit", { agent_id: "sub", transcript_path: rollout });
  assert.equal(existsSync(file), false);
  f.fire("UserPromptSubmit", { transcript_path: join(f.home, "nope.jsonl") });
  f.fire("UserPromptSubmit", {});
  assert.equal(existsSync(file), false);
});

test("Codex model provider: session_meta, then the openai fallback, also when input.model is set", (t) => {
  const f = fixture(t, false);
  const model = () => JSON.parse(readFileSync(join(f.home, ".config", "herdr-kit", "model", "t7"), "utf8"));
  const turn = JSON.stringify({ type: "turn_context", payload: { model: "gpt-6.2-sol", model_provider: null } });
  // session_meta first line, large, with the provider before the bulk
  const meta = JSON.stringify({ type: "session_meta", payload: { id: "session-a", model_provider: "azure", base_instructions: { text: "x".repeat(200000) } } });
  const withMeta = join(f.home, "meta.jsonl");
  writeFileSync(withMeta, meta + "\n" + turn + "\n");
  f.fire("UserPromptSubmit", { transcript_path: withMeta });
  assert.equal(model().provider, "azure");
  assert.equal(model().id, "gpt-6.2-sol");

  // input.model set, no provider: the provider still comes from session_meta
  f.fire("Stop", { model: "gpt-7", transcript_path: withMeta });
  assert.deepEqual([model().id, model().provider], ["gpt-7", "azure"]);

  // neither names a provider: openai
  const bare = join(f.home, "bare.jsonl");
  writeFileSync(bare, JSON.stringify({ type: "session_meta", payload: { id: "session-a" } }) + "\n" + turn + "\n");
  f.fire("Stop", { transcript_path: bare });
  assert.equal(model().provider, "openai");
});

test("Codex cards off: the names file carries the rollout path and the hook's own model, and nothing else", (t) => {
  const f = fixture(t, false);
  const rollout = fileURLToPath(new URL("./fixtures/codex-rollout.jsonl", import.meta.url));
  f.fire("SessionStart", { model: "gpt-6.2-sol", transcript_path: rollout });
  const rec = f.read();
  assert.equal(rec.codex_rollout, rollout);
  assert.equal(rec.codex_model.id, "gpt-6.2-sol");
  assert.deepEqual(rec.runs, []);
  // A later event without the path keeps it.
  f.fire("UserPromptSubmit", {});
  assert.equal(f.read().codex_rollout, rollout);
});

test("Codex Stop from a superseded turn leaves the model record and codex_model alone", (t) => {
  const f = fixture(t, false);
  const model = () => JSON.parse(readFileSync(join(f.home, ".config", "herdr-kit", "model", "t7"), "utf8"));
  f.fire("UserPromptSubmit", { turn_id: "turn-b", model: "gpt-6.2-sol" });
  const before = f.read();
  const record = model();
  f.fire("Stop", { turn_id: "turn-a", model: "gpt-9" });
  assert.deepEqual(f.read(), before);
  assert.deepEqual(model(), record);
  assert.equal(f.read().codex_model.id, "gpt-6.2-sol");
});

test("Codex with run_cards on: one event writes both the model record and the cards", (t) => {
  const f = fixture(t, true);
  const model = () => JSON.parse(readFileSync(join(f.home, ".config", "herdr-kit", "model", "t7"), "utf8"));
  f.fire("Stop", { turn_id: "turn-a", model: "gpt-6.2-sol", last_assistant_message: card("where", "pwd") });
  assert.equal(model().id, "gpt-6.2-sol");
  assert.deepEqual(f.read().runs.map((r) => r.command), ["pwd"]);
  assert.equal(f.read().card, "run");
  assert.equal(f.read().codex_model.id, "gpt-6.2-sol");
});

test("Codex SessionStart with source compact and cards off still writes the file", (t) => {
  const f = fixture(t, false);
  const rollout = fileURLToPath(new URL("./fixtures/codex-rollout.jsonl", import.meta.url));
  f.fire("SessionStart", { model: "gpt-6.2-sol" });
  assert.equal(f.read().codex_rollout, null);
  assert.equal(f.fire("SessionStart", { source: "compact", model: "gpt-7", transcript_path: rollout }), "");
  assert.equal(f.read().codex_rollout, rollout);
  assert.equal(f.read().codex_model.id, "gpt-7");
});

test("Codex codex_model is kept across events that carry no model", (t) => {
  const f = fixture(t, false);
  f.fire("SessionStart", { model: "gpt-6.2-sol", model_provider: "azure" });
  const kept = f.read().codex_model;
  assert.deepEqual([kept.id, kept.provider], ["gpt-6.2-sol", "azure"]);
  f.fire("UserPromptSubmit", { turn_id: "turn-a" });
  f.fire("Stop", { turn_id: "turn-a" });
  assert.deepEqual(f.read().codex_model, kept);
});

test("Codex: a section over the rail's 8 Run cards is sent back once, naming the dropped cards", (t) => {
  const { fire, read } = fixture(t);
  const start = JSON.parse(fire("SessionStart"));
  assert.match(start.hookSpecificOutput.additionalContext, /at most 8 Run cards/i);
  fire("UserPromptSubmit", { turn_id: "turn-a", prompt: "Give me commands" });
  const many = `Ready.\n\n## Your action items\n\n${Array.from({ length: 11 }, (_, i) => card(`c${i + 1}`, `echo ${i + 1}`)).join("\n\n")}`;
  const out = JSON.parse(fire("Stop", { turn_id: "turn-a", last_assistant_message: many }));
  assert.equal(out.decision, "block");
  assert.match(out.reason, /11 Run cards/);
  assert.match(out.reason, /"c9", "c10", "c11"/);
  assert.equal(read().runs.length, 8, "the rail still shows the first 8 meanwhile");
  // Codex marks the rewrite's Stop with stop_hook_active: no second block.
  assert.equal(fire("Stop", { turn_id: "turn-a", stop_hook_active: true, last_assistant_message: many }), "");
  const eight = `Ready.\n\n## Your action items\n\n${Array.from({ length: 8 }, (_, i) => card(`c${i + 1}`, `echo ${i + 1}`)).join("\n\n")}`;
  assert.equal(fire("Stop", { turn_id: "turn-a", last_assistant_message: eight }), "");
});

// A SessionStart that never landed (a machine too busy to start node in time) used to leave the
// session without the Run card format for good, with nothing to say so.
const given = (out) => (out ? JSON.parse(out).hookSpecificOutput : null);
const marks = (f) => join(f.home, ".config", "herdr-kit", "card-rules");
const mark = (f, session = "session-a") => {
  try {
    return JSON.parse(readFileSync(join(marks(f), `codex-${session}.json`), "utf8"));
  } catch {
    return null;
  }
};

test("Codex: a SessionStart that landed is recorded, and the first prompt adds nothing", (t) => {
  const f = fixture(t);
  assert.equal(given(f.fire("SessionStart")).hookEventName, "SessionStart");
  const { agent, ...m } = mark(f);
  assert.deepEqual({ ...m, at: 0 }, { session_id: "session-a", state: "given", at: 0 });
  assert.equal(agent.pid, process.pid, "the process the hook ran for");
  assert.equal(f.fire("UserPromptSubmit", { prompt: "hi" }), "");
  f.fire("Stop", { last_assistant_message: "Done." });
  assert.equal(mark(f).state, "given");
});

test("Codex: a missed SessionStart gets the Run card format at the next prompt, once, recorded late", (t) => {
  const f = fixture(t);
  const spec = given(f.fire("SessionStart", { session_id: "session-old" })).additionalContext;
  const late = given(f.fire("UserPromptSubmit", { prompt: "hi" }));
  assert.deepEqual(late, { hookEventName: "UserPromptSubmit", additionalContext: spec });
  assert.equal(mark(f).state, "late");
  assert.equal(f.fire("UserPromptSubmit", { prompt: "more" }), "");
  f.fire("Stop", { last_assistant_message: "Done." });
  assert.equal(mark(f).state, "late");
  assert.equal(mark(f, "session-old").state, "given", "another session's mark is its own");
});

test("Codex: a Stop before any format is recorded missed, and the next prompt still gives it", (t) => {
  const f = fixture(t);
  f.fire("SessionStart", { session_id: "session-old" });
  f.fire("Stop", { last_assistant_message: "Done." });
  assert.equal(mark(f).state, "missed");
  assert.match(given(f.fire("UserPromptSubmit", { prompt: "next" })).additionalContext, /\*\*▶ Run:\*\*/);
  assert.equal(mark(f).state, "late");
});

test("Codex: a session begun before this hook was installed is taken to have the format", (t) => {
  const f = fixture(t);
  const rollout = join(f.home, "old.jsonl");
  writeFileSync(rollout, "{}\n");
  // On macOS, an mtime set before a file's birth moves its birthtime back too.
  const old = new Date(Date.now() - 365 * 86_400_000);
  utimesSync(rollout, old, old);
  assert.equal(f.fire("UserPromptSubmit", { prompt: "hi", transcript_path: rollout }), "");
  assert.equal(mark(f).state, "given");
});

test("Codex: no format and no mark with Run cards off, for a sub-agent, or for a session id that can't name a file", (t) => {
  const off = fixture(t, false);
  for (const ev of ["SessionStart", "UserPromptSubmit", "Stop"]) assert.equal(off.fire(ev, { model: "gpt-7" }), "");
  assert.equal(existsSync(marks(off)), false);
  const f = fixture(t);
  assert.equal(f.fire("UserPromptSubmit", { agent_id: "sub", prompt: "hi" }), "");
  assert.equal(f.fire("UserPromptSubmit", { session_id: "../x", prompt: "hi" }), "");
  assert.equal(existsSync(marks(f)), false);
});

test("Codex: a mark a week old goes at the next SessionStart, but a live session's is kept fresh", (t) => {
  const f = fixture(t);
  const path = (s) => join(marks(f), `codex-${s}.json`);
  const old = new Date(Date.now() - 8 * 86_400_000);
  f.fire("SessionStart");
  f.closed("SessionStart", { session_id: "session-gone" });
  utimesSync(path("session-a"), old, old);
  utimesSync(path("session-gone"), old, old);
  f.fire("UserPromptSubmit", { prompt: "still here" });
  assert.ok(statSync(path("session-a")).mtimeMs > old.getTime() + 86_400_000);
  f.fire("SessionStart", { session_id: "session-new" });
  assert.deepEqual(readdirSync(marks(f)).sort(), ["codex-session-a.json", "codex-session-new.json"]);
});

test("Codex: a session open for over a week with no prompt keeps its mark while its agent runs, and gets no second copy", (t) => {
  const f = fixture(t);
  const path = (s) => join(marks(f), `codex-${s}.json`);
  const old = new Date(Date.now() - 8 * 86_400_000);
  f.fire("SessionStart");
  utimesSync(path("session-a"), old, old);
  f.fire("SessionStart", { session_id: "session-new" });
  assert.equal(f.fire("UserPromptSubmit", { prompt: "back again" }), "");
  assert.equal(mark(f).state, "given");
  // One from before marks named their process gets it at its session's next prompt.
  const { agent, ...bare } = mark(f);
  writeFileSync(path("session-a"), JSON.stringify({ ...bare, state: "late" }));
  assert.equal(f.fire("UserPromptSubmit", { prompt: "more" }), "");
  assert.deepEqual(mark(f), { ...bare, state: "late", agent });
  // Its number given to a later process: that one isn't the agent, so the session has closed.
  const m = mark(f);
  writeFileSync(path("session-a"), JSON.stringify({ ...m, agent: { ...m.agent, started: m.agent.started - 60_000 } }));
  utimesSync(path("session-a"), old, old);
  f.fire("SessionStart", { session_id: "session-new" });
  assert.equal(mark(f), null);
});

test("Codex with run_cards off never blocks a long section", (t) => {
  const { fire } = fixture(t, false);
  const many = `## Your action items\n\n${Array.from({ length: 9 }, (_, i) => card(`c${i + 1}`, `echo ${i + 1}`)).join("\n\n")}`;
  assert.equal(fire("Stop", { turn_id: "turn-a", model: "gpt-7", last_assistant_message: many }), "");
});
