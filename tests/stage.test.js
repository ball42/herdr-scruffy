// scripts/demo/stage.py: the README shots' plan. --dry-run prints it and calls no Herdr; stage() is run with a stand-in for Herdr and the clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const stage = (...flags) => {
  const env = { ...process.env };
  delete env.HERDR_APP_HOME;
  return spawnSync("python3", ["-I", join(ROOT, "scripts/demo/stage.py"), ...flags], { encoding: "utf8", env });
};
const plan = () => JSON.parse(stage("--dry-run").stdout);

test("stage: weather-app with two Claudes first, one of them on a permission ask", () => {
  const p = plan();
  assert.equal(p[0].space, "weather-app");
  assert.equal(p[0].agents.length, 2);
  assert.ok(p[0].agents.some((a) => a.state === "blocked" && a.extra.perm));
});

test("stage: each Claude has a context reading and a model, from more than one family", () => {
  const agents = plan().flatMap((s) => s.agents);
  for (const a of agents) {
    assert.ok(Number.isInteger(a.ctx) && a.ctx >= 5 && a.ctx <= 95, `${a.title} ctx ${a.ctx}`);
    assert.match(a.model.id, /^claude-(opus|sonnet|haiku)-/, a.title);
    assert.ok(a.model.name, a.title);
  }
  assert.ok(new Set(agents.map((a) => a.model.id.split("-")[1])).size >= 2, "more than one model family");
});

test("stage: an unknown flag, or no test window named, stops before anything runs", () => {
  assert.match(stage("--preview").stderr, /unknown argument --preview \(use --dry-run\)/);
  assert.match(stage().stderr, /set HERDR_APP_HOME/);
});

// Loads stage.py and runs stage() on a folder: `do` and `sleep` log what was there when they were called.
const DRIVE = `
import importlib.util, json, os, sys
script, kit = sys.argv[1:]
spec = importlib.util.spec_from_file_location("stage", script)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
log = []
def names():
    d = os.path.join(kit, "names")
    return {f: json.load(open(os.path.join(d, f)))["at"] for f in sorted(os.listdir(d))} if os.path.isdir(d) else {}
def do(cmd, args):
    log.append({"call": cmd, "names": names()})
    n = len(log)
    return {} if n == 4 else {"space": "s%d" % n, "terminal": "t%d" % n}
clock = [1000.0]
m.time.time = lambda: clock[0]
def sleep(s):
    log.append({"call": "sleep", "names": names()})
    clock[0] += s
sys.stdout = sys.stderr
m.stage(kit, do=do, sleep=sleep)
log.append({"call": "end", "names": names()})
sys.__stdout__.write(json.dumps(log))
`;

test("stage: every names file is written once all the tabs are there, and again later", (t) => {
  const kit = mkdtempSync(join(tmpdir(), "stage-"));
  t.after(() => rmSync(kit, { recursive: true, force: true }));
  const r = spawnSync("python3", ["-I", "-B", "-c", DRIVE, join(ROOT, "scripts/demo/stage.py"), kit], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const log = JSON.parse(r.stdout);
  const agents = plan().flatMap((s) => s.agents);
  const opened = log.filter((l) => l.call.endsWith(".new"));
  assert.equal(opened.length, agents.length);
  assert.deepEqual(log.slice(agents.length).map((l) => l.call), ["sleep", "sleep", "end"], "no tab is made after the names");
  for (const l of log.slice(0, agents.length + 1)) assert.deepEqual(l.names, {}, "no names file while tabs are still being made");
  // The fourth tab didn't open, so it has no terminal to name.
  const files = agents.map((_, i) => `t${i + 1}.json`).filter((f) => f !== "t4.json").sort();
  const [, second, end] = log.slice(agents.length);
  assert.deepEqual(Object.keys(second.names), files);
  assert.deepEqual(Object.keys(end.names), files);
  for (const f of files) assert.ok(end.names[f] > second.names[f], `${f} is written again`);
  assert.equal(JSON.parse(readFileSync(join(kit, "names/t1.json"), "utf8")).name, agents[0].title);
  for (const sub of ["ctx", "model"]) assert.deepEqual(readdirSync(join(kit, sub)).sort(), files.map((f) => f.slice(0, -5)), sub);
});
