// Reads all of stdin, for every script and hook that is sent its input there. A plain readFileSync of it throws EAGAIN
// when it is a non-blocking pipe with nothing in it yet, whoever made it so, and loses what it had read.
import { readSync } from "node:fs";

/** How long a hook waits, in ms, for a pipe with nothing in it: what starts a hook writes at once, and one never sent anything should end soon. */
export const HOOK_WAIT = 2_000;
const PAUSE_MS = 10;
const nap = new Int32Array(new SharedArrayBuffer(4));

/**
 * Everything on stdin, as a Buffer: up to its end, or up to where nothing more has come for `wait` ms (for good, by default).
 * Only a non-blocking pipe is waited for here; any other stdin blocks in the read itself, or is at its end.
 */
export function readStdin({ wait = Infinity } = {}) {
  const parts = [];
  const buf = Buffer.alloc(64 * 1024);
  for (let quiet = 0; ;) {
    let n;
    try {
      n = readSync(0, buf, 0, buf.length, null);
    } catch (e) {
      if (e?.code !== "EAGAIN") throw e;
      if (quiet >= wait) break;
      Atomics.wait(nap, 0, 0, PAUSE_MS);
      quiet += PAUSE_MS;
      continue;
    }
    if (n === 0) break;
    parts.push(Buffer.from(buf.subarray(0, n)));
    quiet = 0;
  }
  return Buffer.concat(parts);
}
