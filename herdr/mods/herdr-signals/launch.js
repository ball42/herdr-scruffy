// Run cards from the side that isn't the card (kit-rail/look.js draws them): a
// launch handed over from the grid that came to nothing, and a result whose
// agent is gone, so no card is left to show it. Pure: no herdr globals, no I/O.

/** A handed-over launch older than this never starts: the card has stopped waiting and offers ▶ again (look.js RUN_START_FOR). */
export const LAUNCH_FOR = 20_000;
/** Why nothing ran, when Herdr refused to open its terminal (look.js NO_SPLIT). */
export const NO_SPLIT = "Herdr couldn't open a terminal for it, so nothing ran.";
/** How far back a result that reached nobody is still worth a toast. */
export const LOST_FOR = 10 * 60_000;
/** A card seen for less than this may be on its way out with its agent: it doesn't count as having shown the result. */
const SHOWN_AFTER = 5000;
/** How long a result may be on its way (look.js SEND_FOR). */
export const SEND_FOR = 2 * 60_000;

/** Why a request's view isn't there: it never came, or it went while the request (`queued`) waited its turn in it. */
const notShown = (after) => (after?.queued ? "You left the focus view before its turn" : "The focus view didn't open");

/**
 * Why the Run card launch in `after` (kit.afterView) doesn't start, or null when
 * it does. `step` is view.js afterStep's answer, `pane` the agent's pane, if any.
 */
export function launchProblem(after, step, pane, now) {
  if (step !== "run") return `${notShown(after)}, so nothing ran.`;
  if (after?.launch && !(now - after.launch.at < LAUNCH_FOR)) return "The grid took too long to close, so nothing ran.";
  return pane ? null : "The agent's pane is gone, so nothing ran.";
}

/**
 * The kit.afterView that follows `after`: the request next in line with the rest behind it, or null. It is
 * marked `queued` once the focus view has shown (`landed`). Each Run still in time gets its time to start anew, as the wait wasn't its own.
 */
export function nextAsk(after, now, landed) {
  const [first, ...rest] = (Array.isArray(after?.next) ? after.next : [])
    .map((x) => (x.launch && now - x.launch.at < LAUNCH_FOR ? { ...x, launch: { ...x.launch, at: now } } : x));
  return first ? { ...first, ...(landed ? { queued: true } : {}), ...(rest.length ? { next: rest } : {}) } : null;
}

/** kit.runLaunch with the times nextAsk gave the Runs in `after`, so a card holds its button as long as its Run may start. */
export function launchesOf(after, launches, now) {
  const next = { ...(launches ?? {}) };
  for (const x of [after, ...(after?.next ?? [])]) if (x?.launch?.at === now && next[x.launch.key]) next[x.launch.key] = { ...next[x.launch.key], at: now };
  return next;
}

/** Why the log in `after` (kit.afterView's `log`) doesn't open, or null when it does. `step` and `pane` as for launchProblem. */
export function logProblem(after, step, pane) {
  if (step !== "run") return `${notShown(after)}.`;
  return pane ? null : "The agent's pane is gone.";
}

/** Why a log didn't open, when Herdr refused its terminal (look.js NO_LOG_SPLIT). */
export const NO_LOG_SPLIT = "Herdr couldn't open a terminal for it.";

/** The toast for a log that didn't open: `where` is its path, and its machine when that isn't this one (look.js logToast). Sharing hides it. */
export function logToast(why, where, sharing = false) {
  return { title: "The log didn't open", body: `${why} ${sharing ? "Where it is stays hidden while you share your screen." : `The log is at ${where}`}`, level: "warning" };
}

/** The next kit.runLaunch with `why` on the card `launch` ({key}) names, for the rail to draw. */
export function launchFailed(launches, launch, why, now) {
  return { ...(launches ?? {}), [launch.key]: { was: "", n: 1, ...(launches?.[launch.key] ?? {}), at: now, why } };
}

/** The "<address>-<id>" keys of the Run cards the rail shows: `agents` from the model, less the dismissed ("<address>:<id>"). */
export function shownRuns(agents, dismissed) {
  const out = new Set();
  for (const a of agents ?? []) for (const r of a.runs ?? []) if (r.id && !dismissed?.[`${a.address}:${r.id}`]) out.add(`${a.address}-${r.id}`);
  return out;
}

/**
 * Results that didn't reach their agent and have no card on the rail to say so.
 * `states` is {"<address>-<id>": readRunState()}, `seen` the last call's answer
 * (null on the first, which only takes stock). A run counts once, however many
 * steps it had, and not at all once a card has shown it.
 * @returns {{lost: string[], seen: string[]}} `lost` the new ones' messages
 */
export function lostResults(states, shown, seen, now) {
  const runs = new Map();
  for (const [k, s] of Object.entries(states ?? {})) {
    if (!s?.note || !s.ended || now - s.ended > LOST_FOR) continue;
    if (s.note.sent !== "no" && now - s.ended <= SEND_FOR) continue;
    const id = `${s.terminal}|${s.note.message}`;
    const r = runs.get(id) ?? { message: s.note.message, shown: false, fresh: now - s.ended < SHOWN_AFTER };
    r.shown ||= shown.has(k);
    runs.set(id, r);
  }
  const lost = seen ? [...runs].filter(([id, r]) => !r.shown && !seen.includes(id)).map(([, r]) => r.message) : [];
  return { lost, seen: [...runs].filter(([, r]) => !(r.shown && r.fresh)).map(([id]) => id) };
}

/** The toast for `lost` (lostResults); a click copies them. Sharing hides what ran. */
export function lostToast(lost, sharing = false) {
  const one = lost.length === 1;
  const what = sharing || !one ? (one ? "A Run card finished" : `${lost.length} runs finished`)
    : lost[0].replace(/^\[herdr-kit\] ▶ Run (all )?finished: /, "").replace(/\. (Output: .*|No output\.)$/, "");
  return {
    title: one ? "A Run result reached no agent" : "Run results reached no agent",
    body: one ? `${what}. Its card is gone: click to copy the result.` : `${what}. Their cards are gone: click to copy the results.`,
    level: "warning",
    action: { name: "herdr-signals.copy-run-result" },
  };
}

/** Where sayToast notes what it posted; both are copies of look.js's (tests/look.test.js). */
export const TOASTS_SAID = "kit.toastSaid";

/**
 * Posts one of the kit's own notifications. While sharing its words are masked by whoever made them, so they are
 * noted (the last 8) for kit-toast, which hides the words of any it doesn't find here. `h` is {shared, setShared, notify}.
 */
export function sayToast(n, h) {
  if (h.shared("kit.share") === true) {
    const was = h.shared(TOASTS_SAID);
    h.setShared(TOASTS_SAID, [...(Array.isArray(was) ? was : []), { title: n.title ?? "", body: n.body ?? "" }].slice(-8));
  }
  return h.notify(n);
}
