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

const count = (v) => (/^\d+$/.test(v ?? "") ? Number(v) : null);

/**
 * What `update.sh show` printed: `{root, refuse}`, `{root, none: true}` or
 * `{root, from, to, target, total, changes: [{text, pr}]}`; `none` carries `current`, the version installed
 * (null when show didn't name it). Null when it is none
 * of them. A subject's trailing " (#80)" becomes `pr: "#80"`.
 */
export function parseShow(text) {
  const lines = pairs(text);
  const v = Object.fromEntries(lines);
  const root = v.root ?? "";
  if (v.refuse) return { root, refuse: v.refuse };
  if (v.none === "1") return { root, none: true, current: v.current || null };
  if (!/^[0-9a-f]{40}$/.test(v.target ?? "")) return null;
  const changes = lines.filter(([k]) => k === "change").map(([, subject]) => {
    const m = /^(.*\S)\s+\((#\d+)\)$/.exec(subject);
    return m ? { text: m[1], pr: m[2] } : { text: subject, pr: null };
  });
  return { root, from: v.from || null, to: v.to || null, target: v.target, total: count(v.total) ?? changes.length, changes };
}

/** The state file (or `update.sh state`) as `{step, target, from, to, total, log, restart, reason}`, an empty value as null; null without a known step. */
export function parseState(text) {
  const v = Object.fromEntries(pairs(text));
  if (!["download", "install", "done", "failed"].includes(v.step)) return null;
  const get = (k) => v[k] || null;
  return { step: v.step, target: get("target"), from: get("from"), to: get("to"), total: count(v.total), log: get("log"), restart: get("restart"), reason: get("reason") };
}

/** Whether a state is an update still going. */
export function isRunning(state) {
  return state?.step === "download" || state?.step === "install";
}

const CLOSE = { id: "close", label: "Close" };

/** The three steps. `mark` is drawn as a glyph: done ✓, now a turning ring, todo an empty one, restart ↻. */
function stepList(step, total, restart) {
  const changes = total ? `${total} ${total === 1 ? "change" : "changes"}` : null;
  const ended = step === "done";
  return [
    step === "download" ? { mark: "now", label: "Downloading", note: changes } : { mark: "done", label: "Downloaded", note: changes },
    ended ? { mark: "done", label: "Installed", note: "Mods reloaded, layout rebuilt" }
      : step === "install" ? { mark: "now", label: "Installing", note: "Your Claudes keep running" }
        : { mark: "todo", label: "Installing", note: null },
    restart ? { mark: "restart", label: "Restart Herdr when you like", note: "The new parts load then. Your Claudes keep running." }
      : { mark: ended ? "done" : "todo", label: "Ready", note: null },
  ];
}

/**
 * Everything the dialog says. `show` is parseShow's answer (null until it is
 * in), `state` parseState's (undefined until it is in, null for none).
 * `waiting`: an update was asked for and hasn't reported yet. `followed`: this
 * dialog started the update or saw it run, so how it ended shows even when
 * `show` offers another version or refuses. `check`: when the check key opened
 * it, else null; `{state: "checking"}` until herdr-signals' fresh
 * check answers, then `{state: "done", offline, problem}`. The last of
 * `buttons` is the main one.
 */
export function dialogView({ show, state, waiting = false, followed = false, check = null }) {
  const running = isRunning(state);
  if (running || waiting) {
    const at = running ? state : null;
    return {
      kind: "updating", title: "Updating", from: at?.from ?? show?.from ?? null, to: at?.to ?? show?.to ?? null,
      steps: stepList(at?.step ?? "download", at?.total ?? show?.total ?? null, null), buttons: [{ id: "close", label: "Hide" }],
    };
  }
  if (check && check.state !== "done") return { kind: "checking", title: "Checking for updates…", steps: [], buttons: [CLOSE] };
  if (check?.problem) return { kind: "unchecked", title: "Couldn't check for updates", reason: check.problem, steps: [], buttons: [CLOSE] };
  if (!show || state === undefined) return { kind: "loading", title: "Looking for changes", steps: [], buttons: [CLOSE] };
  if (show.refuse && !(followed && state)) return { kind: "refused", title: "Can't update yet", reason: show.refuse, steps: [], buttons: [CLOSE] };
  if (state?.step === "failed" && (followed || state.target === show.target)) {
    return {
      kind: "failed", title: "The update didn't finish", from: state.from, to: state.to, reason: state.reason ?? "It gave no reason.", log: state.log,
      steps: [], buttons: [CLOSE, { id: "again", label: "Try again" }],
    };
  }
  if (state?.step === "done" && (followed || show.none)) {
    return {
      kind: "done", title: "You're up to date", from: null, to: state.to, log: state.log, steps: stepList("done", state.total, state.restart),
      buttons: state.restart ? [{ id: "close", label: "Later" }, { id: "restart", label: "Restart Herdr" }] : [{ id: "close", label: "Done" }],
    };
  }
  if (show.none && check?.offline) {
    const was = show.current ? ` (${show.current})` : "";
    return { kind: "unchecked", title: "Couldn't check for updates", reason: `Couldn't reach the clone's git remote. At the last check you were up to date${was}.`, steps: [], buttons: [CLOSE] };
  }
  if (show.none) return { kind: "current", title: show.current ? `You're up to date (${show.current})` : "You're up to date", steps: [], buttons: [CLOSE] };
  return {
    kind: "ready", title: "A newer version is ready", from: show.from, to: show.to, changes: show.changes, more: Math.max(0, show.total - show.changes.length),
    steps: [], buttons: [{ id: "close", label: "Not now" }, { id: "update", label: "Update" }],
  };
}

/** The version line's text size in px: two long names (`git describe`'s) get a smaller one, so both fit. */
export function versionPx(from, to) {
  return `${from ?? ""}${to ?? ""}`.length > 18 ? 20 : 32;
}
