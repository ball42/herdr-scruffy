#!/usr/bin/env node
// Reruns a CI run that GitHub cancelled because no hosted runner picked up its
// job. macOS runners run short on working days: GitHub tries for 15 minutes,
// then cancels the job with no steps run. .github/workflows/rerun.yml calls this
// when the test workflow ends cancelled or failed: GitHub has called such a run
// either one, so the jobs decide. A run whose job really failed, or that
// somebody cancelled, is left alone.
//
// Env: RUN_ID, GITHUB_REPOSITORY, and a GH_TOKEN with actions: write and
// checks: read.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** The first attempt and up to three reruns: about an hour of asking. */
export const MAX_ATTEMPTS = 4;

const NOT_ACQUIRED = /not acquired by Runner/i;

const unacquired = (j) => j.conclusion === "cancelled" && j.steps.length === 0 && j.notes.some((n) => NOT_ACQUIRED.test(n));

/** Whether to rerun `run`, given its latest attempt's jobs, each with its annotations' text as `notes`. */
export function verdict(run, jobs) {
  const no = (why) => ({ rerun: false, why });
  if (run.status !== "completed") return no(`it is ${run.status}`);
  if (run.conclusion === "success") return no("it passed");
  const stopped = jobs.filter((j) => j.conclusion !== "success");
  if (!stopped.length || !stopped.every(unacquired)) return no("a job failed, or was cancelled for another reason than no runner");
  if (run.run_attempt >= MAX_ATTEMPTS) return no(`no runner on attempt ${run.run_attempt} of ${MAX_ATTEMPTS}; rerun it by hand later`);
  return { rerun: true, why: `no runner picked it up; starting attempt ${run.run_attempt + 1} of ${MAX_ATTEMPTS}` };
}

function main() {
  const { RUN_ID: id = "", GITHUB_REPOSITORY: repo } = process.env;
  if (!/^\d+$/.test(id)) throw new Error(`RUN_ID must be a run's number, not "${id}"`);
  const gh = (...args) => execFileSync("gh", ["api", ...args], { encoding: "utf8" });
  const get = (path) => JSON.parse(gh(`repos/${repo}/${path}`));

  const run = get(`actions/runs/${id}`);
  const jobs = get(`actions/runs/${id}/attempts/${run.run_attempt}/jobs`).jobs.map((j) => ({
    ...j,
    notes: j.conclusion === "cancelled" ? get(`check-runs/${j.id}/annotations`).map((a) => a.message) : [],
  }));
  const { rerun, why } = verdict(run, jobs);
  if (rerun) gh("-X", "POST", `repos/${repo}/actions/runs/${id}/rerun`);
  console.log(`${rerun ? "rerunning" : "leaving"} ${id}: ${why}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
