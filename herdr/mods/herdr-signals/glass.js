// Glass: the scene shows through the sidebar, tab bar, status bar and rail.
// The bar and list mods paint the theme's `chrome`, so a scene layout makes it
// clear and tints each area once with the scene's panel colour, at
// `look.glass` strength (the rail much lighter, since its trays and cards are solid; the sidebar a
// little denser, since it holds the most words: 86% at the default). The words on the bars are inked
// for that tint over any picture (bars.js). A colour with alpha can't
// follow the appearance by itself, so dress.js sets the tint with the
// pictures. Menus, dialogs and cards don't use `chrome` and stay solid. Pure.

import { sceneFor } from "./scenes.js";

/** Default tint strength: 0 shows the picture bare, 1 is solid. */
export const GLASS = 0.8;
/** The tinted areas: node ids in every scene layout. */
export const GLASS_AREAS = ["sidebar", "tabs", "status", "rail"];
// The rail sits beside the terminals and draws no words on its glass, so it takes a lighter tint than the bars.
const RAIL_LESS = 0.35;
// The sidebar holds the most text, so it takes a denser tint than the bars.
const SIDEBAR_MORE = 0.06;

/** The tint strength from config `look`: `look.glass` (0..1), 0 when false, else the default. */
export function glassStrength(look = {}) {
  const g = look?.glass;
  if (g === false) return 0;
  return typeof g === "number" && g >= 0 && g <= 1 ? g : GLASS;
}

const alpha = (p) => Math.round(Math.max(0, Math.min(1, p)) * 255).toString(16).padStart(2, "0");

/** `#rrggbbaa`: the scene's panel colour for this appearance at this area's strength. */
export function glassTint(scene, light, strength, area) {
  const panel = sceneFor(scene).panel[light ? "light" : "dark"];
  const at = area === "rail" ? strength - RAIL_LESS : area === "sidebar" ? strength + SIDEBAR_MORE : strength;
  return panel + alpha(at);
}
