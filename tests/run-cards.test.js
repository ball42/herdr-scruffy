import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeCx } from "./support/gpui-stub.js";
import { runCards, runId, mergeRuns, nextRuns, dropRan, isRunNote, isHarnessPrompt, lintMessage, turnText } from "../claude/cards.js";
import { initialNamesMemo, resolveNames } from "../herdr/mods/herdr-signals/names.js";
import { attentionStep, buildModel, readRunState } from "../herdr/mods/herdr-signals/model.js";

const look = await import("../herdr/mods/kit-rail/look.js");
const { elapsed, runningText, RUN_NOTE, runArgv, runSlug, runCard, openRunLog, shellQuote, copyCommand, runKey, visibleRuns, dismissRun, runStatus, planRuns, firstOpenRun, isQuietCommand, commandPreview } =
  await import("../herdr/mods/kit-rail/look.js");
const F = "```";
const AI = "## Your action items";
const NAME_HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "claude", "name-hook.mjs");
const HAS_ZSH = spawnSync("zsh", ["-c", "true"]).status === 0;
const strip = (r) => r.map(({ id, ...rest }) => rest);

// --- runCards ---

test("runCards: each Run card with a command block, in order, with a stable id", () => {
  const msg = [
    "Done.", "", AI, "",
    "**▶ Run:** start the archive", "", `${F}sh`, "ssh -t host \\", "  'make b56'", F, "", "**Expect:** it uploads", "",
    "**▶ Run:** press the button on the box", "",
    "**▶ Run:** review **PR #115**", "", `${F}bash`, "# open it", "gh pr view 115 --web", F, "",
    "**? Ask:** which box?",
  ].join("\n");
  const runs = runCards(msg);
  assert.deepEqual(strip(runs), [
    { label: "start the archive", command: "ssh -t host \\\n  'make b56'" },
    { label: "review PR #115", command: "# open it\ngh pr view 115 --web" },
  ]);
  assert.equal(runs[0].id, runId("start the archive", "ssh -t host \\\n  'make b56'", msg));
  assert.match(runs[0].id, /^[a-z0-9]{1,16}$/);
  assert.notEqual(runs[0].id, runs[1].id);
});

test("runCards: numbered steps carry step and of", () => {
  const card = (n, c) => `**▶ Run ${n}/2:** s${n}\n\n${F}sh\n${c}\n${F}`;
  const runs = runCards(`${AI}\n\n${card(1, "a")}\n\n${card(2, "b")}\n\n**▶ Run:** lone\n\n${F}sh\nc\n${F}`);
  assert.deepEqual(strip(runs), [
    { label: "s1", command: "a", step: 1, of: 2 },
    { label: "s2", command: "b", step: 2, of: 2 },
    { label: "lone", command: "c" },
  ]);
});

test("runCards: a closing card without the section; code that isn't a command is skipped", () => {
  assert.deepEqual(strip(runCards(`**▶ Run:** build\n\n${F}sh\nnpm run build\n${F}`)), [{ label: "build", command: "npm run build" }]);
  assert.deepEqual(runCards(`${AI}\n\n**▶ Run:** x\n\n${F}python\nprint(1)\n${F}`), []);
  assert.deepEqual(runCards("Fixed it.\n\n```sh\nnpm test\n```\n\nThat's the output."), []);
  assert.deepEqual(runCards(""), []);
});

test("runCards: only the action items section counts when there is one; caps at 8", () => {
  const msg = `**▶ Run:** old\n\n${F}sh\nls\n${F}\n\n${AI}\n\n**▶ Run:** new\n\n${F}sh\npwd\n${F}`;
  assert.deepEqual(strip(runCards(msg)), [{ label: "new", command: "pwd" }]);
  const card = (i) => `**▶ Run:** r${i}\n\n${F}sh\necho ${i}\n${F}`;
  assert.equal(runCards(`${AI}\n\n${Array.from({ length: 10 }, (_, i) => card(i)).join("\n\n")}`).length, 8);
});

test("lint: numbered steps run 1..N, together, each with a command", () => {
  const STEPS = "number steps that run in order ▶ Run 1/N to N/N, next to each other, each with a command block";
  const card = (label, c = "ls") => `${label}\n\n${F}sh\n${c}\n${F}`;
  const ok = `${AI}\n\n${card("**▶ Run 1/2:** a")}\n\n**Expect:** fine\n\n${card("**▶ Run 2/2:** b")}\n\n${card("**▶ Run:** c")}`;
  assert.deepEqual(lintMessage(ok), []);
  for (const bad of [
    `${AI}\n\n${card("**▶ Run 2/2:** a")}\n\n${card("**▶ Run 1/2:** b")}`,
    `${AI}\n\n${card("**▶ Run 1/3:** a")}\n\n${card("**▶ Run 2/3:** b")}`,
    `${AI}\n\n${card("**▶ Run 1/2:** a")}\n\n${card("**▶ Run:** c")}\n\n${card("**▶ Run 2/2:** b")}`,
    `${AI}\n\n${card("**▶ Run 1/2:** a")}\n\n**▶ Run 2/2:** press the button`,
    `${AI}\n\n${card("**▶ Run 1/1:** a")}`,
  ]) assert.ok(lintMessage(bad).includes(STEPS), bad);
});

test("mergeRuns and isRunNote", () => {
  const a = { id: "a", label: "a", command: "x" };
  const b = { id: "b", label: "b", command: "y" };
  assert.deepEqual(mergeRuns([a], [a, b]), [a, b]);
  assert.deepEqual(mergeRuns([a, b], []), [a, b]);
  assert.deepEqual(mergeRuns(undefined, [b]), [b]);
  assert.equal(isRunNote(`${RUN_NOTE} finished: "x" exited 0`), true);
  assert.equal(isRunNote(`  ${RUN_NOTE} all finished: …`), true);
  assert.equal(isRunNote("why did [herdr-kit] ▶ Run fail?"), false);
  assert.equal(isRunNote(undefined), false);
});

// --- names + model ---

const ag = (address, status) => ({ address, status, tab: `tab-${address}`, tab_name: "1", tab_named: false, space: "s1", space_name: "P", seq: 0, focused: false });

test("names: runs pass through with id/step/of; junk entries and fields are dropped", () => {
  const runs = [
    { id: "k1", label: "x", command: "ls", step: 1, of: 2 },
    { id: "BAD ID", label: "y", command: "pwd", step: 3, of: 2 },
    { label: 1, command: "ls" }, { label: "z", command: "  " }, null, "ls",
  ];
  const out = resolveNames(initialNamesMemo(), { agents: [ag("a", "done")], files: { a: { name: "n", at: 1, runs } }, now: 5 });
  assert.deepEqual(out.names.a.runs, [{ id: "k1", label: "x", command: "ls", step: 1, of: 2 }, { label: "y", command: "pwd" }]);
  const junk = resolveNames(initialNamesMemo(), { agents: [ag("a", "done")], files: { a: { name: "n", at: 1, runs: "ls" } }, now: 5 });
  assert.deepEqual(junk.names.a.runs, []);
});

test("model: runs show in every status, each with its run state", () => {
  const runs = [{ id: "k1", label: "x", command: "ls" }, { id: "k2", label: "y", command: "pwd" }, { label: "z", command: "id" }];
  const runstate = { "a-k1": { state: "done", exit: 0, terminal: "t9" } };
  for (const status of ["blocked", "done", "idle", "working"]) {
    const agents = [ag("a", status)];
    const m = buildModel(agents, { a: { name: "n", runs } }, attentionStep({}, agents, 1), "s1", {}, 0, [], {}, runstate);
    assert.deepEqual(m.agents[0].runs.map((r) => r.state), [runstate["a-k1"], null, null], status);
  }
});

test("readRunState: only well-formed states", () => {
  assert.deepEqual(readRunState({ state: "running", exit: null, terminal: "t1", at: 1 }), { state: "running", exit: null, terminal: "t1", log: null, since: 1000, ended: null });
  assert.deepEqual(readRunState({ state: "done", exit: 2, at: 5 }), { state: "done", exit: 2, terminal: null, log: null, since: null, ended: 5000 });
  for (const at of [undefined, null, "9", 0, -1]) assert.equal(readRunState({ state: "running", at }).since, null);
  assert.equal(readRunState({ state: "done", exit: 1, log: "/r/x.log" }).log, "/r/x.log");
  for (const log of ["", 3, null]) assert.equal(readRunState({ state: "done", exit: 1, log }).log, null);
  for (const bad of [null, "x", {}, { state: "done" }, { state: "weird", exit: 0 }]) assert.equal(readRunState(bad), null);
});

// --- rail helpers ---

test("runStatus: words and glyphs, never colour alone", () => {
  assert.equal(runStatus(null), null);
  assert.deepEqual(runStatus({ state: "running" }), { text: "running…", tone: "run" });
  assert.deepEqual(runStatus({ state: "running", since: 1000 }, 43_500), { text: "running 0:42", tone: "run" });
  assert.deepEqual(runStatus({ state: "done", exit: 0 }), { text: "✓ exit 0", tone: "ok" });
  assert.deepEqual(runStatus({ state: "done", exit: 2 }), { text: "✗ exited 2", tone: "bad" });
  assert.deepEqual(runStatus({ state: "done", exit: 130 }), { text: "✗ stopped", tone: "bad" });
  assert.deepEqual(runStatus({ state: "skipped" }), { text: "– skipped", tone: "dim" });
});

test("elapsed: a m:ss clock, h:mm:ss past an hour", () => {
  assert.equal(elapsed(0, 0), "0:00");
  assert.equal(elapsed(0, 59_999), "0:59");
  assert.equal(elapsed(0, 725_000), "12:05");
  assert.equal(elapsed(0, 3_725_000), "1:02:05");
  assert.equal(elapsed(10_000, 0), "0:00");
  assert.equal(runningText(null), "running…");
  assert.equal(runningText({ state: "running", since: 1000 }, 62_000), "running 1:01");
});

test("planRuns gathers numbered sets; a broken one shows its gaps instead of falling apart", () => {
  const s = (step, of, id) => ({ id, label: id, command: id, step, of });
  const lone = { id: "l", label: "l", command: "l" };
  const a = (runs) => ({ address: "t1", runs });
  assert.deepEqual(planRuns(a([lone, s(1, 2, "a"), s(2, 2, "b")]), {}), [{ card: lone }, { seq: [s(1, 2, "a"), s(2, 2, "b")], of: 2, gaps: [], wait: null }]);
  assert.deepEqual(planRuns(a([s(1, 3, "a"), s(2, 3, "b")]), {}), [{ seq: [s(1, 3, "a"), s(2, 3, "b")], of: 3, gaps: [{ step: 3, why: "missing" }], wait: 3 }]);
  assert.deepEqual(planRuns(a(undefined), {}), []);
});

test("firstOpenRun skips cards that finished with exit 0", () => {
  const ok = { id: "a", state: { state: "done", exit: 0 } };
  const bad = { id: "b", state: { state: "done", exit: 1 } };
  const fresh = { id: "c", state: null };
  assert.equal(firstOpenRun([ok, bad, fresh]), bad);
  assert.equal(firstOpenRun([ok, fresh]), fresh);
  assert.equal(firstOpenRun([ok]), null);
});

// --- the run script ---

test("shellQuote and runArgv: the folder is quoted, the steps run under script, the shell closes, no note without a Claude", () => {
  assert.equal(shellQuote("it's"), `'it'\\''s'`);
  const [sh, flag, script] = runArgv([{ label: "x", command: "ls\npwd" }], "/home/b/it's here");
  assert.deepEqual([sh, flag], ["zsh", "-lc"]);
  assert.ok(script.includes("cd -- '/home/b/it'\\''s here' 2>/dev/null\n"));
  assert.ok(script.includes("__kit_step() {\nsetopt localoptions err_return\nls\npwd\n}\ntrap : INT\n__kit_step\n__kit_rc=$?"));
  assert.match(script, /\nscript -q "\$__kit_tmp\/raw" zsh -c '/);
  assert.match(script, /\nexit 0$/);
  assert.doesNotMatch(script, /exec zsh/);
  assert.doesNotMatch(script, /hc send/);
  assert.doesNotMatch(runArgv([{ label: "x", command: "ls" }], null)[2], /cd --/);
});

/**
 * Runs runArgv's script in zsh with a fake hc that records what it sends and
 * a fake repro that files the output under $HOME/relics/<slug>.log.
 */
function runScript(steps, note = { claude: "t9", pipe: "repro --screen" }, fakeOpen = null, tools = {}) {
  const home = mkdtempSync(join(tmpdir(), "kit-run-"));
  if (fakeOpen) writeFileSync(join(home, "open"), fakeOpen, { mode: 0o755 });
  for (const [name, body] of Object.entries(tools)) writeFileSync(join(home, name), body, { mode: 0o755 });
  const log = join(home, "sent.log");
  writeFileSync(join(home, "hc"), `#!/bin/sh\nprintf '%s\\t%s\\t%s\\n' "$1" "$2" "$3" >> '${log}'\n`, { mode: 0o755 });
  // Options before the slug are recorded in relics/flags.
  writeFileSync(join(home, "repro"), `#!/bin/sh\nmkdir -p '${home}/relics'\nwhile [ "\${1#--}" != "$1" ]; do printf '%s\\n' "$1" >> '${home}/flags'; shift; done\ncat > '${home}/relics/'"$1".log\necho '${home}/relics/'"$1".log\n`, { mode: 0o755 });
  const script = runArgv(steps, home, note)[2];
  const r = spawnSync("zsh", ["-c", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HOME: home, PATH: `${home}:${process.env.PATH}`, HC_TERMINAL_ID: "t42", TMPDIR: home } });
  const sent = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => l.split("\t")) : [];
  const dir = join(home, ".config", "herdr-kit", "runstate");
  const states = {};
  if (existsSync(dir)) for (const f of readdirSync(dir)) states[f] = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const relics = existsSync(join(home, "relics")) ? Object.fromEntries(readdirSync(join(home, "relics")).map((f) => [f, readFileSync(join(home, "relics", f), "utf8")])) : {};
  const flags = existsSync(join(home, "flags")) ? readFileSync(join(home, "flags"), "utf8").trim().split("\n") : [];
  return { r, sent, states, home, relics, flags };
}

test("runArgv: one card writes its state and sends one finished note", { skip: !HAS_ZSH }, () => {
  const label = `say "hi" $HOME & 'quote'\nnext`;
  const { r, sent, states, home, relics, flags } = runScript([{ id: "k1", label, command: "echo out\necho oops >&2\nfalse" }]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(flags, ["--screen"], "repro replays the screen, so \\r progress keeps its last frame");
  assert.match(r.stdout, /out/);
  const name = "run-say-hi-home-quote-next.log";
  assert.deepEqual(Object.keys(relics), [name]);
  assert.match(relics[name], /out\r?\n[\s\S]*oops/, "stdout and stderr both land in the relic");
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].slice(0, 2), ["send", "t9"]);
  assert.equal(sent[0][2], `${RUN_NOTE} finished: "say "hi" $HOME & 'quote' next" exited 1. Output: ${home}/relics/${name}`);
  assert.deepEqual(readdirSync(home).filter((f) => f.startsWith("kit-run.")), [], "the temp capture is removed");
  assert.deepEqual(Object.keys(states), ["t9-k1.json"]);
  assert.equal(states["t9-k1.json"].state, "done");
  assert.equal(states["t9-k1.json"].exit, 1);
  assert.equal(states["t9-k1.json"].terminal, "t42");
  assert.ok(Number.isInteger(states["t9-k1.json"].at));
  assert.equal(states["t9-k1.json"].log, `${home}/relics/${name}`, "the state file says where the log is");
  assert.ok(!r.stdout.includes(home + "/.config"), "state writes stay quiet");
});

test("runArgv: a sequence runs in order in one shell and stops at the first failure", { skip: !HAS_ZSH }, () => {
  const steps = [
    { id: "s1", label: "make dir", command: "mkdir -p sub && cd sub", step: 1, of: 3 },
    { id: "s2", label: "fail here", command: "echo in-$(basename $PWD)\nexit_with() { return $1 }\nexit_with 3", step: 2, of: 3 },
    { id: "s3", label: "never", command: "echo SHOULD-NOT-RUN", step: 3, of: 3 },
  ];
  const { r, sent, states, home, relics } = runScript(steps);
  assert.equal(r.status, 0, r.stderr);
  const out = relics["run-make-dir-all.log"];
  assert.match(out, /── step 1\/3 "make dir" ──/);
  assert.match(out, /in-sub/, "cd carries to the next step");
  assert.doesNotMatch(out, /SHOULD-NOT-RUN/);
  assert.deepEqual(
    Object.fromEntries(Object.entries(states).map(([k, v]) => [k, [v.state, v.exit]])),
    { "t9-s1.json": ["done", 0], "t9-s2.json": ["done", 3], "t9-s3.json": ["skipped", null] },
  );
  for (const f of ["t9-s1.json", "t9-s2.json", "t9-s3.json"]) assert.equal(states[f].log, `${home}/relics/run-make-dir-all.log`, f);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][2], `${RUN_NOTE} all finished: 1/3 "make dir" exit 0; 2/3 "fail here" exit 3; 3/3 "never" skipped. Output: ${home}/relics/run-make-dir-all.log`);
});

test("runArgv: each step's state carries its card's whole label", { skip: !HAS_ZSH }, () => {
  const labels = [`Ship "it" to \\ 'the server', with a name longer than the log file's forty characters`, `then ,"sent":"no" and "terminal":"t1" ✓ %s $(touch PWNED)`, "never\nrun"];
  const steps = labels.map((label, i) => ({ id: `s${i}`, label, command: i === 1 ? "echo out; false" : "echo out", step: i + 1, of: 3 }));
  const { r, states, home } = runScript(steps);
  assert.equal(r.status, 0, r.stderr);
  const s = [0, 1, 2].map((i) => states[`t9-s${i}.json`]);
  assert.deepEqual(s.map((x) => [x.label, x.state, x.sent]), [[labels[0], "done", "yes"], [labels[1], "done", "yes"], ["never run", "skipped", "yes"]]);
  assert.ok(!existsSync(join(home, "PWNED")));
  // One that only opens something keeps no log, so its record is all there is.
  const quiet = runScript([{ id: "q", label: "look at it", command: "open ." }], undefined, "#!/bin/sh\n").states["t9-q.json"];
  assert.deepEqual([quiet.label, quiet.state, quiet.exit, quiet.log], ["look at it", "done", 0, undefined]);
  // No label, and a file from before labels, still read.
  assert.ok(!("label" in runScript([{ id: "n", label: "", command: "echo" }]).states["t9-n.json"]));
});

test("runArgv with a record name: runstate files under that name, the log in them, and nothing sent", { skip: !HAS_ZSH }, () => {
  const steps = [
    { id: "a1b2c3d4e5", label: "Install the notes check", command: "echo one", step: 1, of: 2 },
    { id: "f6a7b8c9d0", label: "Get it running", command: "echo two; false", step: 2, of: 2 },
  ];
  const { r, sent, states, home } = runScript(steps, { record: "deploy-a12" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(sent, [], "no agent is told");
  assert.deepEqual(Object.keys(states).sort(), ["deploy-a12-a1b2c3d4e5.json", "deploy-a12-f6a7b8c9d0.json"]);
  const [one, two] = ["deploy-a12-a1b2c3d4e5.json", "deploy-a12-f6a7b8c9d0.json"].map((f) => states[f]);
  assert.deepEqual([one.state, one.exit, one.label, one.terminal], ["done", 0, "Install the notes check", "t42"]);
  assert.deepEqual([two.state, two.exit, two.label], ["done", 1, "Get it running"]);
  for (const s of [one, two]) {
    assert.match(s.log, /runlogs\/.*run-install-the-notes-check-all\.log$/, "the log is named in each record");
    assert.ok(!("sent" in s) && !("message" in s), "no delivery fields");
  }
  // A name that could be an agent's terminal, or isn't a name, writes nothing.
  for (const record of ["t12", "studio/t12", "deploy a1", "-x", "", null]) {
    const got = runScript([{ id: "k", label: "x", command: "echo" }], { record });
    assert.deepEqual([got.states, got.sent], [{}, []], String(record));
  }
  // With a Claude too, the Claude's name wins and it is told.
  const both = runScript([{ id: "k", label: "x", command: "echo" }], { claude: "t9", record: "deploy-a12" });
  assert.deepEqual([Object.keys(both.states), both.sent.length], [["t9-k.json"], 1]);
});

test("a record name's runs never show as Run cards: no agent's card, no lost result, never called stopped", async () => {
  const { stopRuns } = await import("../herdr/mods/herdr-signals/stopped.js");
  const { lostResults } = await import("../herdr/mods/herdr-signals/launch.js");
  const id = "a1b2c3d4e5";
  const states = {
    [`deploy-a12-${id}`]: readRunState({ state: "running", exit: null, terminal: "t77", at: 100, label: "Deploy it" }),
    [`deploy-a12-f6a7b8c9d0`]: readRunState({ state: "done", exit: 1, terminal: "t77", at: 200, label: "Deploy more" }),
  };
  // An agent whose card has the same id still gets only its own state.
  const agents = [ag("t1", "done")];
  const m = buildModel(agents, { t1: { name: "n", runs: [{ id, label: "Deploy it", command: "ls" }] } }, attentionStep({}, agents, 1), "s1", {}, 0, [], {}, states);
  assert.equal(m.agents[0].runs[0].state, null);
  assert.deepEqual(lostResults(states, new Set(), [], 1_000_000).lost, []);
  // Its terminal gone, with every machine ready: the page that ran it decides, not the rail.
  const look = { terminals: [{ address: "t1" }], panes: [], machines: [{ name: null, layout: "ready" }], readAt: () => 9e15 };
  const once = stopRuns(states, {}, look, 1000);
  const twice = stopRuns(states, once.seen, look, 2000);
  assert.equal(twice.states[`deploy-a12-${id}`].state, "running");
});

test("runArgv: a sequence that passes runs every step", { skip: !HAS_ZSH }, () => {
  const steps = [1, 2].map((n) => ({ id: `p${n}`, label: `p${n}`, command: `echo step-${n}`, step: n, of: 2 }));
  const { sent, states, relics } = runScript(steps);
  assert.match(relics["run-p1-all.log"], /step-1[\s\S]*step-2/);
  assert.equal(states["t9-p2.json"].exit, 0);
  assert.match(sent[0][2], /1\/2 "p1" exit 0; 2\/2 "p2" exit 0\. Output: /);
});

test("runArgv: the log name reaches run_log_pipe as one plain argument, whatever the label holds", { skip: !HAS_ZSH }, () => {
  const label = `it's "x" $(touch PWNED) \`touch PWNED2\`; touch PWNED3 & * ~ \\ | > end`;
  for (const steps of [
    [{ id: "h1", label, command: "echo out" }],
    [1, 2].map((n) => ({ id: `h${n}`, label: n === 1 ? label : "two", command: "echo out", step: n, of: 2 })),
  ]) {
    const { r, home } = runScript(steps, { claude: "t9", pipe: "rec --screen" }, null, {
      // rec: records how many arguments it got and each one, then files the log.
      rec: `#!/bin/sh\nprintf '%s\\n' "$#" "$@" > "$HOME/rec-args"\ncat > "$HOME/rec.log"\necho "$HOME/rec.log"\n`,
    });
    assert.equal(r.status, 0, r.stderr);
    const [argc, ...args] = readFileSync(join(home, "rec-args"), "utf8").trimEnd().split("\n");
    assert.equal(argc, "2", `--screen and the name, one argument: ${args.join(" | ")}`);
    assert.equal(args[0], "--screen");
    assert.match(args[1], /^run(-[a-z0-9]+)*$/, "the name is a plain slug");
    for (const f of ["PWNED", "PWNED2", "PWNED3"]) assert.ok(!existsSync(join(home, f)), `${f}: nothing in the label ran`);
  }
});

test("runArgv: no hc or repro on PATH still runs the command and keeps its output", { skip: !HAS_ZSH }, () => {
  const script = runArgv([{ id: "k", label: "x", command: "echo fine" }], null, { claude: "t9" })[2];
  const home = mkdtempSync(join(tmpdir(), "kit-nohc-"));
  const r = spawnSync("/bin/zsh", ["-fc", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { PATH: "/usr/bin:/bin", HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /fine/);
  const dir = join(home, ".config", "herdr-kit", "runlogs");
  const logs = readdirSync(dir);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^\d{4}-\d\d-\d\d-\d{6}-run-x\.log$/);
  assert.match(readFileSync(join(dir, logs[0]), "utf8"), /fine/);
});

test("runSlug: a filename word from the label", () => {
  assert.equal(runSlug("Merge the harness PR #134!"), "run-merge-the-harness-pr-134");
  assert.equal(runSlug("…"), "run");
  assert.ok(runSlug("x".repeat(99)).length <= 44);
});

const herdr = (view, list) => {
  const calls = [], sets = [];
  return { calls, sets, panes: () => list, shared: (k) => (k === "kit.view" ? view : null), setShared: (k, v) => sets.push([k, v]), run: (...a) => calls.push(a) };
};

test("openRunLog: opens the log in less under the Claude's pane; nothing without a log or pane", () => {
  const list = [{ pane: "p1", terminal: "t1", cwd: "/w" }];
  const h = herdr("focus", list);
  assert.equal(openRunLog("t1", "/r/x.log", h), true);
  assert.deepEqual(h.calls, [
    ["agent.focus", { terminal: "t1" }],
    ["pane.split", { direction: "down", pane: "p1", argv: ["less", "-R", "/r/x.log"] }],
  ]);
  const g = herdr("grid", list);
  openRunLog("t1", "/r/x.log", g);
  assert.deepEqual(g.calls, [], "the grid asks herdr-signals, and splits nothing itself");
  assert.deepEqual(g.sets, [
    ["kit.afterView", { view: "focus", address: "t1", argv: ["less", "-R", "/r/x.log"], log: "/r/x.log", name: "Log: x.log" }],
    ["kit.viewWant", "focus"],
  ]);
  assert.equal(h.sets.length, 0);
  for (const [addr, log, l] of [["t1", null, list], ["t1", "/r/x.log", []]]) {
    const n = herdr("focus", l);
    assert.equal(openRunLog(addr, log, n), false);
    assert.deepEqual(n.calls, []);
  }
});

test("runCard: splits a terminal under the Claude's pane; the grid goes to the focus view first", () => {
  const list = [{ pane: "p1", terminal: "t1", cwd: "/w" }];
  const h = herdr("focus", list);
  const steps = [{ id: "k", label: "list", command: "ls" }];
  assert.equal(runCard("t1", steps, h), true);
  assert.deepEqual(h.calls, [
    ["agent.focus", { terminal: "t1" }],
    ["pane.split", { direction: "down", pane: "p1", argv: runArgv(steps, "/w", { claude: "t1" }) }],
  ]);
  const g = herdr("grid", list);
  runCard("t1", steps, g);
  assert.deepEqual(g.calls, []);
  // The press itself (kit.runLaunch) is tests/run-delivery.test.js's.
  const handoff = g.sets.filter(([k]) => k !== "kit.runLaunch");
  const { launch, ...after } = handoff[0][1];
  assert.deepEqual([launch.key, launch.label], ["t1:k", "list"]);
  assert.deepEqual([["kit.afterView", after], handoff[1]], [
    ["kit.afterView", { view: "focus", address: "t1", argv: runArgv(steps, "/w", { claude: "t1" }), name: "▶ list" }],
    ["kit.viewWant", "focus"],
  ]);
  assert.deepEqual(h.sets.map(([k]) => k), ["kit.runLaunch"], "no view handoff outside the grid");
  const gone = herdr("focus", []);
  assert.equal(runCard("t1", steps, gone), false);
  assert.deepEqual(gone.calls, []);
});

test("copyCommand: copies, shows ✓ for 1.5 s", () => {
  const cx = fakeCx();
  let clip = null;
  cx.write_to_clipboard = (s) => { clip = s; };
  const view = { copied: null };
  copyCommand(view, "k", "ls -la", cx);
  assert.equal(clip, "ls -la");
  assert.equal(view.copied, "k");
  cx.advance(1499);
  assert.equal(view.copied, "k");
  cx.advance(2);
  assert.equal(view.copied, null);
});

// --- dismissing ---

test("dismissRun hides one card for one Claude; visibleRuns filters it", () => {
  const r1 = { label: "a", command: "ls" };
  const r2 = { label: "b", command: "pwd" };
  const agents = [{ address: "t1", runs: [r1, r2] }, { address: "t2", runs: [r1] }];
  const d = dismissRun(undefined, agents, "t1", r1);
  assert.deepEqual(visibleRuns(agents[0], d), [r2]);
  assert.deepEqual(visibleRuns(agents[1], d), [r1]);
  assert.deepEqual(visibleRuns(agents[0], null), [r1, r2]);
  assert.deepEqual(visibleRuns(undefined, d), []);
});

test("dismissRun drops keys for cards no Claude has any more", () => {
  const old = { label: "old", command: "ls" };
  const now = { label: "new", command: "pwd" };
  const d = dismissRun({ [runKey("t1", old)]: true, [runKey("gone", old)]: true }, [{ address: "t1", runs: [now] }], "t1", now);
  assert.deepEqual(Object.keys(d), [runKey("t1", now)]);
});

test("a dismissed card listed again unchanged stays dismissed; a numbered set keeps Run all", () => {
  const msg = (n, tag) => [
    `Step ${tag}.`, "", AI, "",
    ...[1, 2].flatMap((i) => [`**▶ Run ${i}/2:** prod deploy ${i}`, "", `${F}sh`, `make deploy${i}`, F, ""]),
  ].join("\n");
  const first = nextRuns([], msg(1, "one"));
  const agent = (runs) => ({ address: "t1", runs });
  assert.deepEqual(planRuns(agent(first), {}), [{ seq: first, of: 2, gaps: [], wait: null }]);
  let d = dismissRun(undefined, [agent(first)], "t1", first[0]);
  d = dismissRun(d, [agent(first)], "t1", first[1]);
  assert.deepEqual(visibleRuns(agent(first), d), []);
  // A later message lists the set again unchanged: the same cards, still dismissed.
  const again = nextRuns(first, msg(2, "two"));
  assert.deepEqual(again.map((r) => r.id), first.map((r) => r.id));
  assert.deepEqual(visibleRuns(agent(again), d), []);
  // The id still names the message it first came in.
  assert.notEqual(runCards(msg(2, "two"))[0].id, first[0].id);
});

test("mergeRuns does not double a card the same text posted under another message", () => {
  const a = { id: "a", label: "a", command: "x" };
  const a2 = { id: "z", label: "a", command: "x" };
  assert.deepEqual(mergeRuns([a], [a2]), [a]);
});

// --- the hook ---

function hookRig() {
  const home = mkdtempSync(join(tmpdir(), "kit-home-"));
  const transcript = join(home, "t.jsonl");
  writeFileSync(transcript, "");
  const file = join(home, ".config", "herdr-kit", "names", "term1.json");
  const hook = (input) => spawnSync("node", [NAME_HOOK], { input: JSON.stringify({ session_id: "s", transcript_path: transcript, ...input }), env: { ...process.env, HOME: home, HC_TERMINAL_ID: "term1", CLAUDE_JOB_DIR: "", CLAUDE_CODE_SESSION_KIND: "" }, encoding: "utf8" });
  const say = (...recs) => writeFileSync(transcript, recs.map((r) => JSON.stringify(r)).join("\n") + "\n");
  return { hook, read: () => JSON.parse(readFileSync(file, "utf8")), say, home };
}
/** What the ▶ Run script leaves when a run ends: runstate/<terminal>-<id>.json. */
function ranState(home, terminal, id, exit) {
  const dir = join(home, ".config", "herdr-kit", "runstate");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${terminal}-${id}.json`), JSON.stringify({ state: "done", exit, at: 1 }));
}
const user = (text) => ({ type: "user", message: { role: "user", content: text } });
const said = (text) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const asks = () => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", name: "AskUserQuestion", input: {} }] } });
const answer = () => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: "picked" }] } });
const two = `${AI}\n\n**▶ Run:** list\n\n${F}sh\nls\n${F}\n\n**▶ Run:** where\n\n${F}sh\npwd\n${F}`;

test("name hook: Stop writes runs, and a real prompt keeps the open ones", () => {
  const { hook, read } = hookRig();
  assert.equal(hook({ hook_event_name: "Stop", last_assistant_message: two }).status, 0);
  const a = read();
  assert.equal(a.card, "run");
  assert.deepEqual(strip(a.runs), [{ label: "list", command: "ls" }, { label: "where", command: "pwd" }]);
  hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "x" } });
  assert.deepEqual(read().runs, a.runs);
  hook({ hook_event_name: "UserPromptSubmit", prompt: "what about the other thing?" });
  assert.deepEqual(read().runs, a.runs);
  assert.equal(read().card, "run");
});

test("name hook: a Run note keeps the cards; a reply without a section drops none", () => {
  const { hook, read, home } = hookRig();
  hook({ hook_event_name: "Stop", last_assistant_message: two });
  const before = read().runs;
  hook({ hook_event_name: "UserPromptSubmit", prompt: `${RUN_NOTE} finished: "list" exited 0. Output: ~/.config/herdr-kit/runlogs/2026-11-08-run-list.log` });
  assert.deepEqual(read().runs, before);
  assert.equal(read().card, "run");
  hook({ hook_event_name: "Stop", last_assistant_message: "It worked: the listing looks right." });
  assert.deepEqual(read().runs, before, "a short reply keeps the list");
  assert.equal(read().card, "run");
  hook({ hook_event_name: "UserPromptSubmit", prompt: `${RUN_NOTE} finished: "where" exited 0 in terminal t6.` });
  hook({ hook_event_name: "Stop", last_assistant_message: `Good.\n\n${AI}\n\n**▶ Run:** next\n\n${F}sh\necho next\n${F}` });
  assert.deepEqual(read().runs.map((r) => r.label), ["next"], "a section names the whole open set");
  hook({ hook_event_name: "Stop", last_assistant_message: `Good.\n\n${two}\n\n**▶ Run:** next\n\n${F}sh\necho next\n${F}` });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where", "next"]);
  // A real prompt drops the two that ran clean; the one not run yet stays.
  const runs = read().runs;
  ranState(home, "term1", runs[0].id, 0);
  ranState(home, "term1", runs[1].id, 0);
  hook({ hook_event_name: "UserPromptSubmit", prompt: "ok, now something else" });
  hook({ hook_event_name: "Stop", last_assistant_message: "Done, nothing for you." });
  assert.deepEqual(read().runs.map((r) => r.label), ["next"]);
  assert.equal(read().card, "run");
});

test("name hook: Run cards before a selection menu show while it's up and stay after the answer", () => {
  const { hook, read, say } = hookRig();
  say(user("go"), said(two), asks());
  hook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"], "cards show while the menu is up");
  assert.equal(read().card, "decide");
  say(user("go"), said(two), asks(), answer(), said("Deploying now."));
  hook({ hook_event_name: "Stop", last_assistant_message: "Deploying now." });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"], "the answer doesn't drop them");
  assert.equal(read().card, "run");
  hook({ hook_event_name: "UserPromptSubmit", prompt: "thanks" });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"], "not run yet, so they stay");
});

test("name hook: a subagent's hand-back while a menu is up keeps its Run cards", () => {
  const { hook, read, say } = hookRig();
  say(user("go"), said(two), asks());
  hook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} });
  // Background work finishing comes in as queued prompts the user never typed.
  hook({ hook_event_name: "UserPromptSubmit", prompt: '<agent-message from="a2bff">\n[Subagent hand-back] done' });
  hook({ hook_event_name: "UserPromptSubmit", prompt: "<task-notification>\n<task-id>a2bff</task-id>\n<status>completed</status>" });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"], "the cards stay beside the menu");
  assert.equal(read().card, "decide");
  say(user("go"), said(two), asks(), answer(), said("Closing them now."));
  hook({ hook_event_name: "Stop", last_assistant_message: "Closing them now." });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"], "and stay after the answer");
});

test("name hook: a background session writes bg-<session>.json, never its stale terminal's file", () => {
  const home = mkdtempSync(join(tmpdir(), "kit-home-"));
  const dir = join(home, ".config", "herdr-kit", "names");
  const run = (env, session_id) => spawnSync("node", [NAME_HOOK], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id }), env: { ...process.env, HOME: home, HC_TERMINAL_ID: "t5q", CLAUDE_JOB_DIR: "", CLAUDE_CODE_SESSION_KIND: "", ...env }, encoding: "utf8" });
  assert.equal(run({ CLAUDE_CODE_SESSION_KIND: "bg" }, "8852b980-cd24").status, 0);
  assert.deepEqual(readdirSync(dir), ["bg-8852b980-cd24.json"]);
  run({ CLAUDE_CODE_SESSION_KIND: "bg" }, "../evil");
  assert.deepEqual(readdirSync(dir), ["bg-8852b980-cd24.json"], "an odd session id writes nothing");
  // What a background job's hooks really see: CLAUDE_CODE_SESSION_KIND is stripped, CLAUDE_JOB_DIR is set.
  run({ CLAUDE_CODE_SESSION_KIND: "", CLAUDE_JOB_DIR: "/home/x/.claude/jobs/9a1b" }, "9a1b-77");
  assert.deepEqual(readdirSync(dir).sort(), ["bg-8852b980-cd24.json", "bg-9a1b-77.json"]);
  run({ CLAUDE_CODE_SESSION_KIND: "", CLAUDE_JOB_DIR: "" }, "s2");
  assert.deepEqual(readdirSync(dir).sort(), ["bg-8852b980-cd24.json", "bg-9a1b-77.json", "t5q.json"], "a normal session keeps its terminal's file");
});

test("name hook: outside Herdr it leaves without reading stdin", () => {
  const home = mkdtempSync(join(tmpdir(), "kit-home-"));
  const payload = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" }, session_id: "s1" });
  writeFileSync(join(home, "stdin"), payload);
  // stdin is a file this test holds open too. The two share one read position, so
  // what's left to read here is what the hook didn't: no clock needed to tell.
  const leftBy = (terminal) => {
    const env = { ...process.env, HOME: home, CLAUDE_JOB_DIR: "", CLAUDE_CODE_SESSION_KIND: "", HC_TERMINAL_ID: terminal };
    if (!terminal) delete env.HC_TERMINAL_ID;
    const fd = openSync(join(home, "stdin"), "r");
    try {
      assert.equal(spawnSync("node", [NAME_HOOK], { env, stdio: [fd, "ignore", "ignore"] }).status, 0);
      return readFileSync(fd, "utf8");
    } finally {
      closeSync(fd);
    }
  };
  assert.equal(leftBy("t1"), "", "in Herdr the hook reads it all");
  assert.equal(leftBy(null), payload, "outside Herdr it reads none");
});

test("isHarnessPrompt: Run notes, hand-backs and task notifications, not the user", () => {
  for (const p of [`${RUN_NOTE} finished: "x" exited 0`, '<agent-message from="a1">\nhi', "  <task-notification>\n<task-id>x</task-id>"]) assert.equal(isHarnessPrompt(p), true, p);
  for (const p of ["go", "what is <task-notification>?", "", null]) assert.equal(isHarnessPrompt(p), false, String(p));
});

test("turnText: a task notification between the cards and the menu isn't a new turn", () => {
  const t = [user("go"), said(two), user("<task-notification>\n<status>completed</status>"), asks()].map((r) => JSON.stringify(r)).join("\n");
  assert.equal(turnText(t), two);
});

// Claude Code replays earlier messages into the transcript as these, hours later.
const replayed = ({ message }) => ({ type: "api-request-blob", sessionId: "s1", hash: "0f", message });
const lines = (...recs) => recs.map((r) => JSON.stringify(r)).join("\n");
const oldCards = `${AI}\n\n**▶ Run:** stale\n\n${F}sh\necho stale\n${F}`;

test("turnText: a replayed old reply isn't this turn's text", () => {
  assert.equal(turnText(lines(user("go"), said(two), replayed(said(oldCards)), asks())), two);
  assert.equal(turnText(lines(user("go"), replayed(said(oldCards)), asks())), "", "nor when this turn has said nothing");
});

test("turnText: a replayed user string isn't a new turn", () => {
  assert.equal(turnText(lines(user("go"), said(two), replayed(user("an earlier prompt")), asks())), two);
});

test("name hook: replayed records between the cards and the menu leave this turn's cards", () => {
  const { hook, read, say } = hookRig();
  say(user("go"), said(two), replayed(user("an earlier prompt")), replayed(said(oldCards)), asks());
  hook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"]);
});

test("name hook: Stop without its message skips a replayed old reply", () => {
  const { hook, read, say } = hookRig();
  say(user("go"), said(two), replayed(said(oldCards)));
  hook({ hook_event_name: "Stop" });
  assert.deepEqual(read().runs.map((r) => r.label), ["list", "where"]);
});

test("name hook: a menu with no cards before it doesn't read last turn's cards again", () => {
  const { hook, read, say } = hookRig();
  hook({ hook_event_name: "Stop", last_assistant_message: two });
  const before = read().runs;
  hook({ hook_event_name: "UserPromptSubmit", prompt: "next thing" });
  say(user("old"), said(two), user("next thing"), asks());
  hook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} });
  assert.deepEqual(read().runs, before, "the open cards, once each");
  assert.equal(read().card, "decide");
});

test("name hook: a second turn's message without action items leaves the first turn's cards", () => {
  const { hook, read } = hookRig();
  hook({ hook_event_name: "Stop", last_assistant_message: two });
  const first = read().runs;
  hook({ hook_event_name: "UserPromptSubmit", prompt: "and the docs?" });
  hook({ hook_event_name: "Stop", last_assistant_message: "The docs are updated too." });
  assert.deepEqual(read().runs, first);
  assert.equal(read().card, "run");
  // The next turn's section is the whole open set: a card listed again keeps its
  // id, one left out goes, a new one joins.
  hook({ hook_event_name: "UserPromptSubmit", prompt: "ship it" });
  hook({ hook_event_name: "Stop", last_assistant_message: `${AI}\n\n**▶ Run:** list\n\n${F}sh\nls\n${F}\n\n**▶ Run:** ship\n\n${F}sh\nmake ship\n${F}` });
  const third = read().runs;
  assert.deepEqual(third.map((r) => r.label), ["list", "ship"]);
  assert.equal(third[0].id, first[0].id, "the card listed again is the same card");
});

test("name hook: a failed run stays open; a new session starts with none", () => {
  const { hook, read, home } = hookRig();
  hook({ hook_event_name: "Stop", last_assistant_message: two });
  const [list, where] = read().runs;
  ranState(home, "t7", list.id, 1);
  ranState(home, "t7", where.id, 0);
  hook({ hook_event_name: "UserPromptSubmit", prompt: "it failed" });
  assert.deepEqual(read().runs, [list]);
  hook({ hook_event_name: "UserPromptSubmit", prompt: "hello", session_id: "s-new" });
  assert.deepEqual(read().runs, []);
  assert.equal(read().card, null);
});

test("name hook: a background session keeps its Run cards across turns", () => {
  const home = mkdtempSync(join(tmpdir(), "kit-home-"));
  const transcript = join(home, "t.jsonl");
  writeFileSync(transcript, "");
  const file = join(home, ".config", "herdr-kit", "names", "bg-8852b980-cd24.json");
  const hook = (input) => spawnSync("node", [NAME_HOOK], { input: JSON.stringify({ session_id: "8852b980-cd24", transcript_path: transcript, ...input }), env: { ...process.env, HOME: home, HC_TERMINAL_ID: "t5q", CLAUDE_JOB_DIR: "/home/x/.claude/jobs/8852b980", CLAUDE_CODE_SESSION_KIND: "" }, encoding: "utf8" });
  hook({ hook_event_name: "Stop", last_assistant_message: two });
  hook({ hook_event_name: "UserPromptSubmit", prompt: "what's next?" });
  hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } });
  hook({ hook_event_name: "Stop", last_assistant_message: "Still working through the round." });
  const rec = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(rec.runs.map((r) => r.label), ["list", "where"]);
  assert.equal(rec.card, "run");
});

test("nextRuns keeps the newest 8, and dropRan drops the ids that ran clean", () => {
  const r = (i) => ({ id: `k${i}`, label: `c${i}`, command: `echo ${i}` });
  const kept = [1, 2, 3, 4, 5, 6].map(r);
  const closing = (i) => `**▶ Run:** c${i}\n\n${F}sh\necho ${i}\n${F}`;
  const grown = [7, 8, 9].reduce((runs, i) => nextRuns(runs, closing(i)), kept);
  assert.deepEqual(grown.map((x) => x.label), ["c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"]);
  assert.deepEqual(nextRuns(kept, "No cards."), kept);
  assert.deepEqual(nextRuns(undefined, closing(1)).map((x) => x.label), ["c1"]);
  assert.deepEqual(dropRan(kept, new Set(["k1", "k3"])).map((x) => x.id), ["k2", "k4", "k5", "k6"]);
  assert.deepEqual(dropRan([{ label: "x", command: "y" }], new Set(["undefined"])), [{ label: "x", command: "y" }]);
});

// --- quiet runs close themselves ---

test("isQuietCommand: cd, open and gh --web only", () => {
  for (const q of [
    "open docs/guide.md",
    "cd ~/code/score-board\nopen docs/FRONTEND_INTEGRATION_GUIDE.md",
    "# check the page\nopen https://example.com",
    "gh pr view 115 --web",
    "gh pr view 117 -w",
    "gh browse",
    "cd ~/x && open y.md",
    "gh issue view 9 \\\n  --web",
  ]) assert.equal(isQuietCommand(q), true, q);
  for (const loud of [
    "gh pr view 115",
    "gh pr merge 117 --merge",
    "npm test",
    "open x.md && npm test",
    "",
    "# just a comment",
    "open x.md | cat",
    "gh pr view 1 --web > out.txt",
    "opener x",
  ]) assert.equal(isQuietCommand(loud), false, loud);
});

test("runArgv: a quiet run that worked exits (closing the pane) and sends no note", { skip: !HAS_ZSH }, () => {
  const script = runArgv([{ id: "q1", label: "open it", command: "cd /tmp && open -R /tmp" }], null, { claude: "t9" })[2];
  assert.match(script, /\[ -z "\$__kit_failed" \] && \{ rm -rf "\$__kit_tmp"; exit 0; \}\n/);
  assert.doesNotMatch(runArgv([{ label: "t", command: "npm test" }], null)[2], /&& \{ rm/);
  // Run it with a fake open on PATH: it must exit before the note and the shell.
  const { r, sent, states, relics } = runScript([{ id: "q2", label: "open it", command: "open guide.md" }], { claude: "t9" }, "#!/bin/sh\necho opened \"$1\"\n");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /opened guide.md/);
  assert.deepEqual(relics, {}, "nothing worth keeping");
  assert.equal(sent.length, 0);
  assert.deepEqual([states["t9-q2.json"].state, states["t9-q2.json"].exit], ["done", 0]);
  assert.equal(states["t9-q2.json"].log, undefined, "no log, so none recorded");
});

test("runArgv: a quiet run that fails keeps its output and tells the Claude", { skip: !HAS_ZSH }, () => {
  const { sent, states, relics } = runScript([{ id: "q3", label: "open it", command: "open missing.md" }], { claude: "t9", pipe: "repro --screen" }, "#!/bin/sh\necho 'no such file' >&2\nexit 1\n");
  assert.match(relics["run-open-it.log"], /no such file/);
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /"open it" exited 1/);
  assert.equal(states["t9-q3.json"].exit, 1);
});

test("runKey: printable, per card, and survives a JSON round trip", () => {
  const a = { id: "k1", label: "a", command: "ls" };
  const b = { id: "k2", label: "a", command: "ls" };
  const c = { label: "no id", command: "pwd" };
  const d = { label: "no id", command: "whoami" };
  for (const r of [a, b, c, d]) assert.match(runKey("t1p", r), /^[\x21-\x7e]+$/);
  assert.equal(runKey("t1p", a), "t1p:k1");
  assert.equal(new Set([a, b, c, d].map((r) => runKey("t1p", r))).size, 4);
  const stored = JSON.parse(JSON.stringify(dismissRun({}, [{ address: "t1p", runs: [a, b] }], "t1p", a)));
  assert.deepEqual(visibleRuns({ address: "t1p", runs: [a, b] }, stored), [b]);
});

test("name hook: AskUserQuestion records the menu; its answer clears it", () => {
  const { hook, read, say } = hookRig();
  say(user("go"), asks());
  hook({ hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: { questions: [{ header: "H", question: "Q?", multiSelect: false, options: [{ label: "A" }, { label: "B" }] }] } });
  assert.equal(read().menu.questions[0].question, "Q?");
  const { menu } = read();
  hook({ hook_event_name: "PostToolUse", tool_name: "AskUserQuestion", tool_input: { questions: menu.questions } });
  assert.equal(read().menu, null);
});
test("name hook: PermissionRequest records tool and detail; Stop clears it and stores the Ask text", () => {
  const { hook, read } = hookRig();
  hook({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "./deploy.sh prod" } });
  assert.deepEqual(read().perm, { tool: "Bash", detail: "./deploy.sh prod" });
  hook({ hook_event_name: "Stop", last_assistant_message: "Done.\n\n## Your action items\n\n**? Ask:** which box?" });
  assert.equal(read().perm, null);
  assert.equal(read().ask_text, "which box?");
  hook({ hook_event_name: "UserPromptSubmit", prompt: "box 2" });
  assert.equal(read().ask_text, null);
});

// --- the last-reply peek's Copy pill ---

/** Every call recorded in a stub element tree, flattened. */
const flat = (el) => (el?.calls ?? []).flatMap((c) => [c, ...c.slice(1).flatMap(flat)]);
const T = { foreground: "f", muted: "m", border: "b", hover: "h", dim: "d" };

test("replyBlock: a Copy pill beside the heading when there is a reply, nothing when not", () => {
  const { replyBlock } = look;
  assert.equal(replyBlock(T, "t1", [], null, () => {}), null);
  const calls = flat(replyBlock(T, "t1", ["a", "• b"], null, () => {}));
  assert.ok(calls.some((c) => c[0] === "id" && c[1] === "said-cp-t1"), "pill present");
  assert.ok(calls.some((c) => c[0] === "child" && c[1] === "Copy"));
  assert.ok(calls.some((c) => c[0] === "child" && c[1] === "✓ LAST REPLY"));
});

test("replyBlock: the pill reads ✓ Copied while this reply is the one copied", () => {
  const { replyBlock } = look;
  const labels = (copied) => flat(replyBlock(T, "t1", ["a"], copied, () => {})).filter((c) => c[0] === "child").map((c) => c[1]);
  assert.ok(labels("said-t1").includes("✓ Copied"));
  assert.ok(!labels("said-t1").includes("Copy"));
  assert.ok(labels("run-x").includes("Copy"), "another key's flash does not show here");
});

test("replyText joins the rows with newlines, bullets kept; copying flashes via copyCommand", () => {
  const { replyText } = look;
  const rows = ["First paragraph", "• one", "• two"];
  assert.equal(replyText(rows), "First paragraph\n• one\n• two");
  const cx = fakeCx();
  let clip = null;
  cx.write_to_clipboard = (s) => { clip = s; };
  const view = { copied: null };
  copyCommand(view, "said-t1", replyText(rows), cx);
  assert.equal(clip, "First paragraph\n• one\n• two");
  assert.equal(view.copied, "said-t1");
  cx.advance(1501);
  assert.equal(view.copied, null);
});

test("every runCard/openRunLog call in the kit mods passes setShared", async () => {
  const { readFileSync } = await import("node:fs");
  let seen = 0;
  for (const m of ["kit-rail", "kit-tabs", "kit-pane"]) {
    const src = readFileSync(new URL(`../herdr/mods/${m}/main.js`, import.meta.url), "utf8");
    for (const [call] of src.matchAll(/\b(?:runCard|openRunLog)\([^;\n]*\{[^}]*\}(?:, [\w.]+)?\)/g)) {
      seen++;
      assert.match(call, /\bsetShared\b/, `${m}: ${call}`);
      assert.match(call, /\bnotify\b/, `${m}: ${call}`);
    }
  }
  assert.equal(seen, 5);
});

test("commandPreview: the first line that does something, past cd and comments", () => {
  // A card keeps lines to 60 characters, so it often opens with `cd` alone.
  assert.equal(commandPreview("cd ~/notes/runbook\nopen 2026-11-20-deploy.md"), "open 2026-11-20-deploy.md …");
  assert.equal(commandPreview("# merge it\ngh pr merge 88 --squash"), "gh pr merge 88 --squash …");
  assert.equal(commandPreview("cd ~/a\n\n# then\nnpm test\nnpm run build"), "npm test …");
  assert.equal(commandPreview("gh pr merge 88"), "gh pr merge 88");
  assert.equal(commandPreview("npm test\nnpm run build"), "npm test …");
  // A line that changes folder and does more on it is the work itself.
  assert.equal(commandPreview("cd web && npm test"), "cd web && npm test");
  // Nothing but cd and comments: show the first line, as before.
  assert.equal(commandPreview("cd ~/a\n# just go there"), "cd ~/a …");
  assert.equal(commandPreview("cd ~/a"), "cd ~/a");
});

test("a Run card's command line shows commandPreview, the full block on hover", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-rail/main.js", import.meta.url), "utf8");
  assert.match(src, /const first = commandPreview\(r\.command\)/);
});
