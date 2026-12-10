// Scene rotation: off, a preset, or the config's own interval. State is
// {choice, seen, at}: the choice; the config's rotate_minutes as last seen, so
// a change to it can be told from a picker choice made since; and when the
// scene last changed (or the choice was made), in ms. main.js keeps it in
// rotate.json, so the kit never writes config.json. Pure.

const MIN = 60_000;
const FIXED = { hourly: 60 * MIN, "4h": 240 * MIN };
const CHOICES = ["off", "hourly", "4h", "daily", "custom"];
const DAY_STARTS = 5; // daily turns over at 5:00 local, so a late night isn't interrupted
const LEAST = 5;

const minutesOk = (v) => Number.isInteger(v) && (v === 0 || v >= LEAST);

/** Config `rotate_minutes`: {minutes, problem}; minutes is null for a value that is ignored. */
export function rotateMinutes(v) {
  if (v === undefined) return { minutes: 0, problem: null };
  return minutesOk(v) ? { minutes: v, problem: null } : { minutes: null, problem: "rotate_minutes: use 0, or a whole number of minutes from 5" };
}

function parse(text, now) {
  try {
    const { choice, seen, at } = JSON.parse(text);
    if (!CHOICES.includes(choice) || !minutesOk(seen) || !Number.isFinite(at) || (choice === "custom" && !seen)) return null;
    return { choice, seen, at: Math.min(at, now) };
  } catch {
    return null;
  }
}

/** The state from rotate.json's text; no file, or a bad one, is no choice made, so the config's interval decides. */
export function readRotate(text, minutes, now) {
  return withConfig(parse(text, now) ?? { choice: "off", seen: 0, at: now }, minutes, now);
}

/** The state after a config read: a changed rotate_minutes wins over the choice (0 only ends its own interval); null is ignored. */
export function withConfig(state, minutes, now) {
  if (minutes === null || minutes === state.seen) return state;
  if (minutes > 0) return { choice: "custom", seen: minutes, at: now };
  return { ...state, choice: state.choice === "custom" ? "off" : state.choice, seen: 0 };
}

/** The state after a picker choice, its interval starting now. */
export function choose(state, choice, now) {
  if (!CHOICES.includes(choice) || (choice === "custom" && !state.seen)) return state;
  return { ...state, choice, at: now };
}

/** The latest 5:00 local at or before `now`; built from the date, so a clock change doesn't move it. */
function dayStart(now) {
  const d = new Date(now);
  const at = (back) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, DAY_STARTS).getTime();
  return at(0) <= now ? at(0) : at(1);
}

/** Whether the scene should change now. */
export function rotateDue({ choice, seen, at }, now) {
  if (choice === "daily") return dayStart(now) > at;
  const every = choice === "custom" ? seen * MIN : FIXED[choice];
  return every > 0 && now - at >= every;
}

/** Whether a due change waits: a new scene redraws the window and moves the needs-you colour. */
export function rotateHeld({ onKit, scenesOpen, railOpen, ticked, agents }) {
  if (!onKit || scenesOpen || railOpen) return true;
  if (Array.isArray(ticked) && ticked.length) return true;
  // The same Claudes as kit-rail/arrow.js flaring().
  return (agents ?? []).some((a) => a.attention?.kind === "blocked" && a.attention.pulse && !a.snoozed);
}
