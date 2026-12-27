// Runs a script whose stdin is a non-blocking pipe that fills late. Loaded before the script (node --import), it says on
// stderr when a read of stdin finds nothing yet, so the test sends the next piece only then and needs no clock.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const EMPTY = "<stdin is empty>";
const ME = fileURLToPath(import.meta.url);

if (process.env.LATE_PIPE) {
  delete process.env.LATE_PIPE;
  let said = false;
  for (const name of ["readSync", "readFileSync"]) {
    const real = fs[name];
    fs[name] = (from, ...rest) => {
      try {
        const got = real(from, ...rest);
        if (from === 0) said = false;
        return got;
      } catch (e) {
        if (from === 0 && e?.code === "EAGAIN" && !said) { said = true; fs.writeSync(2, EMPTY); }
        throw e;
      }
    };
  }
  syncBuiltinESMExports();
}

/** Node has no way to make a child's stdin non-blocking, so perl does it and becomes the script. */
const NON_BLOCKING = "use Fcntl; fcntl(STDIN, F_SETFL, fcntl(STDIN, F_GETFL, 0) | O_NONBLOCK) or die; exec @ARGV or die";
export const HAS_PERL = spawnSync("perl", ["-MFcntl", "-e", "1"]).status === 0;

/**
 * Runs `node <script> <args>` and sends each of `pieces` once the script has found its stdin empty. The pipe closes after the
 * last piece; with no pieces it stays open and empty until the script ends. Resolves {code, out, err, waits}.
 */
export function runLate(script, { args = [], env, pieces = [] }) {
  return new Promise((done, fail) => {
    const p = spawn("perl", ["-e", NON_BLOCKING, "--", process.execPath, "--import", ME, script, ...args], { env: { ...env, LATE_PIPE: "1" }, stdio: ["pipe", "pipe", "pipe"] });
    const left = [...pieces];
    let out = "", err = "", sent = 0;
    p.stdout.on("data", (d) => { out += d; });
    p.stdin.on("error", () => {}); // it ended without reading
    p.stderr.on("data", (d) => {
      err += d;
      for (const waits = err.split(EMPTY).length - 1; sent < waits && left.length; sent++) {
        const piece = left.shift();
        if (left.length) p.stdin.write(piece); else p.stdin.end(piece);
      }
    });
    p.on("error", fail);
    p.on("close", (code) => { p.stdin.destroy(); done({ code, out, err: err.replaceAll(EMPTY, ""), waits: err.split(EMPTY).length - 1 }); });
  });
}
