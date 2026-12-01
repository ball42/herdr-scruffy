// A directory lock for the name hook's read-modify-write of one names file.
// mkdir is atomic, so the one hook that creates `<file>.lock` holds it. Hooks
// overlap when sub-agents start within milliseconds, and without this they
// lose each other's updates. Never throws and never hangs: past the wait, or
// on any error, the caller proceeds unlocked, as before the lock existed.
import { mkdirSync, rmSync, statSync } from "node:fs";

const RETRY_MS = 15;
const WAIT_MS = 1500;
const STALE_MS = 5000;

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Returns a release function (a no-op when the lock wasn't taken).
export function acquireLock(path, { waitMs = WAIT_MS, staleMs = STALE_MS, retryMs = RETRY_MS } = {}) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      mkdirSync(path);
      return () => {
        try {
          rmSync(path, { recursive: true, force: true });
        } catch {
          // already gone
        }
      };
    } catch (e) {
      if (e?.code !== "EEXIST") return () => {};
      try {
        if (Date.now() - statSync(path).mtimeMs > staleMs) {
          rmSync(path, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue; // vanished between the two calls: retry at once
      }
      if (Date.now() >= deadline) return () => {};
      sleep(retryMs);
    }
  }
}
