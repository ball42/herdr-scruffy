// The header picture's slow move while an update runs. Pure: no herdr globals here; main.js draws it and says when it
// starts and ends. Every move is a glide {from, to, at, ms}: where the picture is follows from the clock alone, so a
// copy of the dialog that starts in the middle of one (an install reloads every mod) goes on from the same place.
import { dialogSize } from "./update.js";

export const HERO = 150; // the picture's height in the dialog: the rest is for what changed
const EYE = 60; // the middle of what shows of the picture, above the fade
export const LEG_MS = 45_000; // from rest to a scene's end, and back: an update is most often shorter than one way
export const SETTLE_MS = 900; // the picture runs out over this when the update ends
const WIDTH = dialogSize().width;
// Every scene's picture is 3024 by 1964. It is drawn at the dialog's width and moved up, so the header shows 62% of the way down.
const HEIGHT = Math.round((WIDTH * 1964) / 3024);
/** Where the picture is when nothing moves. */
export const REST = { left: 0, top: -Math.round((HEIGHT - HERO) * 0.62), width: WIDTH, height: HEIGHT };

/**
 * Where each scene's move goes, by what its night picture shows: `zoom` over its size at rest, and the point of the picture (`x`, `y`, 0 to 1) that
 * ends up in the middle of the header. A scene that isn't here, an overlay's too, takes SHARED.
 */
export const SHARED = { zoom: 1.16, x: 0.4, y: 0.48 };
export const MOVES = {
  tatooine: { zoom: 1.2, x: 0.6, y: 0.44 }, // to the suns
  endor: { zoom: 1.12, x: 0.5, y: 0.3 }, // up to the village
  hoth: { zoom: 1.25, x: 0.28, y: 0.55 }, // to the lit gate
  dagobah: { zoom: 1.2, x: 0.4, y: 0.5 }, // along the water
  coruscant: { zoom: 1.28, x: 0.54, y: 0.45 }, // down the avenue
  bespin: { zoom: 1.2, x: 0.67, y: 0.42 }, // over the clouds to the city
  naboo: { zoom: 1.18, x: 0.55, y: 0.42 }, // in over the lake
  scarif: { zoom: 1.2, x: 0.5, y: 0.6 }, // out over the lagoon
  kamino: { zoom: 1.18, x: 0.7, y: 0.45 }, // across the sea to the nearest platform
  mustafar: { zoom: 1.2, x: 0.66, y: 0.38 }, // up the lava to the cone
  "asteroid-belt": { zoom: 1.2, x: 0.42, y: 0.5 }, // in past the nearest rock
  "small-moon": { zoom: 1.28, x: 0.7, y: 0.42 }, // closing in on it
  lothal: { zoom: 1.2, x: 0.66, y: 0.5 }, // over the grass to the lit window
  crait: { zoom: 1.22, x: 0.39, y: 0.5 }, // up the tracks to the door
  yavin: { zoom: 1.14, x: 0.4, y: 0.36 }, // up from the trees to the planet
  hyperspace: { zoom: 1.4, x: 0.53, y: 0.46 }, // straight on
  kessel: { zoom: 1.35, x: 0.56, y: 0.47 }, // in along the spiral
  utapau: { zoom: 1.16, x: 0.6, y: 0.62 }, // down into the sinkhole
};

const KEYS = ["left", "top", "width", "height"];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const same = (a, b) => KEYS.every((k) => Math.abs(a[k] - b[k]) < 0.01);
const mix = (a, b, p) => Object.fromEntries(KEYS.map((k) => [k, a[k] + (b[k] - a[k]) * p]));
const far = (a, b) => Math.max(...KEYS.map((k) => Math.abs(a[k] - b[k])));

/** Where `scene`'s move ends. The picture always fills the header. */
export function endOf(scene) {
  const { zoom, x, y } = Object.hasOwn(MOVES, scene ?? "") ? MOVES[scene] : SHARED;
  const width = WIDTH * zoom;
  const height = HEIGHT * zoom;
  return { left: clamp(WIDTH / 2 - x * width, WIDTH - width, 0), top: clamp(EYE - y * height, HERO - height, 0), width, height };
}

/** Where a glide has the picture at `now`. */
export function placeAt(glide, now) {
  return glide.ms > 0 ? mix(glide.from, glide.to, clamp((now - glide.at) / glide.ms, 0, 1)) : glide.to;
}

export const isOver = (glide, now) => now >= glide.at + glide.ms;

/** The next glide from `from`: out to the scene's end, or back to rest from there, always at the scene's one speed. */
export function glideFrom(from, scene, now) {
  const end = endOf(scene);
  const to = same(from, end) ? REST : end;
  return { from, to, at: now, ms: Math.round((LEG_MS * far(from, to)) / far(REST, end)), held: false };
}

/** The end of a move: it runs out in the direction it had, from its speed to none, and stays there. */
export function settle(glide, now) {
  const from = placeAt(glide, now);
  // An ease-out starts at twice its mean speed, so half the way it would have gone keeps the speed it had.
  const to = isOver(glide, now) ? from : placeAt(glide, now + SETTLE_MS / 2);
  return { from, to, at: now, ms: SETTLE_MS, held: true };
}

const isFrame = (f) => KEYS.every((k) => Number.isFinite(f?.[k]));

/** The glide another copy of this dialog (`overlay`) left in shared state, or null: another dialog's starts from rest. */
export function readGlide(kept, overlay) {
  if (overlay === undefined || overlay === null || kept?.overlay !== overlay) return null;
  const { from, to, at, ms, held } = kept.glide ?? {};
  return isFrame(from) && isFrame(to) && Number.isFinite(at) && Number.isFinite(ms) && typeof held === "boolean" ? { from, to, at, ms, held } : null;
}
