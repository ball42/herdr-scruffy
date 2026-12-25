// scripts/codex-hooks.mjs: the Run card hook's entries in Codex's hooks.json, and nothing else in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hookProblems, withHooks, withoutHooks } from "../scripts/codex-hooks.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "codex-hooks.mjs");
const HOOK = join(ROOT, "codex", "run-card-hook.mjs");
const CMD = `node "${HOOK}"`;
const EVENTS = ["SessionStart", "UserPromptSubmit", "Stop"];
const run = (command, more = {}) => ({ type: "command", command, ...more });
const file = (events) => ({ hooks: Object.fromEntries(Object.entries(events).map(([ev, hs]) => [ev, hs.map((h) => ({ hooks: [h] }))])) });
const entries = (data, ev) => (data.hooks?.[ev] ?? []).flatMap((e) => e.hooks);
const all = (h) => file(Object.fromEntries(EVENTS.map((ev) => [ev, [h]])));
const FULL = all(run(CMD, { timeout: 10 }));

test("add puts the hook on its three events with a 10 s timeout, beside the person's own", () => {
  assert.deepEqual(withHooks({}, HOOK, { add: true }), FULL);
  const mine = file({ Stop: [run("mine.sh")], PreToolUse: [run("other.sh")] });
  const out = withHooks({ description: "x", ...mine }, HOOK, { add: true });
  assert.deepEqual(entries(out, "Stop"), [run("mine.sh"), run(CMD, { timeout: 10 })]);
  assert.deepEqual(entries(out, "PreToolUse"), [run("other.sh")]);
  assert.equal(out.description, "x");
  assert.deepEqual(withHooks(out, HOOK, { add: true }), out, "again changes nothing");
});

test("an entry put in by hand keeps its command and its own timeout, and gets one where it has none", () => {
  const hand = `/opt/homebrew/bin/node '${HOOK}'`;
  const out = withHooks(file({ Stop: [run(hand)], SessionStart: [run(hand, { timeout: 30 })] }), HOOK, { add: true });
  assert.deepEqual(entries(out, "Stop"), [run(hand, { timeout: 10 })]);
  assert.deepEqual(entries(out, "SessionStart"), [run(hand, { timeout: 30 })]);
  assert.deepEqual(entries(out, "UserPromptSubmit"), [run(CMD, { timeout: 10 })]);
});

test("another copy's entry, there or gone, becomes this one's, and an event never keeps two", () => {
  const old = 'node "/gone/kit/codex/run-card-hook.mjs"';
  assert.deepEqual(withHooks(all(run(old)), HOOK, { add: true }), FULL, "moved, not added beside");
  const two = file({ Stop: [run(old), run("mine.sh"), run(CMD, { timeout: 10 })] });
  assert.deepEqual(entries(withHooks(two, HOOK, {}), "Stop"), [run("mine.sh"), run(CMD, { timeout: 10 })], "this copy's own is the one kept");
  // In one entry with a hook of the person's, only ours goes.
  const shared = { hooks: { Stop: [{ matcher: "x", hooks: [run("mine.sh"), run(old)] }, { hooks: [run(CMD, { timeout: 10 })] }] } };
  assert.deepEqual(withHooks(shared, HOOK, {}).hooks.Stop, [{ matcher: "x", hooks: [run("mine.sh")] }, { hooks: [run(CMD, { timeout: 10 })] }]);
});

test("without add, no event gains an entry; with timeouts off, a working entry stays as it is", () => {
  assert.deepEqual(withHooks({}, HOOK, {}), {});
  const one = file({ Stop: [run(CMD)] });
  assert.deepEqual(withHooks(one, HOOK, {}), file({ Stop: [run(CMD, { timeout: 10 })] }));
  assert.deepEqual(withHooks(one, HOOK, { timeouts: false }), one);
  assert.deepEqual(withHooks(file({ Stop: [run('node "/gone/codex/run-card-hook.mjs"')] }), HOOK, { timeouts: false }), file({ Stop: [run(CMD, { timeout: 10 })] }));
});

test("a command that only mentions the name isn't the hook", () => {
  for (const c of ["echo codex/run-card-hook.mjs", `node "${HOOK}x"`, "node /k/codex/run-card-hook.mjs.bak"]) {
    const data = file({ Stop: [run(c)] });
    assert.deepEqual(withoutHooks(data, HOOK), data, c);
    assert.deepEqual(hookProblems(data, HOOK, { add: false }), { listed: false, problems: [] }, c);
  }
});

test("remove takes out this copy's entries alone, and the containers they leave empty", () => {
  assert.deepEqual(withoutHooks(FULL, HOOK), {});
  const other = run('node "/other/codex/run-card-hook.mjs"');
  assert.deepEqual(withoutHooks(file({ Stop: [run("mine.sh"), run(CMD)], SessionStart: [other] }), HOOK), file({ Stop: [run("mine.sh")], SessionStart: [other] }));
});

test("hookProblems names what is wrong in words", () => {
  const say = (data, add = true) => hookProblems(data, HOOK, { add }).problems;
  assert.deepEqual(say(FULL), []);
  assert.deepEqual(hookProblems({}, HOOK, { add: true }), { listed: false, problems: [] });
  assert.deepEqual(say(all(run(CMD))), ["has no 10 s timeout on SessionStart, UserPromptSubmit, Stop"]);
  assert.deepEqual(say(file({ Stop: [run(CMD, { timeout: 10 })] })), ["is missing on SessionStart, UserPromptSubmit"]);
  assert.deepEqual(say(file({ Stop: [run(CMD, { timeout: 10 })] }), false), [], "run_cards off asks for no more events");
  assert.deepEqual(say(all(run('node "/gone/codex/run-card-hook.mjs"', { timeout: 10 }))), ["runs /gone/codex/run-card-hook.mjs, which is gone"]);
  assert.deepEqual(say(file({ ...Object.fromEntries(EVENTS.map((e) => [e, [run(CMD, { timeout: 10 })]])), Stop: [run(CMD, { timeout: 10 }), run(CMD, { timeout: 10 })] })), ["runs twice on Stop"]);
});

function home(t) {
  const h = mkdtempSync(join(tmpdir(), "codex-hooks-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  mkdirSync(join(h, ".codex"));
  const f = join(h, ".codex", "hooks.json");
  const go = (...args) => spawnSync(process.execPath, [SCRIPT, args[0], f, HOOK, ...args.slice(1)], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: h } });
  return { h, f, go, read: () => JSON.parse(readFileSync(f, "utf8")) };
}

test("the script adds, checks and removes, with a backup before a change and none for a new file", (t) => {
  const { h, f, go, read } = home(t);
  assert.deepEqual([go("check").status, go("check").stdout], [0, "none\n"]);
  assert.equal(go("repair").stdout, "");
  assert.equal(existsSync(f), false, "repair makes no file");
  assert.equal(go("add").stdout, `updated ${f}\n`);
  assert.deepEqual(read(), FULL);
  assert.equal(statSync(f).mode & 0o777, 0o600);
  assert.equal(existsSync(join(h, ".config", "herdr-kit", "backup")), false);
  assert.equal(go("add").stdout, "", "again: nothing to say");
  assert.deepEqual([go("check").status, go("check").stdout], [0, "ok\n"]);
  writeFileSync(f, JSON.stringify(all(run(CMD))));
  assert.deepEqual([go("check").status, go("check").stdout], [1, "has no 10 s timeout on SessionStart, UserPromptSubmit, Stop\n"]);
  assert.equal(go("repair").stdout, "", "an update leaves a working entry as Codex trusts it");
  go("tidy");
  assert.deepEqual(read(), FULL);
  const list = spawnSync(process.execPath, [join(ROOT, "scripts", "backups.mjs"), "list"], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: h } });
  assert.match(list.stdout, /^# codex\/hooks\.json: newest/m);
  assert.ok(list.stdout.includes(`'${f}'`), list.stdout);
  go("remove");
  assert.deepEqual(read(), {});
});

test("a linked hooks.json is written through, its mode kept; bad JSON is left alone with exit 1", (t) => {
  const { h, f, go, read } = home(t);
  const real = join(h, "dotfiles.json");
  writeFileSync(real, "{}");
  chmodSync(real, 0o640);
  symlinkSync(real, f);
  assert.equal(go("add").status, 0);
  assert.equal(lstatSync(f).isSymbolicLink(), true);
  assert.equal(statSync(real).mode & 0o777, 0o640);
  assert.deepEqual(read(), FULL);
  for (const bad of ["{nope", "[]", '{"hooks":[]}', '{"hooks":{"Stop":{}}}']) {
    writeFileSync(real, bad);
    for (const op of ["add", "tidy", "repair", "remove"]) {
      const r = go(op);
      assert.equal(r.status, 1, `${op} ${bad}`);
      assert.match(r.stderr, /left .* alone/);
    }
    assert.equal(readFileSync(real, "utf8"), bad);
    assert.deepEqual([go("check").status, go("check").stdout], [1, "can't be read as Codex's hooks\n"]);
  }
});
