// Which names files to (re)read. A hook write used to reread the whole folder
// (101 files on 2026-11-10); now a watch event reads only the paths it names,
// and the 30 s safety net reads only files whose mtime or size moved.
// Pure: no herdr globals, no I/O.

const NAME_FILE = /^([A-Za-z0-9_-]+)\.json$/;

/** "<terminal>.json" -> "<terminal>", else null. */
export function nameKey(file) {
  return String(file).match(NAME_FILE)?.[1] ?? null;
}

const base = (p) => String(p).replace(/\/+$/, "").split("/").pop();

/**
 * The names files a watchFolder batch touched, as base names. null means
 * reread everything: the batch held the folder itself (Herdr's "pending paths
 * overflowed" signal) or was empty.
 */
export function changedFiles(paths, dir) {
  const root = String(dir).replace(/\/+$/, "");
  if (!Array.isArray(paths) || paths.length === 0) return null;
  const out = new Set();
  for (const p of paths) {
    const clean = String(p).replace(/\/+$/, "");
    if (clean === root) return null;
    if (!clean.startsWith(`${root}/`)) continue;
    const f = base(clean);
    if (nameKey(f)) out.add(f);
  }
  return [...out];
}

/** `stat -f '%Fm %z %N'` lines -> {file: "mtime size"} for names files only. */
export function parseStamps(stdout) {
  const out = {};
  for (const line of String(stdout ?? "").split("\n")) {
    const m = line.match(/^(\S+) (\d+) (.+)$/);
    if (!m) continue;
    const f = base(m[3]);
    if (nameKey(f)) out[f] = `${m[1]} ${m[2]}`;
  }
  return out;
}

/** `fn(item)` for each item, at most `n` at a time, the results in the items' order. */
export async function inTurns(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const lane = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, lane));
  return out;
}

/** Files whose stamp is new or changed (to read), and files that went away (to drop). */
export function stampDiff(prev, next) {
  const read = Object.keys(next).filter((f) => prev[f] !== next[f]).sort();
  const gone = Object.keys(prev).filter((f) => !(f in next)).sort();
  return { read, gone };
}

/**
 * `files` ({terminal: parsed}) with `results` applied: [file, parsed|undefined|null].
 * A parsed object replaces the entry; null (the file is gone) removes it;
 * undefined (half-written or junk) keeps what was there until the next write.
 */
export function applyReads(files, results) {
  const out = { ...files };
  for (const [f, d] of results) {
    const k = nameKey(f);
    if (!k) continue;
    if (d === null) delete out[k];
    else if (d && typeof d === "object") out[k] = d;
  }
  return out;
}

// ctx/<terminal> files (written by claude/ctx-tap.mjs) untouched for a week.
export const CTX_KEEP_MIN = 7 * 24 * 60;

/** `find` args that delete stale ctx files, never anything below the folder. */
export function pruneCtxArgs(dir) {
  return [dir, "-maxdepth", "1", "-type", "f", "-mmin", `+${CTX_KEEP_MIN}`, "-delete"];
}

// names/bg-<session>.json: a Claude Code background session's file. Its daemon
// worker kept the HC_TERMINAL_ID of the terminal it was started from, so the
// hook keys it by session instead (claude/name-hook.mjs fileKey).
// A remote one is "<machine>/bg-<session>" and homes only to that machine's terminals.
const BG_KEY = /^(?:[^/]+\/)?bg-/;
const machineOf = (k) => { const s = String(k); const i = s.lastIndexOf("/"); return i < 0 ? "" : s.slice(0, i); };

/** A title as a terminal shows it, compared loosely: Claude's spinner glyph and spaces off, case folded. */
export function titleKey(s) {
  return String(s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s+/g, " ").trim().toLowerCase();
}

// How much later than its state change a session's first hook can write its file on a busy machine.
const HOOK_LAG_MS = 30_000;

const num = (v) => (Number.isFinite(v) ? v : 0);

/** The latest time a names file says its session did something (epoch ms). */
const lastSign = (f) => Math.max(...[f.at, f.prompt_at, f.stop_at, f.card_at, f.tool?.at, f.ask?.at].map(num));

/**
 * True when background session `bg` took terminal `a` over from the session of its
 * own file, both of one title: a session can go on as a background job where it
 * was, under a new id, which leaves the old id's file behind. A title alone never
 * says so. The ids must differ, `bg` must have begun after the own file did, and
 * the own session must be over: the user left it, or it did nothing since `bg`
 * began while the terminal's state did change (`since`, when Herdr has it).
 */
function tookOver(a, own, bg) {
  if (!own.session_id || !bg.session_id || own.session_id === bg.session_id) return false;
  if (!(bg.at > own.at)) return false;
  if (Number.isFinite(own.ended)) return true;
  if (lastSign(own) > bg.at) return false;
  return !(Number.isFinite(a.since) && a.since < bg.at - HOOK_LAG_MS);
}

/**
 * {address: names key}: the background session each terminal shows, the one whose
 * /rename name or title is the terminal's title. Only a one-to-one match counts:
 * a file two terminals' titles match, or an agent two files match, stays put. An
 * agent whose own file matches its title keeps its own, unless the background
 * session took its terminal over (tookOver) and no other terminal matches it.
 */
export function backgroundHomes(agents, files) {
  const bg = Object.keys(files ?? {}).filter((k) => BG_KEY.test(k));
  if (!bg.length) return {};
  const titles = (f) => [f?.name, f?.hint].map(titleKey).filter(Boolean);
  const want = {};
  const over = {};
  for (const a of agents ?? []) {
    const t = titleKey(a.title);
    if (!t || BG_KEY.test(a.address)) continue;
    const own = files[a.address];
    const m = bg.filter((k) => machineOf(k) === machineOf(a.address) && titles(files[k]).includes(t));
    if (m.length !== 1) continue;
    if (!own || !titles(own).includes(t)) want[a.address] = m[0];
    else if (tookOver(a, own, files[m[0]])) over[a.address] = m[0];
  }
  const taken = new Set(Object.values(want));
  for (const [addr, k] of Object.entries(over)) if (!taken.has(k)) want[addr] = k;
  const claims = {};
  for (const k of Object.values(want)) claims[k] = (claims[k] ?? 0) + 1;
  return Object.fromEntries(Object.entries(want).filter(([, k]) => claims[k] === 1));
}

/** `files` ({key: parsed}) with each background session's file also under the terminal showing it (`homes`: backgroundHomes). */
export function homeBackground(agents, files, homes = backgroundHomes(agents, files)) {
  const moved = Object.entries(homes);
  if (!moved.length) return files;
  return { ...files, ...Object.fromEntries(moved.map(([addr, k]) => [addr, files[k]])) };
}

/**
 * kit.runsDismissed (`<address>:<id>` keys) as the card hook looks cards up. A
 * background session's hook knows its names key and not the terminal showing it,
 * so a card hidden on that terminal (`homes`: backgroundHomes) is there under
 * `<names key>:<id>` too.
 */
export function dismissedForHooks(dismissed, homes) {
  const d = dismissed && typeof dismissed === "object" ? dismissed : {};
  const out = { ...d };
  for (const k of Object.keys(d)) {
    const at = k.lastIndexOf(":");
    const home = at > 0 && Object.hasOwn(homes ?? {}, k.slice(0, at)) ? homes[k.slice(0, at)] : null;
    if (home && d[k] === true) out[`${home}${k.slice(at)}`] = true;
  }
  return out;
}
