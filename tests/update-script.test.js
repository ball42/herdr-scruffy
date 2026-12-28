// scripts/update.sh: record, check, run, show, apply and state, against local folders as remotes
// and a throwaway HOME. Never the network, never the real HOME.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "scripts", "update.sh");
const made = [];
const kids = [];
after(() => {
  for (const k of kids) k.kill("SIGKILL");
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Kit Test", GIT_AUTHOR_EMAIL: "kit@example.com",
  GIT_COMMITTER_NAME: "Kit Test", GIT_COMMITTER_EMAIL: "kit@example.com",
  GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "protocol.file.allow", GIT_CONFIG_VALUE_0: "always",
};

function envFor(home) {
  const env = { ...process.env, ...GIT_ENV, HOME: home };
  for (const k of ["GIT_TERMINAL_PROMPT", "GIT_ASKPASS", "GIT_SSH_COMMAND", "GIT_PAGER", "HERDR_APP_HOME"]) delete env[k];
  return env;
}
const HAS_PERL = spawnSync("perl", ["-e", "1"]).status === 0;
// script(1) wants a pipe or file on stdin, not the socket node gives a child, so a cat sits in front.
const HAS_SCRIPT = spawnSync("/bin/sh", ["-c", "echo -n | script -q /dev/null /usr/bin/true"]).status === 0;

function git(env, cwd, ...args) {
  const r = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  assert.equal(r.status, 0, "git " + args.join(" ") + ": " + r.stderr);
  return r.stdout.trim();
}

// Only stops a test that hangs: no check here depends on how long anything takes.
const HUNG_MS = 600_000;

// An origin with scripts/update.sh and an install.sh that logs, plus a clone
// that has been installed once. opts.core adds a submodule pinned at v0.1.0.
function fixture({ follow = "main", core = false, probeGroups = false } = {}) {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "kit-upd-"));
  made.push(tmp);
  const home = join(tmp, "home");
  mkdirSync(home);
  const env = envFor(home);
  const origin = join(tmp, "origin");
  const clone = join(tmp, "clone");
  const corerepo = join(tmp, "corerepo");
  mkdirSync(origin);
  git(env, origin, "init", "-q", "-b", "main");
  mkdirSync(join(origin, "scripts"));
  copyFileSync(SCRIPT, join(origin, "scripts", "update.sh"));
  copyFileSync(join(HERE, "..", "scripts", "restart.sh"), join(origin, "scripts", "restart.sh"));
  if (probeGroups) {
    const file = join(origin, "scripts", "update.sh");
    // Sample both shells before the worker exits, even on a missing-node failure.
    const probe = 'case "$1" in apply|worker) /bin/ps -o pgid= -p $$ > "$HOME/$1.group";; esac\n';
    writeFileSync(file, readFileSync(file, "utf8").replace("\n", () => "\n" + probe));
  }
  const installer = [
    "#!/bin/bash",
    'ROOT=$(cd "$(dirname "$0")" && pwd)',
    'echo installed >> "$HOME/installed"',
    'echo "${HERDR_KIT_UPDATE-unset}" > "$HOME/update-env"',
    'echo "${HERDR_APP_HOME-unset}" > "$HOME/app-home"',
    // The worker's pid: install's parent, or the parent of the perl that holds the lock for it.
    '[ -e "$HOME/slow-updater" ] && : > "$HOME/updater" && sleep 1',
    'p=$PPID; case $(ps -o comm= -p "$p") in *perl*) p=$(ps -o ppid= -p "$p" | tr -d " ");; esac',
    'echo "$p" > "$HOME/updater"',
    'while [ -e "$HOME/hold-install" ]; do sleep 0.1; done',
    'command -v node > "$HOME/node-at"',
    '[ -e "$HOME/say" ] && cat "$HOME/say"',
    '[ -e "$HOME/fail-install" ] && echo "install broke here" && exit 1',
    '[ -e "$ROOT/core/.git" ] && git -C "$ROOT/core" rev-parse HEAD > "$HOME/core-head"',
    '/bin/bash "$ROOT/scripts/update.sh" record "$ROOT" ' + follow + " || true",
    "exit 0",
    "",
  ].join("\n");
  writeFileSync(join(origin, "install.sh"), installer);
  chmodSync(join(origin, "install.sh"), 0o755);
  writeFileSync(join(origin, "app.txt"), "one\n");
  if (core) {
    mkdirSync(corerepo);
    git(env, corerepo, "init", "-q", "-b", "main");
    writeFileSync(join(corerepo, "core.txt"), "c1\n");
    git(env, corerepo, "add", "-A");
    git(env, corerepo, "commit", "-q", "-m", "core one");
    git(env, corerepo, "tag", "v0.0.5");
    git(env, origin, "submodule", "add", "-q", corerepo, "core");
  }
  git(env, origin, "add", "-A");
  git(env, origin, "commit", "-q", "-m", "first");
  git(env, origin, "tag", "v0.1.0");
  git(env, tmp, "clone", "-q", "--recurse-submodules", origin, clone);
  const fx = { tmp, home, env, origin, clone, corerepo, script: join(clone, "scripts", "update.sh") };
  assert.equal(spawnSync("/bin/bash", [join(clone, "install.sh")], { env, encoding: "utf8" }).status, 0);
  rmSync(join(home, "installed"));
  // That install's parent is this test: a pid left here would be ours.
  rmSync(join(home, "updater"));
  return fx;
}

function commit(fx, file, text, msg, repo = fx.origin) {
  writeFileSync(join(repo, file), text);
  git(fx.env, repo, "add", "-A");
  git(fx.env, repo, "commit", "-q", "-m", msg);
}

function script(fx, args, input) {
  const r = spawnSync("/bin/bash", [fx.script, ...args], { env: fx.env, input, encoding: "utf8", timeout: HUNG_MS });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
async function until(done, what) {
  const t = Date.now();
  while (!done()) {
    if (Date.now() - t > HUNG_MS) throw new Error("hung waiting for " + what());
    await new Promise((r) => setTimeout(r, 25));
  }
}
// A run kept open: send input when it asks, read what it printed.
function start(fx, args, { pty = false, env = {} } = {}) {
  const [cmd, argv] = pty ? ["/bin/sh", ["-c", 'cat | script -q /dev/null "$@"', "sh", "/bin/bash", fx.script, ...args]] : ["/bin/bash", [fx.script, ...args]];
  const child = spawn(cmd, argv, { env: { ...fx.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  kids.push(child);
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const exited = new Promise((res) => child.on("exit", (status, signal) => res({ status, signal })));
  let closed = false;
  child.on("close", () => { closed = true; });
  const waitFor = (re) => until(() => {
    if (re.test(out)) return true;
    if (closed) throw new Error("ended without printing " + re + "\n" + out);
    return false;
  }, () => re + "\n" + out);
  return { child, exited, waitFor, send: (s) => child.stdin.write(s), end: () => child.stdin.end(), out: () => out };
}
const PROMPT = /Press Enter to update/;
const check = (fx) => script(fx, ["check"], "");
const run = (fx, input = "\n\n") => script(fx, ["run"], input);
const head = (fx) => git(fx.env, fx.clone, "rev-parse", "HEAD");
const installs = (fx) => {
  const f = join(fx.home, "installed");
  return existsSync(f) ? readFileSync(f, "utf8").trim().split("\n").length : 0;
};

test("record writes four lines, mode 600", () => {
  const fx = fixture();
  const f = join(fx.home, ".config", "herdr-kit", "update-source");
  assert.equal(statSync(f).mode & 0o777, 0o600);
  assert.deepEqual(readFileSync(f, "utf8").trim().split("\n"), [
    "root=" + fx.clone, "follow=main", "commit=" + head(fx), "script=" + fx.script,
  ]);
});

test("record without a git checkout writes nothing and exits 0", () => {
  const fx = fixture();
  const none = join(fx.tmp, "plain");
  mkdirSync(none);
  rmSync(join(fx.home, ".config"), { recursive: true });
  const r = script(fx, ["record", none, "main"], "");
  assert.equal(r.status, 0);
  assert.equal(existsSync(join(fx.home, ".config", "herdr-kit", "update-source")), false);
});

test("record that can't write exits 1 with no output; nothing to record there still exits 0", () => {
  const fx = fixture();
  rmSync(join(fx.home, ".config"), { recursive: true });
  writeFileSync(join(fx.home, ".config"), "a file where the config folder goes\n");
  const r = script(fx, ["record", fx.clone, "main"], "");
  assert.deepEqual([r.status, r.out, r.err], [1, "", ""]);
  const none = join(fx.tmp, "plain");
  mkdirSync(none);
  const r2 = script(fx, ["record", none, "main"], "");
  assert.deepEqual([r2.status, r2.out, r2.err], [0, "", ""]);
});

test("check, release: nothing at the newest tag; version=v0.1.10 with v0.1.9 and v0.1.10 both ahead", () => {
  const fx = fixture({ follow: "release" });
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.1.9");
  commit(fx, "app.txt", "three\n", "third");
  git(fx.env, fx.origin, "tag", "v0.1.10");
  const r = check(fx);
  assert.deepEqual([r.status, r.out], [0, "version=v0.1.10\n"]);
});

test("check, release: a tag that isn't a plain version is passed over for the newest one that is", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.1.2-rc1");
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
  git(fx.env, fx.origin, "tag", "v0.1.1");
  assert.deepEqual([check(fx).status, check(fx).out], [0, "version=v0.1.1\n"]);
});

test("check, release: commits past the last tag print nothing", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "untagged");
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
});

test("check, main: a docs and Markdown commit prints nothing; a code commit prints count=1", () => {
  const fx = fixture();
  mkdirSync(join(fx.origin, "docs"));
  writeFileSync(join(fx.origin, "docs", "a.txt"), "x\n");
  commit(fx, "README.md", "hi\n", "docs only");
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
  commit(fx, "app.txt", "two\n", "code");
  assert.deepEqual([check(fx).status, check(fx).out], [0, "count=1\n"]);
});

function movePin(fx) {
  commit(fx, "core.txt", "c2\n", "core two", fx.corerepo);
  git(fx.env, fx.corerepo, "tag", "v0.1.1");
  git(fx.env, join(fx.origin, "core"), "fetch", "-q", "--tags");
  git(fx.env, join(fx.origin, "core"), "checkout", "-q", "v0.1.1");
  git(fx.env, fx.origin, "add", "core");
  git(fx.env, fx.origin, "commit", "-q", "-m", "pin core v0.1.1");
}

test("check, main: a moved core pin prints its tag as version", () => {
  const fx = fixture({ core: true });
  movePin(fx);
  const r = check(fx);
  assert.deepEqual([r.status, r.out], [0, "version=v0.1.1\ncount=1\n"]);
});

test("check, main: a kit-only move names the pin's version and says the pin is the same", () => {
  const fx = fixture({ core: true });
  commit(fx, "app.txt", "two\n", "kit two");
  commit(fx, "README.md", "hi\n", "docs only");
  commit(fx, "app.txt", "three\n", "kit three");
  assert.deepEqual(check(fx), { status: 0, out: "version=v0.0.5\ncount=2\npin=same\n", err: "" });
});

test("check, main: a pin move with kit commits beside it names the new version alone", () => {
  const fx = fixture({ core: true });
  commit(fx, "app.txt", "two\n", "kit two");
  movePin(fx);
  assert.deepEqual(check(fx), { status: 0, out: "version=v0.1.1\ncount=2\n", err: "" });
});

test("check, main: a pin on an untagged commit is named by the newest version under it", () => {
  const fx = fixture({ core: true });
  commit(fx, "core.txt", "c2\n", "core two, untagged", fx.corerepo);
  git(fx.env, join(fx.origin, "core"), "fetch", "-q");
  git(fx.env, join(fx.origin, "core"), "checkout", "-q", "origin/main");
  git(fx.env, fx.origin, "add", "core");
  git(fx.env, fx.origin, "commit", "-q", "-m", "pin core past v0.0.5");
  run(fx);
  commit(fx, "app.txt", "two\n", "kit two");
  assert.equal(check(fx).out, "version=v0.0.5\ncount=1\npin=same\n");
});

test("check, main: a core pin's tag that isn't a plain version is passed over", () => {
  const fx = fixture({ core: true });
  movePin(fx);
  git(fx.env, fx.corerepo, "tag", "-a", "-m", "rc", "v0.1.1-rc1"); // git describe prefers an annotated tag
  assert.equal(check(fx).out, "version=v0.1.1\ncount=1\n");
  git(fx.env, fx.corerepo, "tag", "-d", "v0.1.1");
  git(fx.env, join(fx.clone, "core"), "tag", "-d", "v0.1.1");
  assert.equal(check(fx).out, "count=1\n");
});

test("check with the origin folder gone: exit 0, the last fetch's answer, and fetch=failed", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  assert.equal(check(fx).out, "count=1\n");
  rmSync(fx.origin, { recursive: true });
  const r = check(fx);
  assert.deepEqual([r.status, r.out], [0, "count=1\nfetch=failed\n"]);
  // Up to date as of the last fetch: fetch=failed alone (the dialog says it couldn't check).
  const fx2 = fixture();
  rmSync(fx2.origin, { recursive: true });
  assert.deepEqual([check(fx2).status, check(fx2).out], [0, "fetch=failed\n"]);
});

test("check with no telling prints problem=, on one line; up to date prints nothing", () => {
  const fx = fixture();
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
  git(fx.env, fx.clone, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/other");
  git(fx.env, fx.clone, "update-ref", "-d", "refs/remotes/origin/main");
  const r = check(fx);
  assert.equal(r.status, 0);
  assert.match(r.out, /^problem=This checkout has no origin\/main to compare with\. [^\n]*\n$/);
});

test("show's none=1 names the version installed: the tag, or following main with core, the pin's", () => {
  assert.equal(pairs(show(fixture({ follow: "release" })).out).current, "v0.1.0");
  assert.equal(pairs(show(fixture()).out).current, "v0.1.0");
  assert.equal(pairs(show(fixture({ core: true })).out).current, "v0.0.5");
});

// Runs check with a short fetch limit, and a longer one while a loaded Mac hasn't let the stub
// get as far as writing `started` before the limit ran out.
function checkStuck(fx, started) {
  for (let limit = 2; limit <= 256; limit *= 2) {
    fx.env.HERDR_KIT_FETCH_LIMIT = String(limit);
    const r = check(fx);
    if (existsSync(started)) return r;
  }
  throw new Error("the stub never started");
}

// The remote never answers: this ssh waits for as long as its hold file is there. spawnSync returns
// only once check has ended and nothing holds its output open, so a return at all proves both.
for (const core of [false, true]) {
  test(`check on a ${core ? "core" : "kit"} remote that never answers gives up and uses the last fetch`, { skip: !HAS_PERL }, () => {
    const fx = fixture({ core });
    if (core) {
      commit(fx, "core.txt", "c2\n", "core two", fx.corerepo);
      git(fx.env, fx.corerepo, "tag", "v0.0.6");
      git(fx.env, join(fx.origin, "core"), "fetch", "-q", "--tags");
      git(fx.env, join(fx.origin, "core"), "checkout", "-q", "v0.0.6");
      git(fx.env, join(fx.clone, "core"), "fetch", "-q", "--tags");
    }
    commit(fx, "app.txt", "two\n", "two");
    git(fx.env, fx.clone, "fetch", "-q", "--no-recurse-submodules");
    const repo = core ? join(fx.clone, "core") : fx.clone;
    const started = join(fx.tmp, "ssh-started");
    const hold = join(fx.tmp, "ssh-hold");
    writeFileSync(hold, "");
    const ssh = join(fx.tmp, "slow-ssh");
    writeFileSync(ssh, `#!/bin/sh\n: > "${started}"\nwhile [ -e "${hold}" ]; do sleep 1; done\n`);
    chmodSync(ssh, 0o755);
    git(fx.env, repo, "remote", "set-url", "origin", "ssh://example.invalid/kit");
    fx.env.GIT_SSH_COMMAND = ssh;
    const r = checkStuck(fx, started);
    rmSync(hold);
    assert.deepEqual(r, { status: 0, out: (core ? "version=v0.0.6\ncount=1\n" : "count=1\n") + "fetch=failed\n", err: "" });
  });
}

// A git whose fetch never ends. On SIGTERM it leaves a "term" file and exits, as git removes its
// lock files on one; with `deaf` it ignores SIGTERM.
function stuckGit(fx, deaf) {
  const dir = join(fx.tmp, "stuck");
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const real = spawnSync("/bin/sh", ["-c", "command -v git"], { env: fx.env, encoding: "utf8" }).stdout.trim();
  writeFileSync(join(dir, "fetch.pl"), [
    "my ($dir, $deaf) = @ARGV;",
    'sub mark { open(my $f, ">", "$dir/$_[0]") or die; print $f $$; close $f }',
    '$SIG{TERM} = $deaf ? "IGNORE" : sub { mark("term"); exit 0 };',
    'mark("started");',
    "sleep 1 while -e $dir;",
  ].join("\n"));
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" fetch "*) exec perl "${dir}/fetch.pl" "${dir}" ${deaf ? 1 : 0};; esac\nexec "${real}" "$@"\n`);
  chmodSync(join(bin, "git"), 0o755);
  fx.env.PATH = bin + ":" + fx.env.PATH;
  return dir;
}

test("check ends a fetch past its limit with SIGTERM, which git cleans up after, and SIGKILL when that does nothing", { skip: !HAS_PERL }, () => {
  for (const deaf of [false, true]) {
    const fx = fixture();
    commit(fx, "app.txt", "two\n", "code");
    git(fx.env, fx.clone, "fetch", "-q");
    const dir = stuckGit(fx, deaf);
    const r = checkStuck(fx, join(dir, "started"));
    assert.deepEqual(r, { status: 0, out: "count=1\nfetch=failed\n", err: "" });
    assert.equal(existsSync(join(dir, "term")), !deaf);
    const pid = Number(readFileSync(join(dir, "started"), "utf8"));
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }, "the fetch is gone when check ends");
  }
});

test("check with no record, or a missing root: exit 0, no output", () => {
  const fx = fixture();
  const rec = join(fx.home, ".config", "herdr-kit", "update-source");
  const text = readFileSync(rec, "utf8");
  writeFileSync(rec, text.replace(/^root=.*$/m, "root=" + join(fx.tmp, "gone")));
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
  rmSync(rec);
  assert.deepEqual([check(fx).status, check(fx).out], [0, ""]);
});

test("run says which checkout is gone, and that there is no record when there is none", () => {
  const fx = fixture();
  const rec = join(fx.home, ".config", "herdr-kit", "update-source");
  const gone = join(fx.tmp, "gone");
  writeFileSync(rec, readFileSync(rec, "utf8").replace(/^root=.*$/m, "root=" + gone));
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.ok(r.out.includes("The checkout at " + gone + " is gone. Run ./install.sh in the one you use now.\n"), r.out);
  rmSync(rec);
  const r2 = run(fx);
  assert.equal(r2.status, 1);
  assert.match(r2.out, /No install record yet/);
});

test("run names the checkout above the versions", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  const r = run(fx, "");
  assert.ok(r.out.includes(fx.clone + "\nv0.1.0 → v0.2.0\n"), r.out);
});

test("run sets HERDR_KIT_UPDATE=1 for install.sh", () => {
  const fx = fixture();
  const seen = () => readFileSync(join(fx.home, "update-env"), "utf8").trim();
  assert.equal(seen(), "unset");
  commit(fx, "app.txt", "two\n", "code");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.equal(seen(), "1");
});

test("run lists the commit subjects, and closed stdin exits 130 with HEAD unchanged", () => {
  const fx = fixture();
  const before = head(fx);
  commit(fx, "app.txt", "two\n", "add the thing");
  commit(fx, "app.txt", "three\n", "fix the thing");
  const r = run(fx, "");
  assert.equal(r.status, 130);
  assert.match(r.out, /· add the thing/);
  assert.match(r.out, /· fix the thing/);
  assert.match(r.out, /Press Enter to update, or Ctrl-C to leave things as they are\./);
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);
});

test("run lists every change under its version", () => {
  const fx = fixture();
  for (let i = 1; i <= 22; i++) commit(fx, "app.txt", i + "\n", "change " + i);
  const r = run(fx, "");
  assert.match(r.out, /\n\nNot in a release yet\n  · change 22\n/);
  assert.equal(r.out.split("\n").filter((l) => l.startsWith("  · ")).length, 22);
});

test("run with Enter: HEAD is the tag's commit, installed has one line, and check then prints nothing", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  commit(fx, "app.txt", "three\n", "untagged third");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /Updated to v0\.2\.0\.\n$/);
  assert.equal(head(fx), git(fx.env, fx.origin, "rev-parse", "v0.2.0^{commit}"));
  assert.equal(installs(fx), 1);
  assert.equal(check(fx).out, "");
});

test("run updates the submodule before install", () => {
  const fx = fixture({ core: true });
  movePin(fx);
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.equal(readFileSync(join(fx.home, "core-head"), "utf8").trim(), git(fx.env, fx.corerepo, "rev-parse", "HEAD"));
});

function refused(fx, reason) {
  const before = head(fx);
  const r = run(fx);
  assert.equal(r.status, 1, r.out + r.err);
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);
  assert.match(r.out, reason);
  assert.doesNotMatch(r.out, /Press Enter/);
}

test("run refuses on another branch, on a tracked edit, on an edit inside core/, and on diverged history", () => {
  let fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  git(fx.env, fx.clone, "checkout", "-q", "-b", "side");
  refused(fx, /Not on main \(on side\)/);

  fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  writeFileSync(join(fx.clone, "app.txt"), "edited\n");
  refused(fx, /Edits to tracked files/);

  fx = fixture({ core: true });
  commit(fx, "app.txt", "two\n", "code");
  writeFileSync(join(fx.clone, "core", "core.txt"), "edited\n");
  refused(fx, /Edits inside core\//);

  fx = fixture();
  commit(fx, "app.txt", "origin side\n", "origin change");
  commit(fx, "local.txt", "local\n", "local commit", fx.clone);
  refused(fx, /diverged/);
});

test("run goes ahead with an untracked file", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  writeFileSync(join(fx.clone, "scratch.txt"), "mine\n");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.equal(installs(fx), 1);
});

test("run with HEAD already holding the target is a no-op merge and install still runs", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  git(fx.env, fx.clone, "pull", "-q", "--ff-only");
  assert.equal(check(fx).out, "count=1\n");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.equal(installs(fx), 1);
  assert.equal(check(fx).out, "");
});

test("a failing install exits 1, check still reports the update, and a second run installs", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  writeFileSync(join(fx.home, "fail-install"), "");
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.match(r.out, /Update failed: install\.\n$/);
  assert.equal(check(fx).out, "count=1\n");
  rmSync(join(fx.home, "fail-install"));
  const r2 = run(fx);
  assert.equal(r2.status, 0, r2.out + r2.err);
  assert.equal(installs(fx), 2);
  assert.equal(check(fx).out, "");
});

test("an update that rewrites update.sh itself still finishes", () => {
  const fx = fixture();
  writeFileSync(join(fx.origin, "scripts", "update.sh"), "exit 9\n");
  git(fx.env, fx.origin, "add", "-A");
  git(fx.env, fx.origin, "commit", "-q", "-m", "shorter script");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /Updated to /);
  assert.equal(installs(fx), 1);
});

// --- review fixes ---

test("a plain-file lock held by another process refuses a run; a holder killed with SIGKILL frees it", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  const lock = join(fx.home, ".config", "herdr-kit", "update.lock");
  mkdirSync(dirname(lock), { recursive: true });
  const holder = spawn("perl", ["-e", 'use Fcntl ":flock"; open(F, ">>", $ARGV[0]) or die; flock(F, LOCK_EX) or die; $| = 1; print "held\n"; sleep 120', lock], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    await new Promise((res) => holder.stdout.once("data", res));
    const r = run(fx, "\n");
    assert.equal(r.status, 1);
    assert.match(r.out, /An update is already running\./);
    holder.kill("SIGKILL");
    await new Promise((res) => holder.on("exit", res));
    const r2 = run(fx);
    assert.equal(r2.status, 0, r2.out + r2.err);
    assert.equal(existsSync(lock), true, "the lock file is never deleted");
  } finally {
    holder.kill("SIGKILL");
  }
});

test("two runs at once: the second refuses, and after the first is killed with SIGKILL a third runs", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  const a = start(fx, ["run"]);
  await a.waitFor(PROMPT);
  const b = run(fx, "\n");
  assert.equal(b.status, 1);
  assert.match(b.out, /An update is already running\./);
  a.child.kill("SIGKILL");
  await a.exited;
  const c = run(fx);
  assert.equal(c.status, 0, c.out + c.err);
  assert.equal(installs(fx), 1);
});

test("run ends on its own after the update, with stdin still open", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  const a = start(fx, ["run"]);
  await a.waitFor(PROMPT);
  a.send("\n");
  assert.equal((await a.exited).status, 0);
  assert.match(a.out(), /Updated to \S+\.\n$/);
});

test("switching branches while the prompt is open stops the update", async () => {
  const fx = fixture();
  const old = head(fx);
  commit(fx, "app.txt", "two\n", "code");
  const a = start(fx, ["run"]);
  await a.waitFor(PROMPT);
  git(fx.env, fx.clone, "checkout", "-q", "-b", "side");
  a.send("\n");
  await a.waitFor(/Not on main \(on side\)/);
  assert.equal((await a.exited).status, 1);
  assert.equal(git(fx.env, fx.clone, "rev-parse", "side"), old);
  assert.equal(installs(fx), 0);
});

test("an edit made while the prompt is open stops the update", async () => {
  const fx = fixture();
  const old = head(fx);
  commit(fx, "app.txt", "two\n", "code");
  const a = start(fx, ["run"]);
  await a.waitFor(PROMPT);
  writeFileSync(join(fx.clone, "app.txt"), "edited\n");
  a.send("\n");
  await a.waitFor(/Edits to tracked files/);
  assert.equal((await a.exited).status, 1);
  assert.equal(head(fx), old);
});

function fakeSsh(fx) {
  const bin = join(fx.tmp, "fakessh");
  const log = join(fx.tmp, "ssh.log");
  writeFileSync(bin, '#!/bin/sh\nprintf "AP=%s TP=%s ARGS=%s\\n" "$GIT_ASKPASS" "${GIT_TERMINAL_PROMPT-unset}" "$*" >> "' + log + '"\nexit 255\n');
  chmodSync(bin, 0o755);
  git(fx.env, fx.clone, "config", "core.sshCommand", bin);
  git(fx.env, fx.clone, "remote", "set-url", "origin", "ssh://kit.invalid/x");
  return () => (existsSync(log) ? readFileSync(log, "utf8") : "");
}

test("check keeps the user's core.sshCommand, adds BatchMode, and sets GIT_ASKPASS to /usr/bin/false", () => {
  const fx = fixture();
  const seen = fakeSsh(fx);
  const r = check(fx);
  assert.deepEqual([r.status, r.out], [0, "fetch=failed\n"]);
  assert.match(seen(), /AP=\/usr\/bin\/false /);
  assert.match(seen(), /ARGS=-o BatchMode=yes /);
});

test("run's fetch neither sets GIT_TERMINAL_PROMPT nor GIT_ASKPASS, and shows git's own error", () => {
  const fx = fixture();
  const seen = fakeSsh(fx);
  const r = run(fx, "\n");
  assert.equal(r.status, 1);
  assert.match(seen(), /AP= TP=unset /);
  assert.match(r.out + r.err, /Could not fetch from origin\./);
  assert.match(r.out + r.err, /kit\.invalid|Could not read from remote repository/);
});

test("run shows why a fetch failed: a moved tag", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  git(fx.env, fx.origin, "tag", "-f", "v0.1.0");
  const r = run(fx, "\n");
  assert.equal(r.status, 1);
  assert.match(r.out + r.err, /clobber|rejected/);
});

test("run names core's old and new tags when the core pin moved", () => {
  const fx = fixture({ core: true });
  movePin(fx);
  const r = run(fx, "");
  assert.match(r.out, /v0\.0\.5 → v0\.1\.1\n/);
});

test("run never opens a pager under a terminal", { skip: !HAS_SCRIPT }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "pager subject");
  const marker = join(fx.tmp, "pager-ran");
  const a = start(fx, ["run"], { pty: true, env: { GIT_PAGER: "touch " + marker + "; cat" } });
  await a.waitFor(PROMPT);
  assert.match(a.out(), /pager subject/);
  a.send("\n");
  await a.waitFor(/Updated to/);
  a.end();
  await a.exited;
  assert.equal(existsSync(marker), false);
});

// The early Enter is at the terminal before the fetch ends: the fetch waits on a hold file, and the
// terminal echoes what it has taken in. Ctrl-D then ends the read at the prompt, so "Updated to"
// prints only when the early Enter answered it.
test("an Enter typed before the prompt appears is discarded", { skip: !HAS_SCRIPT || !HAS_PERL }, async () => {
  const fx = fixture();
  const old = head(fx);
  commit(fx, "app.txt", "two\n", "code");
  const bin = join(fx.tmp, "slowgit");
  const hold = join(fx.tmp, "fetch-hold");
  const fetching = join(fx.tmp, "fetching");
  mkdirSync(bin);
  writeFileSync(hold, "");
  const real = spawnSync("/bin/sh", ["-c", "command -v git"], { env: fx.env, encoding: "utf8" }).stdout.trim();
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" fetch "*) : > "${fetching}"; while [ -e "${hold}" ]; do sleep 0.1; done;; esac\nexec "${real}" "$@"\n`);
  chmodSync(join(bin, "git"), 0o755);
  const a = start(fx, ["run"], { pty: true, env: { PATH: bin + ":" + fx.env.PATH } });
  await until(() => existsSync(fetching), () => "the fetch\n" + a.out());
  a.send("early\n");
  await a.waitFor(/early\r?\n/);
  rmSync(hold);
  await a.waitFor(PROMPT);
  a.send("\x04");
  a.end();
  await a.exited;
  assert.doesNotMatch(a.out(), /Updated to/);
  assert.equal(head(fx), old);
  assert.equal(installs(fx), 0);
});

// --- show, apply and state: the update without a terminal ---

const kitFile = (fx, name) => join(fx.home, ".config", "herdr-kit", name);
const show = (fx) => script(fx, ["show"], "");
const fetched = (fx) => git(fx.env, fx.clone, "fetch", "-q", "--tags", "--no-recurse-submodules");
const originHead = (fx) => git(fx.env, fx.origin, "rev-parse", "HEAD");
// key=value lines as an object; `change` lines become a list.
function pairs(text) {
  const out = { changes: [] };
  for (const line of text.split("\n").filter(Boolean)) {
    const at = line.indexOf("=");
    assert.ok(at > 0, "not a key=value line: " + line);
    const [key, value] = [line.slice(0, at), line.slice(at + 1)];
    if (key === "change") out.changes.push(value);
    else if (key === "group") (out.groups ??= []).push(value);
    else {
      assert.equal(key in out, false, "twice: " + key);
      out[key] = value;
    }
  }
  return out;
}
const stateNow = (fx) => (existsSync(kitFile(fx, "update-state")) ? pairs(readFileSync(kitFile(fx, "update-state"), "utf8")) : {});
const reach = (fx, step) => until(() => {
  const now = stateNow(fx).step;
  if (now !== step && (now === "done" || now === "failed")) throw new Error("ended on " + JSON.stringify(stateNow(fx)) + "\n" + logText(fx));
  return now === step;
}, () => "step=" + step + ", at " + JSON.stringify(stateNow(fx)));
const logText = (fx) => readFileSync(kitFile(fx, "logs/update.log"), "utf8");
// The worker's pid, as the fixture's install.sh wrote it. Anything but a positive whole number throws: an empty
// file read as 0 made process.kill(0, "SIGKILL") kill this test's own process group.
const updater = (fx) => {
  const text = readFileSync(join(fx.home, "updater"), "utf8").trim();
  if (!/^[1-9][0-9]*$/.test(text)) throw new Error("no worker pid in updater: " + JSON.stringify(text));
  return Number(text);
};
// Waits until install.sh has written the worker's pid whole, then gives it.
async function updaterPid(fx) {
  let pid = null;
  await until(() => { try { pid = updater(fx); return true; } catch { return false; } }, () => "a pid in updater");
  return pid;
}
const holdInstall = (fx) => {
  const hold = join(fx.home, "hold-install");
  writeFileSync(hold, "");
  return () => rmSync(hold, { force: true });
};
// The update holds the lock until it has ended, so a released lock means nothing more is written.
const lockFree = (fx) => until(() => spawnSync("perl", ["-e", 'use Fcntl ":flock"; open(F, ">>", $ARGV[0]) or die; exit(flock(F, LOCK_EX | LOCK_NB) ? 0 : 1)', kitFile(fx, "update.lock")]).status === 0, () => "the lock");
function apply(fx, sha = originHead(fx)) {
  const r = script(fx, ["apply", sha], "");
  assert.deepEqual(r, { status: 0, out: "", err: "" });
  return sha;
}

test("show lists from, to, target, total and subjects, newest first, without fetching", () => {
  const fx = fixture({ follow: "release" });
  for (let i = 1; i <= 22; i++) commit(fx, "app.txt", i + "\n", "change " + i);
  git(fx.env, fx.origin, "tag", "v0.2.0");
  assert.deepEqual(show(fx), { status: 0, out: "root=" + fx.clone + "\nnone=1\ncurrent=v0.1.0\ncommit=" + head(fx) + "\n", err: "" });
  fetched(fx);
  const target = originHead(fx);
  commit(fx, "app.txt", "later\n", "not fetched");
  git(fx.env, fx.origin, "tag", "v0.3.0");
  const r = show(fx);
  assert.deepEqual([r.status, r.err], [0, ""]);
  assert.deepEqual(pairs(r.out), {
    root: fx.clone, from: "v0.1.0", to: "v0.2.0", target, total: "22", groups: ["v0.2.0"],
    changes: Array.from({ length: 22 }, (_, i) => "change " + (22 - i)),
  });
});

test("show, main: a moved core pin is named without fetching core, by its tag once that is here", () => {
  const fx = fixture({ core: true });
  movePin(fx);
  fetched(fx);
  const tags = () => git(fx.env, join(fx.clone, "core"), "tag");
  const before = tags();
  const bare = pairs(show(fx).out);
  assert.equal(tags(), before);
  assert.equal(bare.to, git(fx.env, fx.origin, "rev-parse", "--short", "HEAD"));
  check(fx);
  const named = pairs(show(fx).out);
  assert.deepEqual([named.from, named.to], ["v0.0.5", "v0.1.1"]);
});

test("show and run, main: a kit-only move names the pin's version once, and its changes as the kit's own", () => {
  const fx = fixture({ core: true });
  commit(fx, "app.txt", "two\n", "kit two");
  commit(fx, "app.txt", "three\n", "kit three");
  fetched(fx);
  const s = pairs(show(fx).out);
  assert.deepEqual([s.from, s.to, s.total], ["v0.0.5", "v0.0.5", "2"]);
  assert.deepEqual([s.groups, s.changes], [["Your kit's own changes"], ["kit three", "kit two"]]);
  assert.ok(run(fx, "").out.includes(fx.clone + "\nv0.0.5\n\nYour kit's own changes\n  · kit three\n  · kit two\n"));
});

test("show and apply, main: a pin move with a kit commit names the new version, and the kit's own changes apart", async () => {
  const fx = fixture({ core: true });
  commit(fx, "app.txt", "two\n", "kit two");
  movePin(fx);
  check(fx);
  const s = pairs(show(fx).out);
  assert.deepEqual([s.from, s.to, s.total, s.groups, s.changes], ["v0.0.5", "v0.1.1", "2", ["v0.1.1", "Your kit's own changes"], ["core two", "kit two"]]);
  apply(fx);
  await reach(fx, "done");
  assert.deepEqual(stateNow(fx), { ...stateNow(fx), step: "done", from: "v0.0.5", to: "v0.1.1", groups: s.groups, changes: s.changes });
});

test('show keeps a subject with "=", emoji and 200 characters whole', () => {
  const fx = fixture();
  const subject = "a=b 🚀 " + "x".repeat(193) + "=end";
  commit(fx, "app.txt", "two\n", subject);
  fetched(fx);
  assert.deepEqual(pairs(show(fx).out).changes, [subject]);
});

test("show gives the same refusals run prints", () => {
  const same = (fx, reason) => {
    const r = show(fx);
    assert.deepEqual([r.status, r.err], [0, ""]);
    const said = pairs(r.out);
    assert.deepEqual(Object.keys(said).sort(), ["changes", "refuse", "root"]);
    assert.match(said.refuse, reason);
    const words = (s) => s.replace(/[\s,]+/g, " ").trim();
    assert.ok(words(run(fx).out).endsWith(words(said.refuse)), said.refuse);
    return said;
  };
  let fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  git(fx.env, fx.clone, "checkout", "-q", "-b", "side");
  same(fx, /^Not on main \(on side\)/);

  fx = fixture();
  writeFileSync(join(fx.clone, "app.txt"), "edited\n");
  writeFileSync(join(fx.clone, "install.sh"), "edited\n");
  same(fx, /^Edits to tracked files .* first: M app\.txt, M install\.sh$/);

  fx = fixture({ core: true });
  writeFileSync(join(fx.clone, "core", "core.txt"), "edited\n");
  same(fx, /^Edits inside core\/ .* first: M core\.txt$/);

  fx = fixture();
  commit(fx, "app.txt", "origin side\n", "origin change");
  commit(fx, "local.txt", "local\n", "local commit", fx.clone);
  fetched(fx);
  same(fx, /diverged/);

  fx = fixture();
  rmSync(fx.clone, { recursive: true });
  fx.script = SCRIPT;
  assert.equal(same(fx, /^The checkout at .* is gone\./).root, fx.clone);
  rmSync(kitFile(fx, "update-source"));
  assert.equal(same(fx, /^No install record yet/).root, "");
});

test("apply fast-forwards to the given commit, not a newer one fetched since, installs and ends on step=done", async () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  const sha = originHead(fx);
  commit(fx, "app.txt", "three\n", "third");
  git(fx.env, fx.origin, "tag", "v0.3.0");
  fetched(fx);
  apply(fx, sha);
  await reach(fx, "done");
  assert.equal(head(fx), sha);
  assert.equal(installs(fx), 1);
  assert.equal(readFileSync(join(fx.home, "update-env"), "utf8").trim(), "1");
  const log = kitFile(fx, "logs/update.log");
  assert.deepEqual(stateNow(fx), { step: "done", target: sha, from: "v0.1.0", to: "v0.2.0", total: "1", log, groups: ["v0.2.0"], changes: ["second"] });
  assert.equal(statSync(log).mode & 0o777, 0o600);
  assert.equal(statSync(kitFile(fx, "update-state")).mode & 0o777, 0o600);
});

test("apply passes through download, then install, then done, with the target at every step", { skip: !HAS_PERL }, async () => {
  const fx = fixture({ core: true });
  movePin(fx);
  check(fx);
  const bin = join(fx.tmp, "slowgit");
  const hold = join(fx.tmp, "submodule-hold");
  mkdirSync(bin);
  writeFileSync(hold, "");
  const real = spawnSync("/bin/sh", ["-c", "command -v git"], { env: fx.env, encoding: "utf8" }).stdout.trim();
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" submodule update "*) while [ -e "${hold}" ]; do sleep 0.1; done;; esac\nexec "${real}" "$@"\n`);
  chmodSync(join(bin, "git"), 0o755);
  fx.env.PATH = bin + ":" + fx.env.PATH;
  const release = holdInstall(fx);
  const target = apply(fx);
  const same = { target, from: "v0.0.5", to: "v0.1.1", total: "1", log: kitFile(fx, "logs/update.log"), groups: ["v0.1.1"], changes: ["core two"] };
  assert.deepEqual(stateNow(fx), { step: "download", ...same });
  rmSync(hold);
  await reach(fx, "install");
  assert.deepEqual(stateNow(fx), { step: "install", ...same });
  release();
  await reach(fx, "done");
  assert.deepEqual(stateNow(fx), { step: "done", ...same });
  assert.equal(readFileSync(join(fx.home, "core-head"), "utf8").trim(), git(fx.env, fx.corerepo, "rev-parse", "HEAD"));
});

test("apply refuses a commit that isn't on origin/main", () => {
  const fx = fixture();
  commit(fx, "local.txt", "local\n", "local commit", fx.clone);
  const before = head(fx);
  for (const sha of [before, "0".repeat(40)]) {
    apply(fx, sha);
    const now = stateNow(fx);
    assert.deepEqual([now.step, now.target], ["failed", sha]);
    assert.match(now.reason, /isn't on origin\/main/);
    assert.ok(logText(fx).includes(now.reason));
  }
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);
});

test("apply without one full commit id is a usage error and changes nothing", () => {
  const fx = fixture();
  for (const args of [[], [""], ["main"], ["abc1234"], ["-".repeat(40)], [head(fx), "more"], [head(fx), ""], [head(fx), "latest", "more"], ["latest"]]) {
    const r = script(fx, ["apply", ...args], "");
    assert.deepEqual([r.status, r.out], [2, ""], JSON.stringify(args));
    assert.match(r.err, /^usage: /);
  }
  assert.equal(existsSync(kitFile(fx, "update-state")), false);
});

test("apply rechecks the checkout: edits made after show, and history that diverged", () => {
  let fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const before = head(fx);
  const { target } = pairs(show(fx).out);
  writeFileSync(join(fx.clone, "app.txt"), "edited\n");
  writeFileSync(join(fx.clone, "install.sh"), "edited\n");
  apply(fx, target);
  assert.equal(stateNow(fx).step, "failed");
  assert.match(stateNow(fx).reason, /^Edits to tracked files stop the update\. .* first: M app\.txt, M install\.sh$/);
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);

  fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  commit(fx, "local.txt", "local\n", "local commit", fx.clone);
  apply(fx);
  assert.equal(stateNow(fx).step, "failed");
  assert.match(stateNow(fx).reason, /diverged/);
  assert.equal(installs(fx), 0);
});

test("apply with the checkout gone, or no record, says so", () => {
  const fx = fixture();
  const sha = head(fx);
  rmSync(fx.clone, { recursive: true });
  fx.script = SCRIPT;
  apply(fx, sha);
  assert.match(stateNow(fx).reason, /^The checkout at .* is gone\./);
  rmSync(kitFile(fx, "update-source"));
  apply(fx, sha);
  assert.match(stateNow(fx).reason, /^No install record yet/);
});

test("a failing install gives step=failed, a reason naming install, and its output in the log; the next apply replaces the log", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  writeFileSync(join(fx.home, "fail-install"), "");
  const sha = apply(fx);
  await reach(fx, "failed");
  assert.match(stateNow(fx).reason, /install/);
  assert.match(logText(fx), /^install broke here$/m);
  if (HAS_PERL) await lockFree(fx);
  rmSync(join(fx.home, "fail-install"));
  // HEAD already holds the commit by now.
  assert.equal(head(fx), sha);
  apply(fx, sha);
  await reach(fx, "done");
  assert.equal("reason" in stateNow(fx), false);
  assert.doesNotMatch(logText(fx), /install broke here/);
  assert.equal(check(fx).out, "");
});

test('install\'s "restart Herdr" line lands in restart=; without one there is no restart line', async () => {
  for (const [say, want] of [
    ["linked\nrestart Herdr to load new glyph art\nbye\n", "restart Herdr to load new glyph art"],
    ["restart Herdr to load new glyph art\nrestart Herdr to load the new mods: kit-a\n", "restart Herdr to load new glyph art, restart Herdr to load the new mods: kit-a"],
    ["nothing to restart Herdr for\n", undefined],
  ]) {
    const fx = fixture();
    commit(fx, "app.txt", "two\n", "code");
    fetched(fx);
    writeFileSync(join(fx.home, "say"), say);
    apply(fx);
    await reach(fx, "done");
    assert.equal(stateNow(fx).restart, want);
  }
});

// A finished update's state file from `at`, and the reasons install wrote down, against a Herdr that started at `started`.
const PICTURES = "restart Herdr to show the scene pictures as they are now";
const AT = 1_700_000_000;
function finished({ asks = null, line = PICTURES, at = AT, started = null, app = null } = {}) {
  const fx = fixture();
  const kit = join(fx.home, ".config", "herdr-kit");
  mkdirSync(kit, { recursive: true });
  const file = join(kit, "update-state");
  writeFileSync(file, `step=done\ntarget=abc\n${line ? `restart=${line}\n` : ""}`);
  utimesSync(file, at, at);
  if (asks) writeFileSync(join(kit, "restart-asks"), asks);
  if (app) fx.env.HERDR_APP_HOME = app(fx);
  const herdr = fx.env.HERDR_APP_HOME ?? join(fx.home, ".config", "herdr-app");
  mkdirSync(herdr, { recursive: true });
  if (started !== null) {
    writeFileSync(join(herdr, "herdr-app.sock"), "");
    utimesSync(join(herdr, "herdr-app.sock"), started, started);
  }
  const before = readFileSync(file, "utf8");
  const answer = pairs(script(fx, ["state"], "").out);
  assert.equal(readFileSync(file, "utf8"), before, "asking changes nothing on disk");
  if (asks) assert.equal(readFileSync(join(kit, "restart-asks"), "utf8"), asks);
  assert.equal(answer.step, "done");
  return answer.restart;
}

test("state asks for the restart until Herdr has started since the update", () => {
  const asks = `${AT} pictures\n`;
  assert.equal(finished({ asks, started: AT - 60 }), PICTURES, "started before");
  assert.equal(finished({ asks, started: AT }), PICTURES, "in the same second: it can have come first");
  assert.equal(finished({ asks, started: AT + 1 }), undefined, "started after");
  assert.equal(finished({ asks }), PICTURES, "no start time to read");
});

test("state judges an older kit's restart line, with no reason written down, by the time the update ended", () => {
  assert.equal(finished({ started: AT - 60 }), PICTURES);
  assert.equal(finished({ started: AT }), PICTURES);
  assert.equal(finished({ started: AT + 1 }), undefined);
  assert.equal(finished({}), PICTURES);
  assert.equal(finished({ line: null, started: AT - 60 }), undefined, "an update that asked for nothing");
});

test("state asks for what a later install by hand needs, by its own time", () => {
  const asks = `${AT + 100} glyphs\n`;
  const glyphs = "restart Herdr to load new glyph art";
  assert.equal(finished({ asks, started: AT + 50 }), glyphs, "the update's own restart is done, the install's isn't");
  assert.equal(finished({ asks, line: null, started: AT + 50 }), glyphs);
  assert.equal(finished({ asks, started: AT + 101 }), undefined);
});

test("state reads the start of the Herdr whose home it was given", () => {
  const asks = `${AT} pictures\n`;
  assert.equal(finished({ asks, started: AT + 1, app: (fx) => join(fx.home, "other herdr") }), undefined);
});

test("apply goes on when the process that started it is killed", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const release = holdInstall(fx);
  // Its own process group, as an exec's is: the kill takes everything still in it.
  const starter = spawn("/bin/bash", ["-c", '/bin/bash "$1" apply "$2"; exec sleep 600', "sh", fx.script, originHead(fx)], { env: fx.env, detached: true, stdio: "ignore" });
  kids.push(starter);
  const gone = new Promise((res) => starter.on("exit", res));
  await reach(fx, "install");
  process.kill(-starter.pid, "SIGKILL");
  await gone;
  release();
  await reach(fx, "done");
  assert.equal(installs(fx), 1);
});

test("a second apply while one runs prints busy and changes nothing; so does run", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const release = holdInstall(fx);
  const sha = apply(fx);
  await reach(fx, "install");
  const file = () => readFileSync(kitFile(fx, "update-state"), "utf8") + logText(fx);
  const before = file();
  const naps = countNaps(fx);
  fx.env.HERDR_KIT_LOCK_WAIT = "3600";
  for (const args of [[sha], [sha, "latest"]]) assert.deepEqual(script(fx, ["apply", ...args], ""), { status: 0, out: "busy\n", err: "" });
  assert.equal(naps(), 0, "an update that runs is not waited for");
  const r = run(fx);
  assert.deepEqual([r.status, r.out], [1, "An update is already running.\n"]);
  assert.equal(script(fx, ["state"], "").out, readFileSync(kitFile(fx, "update-state"), "utf8"));
  assert.equal(file(), before);
  release();
  await reach(fx, "done");
  assert.equal(installs(fx), 1);
});

// Holds the update lock as another process would, until the function this resolves to is called.
async function holdLock(fx) {
  const holder = spawn("perl", ["-e", 'use Fcntl ":flock"; open(F, ">>", $ARGV[0]) or die; flock(F, LOCK_EX) or die; $| = 1; print "held\n"; sleep 3600', kitFile(fx, "update.lock")], { stdio: ["ignore", "pipe", "ignore"] });
  kids.push(holder);
  await new Promise((res) => holder.stdout.once("data", res));
  return () => holder.kill("SIGKILL");
}
// Counts update.sh's sleeps: one for each look at a held lock.
function countNaps(fx) {
  const f = join(fx.tmp, "naps");
  wrap(fx, "sleep", `echo "$*" >> "${f}"`);
  return () => (existsSync(f) ? readFileSync(f, "utf8").trim().split("\n").length : 0);
}

test("apply waits out a lock held for a moment, then updates", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const free = await holdLock(fx);
  const naps = countNaps(fx);
  const a = start(fx, ["apply", originHead(fx)], { env: { HERDR_KIT_LOCK_WAIT: "3600" } });
  let ended = false;
  a.exited.then(() => { ended = true; });
  await until(() => { assert.equal(ended, false, "gave up: " + a.out()); return naps() > 0; }, () => "a wait");
  assert.deepEqual(stateNow(fx), {});
  free();
  assert.equal((await a.exited).status, 0);
  await reach(fx, "done");
  assert.equal(a.out(), "");
  assert.equal(head(fx), originHead(fx));
  assert.equal(installs(fx), 1);
});

test("apply gives up on a held lock at its limit with busy, and writes nothing; state doesn't wait", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const free = await holdLock(fx);
  const naps = countNaps(fx);
  fx.env.HERDR_KIT_LOCK_WAIT = "1";
  assert.deepEqual(script(fx, ["apply", originHead(fx)], ""), { status: 0, out: "busy\n", err: "" });
  assert.equal(naps(), 5, "a look every 0.2 s for 1 s");
  assert.equal(existsSync(kitFile(fx, "update-state")), false);
  assert.equal(existsSync(kitFile(fx, "logs/update.log")), false);
  writeFileSync(kitFile(fx, "update-state"), "step=install\n");
  assert.equal(script(fx, ["state"], "").out, "step=install\n");
  assert.equal(naps(), 5);
  free();
});

test("apply takes a wait that isn't whole seconds as 3, and reads 08 as 8", { skip: !HAS_PERL }, async () => {
  for (const wait of ["0.5", "soon", "08"]) {
    const fx = fixture();
    commit(fx, "app.txt", "two\n", "code");
    fetched(fx);
    fx.env.HERDR_KIT_LOCK_WAIT = wait;
    const free = await holdLock(fx);
    const naps = countNaps(fx);
    assert.deepEqual(script(fx, ["apply", originHead(fx)], ""), { status: 0, out: "busy\n", err: "" }, wait);
    assert.equal(naps(), wait === "08" ? 40 : 15, wait);
    free();
    await lockFree(fx);
    apply(fx);
    await reach(fx, "done");
  }
});

test("run turns a dead update's state into failed once it has the lock, and leaves an ended one alone", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  const f = kitFile(fx, "update-state");
  for (const [was, now] of [
    ["step=install\ntarget=abc\n", "step=failed\ntarget=abc\nreason=The update stopped before it finished.\n"],
    ["step=done\ntarget=abc\n", "step=done\ntarget=abc\n"],
  ]) {
    writeFileSync(f, was);
    const a = start(fx, ["run"]);
    await a.waitFor(PROMPT);
    assert.equal(readFileSync(f, "utf8"), now);
    a.end();
    await a.exited;
  }
  writeFileSync(f, "step=install\n");
  const free = await holdLock(fx);
  assert.equal(run(fx).status, 1);
  assert.equal(readFileSync(f, "utf8"), "step=install\n", "without the lock it is another update's");
  free();
});

// A failed update to the newest version, which is what Try again starts from.
async function failedOnce() {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  fetched(fx);
  writeFileSync(join(fx.home, "fail-install"), "");
  const sha = apply(fx);
  await reach(fx, "failed");
  if (HAS_PERL) await lockFree(fx);
  rmSync(join(fx.home, "fail-install"));
  rmSync(join(fx.home, "installed"));
  return { fx, sha, files: () => readFileSync(kitFile(fx, "update-state"), "utf8") + logText(fx) };
}
const newer = (fx) => {
  commit(fx, "app.txt", "three\n", "third");
  git(fx.env, fx.origin, "tag", "v0.3.0");
};
const CHANGED = { status: 0, out: "changed\n", err: "" };

test("apply latest updates to the version still on offer, from the last fetch", async () => {
  const { fx, sha } = await failedOnce();
  newer(fx); // out, but not fetched
  assert.deepEqual(script(fx, ["apply", sha, "latest"], ""), { status: 0, out: "", err: "" });
  await reach(fx, "done");
  assert.equal(head(fx), sha);
  assert.equal(installs(fx), 1);
});

test("apply latest prints changed and writes nothing when another version, a refusal or nothing is on offer", async () => {
  for (const [why, change] of Object.entries({
    "a newer version": (fx) => { newer(fx); fetched(fx); },
    "a refusal": (fx) => git(fx.env, fx.clone, "checkout", "-q", "-b", "side"),
    "nothing": (fx) => script(fx, ["record", fx.clone, "release"], ""),
  })) {
    const { fx, sha, files } = await failedOnce();
    change(fx);
    const before = files();
    assert.deepEqual(script(fx, ["apply", sha, "latest"], ""), CHANGED, why);
    assert.equal(files(), before, why);
    assert.equal(head(fx), sha, why);
    assert.equal(installs(fx), 0, why);
    if (HAS_PERL) await lockFree(fx);
  }
});

test("apply latest looks at the offer once it has the lock, not before", { skip: !HAS_PERL }, async () => {
  const { fx, sha } = await failedOnce();
  const free = await holdLock(fx);
  const naps = countNaps(fx);
  const a = start(fx, ["apply", sha, "latest"], { env: { HERDR_KIT_LOCK_WAIT: "3600" } });
  let ended = false;
  a.exited.then(() => { ended = true; });
  await until(() => { assert.equal(ended, false, "gave up: " + a.out()); return naps() > 0; }, () => "a wait");
  newer(fx);
  fetched(fx);
  free();
  await a.waitFor(/^changed\n$/);
  assert.equal((await a.exited).status, 0);
  assert.equal(installs(fx), 0);
});

for (const slow of [false, true]) test("a worker killed during install keeps the lock until install ends: no second update starts beside it" + (slow ? ", its pid written late" : ""), { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  if (slow) writeFileSync(join(fx.home, "slow-updater"), "");
  assert.deepEqual(script(fx, ["state"], ""), { status: 0, out: "", err: "" });
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const release = holdInstall(fx);
  const sha = apply(fx);
  await reach(fx, "install");
  const worker = await updaterPid(fx);
  const before = stateNow(fx);
  process.kill(worker, "SIGKILL");
  await until(() => spawnSync("/bin/kill", ["-0", String(worker)]).status !== 0, () => "the worker's end");
  fx.env.HERDR_KIT_LOCK_WAIT = "0";
  assert.deepEqual(script(fx, ["apply", sha], ""), { status: 0, out: "busy\n", err: "" }, "install still runs");
  assert.deepEqual(run(fx).out, "An update is already running.\n");
  assert.deepEqual(pairs(script(fx, ["state"], "").out), before, "state leaves a running install alone");
  release();
  await lockFree(fx);
  assert.equal(installs(fx), 1, "one install");
  const want = { ...before, step: "failed", reason: "The update stopped before it finished." };
  const r = script(fx, ["state"], "");
  assert.deepEqual([r.status, r.err], [0, ""]);
  assert.deepEqual(pairs(r.out), want);
  assert.deepEqual(stateNow(fx), want);
  assert.equal(script(fx, ["state"], "").out, r.out);
});

// The update ends between state's first read and its lock: a perl that finishes it on the way to the lock.
test("state rereads the file once it holds the lock", { skip: !HAS_PERL }, () => {
  const fx = fixture();
  const f = kitFile(fx, "update-state");
  writeFileSync(f, "step=install\ntarget=abc\n");
  const bin = join(fx.tmp, "lateperl");
  mkdirSync(bin);
  const real = spawnSync("/bin/sh", ["-c", "command -v perl"], { env: fx.env, encoding: "utf8" }).stdout.trim();
  writeFileSync(join(bin, "perl"), `#!/bin/sh\nprintf 'step=done\\ntarget=abc\\n' > "${f}"\nexec "${real}" "$@"\n`);
  chmodSync(join(bin, "perl"), 0o755);
  fx.env.PATH = bin + ":" + fx.env.PATH;
  assert.equal(script(fx, ["state"], "").out, "step=done\ntarget=abc\n");
});

// Leaves fx a PATH of one folder: the system's programs, git and node, without the ones named.
function pathWithout(fx, ...names) {
  const bin = join(fx.tmp, "without-" + names.join("-"));
  mkdirSync(bin);
  spawnSync("/bin/sh", ["-c", 'ln -s /bin/* /usr/bin/* "$1/" 2>/dev/null; ln -sf "$(command -v git)" "$1/git"; ln -sf "$2" "$1/node"; cd "$1" && shift 2 && for n; do rm -f "$n"*; done', "sh", bin, process.execPath, ...names], { env: fx.env });
  for (const n of names) assert.equal(existsSync(join(bin, n)), false);
  fx.env.PATH = bin;
}

test("with no perl, apply still runs on its own and state leaves a running step alone", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  pathWithout(fx, "perl");
  const release = holdInstall(fx);
  apply(fx);
  await reach(fx, "install");
  assert.equal(pairs(script(fx, ["state"], "").out).step, "install");
  release();
  await reach(fx, "done");
  assert.equal(installs(fx), 1);
});

test("apply never prompts: no stdin, and git is told not to ask", async () => {
  const fx = fixture();
  writeFileSync(join(fx.origin, "install.sh"), [
    "#!/bin/bash",
    'read -r line; echo "read=$? line=$line" > "$HOME/asked"',
    'echo "TP=$GIT_TERMINAL_PROMPT AP=$GIT_ASKPASS SSH=$GIT_SSH_COMMAND" >> "$HOME/asked"',
    "",
  ].join("\n"));
  git(fx.env, fx.origin, "commit", "-q", "-am", "an installer that asks");
  fetched(fx);
  const r = script(fx, ["apply", originHead(fx)], "typed\n");
  assert.equal(r.status, 0);
  await reach(fx, "done");
  assert.equal(readFileSync(join(fx.home, "asked"), "utf8"), "read=1 line=\nTP=0 AP=/usr/bin/false SSH=ssh -o BatchMode=yes\n");
});

test("an apply that rewrites update.sh itself still finishes", async () => {
  const fx = fixture();
  writeFileSync(join(fx.origin, "scripts", "update.sh"), "exit 9\n");
  git(fx.env, fx.origin, "commit", "-q", "-am", "shorter script");
  fetched(fx);
  apply(fx);
  await reach(fx, "done");
  assert.equal(installs(fx), 1);
});

// --- HEAD past the target, the download limit, and failures said as what they are ---

const PAST = (to) => "This checkout is already past " + to + ". Run ./install.sh in it to install what is there.";

// Installed at v0.1.0 with v0.2.0 out and one untagged commit after it, all fetched.
function releasedWithMore() {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  const target = originHead(fx);
  commit(fx, "app.txt", "three\n", "untagged third");
  fetched(fx);
  return { fx, target };
}

test("show, apply and run refuse a HEAD past the target: pulled by hand, or with local commits on top", () => {
  for (const how of ["pulled", "local"]) {
    const { fx, target } = releasedWithMore();
    if (how === "pulled") git(fx.env, fx.clone, "merge", "-q", "--ff-only", "origin/main");
    else {
      git(fx.env, fx.clone, "merge", "-q", "--ff-only", target);
      commit(fx, "local.txt", "local\n", "local commit", fx.clone);
    }
    const before = head(fx);
    assert.deepEqual(pairs(show(fx).out), { root: fx.clone, refuse: PAST("v0.2.0"), changes: [] }, how);
    apply(fx, target);
    assert.deepEqual([stateNow(fx).step, stateNow(fx).reason], ["failed", PAST("v0.2.0")], how);
    const r = run(fx);
    assert.deepEqual([r.status, r.out.endsWith(PAST("v0.2.0") + "\n")], [1, true], how + ": " + r.out);
    assert.equal(head(fx), before);
    assert.equal(installs(fx), 0);
  }
});

test("a HEAD already at the target installs", async () => {
  const { fx, target } = releasedWithMore();
  git(fx.env, fx.clone, "merge", "-q", "--ff-only", target);
  assert.equal(pairs(show(fx).out).target, target);
  apply(fx, target);
  await reach(fx, "done");
  assert.equal(head(fx), target);
  assert.equal(installs(fx), 1);
});

test("a pull between show and apply stops the apply", () => {
  const { fx, target } = releasedWithMore();
  assert.equal(pairs(show(fx).out).target, target);
  git(fx.env, fx.clone, "pull", "-q", "--ff-only");
  const before = head(fx);
  apply(fx, target);
  assert.deepEqual([stateNow(fx).step, stateNow(fx).reason], ["failed", PAST("v0.2.0")]);
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);
});

test("a pull while run's prompt is open stops the update", async () => {
  const { fx } = releasedWithMore();
  const a = start(fx, ["run"]);
  await a.waitFor(PROMPT);
  git(fx.env, fx.clone, "pull", "-q", "--ff-only");
  a.send("\n");
  assert.equal((await a.exited).status, 1);
  assert.ok(a.out().includes(PAST("v0.2.0")), a.out());
  assert.equal(installs(fx), 0);
});

// Puts a command in front of the real one; `body` runs first and sees its arguments.
function wrap(fx, name, body) {
  const bin = join(fx.tmp, "wrap");
  mkdirSync(bin, { recursive: true });
  const real = spawnSync("/bin/sh", ["-c", 'command -v "$1"', "sh", name], { env: fx.env, encoding: "utf8" }).stdout.trim();
  writeFileSync(join(bin, name), `#!/bin/sh\nREAL="${real}"\n${body}\nexec "$REAL" "$@"\n`);
  chmodSync(join(bin, name), 0o755);
  fx.env.PATH = bin + ":" + fx.env.PATH;
}

test("a checkout that moves just before the merge is not installed", async () => {
  const { fx, target } = releasedWithMore();
  wrap(fx, "git", 'case " $* " in *" merge --ff-only "*) "$REAL" merge -q --ff-only origin/main;; esac');
  apply(fx, target);
  await reach(fx, "failed");
  assert.match(stateNow(fx).reason, /something else moved the checkout/);
  assert.equal(installs(fx), 0);
});

test("a failed fast-forward or submodule update is named in the reason, and nothing is installed", async () => {
  let fx = fixture();
  commit(fx, "new.txt", "theirs\n", "new file");
  fetched(fx);
  writeFileSync(join(fx.clone, "new.txt"), "mine\n");
  const before = head(fx);
  apply(fx);
  await reach(fx, "failed");
  assert.equal(stateNow(fx).reason, "Update failed: fast-forward.");
  assert.match(logText(fx), /new\.txt/);
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);

  fx = fixture({ core: true });
  movePin(fx);
  fetched(fx);
  rmSync(fx.corerepo, { recursive: true });
  apply(fx);
  await reach(fx, "failed");
  assert.equal(stateNow(fx).reason, "Update failed: submodule update.");
  assert.equal(installs(fx), 0);
});

// A core pin whose fetch never ends: its ssh writes its pid to `started` and waits for as long as the hold file is there.
function stuckDownload(deaf = false) {
  const fx = fixture({ core: true });
  movePin(fx);
  fetched(fx);
  const started = join(fx.tmp, "ssh-pid");
  const hold = join(fx.tmp, "ssh-hold");
  writeFileSync(hold, "");
  const ssh = join(fx.tmp, "slow-ssh");
  writeFileSync(ssh, `#!/bin/sh\n${deaf ? "trap '' TERM\n" : ""}echo $$ > "${started}"\nwhile [ -e "${hold}" ]; do sleep 1; done\n`);
  chmodSync(ssh, 0o755);
  git(fx.env, join(fx.clone, "core"), "remote", "set-url", "origin", "ssh://example.invalid/kit");
  fx.env.GIT_SSH_COMMAND = ssh;
  return { fx, started, hold };
}

test("an update killed during the download frees the lock, though its ssh goes on", { skip: !HAS_PERL }, async () => {
  const { fx, started, hold } = stuckDownload();
  fx.env.HERDR_KIT_DOWNLOAD_LIMIT = "3600";
  apply(fx);
  await until(() => existsSync(started) && readFileSync(started, "utf8").trim() !== "", () => "the ssh");
  const worker = spawnSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).stdout.split("\n").filter((l) => l.includes("/bin/bash " + fx.script + " worker "));
  assert.equal(worker.length, 1);
  const pid = String(parseInt(worker[0], 10));
  process.kill(Number(pid), "SIGKILL");
  try {
    await until(() => spawnSync("/bin/kill", ["-0", pid]).status !== 0, () => "the worker's end");
    assert.equal(pairs(script(fx, ["state"], "").out).step, "failed");
    process.kill(Number(readFileSync(started, "utf8")), 0);
  } finally {
    rmSync(hold);
  }
});

for (const deaf of [false, true]) {
  test("apply gives up on a download past its limit and ends its ssh" + (deaf ? ", one that ignores SIGTERM too" : ""), { skip: !HAS_PERL }, async () => {
    const { fx, started } = stuckDownload(deaf);
    // A longer limit while a loaded Mac hasn't let the ssh start before it ran out.
    for (let limit = 2; limit <= 256 && !existsSync(started); limit *= 2) {
      fx.env.HERDR_KIT_DOWNLOAD_LIMIT = String(limit);
      apply(fx);
      await reach(fx, "failed");
      await lockFree(fx);
      assert.equal(stateNow(fx).reason, "Update failed: the download took too long. To update with no limit, run this in a terminal: bash " + fx.script + " run");
    }
    const pid = Number(readFileSync(started, "utf8"));
    assert.ok(pid > 0);
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }, "the ssh is gone once the update has failed");
    assert.equal(installs(fx), 0);
  });
}

// The command a reason ends on, run by a shell as a person would paste it.
test("the command a failed apply names is the checkout's own, and runs as it is, with a space and a quote in the path", async () => {
  const fx = fixture({ probeGroups: true });
  const moved = join(fx.tmp, "my kit's clone");
  spawnSync("mv", [fx.clone, moved]);
  fx.clone = moved;
  fx.script = join(moved, "scripts", "update.sh");
  script(fx, ["record", moved, "main"], "");
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const whole = fx.env.PATH;
  pathWithout(fx, "node", "perl");
  apply(fx);
  await reach(fx, "failed");
  const group = (name) => Number(readFileSync(join(fx.env.HOME, name + ".group"), "utf8"));
  assert.ok(group("apply") > 0 && group("worker") > 0);
  assert.notEqual(group("worker"), group("apply"));
  const { reason } = stateNow(fx);
  fx.env.PATH = whole;
  const r = spawnSync("/bin/sh", ["-c", reason.slice(reason.indexOf("terminal: ") + 10)], { env: fx.env, input: "\n", encoding: "utf8", cwd: fx.tmp });
  assert.equal(r.status, 0, reason + "\n" + r.stdout + r.stderr);
  assert.equal(head(fx), originHead(fx));
  assert.equal(installs(fx), 1);
});

// A Herdr terminal doesn't inherit the dialog's HERDR_APP_HOME, so a custom home rides in the command.
test("the command a failed apply names carries a custom HERDR_APP_HOME, and run from a terminal without it updates that home", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const custom = join(fx.tmp, "other herdr's home");
  mkdirSync(custom);
  const whole = fx.env.PATH;
  pathWithout(fx, "node", "perl");
  fx.env.HERDR_APP_HOME = custom;
  apply(fx);
  await reach(fx, "failed");
  const { reason } = stateNow(fx);
  const cmd = reason.slice(reason.indexOf("terminal: ") + 10);
  assert.match(cmd, /^HERDR_APP_HOME=(\\.|\S)+ bash /, reason);
  fx.env.PATH = whole;
  const env = { ...fx.env };
  delete env.HERDR_APP_HOME;
  const r = spawnSync("/bin/sh", ["-c", cmd], { env, input: "\n", encoding: "utf8", cwd: fx.tmp });
  assert.equal(r.status, 0, reason + "\n" + r.stdout + r.stderr);
  assert.equal(installs(fx), 1);
  assert.equal(readFileSync(join(fx.home, "app-home"), "utf8"), custom + "\n");
});

test("the command a failed apply names leaves out HERDR_APP_HOME when it is the default home", async () => {
  for (const home of ["default", "default/", "unset"]) {
    const fx = fixture();
    commit(fx, "app.txt", "two\n", "code");
    fetched(fx);
    pathWithout(fx, "node", "perl");
    if (home !== "unset") fx.env.HERDR_APP_HOME = join(fx.home, ".config", "herdr-app") + (home === "default/" ? "/" : "");
    apply(fx);
    await reach(fx, "failed");
    assert.equal(stateNow(fx).reason, NO_NODE(fx), home);
  }
});

// --- no node on the PATH Herdr gives: install would skip the layout and still end well ---

const NO_NODE = (fx) => "Update failed: node isn't on the PATH Herdr gives its programs. To update, run this in a terminal: bash " + fx.script + " run";

// An update ready to apply on a PATH with no node, and a login shell that runs `body`. nodeBin holds a node.
function nodeless(body) {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  pathWithout(fx, "node");
  const nodeBin = join(fx.tmp, "node bin");
  mkdirSync(nodeBin);
  writeFileSync(join(nodeBin, "node"), "#!/bin/sh\n");
  chmodSync(join(nodeBin, "node"), 0o755);
  const asked = join(fx.tmp, "shell-asked");
  const hold = join(fx.tmp, "shell-hold");
  fx.env.SHELL = join(fx.tmp, "login shell");
  writeFileSync(fx.env.SHELL, `#!/bin/sh\necho $$ "$1" >> "${asked}"\nNODE_BIN="${nodeBin}"\nHOLD="${hold}"\n${body}\n`);
  chmodSync(fx.env.SHELL, 0o755);
  return { fx, nodeBin, asked, hold, before: head(fx) };
}

const shellAsked = (fx, asked) => until(() => {
  if (stateNow(fx).step !== "download") throw new Error("went on without asking the shell: " + JSON.stringify(stateNow(fx)));
  return existsSync(asked);
}, () => "the shell");

test("with no node on PATH, apply returns at once and takes PATH from the login shell, whatever its startup files print or leave running", { skip: !HAS_PERL }, async () => {
  const { fx, nodeBin, asked, hold } = nodeless([
    'echo "Welcome back"; echo "PATH=/not/this"; echo "a warning" >&2; printf "no newline"',
    '(while [ -e "$HOLD.left" ]; do sleep 0.1; done) &', // holds the shell's output open after it has gone
    'while [ -e "$HOLD" ]; do sleep 0.1; done',
    'PATH="$NODE_BIN:/usr/bin:/bin"; export PATH',
    '/bin/sh -c "$2"; echo "bye"',
  ].join("\n"));
  fx.env.HERDR_KIT_SHELL_LIMIT = "3600";
  writeFileSync(hold, "");
  writeFileSync(hold + ".left", "");
  const before = head(fx);
  try {
    apply(fx); // back while the shell still waits
    assert.equal(stateNow(fx).step, "download");
    await shellAsked(fx, asked);
    assert.equal(head(fx), before);
    rmSync(hold);
    await reach(fx, "done");
  } finally {
    rmSync(hold, { force: true });
    rmSync(hold + ".left");
  }
  assert.equal(readFileSync(join(fx.home, "node-at"), "utf8"), join(nodeBin, "node") + "\n");
  assert.equal(head(fx), originHead(fx));
  assert.match(readFileSync(asked, "utf8"), /^\d+ -lic\n$/, "asked once");
  assert.doesNotMatch(logText(fx), /Welcome|warning|bye/);
});

test("with no node on PATH, a real zsh with a noisy .zshrc supplies it", { skip: !HAS_PERL || !existsSync("/bin/zsh") }, async () => {
  const { fx, nodeBin } = nodeless("");
  fx.env.SHELL = "/bin/zsh";
  fx.env.HERDR_KIT_SHELL_LIMIT = "3600";
  delete fx.env.ZDOTDIR;
  writeFileSync(join(fx.home, ".zshrc"), `echo hello\npath=("${nodeBin}" $path)\n`);
  apply(fx);
  await reach(fx, "done");
  assert.equal(readFileSync(join(fx.home, "node-at"), "utf8"), join(nodeBin, "node") + "\n");
});

test("with no node on PATH, startup files that print a byte that isn't UTF-8 still give the login shell's PATH", { skip: !HAS_PERL }, async () => {
  const { fx, nodeBin } = nodeless([
    "printf 'caf\\351 \\377\\376 broken\\n'",
    'PATH="$NODE_BIN:/usr/bin:/bin"; export PATH',
    'exec /bin/sh -c "$2"',
  ].join("\n"));
  fx.env.HERDR_KIT_SHELL_LIMIT = "3600";
  fx.env.LANG = "en_US.UTF-8";
  fx.env.LC_ALL = "en_US.UTF-8";
  apply(fx);
  await reach(fx, "done");
  assert.equal(readFileSync(join(fx.home, "node-at"), "utf8"), join(nodeBin, "node") + "\n");
});

test("with no node in the login shell either, apply fails with a reason and moves nothing", { skip: !HAS_PERL }, async () => {
  for (const [why, body] of Object.entries({
    "a shell without it": 'echo hi; exec /bin/sh -c "$2"',
    "a shell that takes no -lic": 'echo "unknown option: $1" >&2; exit 1',
    "a shell that prints only noise": "echo hi",
    "no such shell": null,
  })) {
    const { fx, before } = nodeless(body ?? "");
    if (body === null) rmSync(fx.env.SHELL);
    fx.env.HERDR_KIT_SHELL_LIMIT = "3600";
    apply(fx);
    await reach(fx, "failed");
    assert.equal(stateNow(fx).reason, NO_NODE(fx), why);
    assert.equal(head(fx), before, why);
    assert.equal(installs(fx), 0, why);
  }
});

test("with no node on PATH, a login shell that hangs is ended at its limit, and apply fails with a reason", { skip: !HAS_PERL }, async () => {
  const { fx, asked, hold, before } = nodeless("trap '' TERM\nwhile [ -e \"$HOLD\" ]; do sleep 1; done"); // an interactive shell ignores SIGTERM
  writeFileSync(hold, "");
  // A longer limit while a loaded Mac hasn't let the shell start before it ran out.
  for (let limit = 2; limit <= 256 && !existsSync(asked); limit *= 2) {
    fx.env.HERDR_KIT_SHELL_LIMIT = String(limit);
    apply(fx);
    await reach(fx, "failed");
    await lockFree(fx);
  }
  assert.equal(stateNow(fx).reason, NO_NODE(fx));
  const pid = parseInt(readFileSync(asked, "utf8"), 10);
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }, "the shell is gone");
  assert.equal(head(fx), before);
  assert.equal(installs(fx), 0);
});

test("a branch switched while apply asks the login shell stops the update", { skip: !HAS_PERL }, async () => {
  const { fx, asked, hold, before } = nodeless('while [ -e "$HOLD" ]; do sleep 0.1; done\nPATH="$NODE_BIN:$PATH"; export PATH\nexec /bin/sh -c "$2"');
  fx.env.HERDR_KIT_SHELL_LIMIT = "3600";
  writeFileSync(hold, "");
  apply(fx);
  try {
    await shellAsked(fx, asked);
    git(fx.env, fx.clone, "checkout", "-q", "-b", "side");
  } finally { rmSync(hold); }
  await reach(fx, "failed");
  assert.match(stateNow(fx).reason, /^Not on main \(on side\)/);
  assert.equal(head(fx), before);
});

test("with node on PATH apply asks no shell, and run never does", async () => {
  for (const mode of ["apply", "run"]) {
    const { fx, asked } = nodeless("");
    if (mode === "run") assert.equal(run(fx).status, 0);
    else {
      fx.env.PATH = dirname(process.execPath) + ":" + fx.env.PATH;
      apply(fx);
      await reach(fx, "done");
    }
    assert.equal(installs(fx), 1);
    assert.equal(existsSync(asked), false, mode);
  }
});

test("a state that can't be written at the install step is a line in the log, and the update goes on", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  fetched(fx);
  const n = join(fx.tmp, "states");
  wrap(fx, "mktemp", `case "$*" in *.update-state.*) echo x >> "${n}"; [ "$(grep -c x "${n}")" -eq 2 ] && exit 1;; esac`);
  apply(fx);
  await reach(fx, "done");
  assert.equal(installs(fx), 1);
  assert.match(logText(fx), /^Could not write the install step to .*update-state\. The update goes on\.$/m);
});

test("only nothing newer is none=1: no origin/main, or a git that fails, is a refusal in show and run", () => {
  for (const follow of ["main", "release"]) {
    const fx = fixture({ follow });
    assert.equal(pairs(show(fx).out).none, "1");
    const normal = fx.env.PATH;
    wrap(fx, "git", 'case " $* " in *" rev-list "*|*" tag -l "*) exit 128;; esac');
    assert.match(pairs(show(fx).out).refuse, /^git could not compare/);
    const r = run(fx);
    assert.deepEqual([r.status, /git could not compare/.test(r.out), /up to date/.test(r.out)], [1, true, false], r.out);
    fx.env.PATH = normal;
    // A refspec for another branch, so run's fetch doesn't bring origin/main back.
    git(fx.env, fx.clone, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/other");
    git(fx.env, fx.clone, "update-ref", "-d", "refs/remotes/origin/main");
    assert.match(pairs(show(fx).out).refuse, /no origin\/main/);
    const r2 = run(fx);
    assert.deepEqual([r2.status, /no origin\/main/.test(r2.out)], [1, true], r2.out);
  }
});

// --- What changed, in words ---

const tagNotes = (fx, repo, tag, message) => git(fx.env, repo, "tag", "-a", tag, "-m", message);
// The core pin moved to its newest commit, fetched in the origin's core but not in the clone's.
function pinHead(fx, subject) {
  const core = join(fx.origin, "core");
  git(fx.env, core, "fetch", "-q", "--tags");
  git(fx.env, core, "checkout", "-q", "origin/main");
  git(fx.env, fx.origin, "add", "core");
  git(fx.env, fx.origin, "commit", "-q", "-m", subject);
}
// group= and change= lines, as printed.
const listed = (text) => text.split("\n").filter((l) => /^(group|change)=/.test(l));

test("what changed is each version's release notes, newest first; with none, its commits; offline, from the last fetch", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "the second subject");
  tagNotes(fx, fx.origin, "v0.2.0", "v0.2.0\n\n- The rail says `why`,\n  on two lines.\n- Another = one.\n\nA closing paragraph.");
  commit(fx, "app.txt", "three\n", "third, no notes (#7)");
  git(fx.env, fx.origin, "tag", "v0.3.0"); // a lightweight tag
  commit(fx, "app.txt", "four\n", "fourth, a bare tag");
  tagNotes(fx, fx.origin, "v0.4.0", "v0.4.0"); // annotated, with only its name
  commit(fx, "app.txt", "five\n", "the fifth subject");
  tagNotes(fx, fx.origin, "v0.10.0", "v0.10.0: One line of notes.");
  fetched(fx);
  rmSync(fx.origin, { recursive: true });
  const r = show(fx);
  assert.equal(r.err, "");
  assert.deepEqual(listed(r.out), [
    "group=v0.10.0", "change=One line of notes.",
    "group=v0.4.0", "change=fourth, a bare tag",
    "group=v0.3.0", "change=third, no notes (#7)",
    "group=v0.2.0", "change=The rail says `why`, on two lines.", "change=Another = one.", "change=A closing paragraph.",
  ]);
  assert.equal(pairs(r.out).total, "6");
  assert.equal(pairs(r.out).from, "v0.1.0");
});

test("what changed, with an overlay: core's versions between the two pins, then the overlay's own commits", () => {
  const fx = fixture({ core: true });
  commit(fx, "core.txt", "c2\n", "core two", fx.corerepo);
  tagNotes(fx, fx.corerepo, "v0.0.6", "v0.0.6\n\n- Six.");
  commit(fx, "core.txt", "c3\n", "core three", fx.corerepo);
  tagNotes(fx, fx.corerepo, "v0.0.7", "v0.0.7\n\n- Seven.");
  pinHead(fx, "pin v0.0.7");
  commit(fx, "app.txt", "two\n", "kit two");
  commit(fx, "README.md", "hi\n", "docs only");
  check(fx);
  const s = pairs(show(fx).out);
  assert.deepEqual([s.from, s.to, s.total], ["v0.0.5", "v0.0.7", "3"]);
  const want = ["group=v0.0.7", "change=Seven.", "group=v0.0.6", "change=Six.", "group=Your kit's own changes", "change=kit two"];
  assert.deepEqual(listed(show(fx).out), want);
  // The same words for any two commits, for an overlay's own release note.
  const r = script(fx, ["changes", fx.clone, "HEAD", "origin/main"], "");
  assert.deepEqual([r.status, r.err], [0, ""]);
  assert.equal(r.out, ["from=v0.0.5", "to=v0.0.7", "total=3", ...want, ""].join("\n"));
  const own = script(fx, ["changes", fx.clone, "origin/main~2", "origin/main"], "");
  assert.equal(own.out, ["from=v0.0.7", "to=v0.0.7", "total=1", "pin=same", "group=Your kit's own changes", "change=kit two", ""].join("\n"));
  assert.equal(script(fx, ["changes", fx.clone, "HEAD", "nope"], "").status, 2);
});

test("what changed, with an overlay: a pin commit that only copies core's files says nothing beyond the version", () => {
  const fx = fixture({ core: true });
  const pin = (tag, look, subject, own = {}) => {
    commit(fx, "core.txt", look, "core work", fx.corerepo);
    tagNotes(fx, fx.corerepo, tag, tag + "\n\n- Notes of " + tag + ".");
    mkdirSync(join(fx.origin, "mods"), { recursive: true });
    writeFileSync(join(fx.origin, "mods/copy one.txt"), look);
    writeFileSync(join(fx.origin, "mods/copy-two.txt"), look);
    for (const [name, text] of Object.entries(own)) writeFileSync(join(fx.origin, name), text);
    git(fx.env, fx.origin, "add", "mods", ...Object.keys(own));
    pinHead(fx, subject);
  };
  pin("v0.0.6", "look six\n", "Pin v0.0.6, with its copies", { "NOTES.md": "docs go along\n" });
  pin("v0.0.7", "look seven\n", "Pin v0.0.7, and the board is wider", { "app.txt": "wider\n" });
  pin("v0.0.8", "look eight\n", "Pin v0.0.8, with its copies");
  commit(fx, "mods/copy-two.txt", "look six\n", "a core file copied with no pin move");
  check(fx);
  assert.deepEqual(listed(show(fx).out), [
    "group=v0.0.8", "change=Notes of v0.0.8.", "group=v0.0.7", "change=Notes of v0.0.7.", "group=v0.0.6", "change=Notes of v0.0.6.",
    "group=Your kit's own changes", "change=a core file copied with no pin move", "change=Pin v0.0.7, and the board is wider",
  ]);
});

test("what changed is never empty: a pin past the last tag, one not fetched yet, and one moved back", () => {
  const fx = fixture({ core: true });
  commit(fx, "core.txt", "c2\n", "core two, untagged", fx.corerepo);
  pinHead(fx, "pin core past v0.0.5");
  fetched(fx);
  assert.deepEqual(listed(show(fx).out), ["group=Your kit's own changes", "change=pin core past v0.0.5"], "core isn't fetched");
  check(fx);
  assert.deepEqual(listed(show(fx).out), ["group=Not in a release yet", "change=core two, untagged"]);
  assert.equal(run(fx).status, 0);
  git(fx.env, join(fx.origin, "core"), "checkout", "-q", "v0.0.5");
  git(fx.env, fx.origin, "commit", "-q", "-am", "pin core back");
  check(fx);
  assert.deepEqual(listed(show(fx).out), ["group=Your kit's own changes", "change=pin core back"]);
});

test("the state keeps what changed through every step, a failure and a dead update", { skip: !HAS_PERL }, async () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  tagNotes(fx, fx.origin, "v0.2.0", "v0.2.0\n\n- step=done is not a step.\n- reason=Nor this.");
  fetched(fx);
  const want = listed(show(fx).out);
  assert.equal(want.length, 3);
  const now = () => listed(readFileSync(kitFile(fx, "update-state"), "utf8"));
  const release = holdInstall(fx);
  apply(fx);
  assert.deepEqual(now(), want);
  await reach(fx, "install");
  assert.deepEqual(now(), want);
  const worker = await updaterPid(fx);
  process.kill(worker, "SIGKILL");
  release();
  await lockFree(fx);
  assert.equal(pairs(script(fx, ["state"], "").out).step, "failed");
  assert.deepEqual(now(), want);
});

// --- The on-update hook ---

// An executable on-update that files each call's stdin under calls/, and waits while hook-hold is there.
function hook(fx, { end = "exit 0" } = {}) {
  const calls = join(fx.home, "calls");
  mkdirSync(calls, { recursive: true });
  const f = kitFile(fx, "on-update");
  writeFileSync(f, `#!/bin/bash\nt=$(mktemp "${calls}/.XXXXXX")\ncat > "$t"\necho "hook: $#" \nmv "$t" "${calls}/$$"\nwhile [ -e "${fx.home}/hook-hold" ]; do sleep 0.1; done\n${end}\n`);
  chmodSync(f, 0o755);
  return () => readdirSync(calls).filter((n) => !n.startsWith(".")).map((n) => pairs(readFileSync(join(calls, n), "utf8")));
}
const fired = (calls, n = 1) => until(() => calls().length >= n, () => "the hook");
// Time for a second call that shouldn't come: the lock is free, so nothing is left to make one.
const settled = async (fx) => { if (HAS_PERL) await lockFree(fx); await new Promise((r) => setTimeout(r, 300)); };

test("on-update hears once that an apply finished, with what changed, and holds neither the lock nor the result", async () => {
  const fx = fixture({ core: true });
  movePin(fx);
  check(fx);
  const calls = hook(fx, { end: "exit 7" });
  writeFileSync(join(fx.home, "hook-hold"), "");
  const target = apply(fx);
  await reach(fx, "done");
  await fired(calls);
  await settled(fx); // the hook is still running
  const [got] = calls();
  assert.match(got.seconds, /^\d+$/);
  assert.deepEqual(got, { ...stateNow(fx), seconds: got.seconds });
  assert.deepEqual([got.step, got.target, got.from, got.to, got.groups, got.changes], ["done", target, "v0.0.5", "v0.1.1", ["v0.1.1"], ["core two"]]);
  script(fx, ["state"], "");
  script(fx, ["show"], "");
  rmSync(join(fx.home, "hook-hold"));
  await settled(fx);
  assert.equal(calls().length, 1);
  assert.equal(stateNow(fx).step, "done", "its exit code changes nothing");
  assert.deepEqual(readdirSync(join(fx.home, ".config", "herdr-kit")).filter((n) => n.startsWith(".")), [], "no file left behind");
});

test("on-update hears once of an update that replaces update.sh, and runs the hook as the update left it", async () => {
  const fx = fixture();
  writeFileSync(join(fx.origin, "scripts", "update.sh"), "echo replaced; exit 9\n");
  const calls = hook(fx);
  // The hook is a link into the checkout, as an overlay's is, and the update replaces it too.
  writeFileSync(join(fx.origin, "hook.sh"), readFileSync(kitFile(fx, "on-update"), "utf8").replace("cat >", "echo new=1 > \"$t\"; cat >>"));
  chmodSync(join(fx.origin, "hook.sh"), 0o755);
  git(fx.env, fx.origin, "add", "-A");
  git(fx.env, fx.origin, "commit", "-q", "-m", "a new updater and a new hook");
  rmSync(kitFile(fx, "on-update"));
  symlinkSync(join(fx.clone, "hook.sh"), kitFile(fx, "on-update"));
  fetched(fx);
  apply(fx);
  await reach(fx, "done");
  await fired(calls);
  await settled(fx);
  assert.deepEqual(calls().map((c) => [c.step, c.new]), [["done", "1"]]);
});

test("on-update hears once that an apply failed, with the step and the reason", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "second");
  fetched(fx);
  const calls = hook(fx);
  writeFileSync(join(fx.home, "fail-install"), "");
  apply(fx);
  await reach(fx, "failed");
  await fired(calls);
  await settled(fx);
  assert.deepEqual(calls().map((c) => [c.step, c.at, c.reason, c.changes]), [["failed", "install", "Update failed: install.", ["second"]]]);
  // One refused before it began.
  writeFileSync(join(fx.clone, "app.txt"), "edited\n");
  apply(fx);
  await fired(calls, 2);
  await settled(fx);
  assert.deepEqual(calls().map((c) => c.at).sort(), ["install", "start"]);
});

test("on-update hears once of an update that died, from whoever finds it", { skip: !HAS_PERL }, async () => {
  const fx = fixture();
  const calls = hook(fx);
  writeFileSync(kitFile(fx, "update-state"), "step=install\ntarget=abc\nfrom=v1\nto=v2\ntotal=1\ngroup=v2\nchange=one\n");
  for (let i = 0; i < 3; i++) assert.equal(pairs(script(fx, ["state"], "").out).step, "failed");
  await fired(calls);
  await settled(fx);
  assert.deepEqual(calls(), [{ step: "failed", at: "install", target: "abc", from: "v1", to: "v2", total: "1", groups: ["v2"], changes: ["one"], reason: "The update stopped before it finished." }]);
});

test("on-update hears of a run in a terminal too, but not of one that never began", async () => {
  const fx = fixture();
  const calls = hook(fx);
  assert.match(run(fx).out, /Already up to date/);
  commit(fx, "app.txt", "two\n", "second");
  assert.equal(run(fx, "").status, 130);
  writeFileSync(join(fx.home, "fail-install"), "");
  assert.equal(run(fx).status, 1);
  await fired(calls);
  rmSync(join(fx.home, "fail-install"));
  assert.equal(run(fx).status, 0);
  await fired(calls, 2);
  await settled(fx);
  const got = calls().sort((a, b) => b.step.localeCompare(a.step));
  assert.deepEqual(got.map((c) => [c.step, c.at, c.reason, c.changes, c.log]), [["failed", "install", "Update failed: install.", ["second"], undefined], ["done", "install", undefined, ["second"], undefined]]);
});

test("no on-update, or one that isn't an executable file, changes nothing", async () => {
  for (const make of [() => {}, (f) => writeFileSync(f, "exit 1\n"), (f) => mkdirSync(f), (f) => symlinkSync("/nowhere/on-update", f)]) {
    const fx = fixture();
    make(kitFile(fx, "on-update"));
    commit(fx, "app.txt", "two\n", "second");
    assert.deepEqual([run(fx).status, installs(fx)], [0, 1]);
  }
});

test("busy, changed and a usage error are no outcome: on-update hears nothing", { skip: !HAS_PERL }, async () => {
  const { fx, sha } = await failedOnce();
  const calls = hook(fx);
  const free = await holdLock(fx);
  assert.equal(script(fx, ["apply", sha], "").out, "busy\n");
  free();
  await lockFree(fx);
  assert.equal(script(fx, ["apply", "0".repeat(40), "latest"], "").out, "changed\n");
  assert.equal(script(fx, ["apply", "main"], "").status, 2);
  await settled(fx);
  assert.deepEqual(calls(), []);
});
