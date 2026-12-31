// kit-update's pure logic: what scripts/update.sh prints, and what the dialog
// shows for it. No herdr globals here; main.js runs the script and draws.

/** The dialog's exact size in px. Keep equal to strip-fit.js UPDATE_DIALOG (a test checks it). */
export function dialogSize() {
  return { width: 513, height: 500 };
}

/** `key=value` lines as [key, value] pairs; a value is the rest of its line. */
function pairs(text) {
  return String(text ?? "").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]);
}

/** Release notes are Markdown; the dialog draws plain text: no backticks, no bold marks, a link as its words. */
function plain(text) {
  return text.replace(/`([^`]*)`/g, "$1").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");
}

/**
 * The `group=` and `change=` lines as `[{name, changes: [{text, pr}]}]`, in their order: a version (or an
 * overlay's own changes) and what it brought. A subject's trailing " (#80)" becomes `pr: "#80"`. Changes before
 * any group have `name: null`.
 */
function groupsOf(lines) {
  const groups = [];
  for (const [key, value] of lines) {
    if (key === "group") groups.push({ name: value, changes: [] });
    if (key !== "change") continue;
    if (!groups.length) groups.push({ name: null, changes: [] });
    const m = /^(.*\S)\s+\((#\d+)\)$/.exec(value);
    groups.at(-1).changes.push(m ? { text: plain(m[1]), pr: m[2] } : { text: plain(value), pr: null });
  }
  return groups.filter((g) => g.changes.length);
}

const count = (v) => (/^\d+$/.test(v ?? "") ? Number(v) : null);

/**
 * What `update.sh show` printed: `{root, refuse}`, `{root, none: true}` or
 * `{root, from, to, target, total, groups}` (groupsOf); `none` carries `current`, the version installed, and
 * `commit`, its commit (null when show didn't name them). Null when it is none of them.
 */
export function parseShow(text) {
  const lines = pairs(text);
  const v = Object.fromEntries(lines);
  const root = v.root ?? "";
  if (v.refuse) return { root, refuse: v.refuse };
  if (v.none === "1") return { root, none: true, current: v.current || null, commit: v.commit || null };
  if (!/^[0-9a-f]{40}$/.test(v.target ?? "")) return null;
  return { root, from: v.from || null, to: v.to || null, target: v.target, total: count(v.total), groups: groupsOf(lines) };
}

/** The state file (or `update.sh state`) as `{step, target, from, to, total, log, restart, reason, groups}`, an empty value as null; null without a known step. */
export function parseState(text) {
  const lines = pairs(text);
  const v = Object.fromEntries(lines);
  if (!["download", "install", "done", "failed"].includes(v.step)) return null;
  const get = (k) => v[k] || null;
  return { step: v.step, target: get("target"), from: get("from"), to: get("to"), total: count(v.total), log: get("log"), restart: get("restart"), reason: get("reason"), groups: groupsOf(lines) };
}

/** Whether a state is an update still going. */
export function isRunning(state) {
  return state?.step === "download" || state?.step === "install";
}

const CLOSE = { id: "close", label: "Close" };

/** The three steps of a running update. `mark` is drawn as a glyph: done ✓, now a turning ring, todo an empty one. */
function stepList(step, total) {
  const changes = total ? `${total} ${total === 1 ? "change" : "changes"}` : null;
  return [
    step === "download" ? { mark: "now", label: "Downloading", note: changes } : { mark: "done", label: "Downloaded", note: changes },
    step === "install" ? { mark: "now", label: "Installing", note: "Your agents keep running" } : { mark: "todo", label: "Installing", note: null },
    { mark: "todo", label: "Ready", note: null },
  ];
}

const RESTART_STEP = { mark: "restart", label: "Restart Herdr when you like", note: "The new parts load then. Your agents keep running." };

/** What a notice that wants a restart opens: the same words as an ended update's, and nothing happens without the press. */
export function askView() {
  return {
    kind: "ask", title: "Restart Herdr?", steps: [{ ...RESTART_STEP, label: "Herdr closes and opens again" }],
    buttons: [{ id: "close", label: "Later" }, { id: "restart", label: "Restart Herdr" }],
  };
}

/** What a rehearsal of the trip shows at `step`: ready, download, install or done. Its versions are made up. */
export function rehearsalView(step) {
  const all = { title: "Rehearsal", from: "v1.0.0", to: "v1.0.1" };
  if (step === "download" || step === "install") return { ...all, kind: "updating", steps: stepList(step, 3), buttons: [CLOSE] };
  if (step === "done") return { ...all, kind: "done", steps: [{ mark: "done", label: "Landed", note: "Nothing was installed" }], buttons: [CLOSE, { id: "again", label: "Play again" }] };
  return { ...all, kind: "ready", steps: [], buttons: [CLOSE] };
}

/** An ended update in a row or two, to leave room for what changed; restart is drawn ↻. */
function doneList(restart) {
  const done = { mark: "done", label: "Installed", note: "Mods reloaded, layout rebuilt" };
  return restart ? [done, RESTART_STEP] : [done];
}

/** The header's two versions: one alone when only an overlay's own parts changed, so it has no "v1 → v1". */
const span = (from, to) => ({ from: from === to ? null : from ?? null, to: to ?? null });

/**
 * Everything the dialog says. `show` is parseShow's answer (null until it is
 * in), `state` parseState's (undefined until it is in, null for none).
 * `waiting`: an update was asked for and hasn't reported yet. `followed`: this
 * dialog started the update or saw it run, so how it ended shows even when
 * `show` offers another version or refuses. `check`: when the check key opened
 * it, else null; `{state: "checking"}` until herdr-signals' fresh
 * check answers, then `{state: "done", offline, problem}`. The last of
 * `buttons` is the main one. `groups` is what changed, before and after the update. "You're up to date" is said
 * only when the last check reached the remote and found nothing newer.
 */
export function dialogView({ show, state, waiting = false, followed = false, check = null }) {
  const running = isRunning(state);
  if (running || waiting) {
    const at = running ? state : null;
    return {
      kind: "updating", title: "Updating", ...span(at?.from ?? show?.from, at?.to ?? show?.to), groups: at?.groups ?? show?.groups ?? [],
      steps: stepList(at?.step ?? "download", at?.total ?? show?.total ?? null), buttons: [{ id: "close", label: "Hide" }],
    };
  }
  if (check && check.state !== "done") return { kind: "checking", title: "Checking for updates…", steps: [], buttons: [CLOSE] };
  if (check?.problem) return { kind: "unchecked", title: "Couldn't check for updates", reason: check.problem, steps: [], buttons: [CLOSE] };
  if (!show || state === undefined) return { kind: "loading", title: "Looking for changes", steps: [], buttons: [CLOSE] };
  if (show.refuse && !(followed && state)) return { kind: "refused", title: "Can't update yet", reason: show.refuse, steps: [], buttons: [CLOSE] };
  if (state?.step === "failed" && (followed || state.target === show.target)) {
    return {
      kind: "failed", title: "The update didn't finish", ...span(state.from, state.to), reason: state.reason ?? "It gave no reason.", log: state.log,
      steps: [], buttons: [CLOSE, { id: "again", label: "Try again" }],
    };
  }
  // The state file is the last update's: what is installed now can have come another way since.
  const latest = state?.step === "done" && (followed || (show.none && (!show.commit || show.commit === state.target)));
  if (show.none && check?.offline && !followed) {
    const was = show.current ? ` (${show.current})` : "";
    return {
      kind: "unchecked", title: "Couldn't check for updates", reason: `Couldn't reach the clone's git remote. At the last check you were up to date${was}.`,
      steps: [], groups: latest ? state.groups : [], buttons: [CLOSE],
    };
  }
  if (latest) {
    // A version that came out meanwhile is shown before it can be installed, so this button only goes to it.
    const next = show.target ? [{ id: "next", label: show.to === state.to ? "See what's newer" : `See ${show.to}` }] : [];
    return {
      kind: "done", title: show.none ? "You're up to date" : "Update installed", ...span(state.from, state.to), log: state.log, steps: doneList(state.restart), groups: state.groups ?? [],
      buttons: state.restart ? [{ id: "close", label: "Later" }, ...next, { id: "restart", label: "Restart Herdr" }] : [...next, { id: "close", label: "Done" }],
    };
  }
  if (show.none) {
    // What is installed came another way (an install by hand), and its restart can still wait: update.sh state says.
    const restart = state?.step === "done" && state.restart;
    return {
      kind: "current", title: show.current ? `You're up to date (${show.current})` : "You're up to date", steps: restart ? [RESTART_STEP] : [],
      buttons: restart ? [{ id: "close", label: "Later" }, { id: "restart", label: "Restart Herdr" }] : [CLOSE],
    };
  }
  return {
    kind: "ready", title: show.from === show.to ? "Your kit has new changes" : "A newer version is ready", ...span(show.from, show.to), groups: show.groups,
    steps: [], buttons: [{ id: "close", label: "Not now" }, { id: "update", label: "Update" }],
  };
}

/** The version line's text size in px: two long names (`git describe`'s) get a smaller one, so both fit. */
export function versionPx(from, to) {
  return `${from ?? ""}${to ?? ""}`.length > 18 ? 20 : 32;
}

/**
 * The body's rows in drawing order, each a direct child of the scroll area: what the dialog says (`said`, a reason or
 * what it is doing), the steps, then each group's name and its changes.
 */
export function bodyRows({ kind, reason = null, steps = [], groups = [] }) {
  const said = reason ? { mark: "stop", text: reason }
    : kind === "current" ? { mark: "done", text: "Nothing newer to install" }
      : kind === "checking" ? { mark: "now", text: "Asking the clone's git remote for a newer version" } : null;
  return [
    ...(said ? [{ kind: "said", said }] : []),
    ...steps.map((step, i) => ({ kind: "step", step, last: i === steps.length - 1 })),
    ...groups.flatMap((g) => [...(g.name ? [{ kind: "head", name: g.name }] : []), ...g.changes.map((change) => ({ kind: "change", change }))]),
  ];
}

const LINE_CHARS = 54; // about what fits on one line of a change

/** A guess at each row's height: scroll-row.js scales them to the real one. */
export function rowHeights(rows) {
  const text = (s) => 10 + 20 * Math.max(1, Math.ceil(s.length / LINE_CHARS));
  return rows.map((r) => (r.kind === "step" ? 56 : r.kind === "head" ? 36 : text(r.kind === "said" ? r.said.text : r.change.text)));
}
