// Counts the CPU time a script spends on its own work, for a test that bounds it.
// Loaded before the script (node --import), so Node's start-up isn't counted. Wall
// time grows with whatever else the machine is running; CPU time hardly does.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = process.env.CPU_CLOCK_OUT;
if (OUT) {
  const start = process.cpuUsage();
  process.on("exit", () => {
    const { user, system } = process.cpuUsage(start);
    writeFileSync(OUT, String((user + system) / 1000));
  });
}

/** Runs `node <script>` like spawnSync; the result also has cpuMs, the script's own CPU time. */
export function spawnTimed(script, { env, ...opts }) {
  const dir = mkdtempSync(join(tmpdir(), "cpu-"));
  const out = join(dir, "ms");
  try {
    const r = spawnSync(process.execPath, ["--import", fileURLToPath(import.meta.url), script], { ...opts, env: { ...env, CPU_CLOCK_OUT: out } });
    return { ...r, cpuMs: Number(readFileSync(out, "utf8")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
