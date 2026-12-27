// ./install.sh --check's line on how many copies of the kit poll Herdr: one line, "ok ...", "warn ..." or
// "? can't tell ...". It reads the marks each polling copy leaves (herdr-signals/polling.js) and writes nothing.
//   node scripts/copies.mjs <kit home> <Herdr's home>
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { FRESH_MS, countCopies } from "../herdr/mods/herdr-signals/polling.js";

const [kit, herdr] = process.argv.slice(2);
const dir = join(kit, "polling");
const tryTo = (fn) => { try { return fn(); } catch { return null; } };
const real = (p) => tryTo(() => realpathSync(p)) ?? p;

const now = Date.now();
const marks = [];
let bad = 0;
for (const f of tryTo(() => readdirSync(dir)) ?? []) {
  if (!f.endsWith(".json")) continue;
  const m = tryTo(() => JSON.parse(readFileSync(join(dir, f), "utf8")));
  if (Number.isFinite(m?.from) && Number.isFinite(m?.at) && typeof m.app === "string") {
    // Another Herdr with a home of its own (a test window) has its own copy.
    if (real(m.app) === real(herdr)) marks.push(m);
  } else if (now - (tryTo(() => statSync(join(dir, f)).mtimeMs) ?? 0) <= FRESH_MS) bad++;
}
const secs = Number.parseInt(tryTo(() => readFileSync(join(dir, "since"), "utf8")) ?? "", 10);
const since = Number.isFinite(secs) ? secs * 1000 : null;
// Herdr makes its socket anew at each start (scripts/restart.sh).
const started = tryTo(() => statSync(join(herdr, "herdr-app.sock")).mtimeMs);

const { state, copies, ago } = countCopies({ marks, now, since, started, bad });
const cant = (why) => `? can't tell how many copies of the kit poll Herdr: ${why}`;
const lines = {
  counted: () => (copies === 1
    ? `ok 1 copy of the kit is polling Herdr (herdr-signals, last seen ${Math.round(ago / 1000)} s ago)`
    : `warn ${copies} copies of the kit are polling Herdr (herdr-signals), so names, Discord cards and the deck can be sent twice: quit and reopen Herdr`),
  none: () => cant("none has said so in the last minute. Open Herdr on the kit's layout, wait a minute, then check again"),
  unread: () => cant("a copy's mark couldn't be read. Check again in half a minute"),
  young: () => cant("1 says so, but it has not been polling for long. Check again in a minute"),
  older: () => (since === null
    ? cant("1 says so, but no install has noted when copies began to say it. Run ./install.sh, then quit and reopen Herdr once")
    : cant("1 says so, but a copy from before this version wouldn't. Quit and reopen Herdr once, then check again")),
};
console.log(lines[state]());
