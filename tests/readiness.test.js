// scripts/readiness.mjs: the feature report at the end of ./install.sh --check.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STATES, ago, codexCards, feature, featureLine, parseFeatures, programOf, reportLines, seen } from "../scripts/readiness.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "readiness.mjs");
const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;
const homes = [];
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });

function home(config) {
  const h = mkdtempSync(join(tmpdir(), "ready-"));
  homes.push(h);
  mkdirSync(join(h, ".config", "herdr-kit"), { recursive: true });
  if (config !== undefined) put(h, ".config/herdr-kit/config.json", typeof config === "string" ? config : JSON.stringify(config));
  return h;
}
function put(h, rel, text, agoMs = 0) {
  const f = join(h, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, text);
  const at = (Date.now() - agoMs) / 1000;
  utimesSync(f, at, at);
  return f;
}
/** Runs the report; resolves its lines by feature name, each "<state>: <words> | <next>". */
function report(h, facts = {}, overlay = "") {
  const args = Object.entries({ hooks: "yes", card: "yes", status: "wrapped", codexdir: join(h, ".codex"), codexhook: "", acli: "", verbose: "1", ...facts }).map(([k, v]) => `${k}=${v}`);
  return new Promise((done, fail) => {
    const p = spawn(process.execPath, [SCRIPT, join(h, ".config", "herdr-kit"), ...args], { env: { HOME: h, PATH: "/usr/bin:/bin" }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", fail);
    p.on("close", (code) => {
      assert.equal(code, 0, err);
      const by = {};
      let last = null;
      for (const l of out.split("\n").slice(1)) {
        const m = /^ {2}\S (.{10}) {2}([^:]+): (.*)$/.exec(l);
        if (m) by[last = m[2]] = `${m[1].trim()}: ${m[3]}`;
        else if (/^ +Next: /.test(l)) by[last] += ` | ${l.trim().slice(6)}`;
      }
      done({ out, by });
    });
    p.stdin.end(overlay);
  });
}

test("every state has a mark and words, and no two share either", () => {
  assert.equal(new Set(Object.values(STATES).map(([m]) => m)).size, 5);
  assert.equal(new Set(Object.values(STATES).map(([, w]) => w)).size, 5);
});

test("a feature seen in the last day is working, an older one is stale, and one never seen can't be told", () => {
  const how = { did: "it ran", never: "never ran", next: "run it" };
  assert.deepEqual(seen("X", NOW - 5 * 60_000, NOW, how), feature("working", "X", "it ran 5 min ago"));
  assert.deepEqual(seen("X", NOW - 72 * HOUR, NOW, how), feature("stale", "X", "it ran 3 days ago", "run it"));
  assert.deepEqual(seen("X", null, NOW, how), feature("unknown", "X", "never ran", "run it"));
  assert.deepEqual([ago(0), ago(90_000), ago(47 * HOUR), ago(48 * HOUR)], ["just now", "1 min ago", "47 h ago", "2 days ago"]);
});

test("an overlay's lines come back as written, and a broken one is can't tell, never fine", () => {
  const f = feature("missing", "Tickets", "no tool\there", "install it");
  assert.deepEqual(parseFeatures(featureLine(f)), [f]);
  assert.deepEqual(parseFeatures("feature\tgreat\tA\tok\nfeature\tworking\tB\nok    a\nfeature\t").map((x) => [x.name, x.state]), [["A", "unknown"], ["B", "unknown"]]);
});

test("the ones that are off share a line, which --verbose opens up", () => {
  const list = [feature("off", "A", "a is off", "turn a on"), feature("missing", "B", "no b", "get b"), feature("off", "C", "c is off")];
  assert.deepEqual(reportLines(list).slice(1), ["  ! missing     B: no b", "                Next: get b", "  – off         A, C (--verbose says how to turn each on)"]);
  assert.deepEqual(reportLines(list, { verbose: true }).slice(1, 3), ["  – off         A: a is off", "                Next: turn a on"]);
});

test("Codex: each thing that can be wrong has its own words, and trust is never assumed", () => {
  const base = { on: true, dir: true, said: "ok", declined: false, hooksAt: NOW - HOUR, ranAt: null, now: NOW };
  const say = (more) => { const f = codexCards({ ...base, ...more }); return [f.state, f.words]; };
  assert.deepEqual(say({ dir: false }), ["off", "Codex has no folder on this Mac"]);
  assert.deepEqual(say({ on: false }), ["off", "run_cards is off"]);
  assert.equal(say({ said: "none" })[0], "missing");
  assert.equal(say({ said: "none", declined: true })[0], "off", "someone who declined the hooks isn't missing one");
  assert.match(say({ said: "can't be read as Codex's hooks" })[1], /isn't valid/);
  assert.deepEqual(say({ said: "runs /k/codex/run-card-hook.mjs, which is gone" }), ["missing", "the hook runs /k/codex/run-card-hook.mjs, which is gone"]);
  assert.equal(say({ said: "" })[0], "unknown");
  assert.equal(say({ said: "inline" })[0], "unknown");
  assert.equal(say({})[0], "unknown", "in, and never run");
  assert.equal(say({ ranAt: NOW - 2 * HOUR })[0], "unknown", "the file changed since, so its trust may be gone");
  assert.equal(say({ ranAt: NOW - HOUR / 2 })[0], "working");
  assert.equal(say({ ranAt: NOW - 50 * HOUR, hooksAt: NOW - 60 * HOUR })[0], "stale");
  assert.match(codexCards(base).next, /\/hooks.*trust.*Run card for pwd.*Run and Copy/);
});

test("a command's program is found past env and its settings", () => {
  assert.equal(programOf(["/usr/bin/env", "A=1", "B=2", "~/bin/x", "y"]), "~/bin/x");
  assert.equal(programOf(["tool", "a"]), "tool");
  assert.equal(programOf("tool a"), null);
});

test("a bare install: nothing is called working, and it all reads as off or can't tell", async () => {
  const { by } = await report(home({}));
  assert.ok(Object.keys(by).length > 10);
  for (const [name, said] of Object.entries(by)) assert.match(said, /^(off|can't tell|missing): /, name);
  assert.match(by["Names and questions"], /^can't tell: .* \| send a prompt/);
  assert.match(by["Run cards from Codex"], /^off: Codex has no folder/);
});

test("without the hooks, what rides on them is missing", async () => {
  const { by } = await report(home({ sleep_wake: true, usage_meter: true, run_cards: true }), { hooks: "no", card: "no", status: "unwrapped" });
  for (const n of ["Names and questions", "Context meters", "Sleep and Wake", "Usage meter", "Run cards from Claude Code"]) assert.match(by[n], /^missing: .* \| \.\/install\.sh --hooks/, n);
});

test("files the kit wrote lately are the evidence, and old ones are stale", async () => {
  const h = home({ run_cards: true, usage_meter: true });
  put(h, ".config/herdr-kit/names/t1.json", "{}", 5 * 60_000);
  put(h, ".config/herdr-kit/names/t2.json", '{"provider":"codex"}');
  put(h, ".config/herdr-kit/ctx/t1", "50", 70 * HOUR);
  put(h, ".config/herdr-kit/card-rules/t1.json", "{}", 2 * HOUR);
  put(h, ".cache/herdr-chat/claude-limits.json", JSON.stringify({ at: Date.now() / 1000 - 600 }));
  mkdirSync(join(h, ".codex"));
  const { by } = await report(h, { codexhook: "ok" });
  assert.equal(by["Names and questions"], "working: Claude Code's hook last ran 5 min ago", "a Codex pane's file is no proof of Claude's hook");
  assert.match(by["Context meters"], /^stale: .*2 days ago \| /);
  assert.equal(by["Run cards from Claude Code"], "working: a session last had the card rules 2 h ago");
  assert.equal(by["Usage meter"], "working: the limits were last read 10 min ago");
  assert.match(by["Run cards from Codex"], /^can't tell: /, "Claude's marks are no proof of Codex's hook");
});

test("Jira's acli is told apart: gone, only on PATH, or there with its sign-in unread", async () => {
  const h = home({ addons: ["kit-jira"] });
  assert.match((await report(h, { acli: "none" })).by.Jira, /^missing: .* \| install acli/);
  assert.match((await report(h, { acli: "path /x/acli" })).by.Jira, /^can't tell: .*\/x\/acli$/);
  assert.match((await report(h, { acli: "/opt/acli" })).by.Jira, /^can't tell: .*signed in/);
});

test("a command whose program is gone is missing; one that is there isn't run", async () => {
  const h = home({ activity_command: ["~/bin/day", "{day}"], past_sessions_command: ["/nowhere/recent"], past_page_command: [] });
  chmodSync(put(h, "bin/day", "#!/bin/sh\ntouch \"$HOME/ran\"\n"), 0o755);
  const { by } = await report(h);
  assert.match(by["Activity line"], /^can't tell: /);
  assert.match(by["Past sessions"], /^missing: \/nowhere\/recent isn't there/);
  assert.ok(!readdirSync(h).includes("ran"), "the program wasn't run");
});

test("GitHub's CLI: missing, not signed in, or unread", async () => {
  const h = home({ pr_status: true, gh: "~/none/gh" });
  assert.match((await report(h)).by["Pull requests"], /^missing: no GitHub CLI/);
  const gh = put(h, "gh", "#!/bin/sh\n");
  chmodSync(gh, 0o755);
  put(h, ".config/herdr-kit/config.json", JSON.stringify({ pr_status: true, gh }));
  assert.match((await report(h)).by["Pull requests"], /^missing: gh isn't signed in \| gh auth login/);
  put(h, ".config/gh/hosts.yml", "github.com:\n");
  assert.match((await report(h)).by["Pull requests"], /^can't tell: .* \| gh auth status/);
});

test("the deck feed: nothing on the port is missing; something there is still not called working", async () => {
  const server = createServer((s) => s.destroy());
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const deck_port = server.address().port;
  const h = home({ deck: true, deck_port });
  assert.match((await report(h)).by["Deck feed"], /^can't tell: something takes connections/);
  await new Promise((r) => server.close(r));
  assert.match((await report(h)).by["Deck feed"], /^missing: nothing on this Mac/);
});

test("the Discord webhook is never printed", async () => {
  const { out, by } = await report(home({ discord_webhook: "https://discord.example/api/webhooks/1/sekrit" }));
  assert.match(by["Discord away card"], /^can't tell: /);
  assert.doesNotMatch(out, /sekrit/);
});

test("a config.json that isn't JSON is said once, not as fourteen features that are off", async () => {
  const { by } = await report(home("{nope"));
  assert.match(by["Everything set in config.json"], /^can't tell: .* \| fix/);
  assert.equal(by.Jira, undefined);
});

test("an overlay's features join the report, which writes nothing", async () => {
  const h = home({});
  const files = () => readdirSync(h, { recursive: true }).map((f) => [f, statSync(join(h, f)).mtimeMs]);
  const before = files();
  const { by } = await report(h, {}, featureLine(feature("stale", "Tickets", "last read 3 days ago", "open it")) + "\n");
  assert.equal(by.Tickets, "stale: last read 3 days ago | open it");
  assert.deepEqual(files(), before);
  assert.equal(readFileSync(join(h, ".config/herdr-kit/config.json"), "utf8"), "{}");
});
