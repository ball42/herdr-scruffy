// scripts/update.sh: record, check and run, against local folders as remotes
// and a throwaway HOME. Never the network, never the real HOME.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "scripts", "update.sh");
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
  GIT_AUTHOR_NAME: "Kit Test", GIT_AUTHOR_EMAIL: "kit@example.com",
  GIT_COMMITTER_NAME: "Kit Test", GIT_COMMITTER_EMAIL: "kit@example.com",
  GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "protocol.file.allow", GIT_CONFIG_VALUE_0: "always",
};

function envFor(home) { return { ...process.env, ...GIT_ENV, HOME: home }; }

function git(env, cwd, ...args) {
  const r = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  assert.equal(r.status, 0, "git " + args.join(" ") + ": " + r.stderr);
  return r.stdout.trim();
}

// An origin with scripts/update.sh and an install.sh that logs, plus a clone
// that has been installed once. opts.core adds a submodule pinned at v0.1.0.
function fixture({ follow = "main", core = false } = {}) {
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
  const installer = [
    "#!/bin/bash",
    'ROOT=$(cd "$(dirname "$0")" && pwd)',
    'echo installed >> "$HOME/installed"',
    '[ -e "$HOME/fail-install" ] && exit 1',
    '[ -e "$ROOT/core/.git" ] && git -C "$ROOT/core" rev-parse HEAD > "$HOME/core-head"',
    'bash "$ROOT/scripts/update.sh" record "$ROOT" ' + follow + " || true",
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
    git(env, corerepo, "tag", "v0.1.0");
    git(env, origin, "submodule", "add", "-q", corerepo, "core");
  }
  git(env, origin, "add", "-A");
  git(env, origin, "commit", "-q", "-m", "first");
  git(env, origin, "tag", "v0.1.0");
  git(env, tmp, "clone", "-q", "--recurse-submodules", origin, clone);
  const fx = { tmp, home, env, origin, clone, corerepo, script: join(clone, "scripts", "update.sh") };
  assert.equal(spawnSync("bash", [join(clone, "install.sh")], { env, encoding: "utf8" }).status, 0);
  rmSync(join(home, "installed"));
  return fx;
}

function commit(fx, file, text, msg, repo = fx.origin) {
  writeFileSync(join(repo, file), text);
  git(fx.env, repo, "add", "-A");
  git(fx.env, repo, "commit", "-q", "-m", msg);
}

function script(fx, args, input) {
  const r = spawnSync("bash", [fx.script, ...args], { env: fx.env, input, encoding: "utf8", timeout: 60000 });
  return { status: r.status, out: r.stdout, err: r.stderr };
}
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

test("check with the origin folder gone: exit 0, and the last fetch's answer", () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  assert.equal(check(fx).out, "count=1\n");
  rmSync(fx.origin, { recursive: true });
  const r = check(fx);
  assert.deepEqual([r.status, r.out], [0, "count=1\n"]);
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

test("run caps the list at 20 subjects and says how many more", () => {
  const fx = fixture();
  for (let i = 1; i <= 22; i++) commit(fx, "app.txt", i + "\n", "change " + i);
  const r = run(fx, "");
  assert.match(r.out, /and 2 more/);
  assert.equal(r.out.split("\n").filter((l) => l.startsWith("  · ")).length, 20);
});

test("run with Enter: HEAD is the tag's commit, installed has one line, and check then prints nothing", () => {
  const fx = fixture({ follow: "release" });
  commit(fx, "app.txt", "two\n", "second");
  git(fx.env, fx.origin, "tag", "v0.2.0");
  commit(fx, "app.txt", "three\n", "untagged third");
  const r = run(fx);
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /Updated to v0\.2\.0\. Press Enter to close\./);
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
  assert.match(r.out, /Press Enter to close\./);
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
  assert.match(r.out, /Update failed: install\. Press Enter to close\./);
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

test("a second run while one holds the lock exits 1 with an update is already running", async () => {
  const fx = fixture();
  commit(fx, "app.txt", "two\n", "code");
  const holder = spawn("sleep", ["60"]);
  try {
    const lock = join(fx.home, ".config", "herdr-kit", "update.lock");
    mkdirSync(lock, { recursive: true });
    writeFileSync(join(lock, "pid"), String(holder.pid) + "\n");
    const r = run(fx);
    assert.equal(r.status, 1);
    assert.match(r.out, /an update is already running/);
    assert.equal(existsSync(lock), true, "a lock it doesn't own stays");
    // A dead holder's lock is taken over.
    holder.kill();
    await new Promise((res) => holder.on("exit", res));
    const r2 = run(fx);
    assert.equal(r2.status, 0, r2.out + r2.err);
    assert.equal(existsSync(lock), false, "released on exit");
  } finally {
    holder.kill();
  }
});
