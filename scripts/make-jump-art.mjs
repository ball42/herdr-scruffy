#!/usr/bin/env node
// Draws the pictures of the update dialog's hyperspace jump (herdr/mods/kit-update/motion.js) from code and a seeded
// random number generator: jump-0.svg to jump-2.svg, a layer of streaks each, jump-swirl.svg, which Herdr turns, and
// jump-core.svg, the light at the end. Run it after a change here and commit what it writes:
//
//   node scripts/make-jump-art.mjs
//
// The streak layers are adapted from herdr-kessel's scripts/make-art.mjs (MIT, herdr/mods/kit-update/LICENSE-kessel).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SIDE = 600;
const MID = SIDE / 2;
/** How far from the middle a layer's streaks start and end. */
export const SPREAD = { near: 112, far: 296 };
const COLOURS = ["#ffffff", "#bcd7ff", "#8fb7ff", "#d4c2ff"];

/** mulberry32: a small seeded generator, so the art is the same each time. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f1 = (n) => Math.round(n * 10) / 10;

/** One layer's streaks as numbers: {x0, y0, x1, y1, width, colour, alpha}. The test reads the header's words over them. */
export function streakLines(seed, count = 88) {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const angle = ((i + r() * 0.9) / count) * Math.PI * 2;
    // Even in the ratio of near to far, so a growing layer has no ring where it starts.
    const from = SPREAD.near * (SPREAD.far / SPREAD.near) ** (r() * 0.8);
    const to = Math.min(SPREAD.far, from * (1.18 + r() * 0.6));
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return {
      x0: f1(MID + c * from), y0: f1(MID + s * from), x1: f1(MID + c * to), y1: f1(MID + s * to),
      width: f1(0.8 + r() ** 2 * 2.2), colour: COLOURS[Math.floor(r() * COLOURS.length)], alpha: f1(0.55 + r() * 0.45),
    };
  });
}

const svg = (side, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">\n${body}\n</svg>\n`;

const layer = (seed) => () => svg(SIDE, streakLines(seed).map((l) =>
  `<line x1="${l.x0}" y1="${l.y0}" x2="${l.x1}" y2="${l.y1}" stroke="${l.colour}" stroke-opacity="${l.alpha}" stroke-width="${l.width}" stroke-linecap="round"/>`).join("\n"));

/** Arms that wind out of the middle, in the one colour the dialog gives them. */
function swirl() {
  const arms = Array.from({ length: 13 }, (_, arm) => {
    const points = Array.from({ length: 25 }, (_, i) => {
      const p = i / 24;
      const angle = (arm / 13) * Math.PI * 2 + p * 2.2;
      const r = 14 + p * p * 280;
      return `${f1(MID + Math.cos(angle) * r)} ${f1(MID + Math.sin(angle) * r)}`;
    });
    return `<path d="M${points.join(" L")}" fill="none" stroke="#000" stroke-opacity="${[0.12, 0.26, 0.18][arm % 3]}" stroke-width="${[22, 6, 12][arm % 3]}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  return svg(SIDE, arms.join("\n"));
}

const core = () => svg(150, '<defs><radialGradient id="g"><stop offset="0" stop-color="#ffffff"/><stop offset="0.12" stop-color="#cfe0ff" stop-opacity="0.8"/><stop offset="1" stop-color="#6f8cff" stop-opacity="0"/></radialGradient></defs>\n<circle cx="75" cy="75" r="75" fill="url(#g)"/>');

export const SEEDS = [7101, 7202, 7303];
export const ART = { "jump-0": layer(SEEDS[0]), "jump-1": layer(SEEDS[1]), "jump-2": layer(SEEDS[2]), "jump-swirl": swirl, "jump-core": core };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, draw] of Object.entries(ART)) writeFileSync(new URL(`../herdr/mods/kit-update/${name}.svg`, import.meta.url), draw());
}
