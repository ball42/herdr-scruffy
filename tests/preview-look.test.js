// herdr-signals/preview-look.js: what the picker needs to draw a scene as the kit would, and the favorites file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENES, sceneList } from "../herdr/mods/herdr-signals/scenes.js";
import { glassTint } from "../herdr/mods/herdr-signals/glass.js";
import { withLook } from "../herdr/mods/herdr-signals/preview-look.js";
import { favoritesText, readFavorites } from "../herdr/mods/herdr-signals/favorites.js";

const endor = (look) => withLook(sceneList(SCENES), look).find((s) => s.key === "endor").shows;

test("withLook: each look's picture, terminal strength and rail glass, as dress.js sets them", () => {
  assert.deepEqual(endor({ terminal_opacity: 0.45 }), {
    dark: { wall: SCENES.endor.walls.dark, terminal: 0.45, rail: glassTint("endor", false, 0.8, "rail") },
    light: { wall: SCENES.endor.walls.light, terminal: 0.45, rail: glassTint("endor", true, 0.8, "rail") },
  });
  assert.equal(endor({ terminal_opacity: 0.7, glass: 1 }).dark.terminal, 0.7);
  assert.equal(endor({ glass: 1 }).dark.rail, glassTint("endor", false, 1, "rail"));
});

test("withLook: solid bars have no glass, a wallpaper of your own is the picture, and none leaves everything solid", () => {
  assert.equal(endor({ glass: false }).dark.rail, null);
  assert.equal(endor({ wallpaper: "backgrounds/mine.jpg" }).light.wall, "backgrounds/mine.jpg");
  assert.deepEqual(endor({ wallpaper: "" }).dark, { wall: null, terminal: 1, rail: null });
  assert.equal(endor(undefined).dark.terminal, 0.45);
});

test("favorites file: written as a list and read back in order; no file is no favorites, and a damaged one is null", () => {
  const text = favoritesText(["kessel", "endor"]);
  assert.deepEqual(readFavorites(text), ["kessel", "endor"]);
  assert.ok(text.endsWith("\n"));
  assert.deepEqual(readFavorites(null), []);
  for (const bad of ["", "{", "[]", "null", '{"favorites":"x"}']) assert.equal(readFavorites(bad), null);
  assert.deepEqual(readFavorites('{"favorites":["a",1,"a",""]}'), ["a"]);
  assert.deepEqual(favoritesText(null), favoritesText([]));
});
