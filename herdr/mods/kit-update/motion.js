// The header's trip while an update runs: a jump to hyperspace. The shown scene rushes past from a vanishing point, a
// tunnel runs for as long as the update does, and then the same scene comes up again and bounces once. Pure: no herdr
// globals here; main.js draws it and says when it starts and ends.
//
// The way it is built, and streaks that set off in layers from a vanishing point, come from herdr-kessel's update
// dialog (mods/kessel/motion.js, ui.js and scripts/make-art.mjs; MIT, LICENSE-kessel beside this file).
//
// Every motion is Herdr's own: a transition, a spin or a loop. The look changes only at a few moments (`nextCueIn`),
// and between two of them `lookAt` answers the same, so a redraw in the middle never starts a motion over. Herdr puts
// edges on whole pixels, so nothing moves slowly by place or size: a move is fast, and what is slow is opacity.
import { dialogSize } from "./update.js";

export const HERO = 150; // the picture's height in the dialog: the rest is for what changed
const WIDTH = dialogSize().width;
// Every scene's picture is 3024 by 1964. It is drawn at the dialog's width and moved up, so the header shows 62% of the way down.
const HEIGHT = Math.round((WIDTH * 1964) / 3024);
/** Where the picture is when nothing moves. */
export const REST = { left: 0, top: -Math.round((HEIGHT - HERO) * 0.62), width: WIDTH, height: HEIGHT };
/** The point it all comes out of: the middle of the header, above the versions. */
export const VANISH = { x: Math.round(WIDTH / 2), y: 56 };

export const DEPART_MS = 800; // the scene rushes past, and the dark comes up
const FLASH_AT = 680; // the first of the two flashes comes up just before the tunnel
export const OUT_MS = 1_500; // no trip lands sooner than this after it started, however fast the install was
export const BEAT_MS = 1_000; // one set of streaks starts each beat
const FLIGHT_MS = 850; // a layer's way from the vanishing point to past every edge
const SETS = 3; // two are flying, and the third is put back out of sight
const LAYERS = [0, 333, 667]; // when each layer of a set starts, after its beat: together an even stream
export const ENTER_MS = 40; // a new copy draws its first frame, then lets go: Herdr animates only a change

// The landing, from its start: the flash goes, the scene hits, it is at the top of its bounce, it is over.
const LAND = { dim: 80, hit: 300, top: 450, over: 650 };
const FADE_OUT_MS = 400; // the quiet way out, for an update that failed

const AWAY = 2.6; // how big the scene grows as it goes past
const NEAR = 1.5; // how big it is as the tunnel opens on it
const BOUNCE = 1.06;
const HOP = -8; // the new version's one hop, with the bounce
export const FLASH = 0.4;

/** A streak layer's size: points in the middle, then so big that its nearest streak (SPREAD.near) is past every corner. */
export const STREAK = { rest: 24, size: 1_500 };

const SNAP = { duration: 1, easing: "linear" }; // put in place unseen
const ease = (duration, easing = "ease-out", delay) => (delay ? { duration, easing, delay } : { duration, easing });

/** A trip from the scene. It starts a frame from now, so that every part has been drawn at rest first. */
export const setOff = (now) => ({ at: now + ENTER_MS, beat: now + ENTER_MS, end: null });
/** A trip that is under way already: the dialog was opened in the middle of an update. */
export const joinIn = (now) => ({ at: now - OUT_MS, beat: now + ENTER_MS, end: null });

/** The trip another copy of this dialog (`overlay`) left in shared state, picked up in the tunnel; null for none, another dialog's, or one that had ended. */
export function readTrip(kept, overlay, now) {
  if (overlay === undefined || overlay === null || kept?.overlay !== overlay) return null;
  const at = kept.trip?.at;
  if (!Number.isFinite(at) || at > now + ENTER_MS || kept.trip.end) return null;
  return { at: Math.min(at, now - DEPART_MS), beat: now + ENTER_MS, end: null };
}

/** The trip with its end: the update is done, or (`done` false) it failed or died. */
export const endTrip = (trip, now, done) => ({ ...trip, end: { at: now, done } });

/** When a trip leaves the tunnel: a landing waits for the whole trip to have shown, a quiet end only for the tunnel to hide the scene. */
export function landsAt(trip) {
  if (!trip?.end) return Infinity;
  return Math.max(trip.end.at, trip.at + (trip.end.done ? OUT_MS : DEPART_MS));
}

const overAt = (trip) => landsAt(trip) + (trip.end?.done ? LAND.over : FADE_OUT_MS);
export const isOver = (trip, now) => now >= overAt(trip);

/** How long until the look changes next, in ms, or null when it won't: main.js sets one timer for it. */
export function nextCueIn(trip, now) {
  if (!trip || isOver(trip, now)) return null;
  const land = landsAt(trip);
  const beat = trip.beat + Math.max(0, Math.floor((now - trip.beat) / BEAT_MS) + 1) * BEAT_MS;
  const before = [trip.at, trip.at + FLASH_AT, trip.at + DEPART_MS, beat].filter((t) => t < land);
  const after = trip.end ? [land, ...(trip.end.done ? [land + LAND.dim, land + LAND.hit, land + LAND.top] : []), overAt(trip)] : [];
  return Math.min(...[...before, ...after].filter((t) => t > now)) - now;
}

/** The scene's picture grown by `s` about the vanishing point. From 1 up it always fills the header. */
export function frameOf(s) {
  return {
    left: Math.round(VANISH.x + (REST.left - VANISH.x) * s), top: Math.round(VANISH.y + (REST.top - VANISH.y) * s),
    width: Math.round(REST.width * s), height: Math.round(REST.height * s),
  };
}

/** Every layer of every set: `art` is its picture (0 to 2), in another order in each set, so the stream repeats only every third beat. */
function streaks(trip, now, seen) {
  const beat = Math.floor((now - trip.beat) / BEAT_MS);
  return Array.from({ length: SETS }, (_, set) => {
    const age = beat < set ? SETS : (beat - set) % SETS;
    return LAYERS.map((delay, i) => ({
      art: (i + set) % LAYERS.length,
      ...(age < SETS - 1
        ? { size: STREAK.size, opacity: seen ? 1 : 0, ease: ease(FLIGHT_MS, "ease-in", delay), fade: seen ? ease(160, "ease-out", delay) : ease(160) }
        : { size: STREAK.rest, opacity: 0, ease: SNAP, fade: SNAP }),
    }));
  }).flat();
}

const STILL = {
  phase: "rest",
  scene: { scale: 1, ease: SNAP }, // the shown scene's picture
  dark: { opacity: 0, ease: SNAP }, // the tunnel's own ground
  core: { opacity: 0, ease: SNAP }, // its swirl and its light
  streaks: streaks({ beat: 0 }, -1, false),
  flash: { opacity: 0, ease: SNAP },
  veil: { opacity: 0, ease: SNAP }, // more of the panel's colour behind the words
  hop: { top: 0, ease: SNAP }, // the new version
  tick: true, // whether an ended update's ✓ is there yet
};

/**
 * What the header shows of `trip` (null for none) at `now`. Every part names its transition in every phase: Herdr
 * eases only a property it already follows.
 */
export function lookAt(trip, now) {
  if (!trip || now < trip.at || isOver(trip, now)) return STILL;
  const t = now - trip.at;
  const land = landsAt(trip);
  if (now < land) {
    const out = t >= DEPART_MS;
    const lit = t >= FLASH_AT;
    return {
      ...STILL, phase: out ? "tunnel" : "depart",
      scene: out ? { scale: NEAR, ease: SNAP } : { scale: AWAY, ease: ease(DEPART_MS, "ease-in") },
      dark: { opacity: 1, ease: out ? ease(250) : ease(FLASH_AT, "ease-in") },
      core: lit ? { opacity: 1, ease: ease(250) } : STILL.core,
      streaks: streaks(trip, now, true),
      flash: out ? { opacity: 0, ease: ease(260) } : lit ? { opacity: FLASH, ease: ease(DEPART_MS - FLASH_AT, "ease-in") } : STILL.flash,
      veil: { opacity: 1, ease: ease(200) },
    };
  }
  const gone = streaks(trip, land - 1, false);
  if (!trip.end.done) {
    const fade = { opacity: 0, ease: ease(FADE_OUT_MS, "ease-in-out") };
    return { ...STILL, phase: "fade", dark: fade, core: fade, streaks: gone, veil: fade };
  }
  const l = now - land;
  const away = { opacity: 0, ease: ease(160) };
  const up = l >= LAND.hit && l < LAND.top;
  return {
    ...STILL, phase: "land", dark: away, core: away, streaks: gone,
    scene: l < LAND.hit ? { scale: 1, ease: ease(LAND.hit, "linear") } : up ? { scale: BOUNCE, ease: ease(LAND.top - LAND.hit) } : { scale: 1, ease: ease(150, "ease-in") },
    flash: l < LAND.dim ? { opacity: FLASH, ease: ease(60) } : { opacity: 0, ease: ease(260) },
    veil: { opacity: 0, ease: ease(500, "ease-in-out") },
    hop: up ? { top: HOP, ease: ease(LAND.top - LAND.hit) } : { top: 0, ease: ease(150, "ease-in") },
    tick: l >= LAND.dim,
  };
}
