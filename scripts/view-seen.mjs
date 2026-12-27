// Waits until herdr-signals has seen the layout install (or wallpaper.sh) has just rebuilt, a second at most.
//   node scripts/view-seen.mjs <Herdr's home> <layout>     prints "seen" or "late"
// The rebuild is the focus view. A window that was in the grid is asked for it again, and a request herdr-signals gets
// before it has seen the switch is lost. It has seen it once shared.json, which Herdr writes as the mods set their
// shared values, has the window on the layout and kit.view "focus". It only reads.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const LIMIT_MS = 1000;
const STEP_MS = 20;

/** Whether shared.json's `text` says so. No for a file that is missing or caught half-written. */
export function hasSeen(text, name) {
  try {
    const j = JSON.parse(text);
    return j?.layout === name && j["kit.view"] === "focus";
  } catch {
    return false;
  }
}

/** "seen" as soon as hasSeen, or "late" after LIMIT_MS. */
export async function waitSeen({ read, sleep, now, name }) {
  const end = now() + LIMIT_MS;
  for (;;) {
    if (hasSeen(read(), name)) return "seen";
    const left = end - now();
    if (left <= 0) return "late";
    await sleep(Math.min(STEP_MS, left));
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [home, name] = process.argv.slice(2);
  const read = () => { try { return readFileSync(join(home, "shared.json"), "utf8"); } catch { return null; } };
  console.log(await waitSeen({ read, name, now: () => performance.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }));
}
