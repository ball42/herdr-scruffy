#!/usr/bin/env node
// Draws the two soft pictures of the update dialog's hyperspace jump (herdr/mods/kit-update/motion.js): jump-core.svg,
// the light at the end, and jump-glow.svg, a patch of the glow that comes past. Its stars are drawn by the mod itself.
// Run it after a change here and commit what it writes:
//
//   node scripts/make-jump-art.mjs
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const svg = (side, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">\n${body}\n</svg>\n`;

/** A round light that fades to nothing: `stops` are [how far out, colour, opacity]. */
const soft = (side, stops) => svg(side, `<defs><radialGradient id="g">${stops.map(([at, colour, alpha]) => `<stop offset="${at}" stop-color="${colour}" stop-opacity="${alpha}"/>`).join("")}</radialGradient></defs>\n<circle cx="${side / 2}" cy="${side / 2}" r="${side / 2}" fill="url(#g)"/>`);

export const ART = {
  "jump-core": () => soft(150, [[0, "#ffffff", 1], [0.12, "#cfe0ff", 0.8], [1, "#6f8cff", 0]]),
  // Close to a bell curve, so that no edge shows however big it gets.
  "jump-glow": () => soft(300, [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1].map((d) => [d, "#7f97ff", Math.round(Math.max(0, Math.exp(-4 * d * d) - 0.018) * 1_000) / 1_000])),
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, draw] of Object.entries(ART)) writeFileSync(new URL(`../herdr/mods/kit-update/${name}.svg`, import.meta.url), draw());
}
