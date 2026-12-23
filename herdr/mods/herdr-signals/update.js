// The strip's update button. Pure: no herdr globals, no I/O. main.js reads the install
// record (~/.config/herdr-kit/update-source), runs `scripts/update.sh check` and draws the button.

import { contrast } from "./colour.js";

export const UPDATE_EVERY_MS = 10_800_000; // 3 hours between checks

/** The value of the first `key=` line in `text`, or null. */
function lineValue(text, key) {
  const line = String(text ?? "").split("\n").find((l) => l.startsWith(`${key}=`));
  return line === undefined ? null : line.slice(key.length + 1);
}

/** The install record as `{root, script}` (the checkout and its update.sh), or null unless both are absolute paths. */
export function parseSource(text) {
  const root = lineValue(text, "root");
  const script = lineValue(text, "script");
  return root?.startsWith("/") && script?.startsWith("/") ? { root, script } : null;
}

/**
 * What `update.sh check` printed as `{version, count}`, or null when it names no update. `own` is true when only
 * an overlay's own parts change (`pin=same`): the version is then the one already installed.
 */
export function parseCheck(stdout) {
  const v = lineValue(stdout, "version");
  const n = lineValue(stdout, "count");
  const version = v !== null && /^v\d+(\.\d+)*$/.test(v) ? v : null;
  const count = n !== null && /^\d+$/.test(n) ? Number(n) : 0;
  if (!version && count === 0) return null;
  return version && lineValue(stdout, "pin") === "same" ? { version, count, own: true } : { version, count };
}

/**
 * What else `update.sh check` said, for the check key's dialog: `offline` when a fetch failed (the
 * answer is the last fetch's), and `problem`, the reason there is no telling, or null.
 */
export function checkNotes(stdout) {
  const problem = lineValue(stdout, "problem");
  return { offline: lineValue(stdout, "fetch") === "failed", problem: problem ? problem : null };
}

/**
 * Whether to check now: `last` is when the latest check began (ms, null for none), `on` is config update_check.
 * A `last` still to come means the clock was set back, and counts as due.
 */
export function updateDue(now, last, on) {
  return on && (last === null || now < last || now - last >= UPDATE_EVERY_MS);
}

/** The strip button for parseCheck's answer, in the add-on buttons' shape (addons.js), or null for no update. */
export function updateButton(found) {
  if (!found) return null;
  return {
    id: "update",
    glyph: "↑",
    label: found.own ? "update your kit" : found.version ? `update ${found.version}` : `update (${found.count})`,
    short: "↑ update", // on a narrow strip: a bare ↑ is too easy to miss
    tip: "A newer version is ready. Click to see what changed.",
  };
}

const isHex = (h) => typeof h === "string" && /^#[0-9a-fA-F]{6}$/.test(h);

/** The button's look, {fill, ink}: a chip filled with the theme's accent, its words in the first of the theme's background, its text colour, black and white that reads 4.5:1 on it. */
export function updateChip(t) {
  const fill = [t?.accent, t?.foreground].find(isHex) ?? "#ffffff";
  const ink = [t?.background, t?.foreground, "#000000", "#ffffff"].find((c) => isHex(c) && contrast(c, fill) >= 4.5);
  return { fill, ink };
}
