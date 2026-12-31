// A Claude on another machine (address "<machine>/<terminal>")
// writes its names and runstate files on that machine. herdr-signals reads
// them there (exec and readTextFile with `on`), so its Run cards reach this
// rail, and ▶ Run runs on the Claude's machine under its own terminal id.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { remoteMachines, splitAddress, parseRemoteListing, parseWhole, percent, record, remoteDismissed, wholeArgs, REMOTE_LIST } = await import("../herdr/mods/herdr-signals/remote.js");
const { runCard } = await import("../herdr/mods/kit-rail/look.js");
const { homeBackground } = await import("../herdr/mods/herdr-signals/folder.js");

const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; console.log = realLog; });

const RHOME = "/home/far";
const RNAMES = `${RHOME}/.config/herdr-kit/names`;
const RRUNS = `${RHOME}/.config/herdr-kit/runstate`;
const agent = (address, status) => ({ address, status, since: null, focused: false, tab: "tab-" + address, tab_name: "x", tab_named: false, space: "s-" + address, space_name: "S", pane: "p-" + address, seq: 1, app: "claude-code", title: "x" });
const RCTX = `${RHOME}/.config/herdr-kit/ctx`;
const RMODEL = `${RHOME}/.config/herdr-kit/model`;
// ctx and model are {file: text}: the listing carries their contents, not their stamps.
const listing = (names, runs, { ctx = {}, model = {}, saved = false } = {}) => [
  ...(saved ? ["@dismissed saved"] : []),
  `@names ${RNAMES}`, ...names.map((f) => `1797000000.5 120 ${RNAMES}/${f}`),
  `@runstate ${RRUNS}`, ...runs.map((f) => `1797000000.5 80 ${RRUNS}/${f}`),
  `@ctx ${RCTX}`, ...Object.entries(ctx).map(([f, t]) => `${RCTX}/${f}:${t}`),
  `@model ${RMODEL}`, ...Object.entries(model).map(([f, t]) => `${RMODEL}/${f}:${t}`),
].join("\n") + "\n";
const OPUS = { app: "claude-code", session: "far-1", id: "claude-opus-5-5", name: "Opus 5.5", provider: "anthropic", at: 1 };

test("splitAddress and remoteMachines read the machine prefix", () => {
  assert.deepEqual(splitAddress("studio/t12"), { machine: "studio", terminal: "t12" });
  assert.deepEqual(splitAddress("t3"), { machine: null, terminal: "t3" });
  assert.deepEqual(remoteMachines([{ address: "t1" }, { address: "studio/t2" }, { address: "box/t9" }, { address: "studio/t5" }]), ["box", "studio"]);
});

test("parseRemoteListing: stamps per folder; a missing folder is empty; no header is a failed listing", () => {
  const out = parseRemoteListing(listing(["t12.json", "junk.txt"], ["t12-k1.json"]));
  assert.equal(out.names.dir, RNAMES);
  assert.deepEqual(Object.keys(out.names.stamps), ["t12.json"]);
  assert.deepEqual(Object.keys(out.runstate.stamps), ["t12-k1.json"]);
  assert.deepEqual(parseRemoteListing(`@names ${RNAMES}\n@runstate ${RRUNS}\n`).names.stamps, {});
  assert.equal(parseRemoteListing(""), null);
  assert.equal(parseRemoteListing("sh: stat: not found\n"), null);
});

test("the listing script is portable sh: BSD stat first, GNU stat after, every folder", () => {
  assert.match(REMOTE_LIST, /stat -f '%Fm %z %N'/);
  assert.match(REMOTE_LIST, /stat -c/);
  assert.match(REMOTE_LIST, /names runstate/);
  assert.match(REMOTE_LIST, /ctx model/);
  assert.doesNotMatch(REMOTE_LIST, /\bzsh\b|\[\[/);
});

test("the listing script runs under a real sh and stat, and its output parses (the remote side, scripted)", () => {
  const home = mkdtempSync(join(tmpdir(), "remote-list-"));
  try {
    mkdirSync(join(home, ".config/herdr-kit/names"), { recursive: true });
    writeFileSync(join(home, ".config/herdr-kit/names/t12.json"), "{}");
    const r = spawnSync("sh", ["-c", REMOTE_LIST], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    assert.equal(r.status, 0);
    const out = parseRemoteListing(r.stdout);
    assert.deepEqual(Object.keys(out.names.stamps), ["t12.json"]);
    assert.deepEqual(out.runstate.stamps, {}, "a missing runstate folder lists empty");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("homeBackground: a remote background session's file homes to its remote terminal", () => {
  const files = { "studio/bg-abc": { name: "Ship it", at: 1 } };
  const out = homeBackground([{ address: "studio/t12", title: "✳ Ship it" }], files);
  assert.equal(out["studio/t12"], files["studio/bg-abc"]);
});

// The context meter and the model chip of a remote Claude.
test("parseRemoteListing: ctx and model come with their contents; junk and odd names are left out", () => {
  const out = parseRemoteListing(listing([], [], {
    ctx: { t12: "63", "t13.99.tmp": "5", t14: "soon", t15: "200" },
    model: { t12: JSON.stringify(OPUS), t13: '{"app":"claude-co', t14: "[1]", "../t1": "{}" },
  }));
  assert.deepEqual(out.ctx, { t12: 63 });
  assert.deepEqual(out.model, { t12: OPUS });
  const bare = parseRemoteListing(`@names ${RNAMES}\n@runstate ${RRUNS}\n`);
  assert.deepEqual([bare.ctx, bare.model], [{}, {}], "no such folders: no readings");
});

test("the listing script prints ctx and model contents under a real sh, in folders with a colon or a missing newline", () => {
  const home = mkdtempSync(join(tmpdir(), "remote:list-"));
  const kit = join(home, ".config/herdr-kit");
  try {
    for (const d of ["names", "ctx", "model"]) mkdirSync(join(kit, d), { recursive: true });
    writeFileSync(join(kit, "ctx/t12"), "63\n");
    writeFileSync(join(kit, "ctx/t13"), "7");
    writeFileSync(join(kit, "model/t12"), JSON.stringify(OPUS) + "\n");
    // Contents that look like the listing's own lines stay contents.
    writeFileSync(join(kit, "model/t13"), "@names /evil\n");
    const r = spawnSync("sh", ["-c", REMOTE_LIST], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    assert.equal(r.status, 0);
    const out = parseRemoteListing(r.stdout);
    assert.equal(out.names.dir, join(kit, "names"));
    assert.deepEqual(out.ctx, { t12: 63, t13: 7 });
    assert.deepEqual(out.model, { t12: OPUS });
    assert.ok(!existsSync(join(kit, "runs-dismissed-remote.json")), "nothing is written unless asked");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// What this rail hid, written where that machine's card hook reads it.
test("remoteDismissed: one machine's hidden cards under its own terminal ids, in a fixed order", () => {
  const d = { "studio/t12:k2": true, "studio/t12:k1": true, "t1:k1": true, "box/t12:k9": true, "studio/t3:k1": false };
  assert.equal(remoteDismissed(d, "studio"), '{"t12:k1":true,"t12:k2":true}');
  assert.equal(remoteDismissed(d, "nowhere"), "{}");
  assert.equal(remoteDismissed(null, "studio"), "{}");
});

test("the listing script saves the dismissed cards it is given as plain text, whatever they hold", () => {
  const home = mkdtempSync(join(tmpdir(), "remote-dismiss-"));
  const kit = join(home, ".config/herdr-kit");
  const evil = '{"t12:$(touch PWNED)`touch PWNED`\'; touch PWNED; %s\\\\n":true}';
  const go = (...args) => spawnSync("sh", ["-c", REMOTE_LIST, "sh", ...args], { cwd: home, env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  try {
    mkdirSync(kit, { recursive: true });
    const r = go(evil);
    assert.equal(parseRemoteListing(r.stdout).saved, true);
    assert.equal(readFileSync(join(kit, "runs-dismissed-remote.json"), "utf8"), evil + "\n");
    assert.ok(!existsSync(join(home, "PWNED")), "nothing in it ran");
    assert.deepEqual(readdirSync(kit), ["runs-dismissed-remote.json"], "no temp file stays behind");
    assert.equal(parseRemoteListing(go().stdout).saved, false);
    // A write that can't land says so: here the file's place is taken by a folder.
    rmSync(join(kit, "runs-dismissed-remote.json"));
    mkdirSync(join(kit, "runs-dismissed-remote.json"));
    const bad = parseRemoteListing(go("{}").stdout);
    assert.equal(bad.saved, false);
    assert.ok(bad.names, "the listing still comes");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

/** The remote side played by host.exec: what each `sh` on studio was given, and how it answers. */
const far = { saves: [], ok: true, calls: 0, ctx: {}, model: {} };

async function start() {
  Object.assign(far, { saves: [], ok: true, calls: 0, ctx: { t12: "63" }, model: { t12: JSON.stringify(OPUS) } });
  resetHost();
  host.now = 1_797_000_000_000;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.machines = [{ name: null, layout: "ready" }, { name: "studio", layout: "ready" }];
  host.files = {
    "/home/test/.config/herdr-kit/config.json": JSON.stringify({ update_check: false, away_toast: false, run_cards: true }),
    [`studio:${RNAMES}/t12.json`]: JSON.stringify({ name: "far work", at: 1, session_id: "far-1", runs: [{ id: "k1", label: "deploy the thing", command: "make deploy" }] }),
    [`studio:${RRUNS}/t12-k1.json`]: JSON.stringify({ state: "done", exit: 0, terminal: "t40", at: 1796999990 }),
  };
  host.agents = [agent("t1", "working"), agent("studio/t12", "done")];
  host.exec = async (cmd, args, o) => {
    if (o?.on) far.calls++;
    if (o?.on === "studio" && cmd === "sh") {
      const saved = args.length > 3 && far.ok;
      if (args.length > 3) far.saves.push(args[3]);
      return { code: 0, stdout: listing(["t12.json"], ["t12-k1.json"], { ctx: far.ctx, model: far.model, saved }), stderr: "" };
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  console.log = () => {};
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = { layout: "scruffy" };
  view.init({}, cx);
  await cx.settle();
  await cx.advance(12_000);
  return { cx, view };
}

test("a remote Claude's Run cards and their run state reach this rail", async () => {
  await start();
  const remote = host.execs.filter(([c]) => c === "sh");
  assert.ok(remote.length >= 1, "the remote folders were listed");
  const row = host.shared["herdr-kit"].agents.find((a) => a.address === "studio/t12");
  assert.ok(row, "the remote Claude is on the rail");
  assert.equal(row.name, "far work", "its names file was read on its machine");
  assert.equal(row.runs.length, 1);
  assert.equal(row.runs[0].label, "deploy the thing");
  assert.equal(row.runs[0].state?.state, "done", "the run state written on its machine is shown");
  assert.equal(row.runs[0].state?.terminal, "studio/t40", "the run's terminal carries its machine");
});

const farRow = () => host.shared["herdr-kit"].agents.find((a) => a.address === "studio/t12");

test("a remote Claude's context meter and model chip reach this rail, and follow a change", async () => {
  const { cx } = await start();
  assert.equal(farRow().ctx_left, 63);
  assert.equal(farRow().model.family, "opus");
  far.ctx = { t12: "41" };
  far.model = { t12: JSON.stringify({ ...OPUS, id: "claude-haiku-5-5", at: 2 }) };
  await cx.advance(12_000);
  assert.equal(farRow().ctx_left, 41);
  assert.equal(farRow().model.family, "haiku");
  // This Mac's own t12 is another Claude.
  assert.equal(host.shared["herdr-kit"].agents.find((a) => a.address === "t1").ctx_left ?? null, null);
  host.exec = async (cmd, args, o) => { if (o?.on) throw new Error("unreachable"); return { code: 0, stdout: "", stderr: "" }; };
  await cx.advance(12_000);
  assert.equal(farRow().ctx_left, 41, "an unreachable machine keeps its last reading");
});

test("ctx, model and a dismissed card add no call to the other machine: one sh every 6 s, nothing read again", async () => {
  const { cx } = await start();
  const reads = [];
  host.holdRead = (p) => { if (p.startsWith(RHOME)) reads.push(p); };
  far.calls = 0;
  far.ctx = { t12: "12" };
  host.shared["kit.runsDismissed"] = { "studio/t12:k1": true };
  await cx.advance(60_000);
  assert.equal(far.calls, 10, "60 s is 10 listings");
  assert.deepEqual(reads, []);
  assert.equal(farRow().ctx_left, 12);
});

test("a card dismissed here for a remote Claude is written on its machine once, and again when it changes", async () => {
  const { cx } = await start();
  assert.deepEqual(far.saves, ["{}"], "a fresh start clears what an earlier run left");
  host.shared["kit.runsDismissed"] = { "studio/t12:k1": true, "t1:zz": true };
  await cx.advance(18_000);
  assert.deepEqual(far.saves, ["{}", '{"t12:k1":true}']);
  far.ok = false;
  host.shared["kit.runsDismissed"] = {};
  await cx.advance(12_000);
  assert.deepEqual(far.saves.slice(2), ["{}", "{}"], "a write that didn't land is tried at the next listing");
  far.ok = true;
  await cx.advance(18_000);
  assert.equal(far.saves.length, 5);
});

test("an unreachable machine leaves the rail working and keeps its last good copy", async () => {
  const { cx } = await start();
  host.exec = async (cmd, args, o) => { if (o?.on) throw new Error("unreachable"); return { code: 0, stdout: "", stderr: "" }; };
  await cx.advance(12_000);
  const row = host.shared["herdr-kit"].agents.find((a) => a.address === "studio/t12");
  assert.equal(row.runs.length, 1, "a failed listing keeps the last good copy");
});

test("▶ Run on a remote Claude: split under its pane, runstate and hc send use the machine's own terminal id", () => {
  const runs = [];
  const h = {
    panes: () => [{ pane: "studio/p7", terminal: "studio/t12", cwd: "/home/far/repo" }],
    shared: () => null, setShared: () => null,
    run: (a, args) => runs.push([a, args]),
  };
  assert.equal(runCard("studio/t12", [{ id: "k1", label: "deploy", command: "make deploy" }], h), true);
  const split = runs.find(([a]) => a === "pane.split");
  assert.equal(split[1].pane, "studio/p7");
  const script = split[1].argv.join(" ");
  assert.match(script, /__kit_claude=\S*\bt12\b\S*\n/);
  assert.match(script, /runstate\/"'t12'"-/);
  assert.match(script, /hc send 't12' /);
  assert.doesNotMatch(script, /studio/);
});

// The log goes through the pipe of the machine the run is on, read there.
test("▶ Run on a remote Claude never carries this Mac's run_log_pipe; a local one does", () => {
  const script = (terminal) => {
    const runs = [];
    runCard(terminal, [{ id: "k1", label: "deploy", command: "make deploy" }], {
      panes: () => [{ pane: "p", terminal, cwd: "/w" }],
      shared: (k) => (k === "kit.runLogPipe" ? "this-macs-pipe --file" : null), setShared: () => null,
      run: (a, args) => runs.push([a, args]),
    });
    return runs.find(([a]) => a === "pane.split")[1].argv.join(" ");
  };
  assert.match(script("t12"), /this-macs-pipe --file/);
  assert.doesNotMatch(script("t12"), /config\.json/);
  assert.doesNotMatch(script("studio/t12"), /this-macs-pipe/);
});

test("a remote run files its log through that machine's own run_log_pipe, else in its runlogs folder", { skip: spawnSync("zsh", ["-c", "true"]).status !== 0 }, () => {
  const run = (config) => {
    const home = mkdtempSync(join(tmpdir(), "remote-pipe-"));
    mkdirSync(join(home, ".config/herdr-kit"), { recursive: true });
    if (config !== null) writeFileSync(join(home, ".config/herdr-kit/config.json"), config);
    writeFileSync(join(home, "rec"), '#!/bin/sh\nprintf "%s\\n" "$#" "$@" > "$HOME/rec-args"\ncat > "$HOME/rec.log"\necho "$HOME/rec.log"\n', { mode: 0o755 });
    const runs = [];
    runCard("studio/t12", [{ id: "k1", label: "it's $(touch PWNED)", command: "echo far-out" }], {
      panes: () => [{ pane: "studio/p7", terminal: "studio/t12", cwd: home }],
      shared: (k) => (k === "kit.runLogPipe" ? "this-macs-pipe" : null), setShared: () => null,
      run: (a, args) => runs.push([a, args]),
    });
    const [, , script] = runs.find(([a]) => a === "pane.split")[1].argv;
    const r = spawnSync("zsh", ["-fc", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(home, "PWNED")));
    const logs = join(home, ".config/herdr-kit/runlogs");
    const out = { args: existsSync(join(home, "rec-args")) ? readFileSync(join(home, "rec-args"), "utf8") : null, logs: existsSync(logs) ? readdirSync(logs).length : 0, log: JSON.parse(readFileSync(join(home, ".config/herdr-kit/runstate/t12-k1.json"), "utf8")).log };
    rmSync(home, { recursive: true, force: true });
    return { ...out, home };
  };
  const own = run(JSON.stringify({ run_log_pipe: "~/rec --screen" }));
  assert.equal(own.args, "2\n--screen\nrun-it-s-touch-pwned\n", "its own pipe, with the log's name as one argument");
  assert.equal(own.log, join(own.home, "rec.log"));
  assert.equal(own.logs, 0);
  for (const config of [null, "{not json", "{}", '{"run_log_pipe": 7}', '{"run_log_pipe": "no-such-command"}', '{"run_log_pipe": "broken ( \'"}']) {
    const r = run(config);
    assert.deepEqual([r.args, r.logs], [null, 1], `${config}: the runlogs folder`);
  }
});

test("this machine's ctx and model folders are read whole by one grep", () => {
  const dir = mkdtempSync(join(tmpdir(), "whole-"));
  const read = (d, parse) => { const r = spawnSync("/usr/bin/grep", wholeArgs(d), { encoding: "utf8" }); return { code: r.status, got: parseWhole(d, r.stdout, parse) }; };
  try {
    mkdirSync(join(dir, "ctx/sub"), { recursive: true });
    assert.deepEqual(read(join(dir, "ctx"), percent), { code: 1, got: {} }, "nothing in it");
    assert.deepEqual(read(join(dir, "gone"), percent), { code: 2, got: {} }, "no such folder");
    for (const [f, text] of Object.entries({ t1: "64\n", "bg-s9": "41", t2: "junk\n", t3: "", "t4.99.tmp": "5\n", "sub/t5": "6\n" })) writeFileSync(join(dir, "ctx", f), text);
    assert.deepEqual(read(join(dir, "ctx"), percent), { code: 0, got: { t1: 64, "bg-s9": 41 } });
    mkdirSync(join(dir, "model"));
    writeFileSync(join(dir, "model/t1"), JSON.stringify(OPUS) + "\n");
    writeFileSync(join(dir, "model/t2"), "[1]\n");
    writeFileSync(join(dir, "model/t3"), "{half");
    assert.deepEqual(read(join(dir, "model"), record).got, { t1: OPUS });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
