// The header's trip while an update runs: a jump to hyperspace. The shown scene rushes past from a vanishing point, a
// tunnel runs for as long as the update does, and then the same scene comes up again and bounces once. Pure: no herdr
// globals here; main.js draws it and says when it starts and ends.
//
// The trip's shape, and star lines out of a vanishing point, come from herdr-kessel's update dialog
// (mods/kessel/motion.js, ui.js and scripts/make-art.mjs; MIT, LICENSE-kessel beside this file).
//
// Everything is worked out from the clock: `lookAt` says how the header looks at a moment, and main.js draws it anew
// each frame while a trip runs. So a late frame leaves out a step and is never behind, each phase takes over from the
// one before at the same place and speed, and a copy that starts in the middle has every star where it was. It isn't
// done with Herdr's own transitions: those can only send whole pictures of stars off in turns, which reads as a pulse,
// and a picture drawn small breaks its thin lines into dots.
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
export const OUT_MS = 1_500; // no trip lands sooner than this after it started, however fast the install was
export const FRAME_MS = 8; // how often main.js asks for a frame: under a screen's 16 ms, so that none goes without

const SPEED = 1.5 / 1_000; // how fast the stars fly in the tunnel: a star of speed 1 makes 1.5 trips a second
const SLOW_MS = 320; // the stars slow down and shorten as the trip ends
const LAND_MS = 650; // the landing: down to its size, past it once, and at rest
const HIT = 0.37; // how far into the landing the scene first is at its size
const FADE_OUT_MS = 400; // the quiet way out, for an update that failed
const FLASH_AT = 660; // the first of the two flashes comes up as the dark closes
const FLASH_OUT_MS = 320;
const FLASH_LAND_MS = 100; // the second comes up over the landing's first moment

const FAR = 1.6; // how big the scene is as the landing starts
const HOP = -8; // the new version's one hop, with the bounce
export const FLASH = 0.4;

const clamp = (v) => Math.min(1, Math.max(0, v));
/** 0 to 1 from `a` to `b`, starting and ending gently. */
const rise = (v, a, b) => { const p = clamp((v - a) / (b - a)); return p * p * (3 - 2 * p); };
/** Up over `up` ms from `at`, then away over `down` ms. */
const blink = (t, at, up, down) => (t < at + up ? rise(t, at, at + up) : (1 - clamp((t - at - up) / down)) ** 2);
/** From 0 to 1, a little past it, and back. */
const overshoot = (p) => { const u = clamp(p) - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };

/** A trip from the scene. */
export const setOff = (now) => ({ at: now, end: null });
/** A trip that is under way already: the dialog was opened in the middle of an update. */
export const joinIn = (now) => ({ at: now - OUT_MS, end: null });

/** The trip another copy of this dialog (`overlay`) left in shared state, picked up in the tunnel with its flash over; null for none, another dialog's, or one that had ended. */
export function readTrip(kept, overlay, now) {
  if (overlay === undefined || overlay === null || kept?.overlay !== overlay) return null;
  const at = kept.trip?.at;
  if (!Number.isFinite(at) || at > now + 100 || kept.trip.end) return null;
  return { at: Math.min(at, now - DEPART_MS - FLASH_OUT_MS), end: null };
}

/** The trip with its end: the update is done, or (`done` false) it failed or died. */
export const endTrip = (trip, now, done) => ({ ...trip, end: { at: now, done } });

/** When a trip leaves the tunnel: a landing waits for the whole trip to have shown, a quiet end only for the tunnel to hide the scene. */
export function landsAt(trip) {
  if (!trip?.end) return Infinity;
  return Math.max(trip.end.at, trip.at + (trip.end.done ? OUT_MS : DEPART_MS));
}

export const isOver = (trip, now) => now >= landsAt(trip) + (trip.end?.done ? LAND_MS : FADE_OUT_MS);

/** The scene's picture grown by `s` about the vanishing point. From 1 up it always fills the header. */
export function frameOf(s) {
  return {
    left: Math.round(VANISH.x + (REST.left - VANISH.x) * s), top: Math.round(VANISH.y + (REST.top - VANISH.y) * s),
    width: Math.round(REST.width * s), height: Math.round(REST.height * s),
  };
}

/** How far the stars have flown `t` ms into a trip: they set off from nothing, and then keep one speed. */
const flown = (t) => SPEED * (t < DEPART_MS ? t ** 3 / (3 * DEPART_MS ** 2) : t - (DEPART_MS * 2) / 3);

const STILL = {
  phase: "rest",
  scene: 1, // the shown scene's size
  dark: 0, // the tunnel's own ground
  core: 0, // the light at its end
  glow: 0, // the soft glow that comes past
  flow: 0, reach: 0, light: 0, // the stars: how far they have flown, how long their lines are, how bright they are
  flash: 0,
  veil: 0, // more of the panel's colour behind the words
  hop: 0, // the new version, in px
  tick: true, // whether an ended update's ✓ is there yet
};

/** What the header shows of `trip` (null for none) at `now`, in numbers. */
export function lookAt(trip, now) {
  if (!trip || now < trip.at || isOver(trip, now)) return STILL;
  const t = now - trip.at;
  const land = landsAt(trip);
  const p = clamp(t / DEPART_MS);
  const out = {
    ...STILL, phase: p < 1 ? "depart" : "tunnel",
    scene: 1 / (1 - 0.72 * p ** 1.7), // as something nearing at a growing speed grows
    dark: rise(p, 0.45, 0.97), core: rise(p, 0.55, 1), glow: rise(p, 0.55, 1),
    flow: flown(t), reach: 0.9 * p * p, light: 0.9 * clamp(p * 3),
    flash: FLASH * blink(t, FLASH_AT, DEPART_MS - FLASH_AT, FLASH_OUT_MS),
    veil: rise(t, 0, 300),
  };
  if (now < land) return out;
  const l = now - land;
  const slow = Math.min(l, SLOW_MS);
  const flow = flown(land - trip.at) + SPEED * (slow - (slow * slow) / (2 * SLOW_MS));
  const left = 1 - rise(l, 0, SLOW_MS);
  const stars = { flow, reach: out.reach * left, light: out.light * left };
  if (!trip.end.done) {
    const still = 1 - rise(l, 0, FADE_OUT_MS);
    // The scene is at rest behind the dark, which goes slowly enough to show it.
    return { ...out, ...stars, phase: "fade", scene: 1, dark: still, core: left, glow: left, veil: still };
  }
  const dark = 1 - rise(l, 0, 260);
  return {
    ...out, ...stars, phase: "land", dark, core: dark, glow: dark,
    scene: 1 + (FAR - 1) * Math.abs(1 - overshoot(l / LAND_MS)),
    flash: FLASH * blink(l, 0, FLASH_LAND_MS, FLASH_OUT_MS),
    veil: 1 - rise(l, 0, 500),
    hop: HOP * Math.sin(Math.PI * clamp((l / LAND_MS - HIT) / 0.5)),
    tick: l >= FLASH_LAND_MS,
  };
}

export const COLOURS = ["#ffffff", "#bcd7ff", "#8fb7ff", "#d4c2ff"];
const GOLDEN = (Math.sqrt(5) - 1) / 2;
const STAR_COUNT = 180;
const SPEEDS = 5;
const LAP = STAR_COUNT / SPEEDS;
// Each speed's own order of the ways out, and where it starts. They were searched for: no moment of a trip may leave a
// part of the tunnel without stars (tests/kit-update-motion.test.js). With one order for every speed, the five drew level
// every few seconds and flew in bundles. An order shares no factor with LAP, so that it takes every way once.
const ORDER = [5, 23, 31, 25, 19];
const FIRST = [0.71, 0.34, 0.85, 0.59, 0.55];
// Each star has its own way out and its own place on it, and one of five speeds. Those of one speed follow each other at
// even spaces, each another way and another width, so that as many leave the header as come in, at any moment: with
// places drawn at random the stream swelled and thinned by a third.
const STARS = Array.from({ length: STAR_COUNT }, (_, i) => {
  const [k, j] = [i % SPEEDS, Math.floor(i / SPEEDS)];
  return {
    angle: ((((j * ORDER[k]) % LAP) / LAP + FIRST[k]) % 1) * Math.PI * 2, start: (j + k / SPEEDS) / LAP, speed: 0.7 + (0.9 * k) / (SPEEDS - 1),
    width: 0.6 + 1.5 * ((j * Math.SQRT2 + k * Math.sqrt(3)) % 1), colour: Math.floor(((j * Math.sqrt(7) + k * GOLDEN) % 1) * COLOURS.length),
  };
});
const PAST = 330; // how far out a star's line goes: past every corner

/**
 * The star lines of a look, those that touch the header: `quad` is a line's four corners, its near end's two first,
 * `colour` its place in COLOURS and `alpha` its brightness in eighths, so that main.js can paint equal ones at once.
 */
export function streaks({ flow, reach, light }) {
  const lines = [];
  if (light <= 0) return lines;
  STARS.forEach((s, star) => {
    const p = (s.start + flow * s.speed) % 1;
    const alpha = Math.ceil(light * Math.min(1, p * 3.2) * 8) / 8;
    const near = 8 + p * p * PAST;
    const far = near + Math.max(1, reach * (10 + p * PAST * 0.45));
    const [c, k] = [Math.cos(s.angle), Math.sin(s.angle)];
    const [x0, y0, x1, y1] = [VANISH.x + c * near, VANISH.y + k * near, VANISH.x + c * far, VANISH.y + k * far];
    if (x0 < 0 || x0 > WIDTH || y0 < 0 || y0 > HERO) return;
    const width = s.width * (0.5 + p * 1.4);
    const [a, b] = [width * 0.3, width * 0.5]; // half its width at each end: thinner behind
    lines.push({ star, width, colour: s.colour, alpha, quad: [[x0 - k * a, y0 + c * a], [x1 - k * b, y1 + c * b], [x1 + k * b, y1 - c * b], [x0 + k * a, y0 - c * a]] });
  });
  return lines;
}

export const CORE = 130; // how big the light at the end is
const GLOWS = 5;

/** The soft glow: patches that come out of the middle with the stars, slower and growing, each time another way. */
export function glows({ flow, glow }) {
  return Array.from({ length: GLOWS }, (_, i) => {
    const way = i / GLOWS + flow * 0.36;
    const p = way % 1;
    const angle = ((i + GLOWS * Math.floor(way)) * GOLDEN * Math.PI * 2) % (Math.PI * 2);
    const far = 10 + p * p * 300;
    return { angle, x: VANISH.x + Math.cos(angle) * far, y: VANISH.y + Math.sin(angle) * far, size: 60 + p * p * 460, opacity: 0.32 * glow * Math.sin(Math.PI * p) };
  });
}
