import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { dropCd, summarizeAsk, summarizeTool, truncate } from "../claude/titles.js";
import { acquireLock } from "../claude/lock.js";
import { spawnTimed } from "./support/cpu-clock.mjs";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "claude", "name-hook.mjs");
const lone = /[\ud800-\udbff](?![\udc00-\udfff])/;

function setup(lines = []) {
  const home = mkdtempSync(join(tmpdir(), "hk-"));
  const transcript = join(home, "t.jsonl");
  writeFileSync(transcript, lines.join("\n") + "\n");
  const names = join(home, ".config", "herdr-kit", "names");
  const opts = (event, extra) => ({
    input: JSON.stringify({ hook_event_name: event, session_id: "s1", transcript_path: transcript, ...extra }),
    env: { PATH: process.env.PATH, HOME: home, HC_TERMINAL_ID: "t1" },
  });
  const run = (event, extra = {}) => spawnSync(process.execPath, [HOOK], opts(event, extra));
  const timed = (event, extra = {}) => spawnTimed(HOOK, opts(event, extra));
  const read = () => JSON.parse(readFileSync(join(names, "t1.json"), "utf8"));
  return { home, names, run, timed, read, transcript };
}

test("summarizeAsk picks the first field, squashes and cuts at 80", () => {
  assert.equal(summarizeAsk("Bash", { command: "curl  -sI\n https://example.com" }), "Bash: curl -sI https://example.com");
  assert.equal(summarizeAsk("WebFetch", { url: "https://x.dev" }), "WebFetch: https://x.dev");
  assert.equal(summarizeAsk("Mystery", {}), "Mystery");
  assert.equal(summarizeAsk("AskUserQuestion", { questions: [{ question: "How should\n these fit?" }, { question: "b" }] }), "How should these fit?");
  assert.equal(summarizeAsk("AskUserQuestion", { questions: [] }), "AskUserQuestion");
  const t = summarizeAsk("Bash", { command: "x".repeat(200) });
  assert.equal(Array.from(t).length, 80);
  assert.ok(t.endsWith("…"));
});

test("summarizeTool uses basenames and a 40-char command", () => {
  assert.equal(summarizeTool("Edit", { file_path: "/a/b/grid.js" }), "Edit grid.js");
  assert.equal(summarizeTool("Bash", { command: "npm test" }), "Bash: npm test");
  assert.equal(summarizeTool("Bash", { command: "y".repeat(100) }), `Bash: ${"y".repeat(40)}`);
  assert.equal(summarizeTool("Grep", { pattern: "x" }), "Grep");
  assert.ok(Array.from(summarizeTool("Read", { file_path: "/" + "f".repeat(100) })).length <= 60);
});

test("truncate never splits a surrogate pair", () => {
  const t = truncate("😀".repeat(100), 5);
  assert.equal(t, "😀😀😀😀…");
  assert.ok(!lone.test(t));
});

test("PermissionRequest sets ask, which stays while another tool runs; PreToolUse sets tool", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "curl -sI https://example.com" } });
  assert.equal(h.read().ask.text, "Bash: curl -sI https://example.com");
  h.run("PreToolUse", { tool_name: "Edit", tool_input: { file_path: "/x/grid.js" } });
  const f = h.read();
  assert.equal(f.ask.text, "Bash: curl -sI https://example.com");
  assert.equal(f.tool.text, "Edit grid.js");
});

test("PermissionRequest records a Bash description in perm, and only for Bash", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "npm test", description: "Run tests" } });
  assert.deepEqual(h.read().perm, { tool: "Bash", detail: "npm test", description: "Run tests" });
  h.run("Interrupt"); // answered: the next one is on screen
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.deepEqual(h.read().perm, { tool: "Bash", detail: "ls" });
  h.run("Interrupt");
  h.run("PermissionRequest", { tool_name: "Write", tool_input: { file_path: "/a/b.js", description: "x" } });
  assert.deepEqual(h.read().perm, { tool: "Write", detail: "/a/b.js" });
});

// Code Mode (CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1): a script's shell calls reach the
// hooks as Bash, with the script's folder in front and no description of their own.
test("dropCd takes one leading cd <folder> && off, quoted or not", () => {
  assert.equal(dropCd("cd '/private/tmp/x/w-perm' && touch out2/done.txt"), "touch out2/done.txt");
  assert.equal(dropCd("cd 'out2' && npm init -y"), "npm init -y");
  assert.equal(dropCd("cd /a/b && ls"), "ls");
  assert.equal(dropCd('cd "/a b" && ls'), "ls");
  assert.equal(dropCd("cd 'it'\\''s' && ls"), "ls");
  assert.equal(dropCd("cd 'a' && cd 'b' && ls"), "cd 'b' && ls", "only one");
  assert.equal(dropCd("cd x"), "cd x");
  assert.equal(dropCd("cd x &&"), "cd x &&", "nothing after it: kept whole");
  assert.equal(dropCd("npm test && cd x && ls"), "npm test && cd x && ls");
  assert.equal(dropCd("cd a; rm -rf b"), "cd a; rm -rf b");
  // A path that runs or writes anything stays in view.
  for (const c of ["cd $(x) && ls", "cd `x` && ls", 'cd "$HOME" && ls', 'cd "`x`" && ls', "cd x>f && ls", "cd $HOME && ls"]) {
    assert.equal(dropCd(c), c, c);
  }
  assert.equal(dropCd("cd '$(x)' && ls"), "ls", "nothing expands in single quotes");
});

test("summaries of a Code Mode Bash call drop the folder", () => {
  const command = "cd '/home/dev/src/some-long-repository' && touch out2/done.txt";
  assert.equal(summarizeTool("Bash", { command }), "Bash: touch out2/done.txt");
  assert.equal(summarizeAsk("Bash", { command }), "Bash: touch out2/done.txt");
  assert.equal(summarizeAsk("WebFetch", { url: "cd x && y" }), "WebFetch: cd x && y", "only a command");
});

test("Code Mode: a Bash permission with no description borrows the script's", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("UserPromptSubmit", { prompt: "make out2" });
  h.run("PreToolUse", { tool_name: "REPL", tool_input: { code: "await $`mkdir out2`;", description: "Create out2, npm init, touch done.txt" } });
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "mkdir out2" } });
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "cd 'out2' && npm init -y" } });
  let f = h.read();
  assert.deepEqual(f.perm, { tool: "Bash", detail: "cd 'out2' && npm init -y", description: "Create out2, npm init, touch done.txt" });
  assert.equal(f.ask.text, "Bash: npm init -y");
  // The command's own description still wins.
  h.run("Interrupt"); // each prompt here is answered before the next
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls", description: "List" } });
  assert.equal(h.read().perm.description, "List");
  // A later script's description replaces it; other tools never borrow it.
  h.run("PreToolUse", { tool_name: "REPL", tool_input: { code: "1", description: "Second script" } });
  h.run("Interrupt");
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "cd '/private/tmp/w' && touch out2/done.txt" } });
  assert.equal(h.read().perm.description, "Second script");
  h.run("Interrupt");
  h.run("PermissionRequest", { tool_name: "Write", tool_input: { file_path: "/a/b.js" } });
  assert.deepEqual(h.read().perm, { tool: "Write", detail: "/a/b.js" });
  // A script left running past Stop keeps it; the user's next prompt clears it.
  h.run("Stop", { last_assistant_message: "Started it." });
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "touch x" } });
  assert.equal(h.read().perm.description, "Second script");
  h.run("UserPromptSubmit", { prompt: "next" });
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "touch y" } });
  f = h.read();
  assert.deepEqual(f.perm, { tool: "Bash", detail: "touch y" });
  assert.equal(f.script, null);
});

test("Code Mode: Poll, the wait beside a script, keeps what the script asked", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("PreToolUse", { tool_name: "REPL", tool_input: { code: "ask()", description: "Ask where" } });
  const questions = [{ header: "Where", question: "Where?", options: [{ label: "Here" }, { label: "There" }] }];
  h.run("PreToolUse", { tool_name: "AskUserQuestion", tool_input: { questions } });
  const asked = h.read();
  assert.equal(asked.menu.questions[0].options.length, 2);
  h.run("PreToolUse", { tool_name: "Poll", tool_input: {} });
  assert.deepEqual(h.read(), asked, "the question keeps its options");
  // A permission prompt from the script survives it too.
  h.run("PostToolUse", { tool_name: "AskUserQuestion", tool_input: { questions } });
  assert.equal(h.read().menu, null, "its answer ends the question");
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "touch x" } });
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "touch x" } });
  const blocked = h.read();
  h.run("PreToolUse", { tool_name: "Poll", tool_input: {} });
  assert.deepEqual(h.read(), blocked, "the permission prompt keeps its command");
});

test("Code Mode: a REPL with no description leaves the last one", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("PreToolUse", { tool_name: "REPL", tool_input: { code: "1", description: "First" } });
  h.run("PreToolUse", { tool_name: "REPL", tool_input: { code: "2" } });
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(h.read().perm.description, "First");
});

test("Stop clears tool and ask", () => {
  const h = setup([JSON.stringify({ type: "user" })]);
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  h.run("Stop");
  const f = h.read();
  assert.equal(f.tool, null);
  assert.equal(f.ask, null);
});

test("SessionStart deletes names files older than 7 days, keeps the current one", () => {
  const h = setup();
  mkdirSync(h.names, { recursive: true });
  const old = join(h.names, "old.json");
  const cur = join(h.names, "t1.json");
  const fresh = join(h.names, "fresh.json");
  for (const p of [old, cur, fresh]) writeFileSync(p, "{}");
  const past = new Date(Date.now() - 8 * 24 * 3600 * 1000);
  utimesSync(old, past, past);
  utimesSync(cur, past, past);
  h.run("SessionStart");
  assert.equal(existsSync(old), false);
  assert.equal(existsSync(fresh), true);
  assert.equal(existsSync(cur), true);
});

test("a surrogate pair is never split in the hook text", () => {
  const h = setup();
  h.run("PermissionRequest", { tool_name: "Bash", tool_input: { command: "😀".repeat(100) } });
  const text = h.read().ask.text;
  assert.equal(Array.from(text).length, 80);
  assert.ok(!lone.test(text));
});

test("gitBranch reads the branch from a repo and from a worktree", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { gitBranch } = await import("../claude/git.js");
  const root = mkdtempSync(join(tmpdir(), "gb-"));
  mkdirSync(join(root, "repo/.git/worktrees/wt"), { recursive: true });
  mkdirSync(join(root, "repo/sub"), { recursive: true });
  mkdirSync(join(root, "wt"));
  writeFileSync(join(root, "repo/.git/HEAD"), "ref: refs/heads/feat/ACME-359\n");
  writeFileSync(join(root, "repo/.git/worktrees/wt/HEAD"), "ref: refs/heads/ACME-1949-x\n");
  writeFileSync(join(root, "wt/.git"), `gitdir: ${join(root, "repo/.git/worktrees/wt")}\n`);
  assert.equal(gitBranch(join(root, "repo/sub")), "feat/ACME-359");
  assert.equal(gitBranch(join(root, "wt")), "ACME-1949-x");
  assert.equal(gitBranch(root), null);
});

// The hook's own CPU time, not the clock on the wall: a busy machine can hold any
// process up for seconds. It takes about 10 ms, and under 30 on a starved efficiency core.
test("a first prompt on a long transcript takes the hook under 200 ms of work", () => {
  // First sight of the session reads the whole transcript once: give it ~4 MB.
  const line = JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "x".repeat(2000) }] } });
  const h = setup([JSON.stringify({ type: "custom-title", customTitle: "Night Shift" }), ...Array(2000).fill(line)]);
  const r = h.timed("UserPromptSubmit", { prompt: "go" });
  assert.equal(r.status, 0);
  assert.equal(h.read().name, "Night Shift");
  assert.ok(r.cpuMs < 200, `took ${Math.round(r.cpuMs)} ms of CPU`);
});

test("install runs the name hook async on every event but SessionEnd and Interrupt, so Claude never waits on it mid-session", () => {
  const sh = readFileSync(join(dirname(HOOK), "..", "install.sh"), "utf8");
  const events = sh.match(/^NAME_EVENTS=(.+)$/m)[1].split(",");
  assert.deepEqual(events.map((e) => e.split(":")[0]), ["SessionStart", "UserPromptSubmit", "Stop", "Notification", "PermissionRequest", "PreToolUse", "PostToolUse", "Interrupt", "SubagentStart", "SubagentStop", "SessionEnd"]);
  // After a tool, only a question's answer matters: any other tool would start node for nothing.
  assert.ok(events.includes("PostToolUse:async:timeout=5:matcher=AskUserQuestion"));
  // SessionEnd waits: an async hook can die with the Claude that is leaving. Claude Code ignores async on
  // Interrupt, and the next prompt can be sent while it runs.
  for (const e of events.filter((x) => !/^(SessionEnd|Interrupt)\b/.test(x))) assert.match(e, /^\w+:async(:|$)/, `${e} is synchronous`);
});

// Under Code Mode, a PreToolUse hook that doesn't finish refuses the tool call.
test("install gives the name hook's PreToolUse and PermissionRequest a 5 s timeout that lets the call go ahead", () => {
  const sh = readFileSync(join(dirname(HOOK), "..", "install.sh"), "utf8");
  const events = sh.match(/^NAME_EVENTS=(.+)$/m)[1].split(",");
  for (const ev of ["PreToolUse", "PermissionRequest"]) {
    assert.ok(events.includes(`${ev}:async:timeout=5:onFailure=continue`), ev);
  }
});

test("a prompt stamps prompt_at, and the rest of the turn keeps it", () => {
  const h = setup();
  const before = Date.now();
  h.run("UserPromptSubmit", { prompt: "go" });
  const at = h.read().prompt_at;
  assert.ok(at >= before);
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  h.run("Stop", { last_assistant_message: "Done." });
  assert.equal(h.read().prompt_at, at);
});

test("Stop stamps stop_at and resets sub-agents; a new prompt keeps the stamp", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("SubagentStart", { agent_id: "a1", agent_type: "Explore" });
  assert.equal(h.read().subagents.length, 1);
  const before = Date.now();
  h.run("Stop", { last_assistant_message: "done" });
  const f = h.read();
  assert.ok(f.stop_at >= before);
  assert.deepEqual(f.subagents, []);
  h.run("UserPromptSubmit", { prompt: "go" });
  assert.equal(h.read().stop_at, f.stop_at);
});

test("Stop records the cache's lifetime from the transcript; a turn that doesn't say keeps it, a new session drops it", () => {
  const reply = (m5, h1) => JSON.stringify({ type: "assistant", message: { usage: { cache_creation: { ephemeral_5m_input_tokens: m5, ephemeral_1h_input_tokens: h1 } } } });
  const h = setup([reply(0, 900)]);
  h.run("SessionStart");
  assert.equal(h.read().cache_minutes, null);
  h.run("Stop", { last_assistant_message: "done" });
  assert.equal(h.read().cache_minutes, 60);
  writeFileSync(h.transcript, reply(0, 0) + "\n");
  h.run("UserPromptSubmit", { prompt: "go" });
  h.run("Stop", { last_assistant_message: "done" });
  assert.equal(h.read().cache_minutes, 60);
  writeFileSync(h.transcript, reply(900, 0) + "\n");
  h.run("Stop", { last_assistant_message: "done" });
  assert.equal(h.read().cache_minutes, 5);
  h.run("SubagentStart", { session_id: "s2", agent_id: "b1" });
  assert.equal(h.read().cache_minutes, null);
});

test("SubagentStart and SubagentStop track ids, print nothing and exit 0", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("SubagentStart", { agent_id: "a1" });
  const r = h.run("SubagentStart", { agent_id: "a2" });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.length, 0);
  assert.deepEqual(h.read().subagents.map((s) => s.id), ["a1", "a2"]);
  h.run("SubagentStop", { agent_id: "a1" });
  assert.deepEqual(h.read().subagents.map((s) => s.id), ["a2"]);
  h.run("SubagentStop", { agent_id: "nope" });
  assert.deepEqual(h.read().subagents.map((s) => s.id), ["a2"]);
  // a sub-agent's own tool call (agent_id set) leaves the list alone
  h.run("PreToolUse", { agent_id: "a2", tool_name: "Bash", tool_input: { command: "ls" } });
  assert.deepEqual(h.read().subagents.map((s) => s.id), ["a2"]);
});

test("a new session in the same terminal drops the stamp, sub-agents and plan", () => {
  const h = setup();
  h.run("SubagentStart", { agent_id: "a1" });
  h.run("PreToolUse", { tool_name: "Read", tool_input: { file_path: "/w/PLAN.md" } });
  h.run("Stop", {});
  h.run("SubagentStart", { session_id: "s2", agent_id: "b1" });
  const f = h.read();
  assert.equal(f.stop_at, null);
  assert.equal(f.plan, null);
  assert.deepEqual(f.subagents.map((s) => s.id), ["b1"]);
});

test("PreToolUse on a plan file records it; the latest wins; other files leave it", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("PreToolUse", { cwd: "/w", tool_name: "Read", tool_input: { file_path: "/w/docs/superpowers/plans/a.md" } });
  assert.equal(h.read().plan, "/w/docs/superpowers/plans/a.md");
  h.run("PreToolUse", { cwd: "/w", tool_name: "Edit", tool_input: { file_path: "/w/src/x.js" } });
  assert.equal(h.read().plan, "/w/docs/superpowers/plans/a.md");
  h.run("PreToolUse", { cwd: "/w", tool_name: "Write", tool_input: { file_path: "/w/PLAN.md" } });
  assert.equal(h.read().plan, "/w/PLAN.md");
  h.run("Stop", {});
  assert.equal(h.read().plan, "/w/PLAN.md");
});

// Overlapping hooks for one terminal must not lose each other's read-modify-write.
const spawnHook = (h, event, extra) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, [HOOK], {
      env: { PATH: process.env.PATH, HOME: h.home, HC_TERMINAL_ID: "t1" },
    });
    p.on("close", resolve);
    p.stdin.end(JSON.stringify({ hook_event_name: event, session_id: "s1", transcript_path: h.transcript, ...extra }));
  });

test("ten concurrent SubagentStart hooks all land in the names file", async () => {
  const h = setup();
  h.run("SubagentStart", { agent_id: "seed" });
  const ids = Array.from({ length: 10 }, (_, i) => `a${i + 1}`);
  await Promise.all(ids.map((id) => spawnHook(h, "SubagentStart", { agent_id: id, cwd: process.cwd() })));
  const subs = h.read().subagents.map((s) => s.id ?? s);
  for (const id of ids) assert.ok(subs.includes(id), `${id} missing from ${JSON.stringify(subs)}`);
  assert.equal(existsSync(join(h.names, "t1.json.lock")), false);
});

test("a lock older than 5 s is stale and is broken", () => {
  const h = setup();
  const lock = join(h.names, "t1.json.lock");
  mkdirSync(lock, { recursive: true });
  const old = new Date(Date.now() - 6000);
  utimesSync(lock, old, old);
  h.run("SubagentStart", { agent_id: "a1" });
  assert.equal(h.read().subagents.length, 1);
  assert.equal(existsSync(lock), false);
});

// With no time to wait, only a first look that breaks the stale lock can take it.
test("a stale lock is broken at the first look, not waited out; a held one is left", () => {
  const lock = join(mkdtempSync(join(tmpdir(), "lock-")), "x.lock");
  mkdirSync(lock);
  writeFileSync(join(lock, "theirs"), "");
  const at = (ms) => utimesSync(lock, new Date(Date.now() + ms), new Date(Date.now() + ms));
  at(3600_000);
  acquireLock(lock, { waitMs: 0 })();
  assert.equal(existsSync(join(lock, "theirs")), true, "a held lock is left alone");
  at(-6000);
  const release = acquireLock(lock, { waitMs: 0 });
  assert.equal(existsSync(lock), true, "we hold it");
  assert.equal(existsSync(join(lock, "theirs")), false, "the stale lock was replaced by ours");
  release();
  assert.equal(existsSync(lock), false);
});

test("a lock that never frees delays the hook but does not stop it", () => {
  const h = setup();
  const lock = join(h.names, "t1.json.lock");
  mkdirSync(lock, { recursive: true });
  // Dated ahead, so a hook slow to start on a busy machine doesn't find it stale.
  const ahead = new Date(Date.now() + 3600_000);
  utimesSync(lock, ahead, ahead);
  const r = h.run("SubagentStart", { agent_id: "a1" });
  assert.equal(r.status, 0);
  assert.equal(h.read().subagents.length, 1);
  assert.equal(existsSync(lock), true, "another holder's lock is left alone");
});

const reply = (id, extra = {}) => JSON.stringify({ type: "assistant", ...extra, message: { id, content: [{ type: "text", text: "x" }] } });

test("a session's turns are counted once from its transcript, then added to", () => {
  // One reply in two parts shares its id; a sub-agent's isn't the session's.
  const h = setup([reply("msg_1"), reply("msg_1"), reply("msg_2"), reply("msg_9", { isSidechain: true }), JSON.stringify({ type: "user", message: { content: "go" } })]);
  h.run("SessionStart");
  assert.equal(h.read().turns, 2);
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  h.run("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(h.read().turns, 4, "the same tool twice is two turns");
  h.run("UserPromptSubmit", { prompt: "go" });
  assert.equal(h.read().turns, 4);
  h.run("Stop", { last_assistant_message: "done" });
  assert.equal(h.read().turns, 5);
  h.run("SessionStart", { session_id: "s2" });
  assert.equal(h.read().turns, 2, "another session is counted afresh");
});

test("Stop records what the turn left running, and the next Stop replaces it", () => {
  const h = setup();
  h.run("SessionStart");
  assert.equal(h.read().background, 0);
  h.run("Stop", { last_assistant_message: "waiting on CI", background_tasks: [{ id: "b1", type: "shell" }], session_crons: [{ id: "c1" }] });
  assert.equal(h.read().background, 2);
  h.run("Notification");
  assert.equal(h.read().background, 2);
  h.run("UserPromptSubmit", { prompt: "go" });
  assert.equal(h.read().background, 0, "a turn that dies without a Stop leaves no old count");
  h.run("Stop", { last_assistant_message: "waiting", background_tasks: [{ id: "b1" }] });
  h.run("Stop", { last_assistant_message: "done", background_tasks: [], session_crons: [] });
  assert.equal(h.read().background, 0);
  h.run("Stop", { last_assistant_message: "an older Claude Code says nothing of it" });
  assert.equal(h.read().background, 0);
});

test("SessionEnd records the user leaving, and nothing else", () => {
  const h = setup();
  h.run("SessionStart");
  h.run("Stop", { last_assistant_message: "bye" });
  for (const reason of ["clear", "resume", "other"]) { h.run("SessionEnd", { reason }); assert.equal(h.read().ended, null, reason); }
  h.run("SessionEnd", { reason: "prompt_input_exit", session_id: "older" });
  assert.equal(h.read().session_id, "s1", "a late exit of another session leaves this one's file alone");
  const before = Date.now();
  const r = h.run("SessionEnd", { reason: "prompt_input_exit" });
  assert.equal(r.status, 0);
  assert.ok(h.read().ended >= before);
  assert.equal(h.read().said, "bye");
  h.run("SessionStart");
  assert.equal(h.read().ended, null, "going again");
});
