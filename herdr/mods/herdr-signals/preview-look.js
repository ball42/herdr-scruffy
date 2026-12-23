// What the scene picker needs to draw a scene as this kit would show it: each look's picture, how solid a
// terminal is over it, and the rail's glass. The same rules as dress.js, from the same config `look`. Pure.
import { DEFAULT_LOOK } from "./dress.js";
import { glassStrength, glassTint } from "./glass.js";
import { wallFor } from "./wallpaper.js";

/**
 * `list` (scenes.js sceneList) with `shows: {dark, light}` on each scene, each {wall, terminal, rail}:
 * the picture's path or null, the terminal's opacity, and the rail's #rrggbbaa glass or null for a solid rail.
 */
export function withLook(list, look = {}) {
  const l = { ...DEFAULT_LOOK, ...look };
  const glass = glassStrength(l);
  return list.map((s) => {
    const of = (light) => {
      const wall = wallFor(l, light, s.key);
      return { wall, terminal: wall ? l.terminal_opacity : 1, rail: wall && glass !== 0 ? glassTint(s.key, light, glass, "rail") : null };
    };
    return { ...s, shows: { dark: of(false), light: of(true) } };
  });
}
