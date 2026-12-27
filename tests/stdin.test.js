// Every script that reads its input from a pipe reads all of it, also from a non-blocking pipe that fills late, where a
// plain readFileSync(0) throws EAGAIN; and a hook that is given nothing leaves without a word.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HAS_PERL, runLate } from "./support/late-pipe.mjs";
import { feature, featureLine } from "../scripts/readiness.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const homes = [];
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });

function home() {
  const h = mkdtempSync(join(tmpdir(), "late-pipe-"));
  homes.push(h);
  mkdirSync(join(h, ".config", "herdr-kit"), { recursive: true });
  writeFileSync(join(h, "transcript.jsonl"), JSON.stringify({ type: "user", message: { role: "user", content: "go" } }) + "\n");
  return h;
}
const envOf = (h) => ({ HOME: h, PATH: process.env.PATH, HC_TERMINAL_ID: "t1", HERDR_APP: join(ROOT, "tests/support/herdr-app-stub.sh"), STUB_DIR: h, STUB_MODE: "ok" });
const kit = (h, rel) => readFileSync(join(h, ".config/herdr-kit", rel), "utf8");
const readings = JSON.stringify({ session_id: "s1", note: "é", model: { id: "claude-opus-5-5" }, context_window: { used_percentage: 81 } });
const event = (h, name, more = {}) => JSON.stringify({ hook_event_name: name, session_id: "s1", transcript_path: join(h, "transcript.jsonl"), note: "é", ...more });

/** Each script: what it is sent, and what shows it read all of that. `hook`: something else starts it, so with no input it keeps quiet. */
const SCRIPTS = {
  "scripts/readiness.mjs": {
    args: (h) => [join(h, ".config/herdr-kit"), "verbose=1"],
    input: () => featureLine(feature("working", "Première", "é")) + "\n" + featureLine(feature("working", "Tickets", "read just now")) + "\n",
    check: (_h, r) => { assert.match(r.out, /Première: é/); assert.match(r.out, /Tickets: read just now/); },
  },
  "scripts/launch-tab.js": {
    args: () => ["--timeout", "20", "--wait", "30", "--poll", "0.05"],
    input: () => JSON.stringify({ space: "sp1", name: "Lané", argv: ["claude"], task: "go" }),
    check: (h, r) => { assert.equal(JSON.parse(r.out).terminal, "t9"); assert.equal(JSON.parse(readFileSync(join(h, "do.json"), "utf8")).name, "Lané"); },
  },
  "scripts/scrub-text.mjs": { args: () => [], input: () => "a plain title é\nand a body\n", check: (_h, r) => assert.match(r.out, /clean/) },
  "claude/name-hook.mjs": { hook: true, input: (h) => event(h, "UserPromptSubmit", { prompt: "go" }), check: (h) => assert.equal(JSON.parse(kit(h, "names/t1.json")).session_id, "s1") },
  "claude/card-hook.mjs": { hook: true, input: (h) => event(h, "SessionStart"), check: (_h, r) => assert.equal(JSON.parse(r.out).hookSpecificOutput.hookEventName, "SessionStart") },
  "claude/ctx-tap.mjs": { hook: true, input: () => readings, check: (h) => assert.equal(kit(h, "ctx/t1"), "19\n") },
  "claude/statusline.mjs": {
    hook: true,
    before: (h) => writeFileSync(join(h, ".config/herdr-kit/statusline-prev.json"), JSON.stringify({ statusLine: { type: "command", command: "cat" } })),
    input: () => readings,
    check: (h, r) => { assert.equal(kit(h, "ctx/t1"), "19\n"); assert.equal(r.out, readings, "the old line gets every byte"); },
  },
  "codex/run-card-hook.mjs": { hook: true, input: (h) => event(h, "SessionStart", { model: "gpt-5", model_provider: "openai" }), check: (h) => assert.equal(JSON.parse(kit(h, "model/t1")).id, "gpt-5") },
};

/** `text` in two pieces, cut in the middle of its é. */
function halves(text) {
  const all = Buffer.from(text);
  const at = all.indexOf(Buffer.from("é")) + 1;
  assert.ok(at > 0);
  return [all.subarray(0, at), all.subarray(at)];
}

for (const [script, s] of Object.entries(SCRIPTS)) {
  test(`${script} reads all of a non-blocking pipe that fills late`, { skip: !HAS_PERL && "no perl" }, async () => {
    const h = home();
    s.before?.(h);
    const r = await runLate(join(ROOT, script), { args: s.args?.(h), env: envOf(h), pieces: halves(s.input(h)) });
    assert.equal(r.err, "");
    assert.equal(r.code, 0);
    assert.ok(r.waits >= 2, "it found the pipe empty before each piece");
    s.check(h, r);
  });
}

for (const [script] of Object.entries(SCRIPTS).filter(([, s]) => s.hook)) {
  test(`${script} says nothing and ends when nothing is ever sent`, { skip: !HAS_PERL && "no perl" }, async () => {
    const h = home();
    const held = await runLate(join(ROOT, script), { env: envOf(h) }); // the pipe stays open, so ending is the hook's own doing
    const none = spawnSync(process.execPath, [join(ROOT, script)], { env: envOf(h), stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
    assert.deepEqual([held.code, held.out, held.err], [0, "", ""]);
    assert.deepEqual([none.status, none.stdout, none.stderr], [0, "", ""]);
    assert.deepEqual(readdirSync(join(h, ".config/herdr-kit")), []);
  });
}

test("no script reads its stdin with a bare readFileSync(0)", () => {
  const listed = spawnSync("git", ["ls-files", "claude", "codex", "scripts"], { cwd: ROOT, encoding: "utf8" }).stdout.split("\n").filter((f) => /\.m?js$/.test(f) && existsSync(join(ROOT, f)));
  assert.ok(listed.length > 10);
  assert.deepEqual(listed.filter((f) => /readFileSync\(\s*0\b/.test(readFileSync(join(ROOT, f), "utf8"))), [], "use readStdin (claude/stdin.js)");
});
