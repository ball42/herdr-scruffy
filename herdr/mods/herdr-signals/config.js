// What herdr-signals runs on: config.json over DEFAULTS. A missing file is the
// defaults (a gallery copy has no ~/.config/herdr-kit/); a malformed one is the
// defaults too, or on a reread the last good settings, and the strip says which.
// A problem is {short, text}: a few words for the strip, and the whole message for
// its tooltip (configNote). Pure: no herdr globals, no I/O.

/** The config file as its owner knows it. */
export const CONFIG_PLACE = "~/.config/herdr-kit/config.json";

/** The core's keys with no entry in main.js's DEFAULTS: `look` (dress.js). A mod's own are in its config-keys.json. */
export const OTHER_KEYS = ["look"];

function broken(why, kept) {
  return kept
    ? { short: "config.json broken, last settings kept", text: `config.json ${why}, so your last settings are kept until it is fixed.` }
    : { short: "config.json broken, defaults used", text: `config.json ${why}, so the defaults are used until it is fixed.` };
}

/** {cfg, problem} from config.json's text (null when the file is missing). `kept`: the caller keeps its last settings. */
export function readConfig(text, defaults, kept = false) {
  const bad = (why) => ({ cfg: { ...defaults }, problem: broken(why, kept) });
  if (text === null || text === undefined) return { cfg: { ...defaults }, problem: null };
  let v;
  try { v = JSON.parse(text); } catch { return bad("isn't valid JSON"); }
  if (!v || typeof v !== "object" || Array.isArray(v)) return bad("isn't a JSON object ({ … })");
  return { cfg: { ...defaults, ...v }, problem: null };
}

/** Whether config.json's text differs from what was last applied (undefined: never read). */
export function configChanged(prev, text) {
  return prev === undefined || prev !== text;
}

/**
 * A config read on the 10 s reread. The first read (no `prevCfg`) is readConfig's.
 * After that, a file that's gone (mid-save) or doesn't parse keeps `prevCfg`, so
 * a half-typed save never drops the add-ons or the look; only the parse failure
 * is named, and a later good read clears it. The START_KEYS keep their first
 * values: herdr-signals sets up their timers and folders once. `everGood`: whether
 * `prevCfg` came from a file that was read, and not from the defaults of a broken one.
 */
export function reloadConfig(prevCfg, text, defaults, everGood = true) {
  if (!prevCfg) return readConfig(text, defaults);
  if (text === null || text === undefined) return { cfg: prevCfg, problem: null };
  const r = readConfig(text, defaults, everGood);
  if (r.problem) return { cfg: prevCfg, problem: r.problem };
  for (const k of START_KEYS) r.cfg[k] = prevCfg[k];
  return r;
}

/** Keys read once, when Herdr starts (README, Config). */
export const START_KEYS = ["poll_ms", "run_cards"];

/** What clicking the rail's alert arrow does; kit-rail/arrow.js keeps the same list (a test checks). */
export const ARROW_MODES = ["scroll-switch", "scroll", "switch"];

/** Config `alert_arrow`: a known mode, else the default and a problem for the strip. */
export function validArrowMode(v) {
  if (v === undefined || v === null) return { mode: ARROW_MODES[0], problem: null };
  if (ARROW_MODES.includes(v)) return { mode: v, problem: null };
  const shown = Array.isArray(v) ? "a list" : typeof v === "object" ? "an object" : `"${String(v)}"`;
  return { mode: ARROW_MODES[0], problem: `alert_arrow: ${shown} isn't scroll-switch, scroll or switch` };
}

/** Edits between two words: a letter added, dropped or changed, or two neighbours swapped, is one. */
function edits(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const plain = (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The key of `known` that `key` was most likely meant to be, or null when none is close. Case, "-" and "_" don't count. */
export function nearestKey(key, known) {
  const want = plain(key);
  let best = null;
  for (const k of known) {
    const n = edits(want, plain(k));
    if (n <= Math.min(3, Math.floor(want.length / 3)) && (!best || n < best.n)) best = { k, n };
  }
  return best?.k ?? null;
}

/** The keys that aren't in `known`, as [{key, near}]. One that starts with a sign ("//", "_note", "$schema") is a note to oneself. */
export function unknownKeys(keys, known) {
  const has = new Set(known);
  return keys.filter((k) => !has.has(k) && /^[a-z0-9]/i.test(k)).map((key) => ({ key, near: nearestKey(key, known) }));
}

/** An add-on's config-keys.json: the config.json keys it reads, a JSON list of names. Null when it can't be read as one. */
export function readKeyList(text) {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) && v.every((k) => typeof k === "string") ? v : null;
  } catch {
    return null;
  }
}

const SHORT_MAX = 40; // letters the strip gives a problem before the suggestion goes to the tooltip alone
const TIP_MAX = 8; // problems a tooltip lists
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The problem of a key nothing reads. */
export function unknownProblem({ key, near }) {
  const name = cut(key, 24);
  const both = `config: ${name}? Try ${near}`;
  return {
    short: near && both.length <= SHORT_MAX ? both : `config: no setting ${name}`,
    text: `${cut(key, 60)} isn't a setting, so it does nothing.${near ? ` Did you mean ${near}?` : ""}`,
  };
}

/** The problem of a known key with a value it can't take; `text` names both. Null for no text. */
export const valueProblem = (key, text) => (text ? { short: `config: check ${key}`, text } : null);

/**
 * What the strip draws for config.json's problems: {text, icons, tip}, or null for none. `text` is the first and how
 * many more, `icons` the same on the narrowest strip, and `tip` every message with the file's path.
 */
export function configNote(problems) {
  const list = problems.filter(Boolean);
  if (!list.length) return null;
  const more = list.length > 1 ? ` (+${list.length - 1} more)` : "";
  const rest = list.length > TIP_MAX ? [`and ${list.length - TIP_MAX} more`] : [];
  return { text: `⚠ ${list[0].short}${more}`, icons: "⚠ config", tip: [...list.slice(0, TIP_MAX).map((p) => p.text), ...rest, CONFIG_PLACE].join("\n") };
}
