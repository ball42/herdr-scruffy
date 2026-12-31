// Answering an agent on another machine ("<machine>/<terminal>"): what its card shows came over the link up to some
// seconds ago, so before a key goes the prompt is read again there (its names file and its screen) and must be the
// one shown. Every call has a limit, since a link can hang. Pure but for readNames, which takes exec.

/** The most a call to another machine may take, ms. */
export const FAR_LIMIT_MS = 10_000;
/** A reply's: hc holds it back while a person there has a draft (Herdr's own limit for any program). */
export const FAR_SEND_MS = 30_000;
/** How long an answer sent there has to show. The calls that look for it count too. */
export const FAR_CONFIRM_MS = 16_000;
/** Looks in a row with no answer before the link is taken for lost. */
export const FAR_MISSES = 2;

/** The machine of an address, or null for this one. */
export function machineOf(address) {
  const s = String(address ?? "");
  const i = s.lastIndexOf("/");
  return i < 0 ? null : s.slice(0, i);
}

/** The limit for hc with `args`, or null when they are for a terminal on this machine. */
export function farLimit(args) {
  const forced = args[0] === "send" && args[1] === "--force";
  if (machineOf(args[forced ? 2 : 1]) === null) return null;
  return args[0] === "send" && !forced ? FAR_SEND_MS : FAR_LIMIT_MS;
}

/** Prints a names file; 3 when there is none, which isn't the same as no answer. */
export const NAMES_SH = 'f="$HOME/.config/herdr-kit/names/$1.json"; [ -e "$f" ] || exit 3; cat "$f"';

/** The names file of `a` as its machine has it now: null when there is none to read, undefined when the machine didn't answer. */
export async function readNames(a, exec) {
  const address = String(a.address);
  const on = machineOf(address);
  const key = a.names_key ?? address.slice(address.lastIndexOf("/") + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(key)) return null;
  let r;
  try { r = await exec("sh", ["-c", NAMES_SH, "sh", key], { on, timeout: FAR_LIMIT_MS }); } catch { return undefined; }
  if (r.code !== 0) return r.code === 3 ? null : undefined;
  try {
    const f = JSON.parse(r.stdout);
    return f && typeof f === "object" && !Array.isArray(f) ? f : null;
  } catch { return null; } // cut short
}

/** Without spaces, frame lines and markdown's marks. */
const bare = (s) => String(s ?? "").replace(/[\s─-╿*`]+/g, "");

/** Whether `words` stand on `screen`, however they are wrapped, framed or marked up. */
export function onScreen(screen, words) {
  const want = bare(words);
  return want !== "" && bare(screen).includes(want);
}

/** A menu whose every question came with its choices. */
const wholeMenu = (m) => Array.isArray(m?.questions) && m.questions.length > 0 &&
  m.questions.every((q) => q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length > 0 && q.options.every((o) => typeof o?.label === "string"));
const menuKey = (m) => JSON.stringify(m.questions.map((q) => [q.question, q.multi === true, q.options.map((o) => o.label)]));

const cut = (s, n) => Array.from(String(s ?? "")).slice(0, n).join("");
// The model keeps 300 characters of a command and 600 of a reply (herdr-signals/names.js).
const permKey = (p) => JSON.stringify([p?.tool, cut(p?.detail, 300)]);
export const samePerm = (a, b) => permKey(a) === permKey(b);
/** The permission prompts a names file lists; one from an older kit has a single one. */
export const permsUp = (f) => (Array.isArray(f?.perms) ? f.perms.map((p) => p?.perm) : [f?.perm]).filter(Boolean);
const saidKey = (s) => (typeof s === "string" && s.trim() ? cut(s, 600) : null);

/**
 * Why `a`'s prompt can't be answered from here, by what was just read on its machine: null when it can; "nodata"
 * when that machine's kit has no whole prompt to go by (an older one, no hooks, a file cut short); "other" when
 * it has another prompt than the card. `kind` is blockKind's, `status` Herdr's, `got` {names, screen}.
 */
export function farPrompt(kind, a, status, { names, screen }) {
  if (kind === "menu") {
    if (!names || !("menu" in names) || (names.menu !== null && !wholeMenu(names.menu))) return "nodata";
    if (names.menu === null) return a.menu ? "other" : "nodata";
    if (!a.menu || menuKey(names.menu) !== menuKey(a.menu) || status?.kind === "permission") return "other";
    // The keys start at the first question, so that is the one that has to be up.
    return onScreen(screen, a.menu.questions[0].question) ? null : "other";
  }
  if (kind === "permission") {
    if (!names || !("perms" in names || "perm" in names)) return "nodata";
    const up = permsUp(names);
    if (!a.perm) return up.length ? "other" : "nodata";
    return up.some((p) => samePerm(p, a.perm)) ? null : "other";
  }
  if (!names) return a.ask_text || a.said ? "nodata" : null; // an agent without the hook has no words on its card either
  return (names.ask_text ?? null) === (a.ask_text ?? null) && saidKey(names.said) === saidKey(a.said) ? null : "other";
}

/** The line on a card of `machine`'s that takes no answer. `why`: "wait" (not read yet), farPrompt's, or "ok" for a prompt the rail can't answer anywhere. */
export function farWords(why, machine) {
  if (why === "wait") return `… reading ${machine}`;
  if (why === "nodata") return `⊘ ${machine}'s kit didn't send the whole prompt, so it can't be answered from here. Update the kit there, or ↗ open to answer`;
  if (why === "other") return `↻ ${machine} may be showing another prompt than this card. It keeps looking, or ↗ open to answer`;
  return `↗ open to answer in the terminal on ${machine}`;
}
