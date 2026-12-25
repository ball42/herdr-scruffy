// Whether the agent a hook ran for is still open. A session can sit for weeks with no prompt, so the age of the
// file a hook left for it doesn't say that it closed: the file also names the agent's process, and that is asked.
import { execFileSync } from "node:child_process";
import { basename } from "node:path";

const SHELL = /^-?(?:ba|z|da|k|fi|c|tc)?sh$/;
const LSTART = /^\s*(\d+)\s+(\w{3} \w{3} +\d+ [\d:]+ \d{4})\s+(.+)$/;

/** A process: {parent, started (epoch ms), name}, or null when there is none, or ps can't say. */
function look(pid) {
  try {
    // UTC, so a change of clocks between two looks doesn't move the start.
    const out = execFileSync("/bin/ps", ["-o", "ppid=,lstart=,comm=", "-p", String(pid)], { env: { LC_ALL: "C", TZ: "UTC" }, encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] });
    const [, parent, at, name] = LSTART.exec(out.trimEnd());
    return { parent: Number(parent), started: Date.parse(`${at} UTC`), name: basename(name) };
  } catch {
    return null;
  }
}

/** The agent this hook runs for, {pid, started}: the nearest process above it that isn't a shell. Null when it can't be told. */
export function agentProcess() {
  let pid = process.ppid;
  for (let i = 0; i < 6 && pid > 1; i++) {
    const p = look(pid);
    if (!p || !Number.isFinite(p.started)) return null;
    if (!SHELL.test(p.name)) return { pid, started: p.started };
    pid = p.parent;
  }
  return null;
}

/** Whether that agent still runs. Its start is compared too, since a number is given again to a later process. */
export function agentRuns(agent) {
  if (!Number.isInteger(agent?.pid) || agent.pid <= 1 || !Number.isFinite(agent.started)) return false;
  const p = look(agent.pid);
  return p !== null && Math.abs(p.started - agent.started) <= 2000;
}
