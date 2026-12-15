// A Claude on another machine (address "<machine>/<terminal>")
// writes its names and runstate files on that machine. herdr-signals reads
// them there (exec and readTextFile with `on`), so its Run cards reach this
// rail, and ▶ Run runs on the Claude's machine under its own terminal id.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { remoteMachines, splitAddress, parseRemoteListing, REMOTE_LIST } = await import("../herdr/mods/herdr-signals/remote.js");
const { runCard } = await import("../herdr/mods/kit-rail/look.js");
const { homeBackground } = await import("../herdr/mods/herdr-signals/folder.js");

const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
test.after(() => { Date.now = realNow; console.log = realLog; });

const RHOME = "/home/far";
const RNAMES = `${RHOME}/.config/herdr-kit/names`;
const RRUNS = `${RHOME}/.config/herdr-kit/runstate`;
const agent = (address, status) => ({ address, status, since: null, focused: false, tab: "tab-" + address, tab_name: "x", tab_named: false, space: "s-" + address, space_name: "S", pane: "p-" + address, seq: 1, app: "claude-code", title: "x" });
const listing = (names, runs) => [
  `@names ${RNAMES}`, ...names.map((f) => `1797000000.5 120 ${RNAMES}/${f}`),
  `@runstate ${RRUNS}`, ...runs.map((f) => `1797000000.5 80 ${RRUNS}/${f}`),
].join("\n") + "\n";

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

test("the listing script is portable sh: BSD stat first, GNU stat after, both folders", () => {
  assert.match(REMOTE_LIST, /stat -f '%Fm %z %N'/);
  assert.match(REMOTE_LIST, /stat -c/);
  assert.match(REMOTE_LIST, /names runstate/);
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

async function start() {
  resetHost();
  host.now = 1_797_000_000_000;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.machines = [{ name: null, layout: "ready" }, { name: "studio", layout: "ready" }];
  host.files = {
    "/home/test/.config/herdr-kit/config.json": JSON.stringify({ update_check: false, away_toast: false, run_cards: true }),
    [`studio:${RNAMES}/t12.json`]: JSON.stringify({ name: "far work", at: 1, runs: [{ id: "k1", label: "deploy the thing", command: "make deploy" }] }),
    [`studio:${RRUNS}/t12-k1.json`]: JSON.stringify({ state: "done", exit: 0, terminal: "t40", at: 1796999990 }),
  };
  host.agents = [agent("t1", "working"), agent("studio/t12", "done")];
  host.exec = async (cmd, args, o) => {
    if (o?.on === "studio" && cmd === "sh") return { code: 0, stdout: listing(["t12.json"], ["t12-k1.json"]), stderr: "" };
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
