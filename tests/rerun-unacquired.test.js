import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_ATTEMPTS, verdict } from "../scripts/rerun-unacquired.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const NOT_ACQUIRED = "The job was not acquired by Runner of type hosted even after multiple attempts";
const run = (o = {}) => ({ id: 7, status: "completed", conclusion: "cancelled", run_attempt: 1, ...o });
const job = (o = {}) => ({ id: 70, conclusion: "cancelled", steps: [], notes: [NOT_ACQUIRED], ...o });

test("a run whose job no runner picked up is rerun", () => {
  assert.equal(verdict(run(), [job()]).rerun, true);
  assert.equal(verdict(run(), [job(), job({ conclusion: "success", steps: [{}], notes: [] })]).rerun, true);
});

test("GitHub can call the run itself a failure when no runner came: its jobs decide", () => {
  assert.equal(verdict(run({ conclusion: "failure" }), [job()]).rerun, true);
  assert.equal(verdict(run({ conclusion: "failure" }), [job({ conclusion: "failure", steps: [{}], notes: [] })]).rerun, false);
  assert.equal(verdict(run({ conclusion: "failure" }), [job(), job({ conclusion: "failure", steps: [{}], notes: [] })]).rerun, false);
});

test("a run someone cancelled is left alone, queued or under way", () => {
  assert.equal(verdict(run(), [job({ notes: ["The run was canceled by @someone."] })]).rerun, false);
  assert.equal(verdict(run(), [job({ notes: [] })]).rerun, false);
  assert.equal(verdict(run(), [job({ steps: [{}] })]).rerun, false);
  assert.equal(verdict(run(), [job(), job({ steps: [{}], notes: [] })]).rerun, false);
});

test("a run that ended any other way, or is already running again, is left alone", () => {
  assert.equal(verdict(run({ conclusion: "success" }), [job({ conclusion: "success" })]).rerun, false);
  assert.equal(verdict(run({ status: "queued", conclusion: null }), [job()]).rerun, false);
  assert.equal(verdict(run(), []).rerun, false);
});

test("it stops at the last attempt", () => {
  assert.equal(verdict(run({ run_attempt: MAX_ATTEMPTS - 1 }), [job()]).rerun, true);
  const v = verdict(run({ run_attempt: MAX_ATTEMPTS }), [job()]);
  assert.equal(v.rerun, false);
  assert.match(v.why, /attempt 4 of 4/);
});

// A gh that answers from files and logs a POST.
function script(id, { theRun = run(), note = NOT_ACQUIRED, postExit = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "rerun-"));
  try {
    const gh = join(dir, "gh");
    writeFileSync(gh, `#!/bin/sh
case "$*" in
  "api -X POST repos/o/r/actions/runs/7/rerun") echo posted > "${dir}/posted"; exit ${postExit} ;;
  "api repos/o/r/actions/runs/7") echo '${JSON.stringify(theRun)}' ;;
  "api repos/o/r/actions/runs/7/attempts/${theRun.run_attempt}/jobs") echo '{"jobs":[{"id":70,"conclusion":"cancelled","steps":[]}]}' ;;
  "api repos/o/r/check-runs/70/annotations") echo '[{"message":"${note}"}]' ;;
  *) echo "unexpected: $*" >&2; exit 9 ;;
esac
`);
    chmodSync(gh, 0o755);
    const r = spawnSync(process.execPath, [join(ROOT, "scripts/rerun-unacquired.mjs")], {
      encoding: "utf8", env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: "o/r", RUN_ID: id },
    });
    return { code: r.status, out: r.stdout + r.stderr, posted: existsSync(join(dir, "posted")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the script reads the run through gh and asks for the rerun once it qualifies", () => {
  const r = script("7");
  assert.deepEqual([r.code, r.posted], [0, true], r.out);
  assert.match(r.out, /rerunning 7: .*attempt 2 of 4/);
});

test("the script leaves any other run alone and exits 0", () => {
  const r = script("7", { note: "The run was canceled by someone." });
  assert.deepEqual([r.code, r.posted], [0, false], r.out);
  assert.match(r.out, /leaving 7/);
});

test("a refused rerun or a bad run id fails the job", () => {
  assert.notEqual(script("7", { postExit: 1 }).code, 0);
  const bad = script("7/../8");
  assert.notEqual(bad.code, 0);
  assert.equal(bad.posted, false);
});

test("the workflow watches the test workflow by its name, and passes ids only through env", () => {
  const flow = (f) => readFileSync(join(ROOT, ".github/workflows", f), "utf8");
  const rerun = flow("rerun.yml");
  const name = flow("test.yml").match(/^name: (.+)$/m)[1];
  assert.ok(rerun.includes(`workflows: [${name}]`));
  for (const end of ["cancelled", "failure"]) assert.ok(rerun.includes(`"${end}"`), end);
  assert.ok(!/run:.*\$\{\{/.test(rerun));
  assert.ok(!/\bref:/.test(rerun), "it runs main's script, never a pull request's");
});
