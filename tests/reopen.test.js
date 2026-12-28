// scripts/reopen.sh: the helper behind Restart Herdr, against a made-up process table. No real Herdr is looked at,
// quit or opened: ps, lsof, sleep and open are stubs, and a sleep is one step of the case's plan, so no case waits.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "reopen.sh");
const HAS_PERL = spawnSync("perl", ["-e", "1"]).status === 0;
const HUNG_MS = 600_000; // only stops a test that hangs
const made = [];
const kids = [];
after(() => {
  for (const k of kids) { try { process.kill(-k.pid, "SIGKILL"); } catch { /* it has ended */ } }
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const STUBS = {
  ps: `if [ "$1" = -xo ]; then cat "$WORLD/procs"; exit 0; fi
awk -v pid="$4" '$1 == pid { sub(/^[0-9]+ /, ""); print; found = 1 } END { exit !found }' "$WORLD/procs"`,
  lsof: `[ "$2" = "$HERDR_SOCK" ] && [ -s "$WORLD/sock" ] && cat "$WORLD/sock"`,
  sleep: `while [ -e "$WORLD/hold" ]; do /bin/sleep 0.02; done
echo tick >> "$WORLD/ticks"
tick=$(wc -l < "$WORLD/ticks" | tr -d ' ')
gone() { sed "/^$1 /d" "$WORLD/procs" > "$WORLD/procs.new"; mv "$WORLD/procs.new" "$WORLD/procs"; : > "$WORLD/sock"; }
up() { echo "$1 $2" >> "$WORLD/procs"; }
. "$WORLD/plan"`,
  open: `echo "$* home=\${HERDR_APP_HOME-default}" >> "$WORLD/opened"
[ ! -e "$WORLD/open-fails" ]`,
};

/** A home with Herdr 100 running from `app`; `plan` is shell run at each tick, with gone <pid> and up <pid> <exe>. */
function world({ app = "Applications/Herdr.app", plan = "", procs = "", home: named = false } = {}) {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "kit-reopen-"));
  made.push(tmp);
  const home = join(tmp, "home dir");
  const bin = join(tmp, "bin");
  const appDir = join(home, app);
  const exe = join(appDir, "Contents/MacOS/Herdr");
  mkdirSync(dirname(exe), { recursive: true });
  mkdirSync(bin);
  for (const [name, text] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), `#!/bin/bash\n${text}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const herdr = named ? join(tmp, "other herdr") : join(home, ".config/herdr-app");
  writeFileSync(join(tmp, "procs"), `100 ${exe}\n${procs.replaceAll("EXE", exe)}`);
  writeFileSync(join(tmp, "sock"), "100\n");
  writeFileSync(join(tmp, "plan"), plan.replaceAll("EXE", `"${exe}"`));
  const env = { HOME: home, PATH: `${bin}:/usr/bin:/bin`, WORLD: tmp, HERDR_APP_HOME: herdr, HERDR_SOCK: join(herdr, "herdr-app.sock") };
  const read = (f) => (existsSync(join(tmp, f)) ? readFileSync(join(tmp, f), "utf8") : "");
  const log = () => (existsSync(join(home, ".config/herdr-kit/logs/reopen.log")) ? readFileSync(join(home, ".config/herdr-kit/logs/reopen.log"), "utf8") : "");
  return {
    tmp, env, exe, appDir, log, home,
    opened: () => read("opened").split("\n").filter(Boolean),
    ticks: () => read("ticks").split("\n").filter(Boolean).length,
    press: () => spawnSync("/bin/bash", [SCRIPT], { env, encoding: "utf8", timeout: HUNG_MS }),
  };
}

async function until(done) {
  const t = Date.now();
  while (!done()) {
    if (Date.now() - t > HUNG_MS) throw new Error("hung");
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** Presses Restart Herdr and waits for the helper's last word. */
async function restart(opts) {
  const w = world(opts);
  const r = w.press();
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "watching\n", ""]);
  await until(() => /^end: /m.test(w.log()));
  assert.equal(existsSync(join(w.home, ".config/herdr-kit/reopen-turn")), false, "nothing left behind");
  return w;
}

test("reopen: Herdr quit and never came back: the same app is opened, once", async () => {
  for (const app of ["Applications/Herdr.app", "My Apps/Herdr.app"]) {
    const w = await restart({ app, plan: "[ $tick != 2 ] || gone 100" });
    assert.deepEqual(w.opened(), [`${w.appDir} home=default`]);
    assert.match(w.log(), /end: opened/);
  }
});

test("reopen: a restart that worked is left alone, seen by its process or by its socket", async () => {
  const byProcess = await restart({ plan: "[ $tick != 1 ] || gone 100; [ $tick != 4 ] || up 200 EXE" });
  assert.deepEqual(byProcess.opened(), []);
  assert.match(byProcess.log(), /end: Herdr is back/);
  // Opened by hand from another folder: a different program, but this home's socket.
  const bySocket = await restart({ plan: '[ $tick != 1 ] || gone 100; [ $tick != 4 ] || { up 200 /else/Herdr.app/Contents/MacOS/Herdr; echo 200 > "$WORLD/sock"; }' });
  assert.deepEqual(bySocket.opened(), []);
});

test("reopen: a helper program Herdr left holding its socket isn't a new Herdr", async () => {
  const w = await restart({ procs: "150 /Applications/Herdr Core.app/Contents/MacOS/herdr-core\n", plan: '[ $tick != 1 ] || { gone 100; echo 150 > "$WORLD/sock"; }' });
  assert.equal(w.opened().length, 1);
});

test("reopen: the new Herdr can be there before the old one has gone", async () => {
  const w = await restart({ plan: "[ $tick != 1 ] || up 200 EXE; [ $tick != 3 ] || gone 100" });
  assert.deepEqual(w.opened(), []);
});

test("reopen: a slow quit is waited for", async () => {
  const w = await restart({ plan: "[ $tick != 50 ] || gone 100" });
  assert.equal(w.opened().length, 1);
});

test("reopen: a Herdr that never quits is left alone, and the helper ends", async () => {
  const w = await restart();
  assert.deepEqual(w.opened(), []);
  assert.match(w.log(), /end: Herdr didn't quit/);
  assert.equal(w.ticks(), 60);
});

test("reopen: another home's Herdr doesn't count as this one's, and this one opens beside it", async () => {
  const w = await restart({ procs: "50 EXE\n", home: true, plan: "[ $tick != 1 ] || gone 100" });
  assert.deepEqual(w.opened(), [`-n ${w.appDir} home=${w.env.HERDR_APP_HOME}`]);
});

test("reopen: an app that is gone, or won't open, is said in the log and tried no more", async () => {
  const gone = await restart({ plan: '[ $tick != 1 ] || { gone 100; rm -rf "$HOME/Applications"; }' });
  assert.deepEqual(gone.opened(), []);
  assert.match(gone.log(), /end: .* is gone/);
  const stuck = await restart({ plan: '[ $tick != 1 ] || { gone 100; : > "$WORLD/open-fails"; }' });
  assert.equal(stuck.opened().length, 1);
  assert.match(stuck.log(), /end: open failed/);
});

test("reopen: no Herdr app to be found starts no helper", () => {
  const w = world();
  writeFileSync(join(w.tmp, "sock"), "");
  assert.equal(w.press().stdout, "no Herdr found\n");
  writeFileSync(join(w.tmp, "sock"), "100\n");
  writeFileSync(join(w.tmp, "procs"), "100 /usr/local/bin/herdr-dev\n");
  assert.equal(w.press().stdout, "no Herdr found\n");
  assert.equal(w.ticks(), 0);
});

test("reopen: a second press takes over, so two helpers open one Herdr", async () => {
  const w = world({ plan: "gone 100" });
  writeFileSync(join(w.tmp, "hold"), "");
  w.press();
  w.press();
  rmSync(join(w.tmp, "hold"));
  await until(() => (w.log().match(/^end: /gm) ?? []).length === 2);
  assert.equal(w.opened().length, 1);
  assert.match(w.log(), /end: a later press took over/);
});

test("reopen: the helper outlives the Herdr that started it", { skip: !HAS_PERL }, async () => {
  const w = world({ plan: "gone 100" });
  writeFileSync(join(w.tmp, "hold"), "");
  // Its own process group, as an exec's is: the kill takes everything still in it.
  const herdr = spawn("/bin/bash", ["-c", '/bin/bash "$1"; echo started; exec /bin/sleep 600', "sh", SCRIPT], { env: w.env, detached: true, stdio: ["ignore", "pipe", "ignore"] });
  kids.push(herdr);
  let said = "";
  herdr.stdout.on("data", (d) => { said += d; });
  await until(() => said.includes("started"));
  const dead = new Promise((r) => herdr.on("exit", r));
  process.kill(-herdr.pid, "SIGKILL");
  await dead;
  rmSync(join(w.tmp, "hold"));
  await until(() => /^end: /m.test(w.log()));
  assert.equal(w.opened().length, 1);
});
