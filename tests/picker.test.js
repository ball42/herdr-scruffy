// kit-scenes/picker.js: the list, its search and favorites, the cursor and the sizes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { SCENES, sceneList } from "../herdr/mods/herdr-signals/scenes.js";
import {
  BODY, LIST_H, PANE, RIGHT, ROW_H, SPLIT, appearanceChoices, dialogSize, favoritesOf, move, nowOn, orderTiles, pickFor, rotateChoices, sceneRows, spokenRow, tileInputs, toggleFavorite, typedQuery,
} from "../herdr/mods/kit-scenes/picker.js";

const keys = Object.keys(SCENES);
const tile = (key, status) => ({ key, label: key[0].toUpperCase() + key.slice(1), thumbs: { dark: "d", light: "l" }, needs: { dark: "#111111", light: "#222222" }, ...(status ? { status } : {}) });
const core = tileInputs(sceneList(SCENES));
/** The list as text: "# heading" or a scene's key. */
const said = (r) => r.rows.map((x) => (x.head ? `# ${x.head}` : x.tile.key));

test("sceneList: every scene's thumbnails exist on disk and carry its needs colours", () => {
  const list = sceneList(SCENES);
  assert.equal(list.length, 18);
  for (const s of list) {
    for (const t of [s.thumbs.dark, s.thumbs.light]) {
      assert.match(t, /^backgrounds\/thumbs\/[\w-]+\.jpg$/);
      assert.ok(existsSync(new URL(`../herdr/${t}`, import.meta.url)), t);
    }
    assert.deepEqual(s.walls, SCENES[s.key].walls, "the update dialog's header");
    assert.deepEqual(s.theme, SCENES[s.key].theme, "the preview's colours");
    assert.deepEqual(s.needs, SCENES[s.key].needs);
  }
});

test("tileInputs: skips entries that aren't scenes and never throws; trial before declined", () => {
  assert.deepEqual(tileInputs(null), []);
  assert.deepEqual(tileInputs([null, {}, { key: "x" }]), []);
  assert.deepEqual(core.map((t) => t.key), keys);
  assert.deepEqual(tileInputs([tile("a", "declined"), tile("b", "trial"), tile("c")]).map((t) => t.key), ["b", "c", "a"]);
  assert.deepEqual(orderTiles([tile("x"), tile("y")]).map((t) => t.key), ["x", "y"]);
});

test("sceneRows: with no favorites, every scene in catalog order under one heading", () => {
  const r = sceneRows(core, [], "");
  assert.deepEqual(said(r), ["# All scenes", ...keys]);
  assert.deepEqual(r.keys, keys);
});

test("sceneRows: favorites come first in the order they were starred, then the rest in catalog order, each scene once", () => {
  const r = sceneRows(core, ["kessel", "endor", "naboo"], "");
  const rest = keys.filter((k) => !["kessel", "endor", "naboo"].includes(k));
  assert.deepEqual(said(r), ["# ★ Favorites", "kessel", "endor", "naboo", "# Other scenes", ...rest]);
  assert.equal(r.keys.length, 18);
  assert.deepEqual(r.rows.filter((x) => x.fav).map((x) => x.tile.key), ["kessel", "endor", "naboo"]);
});

test("sceneRows: a favorite that is no longer a scene is left out of the list", () => {
  assert.deepEqual(said(sceneRows([tile("a"), tile("b")], ["gone", "b"], "")), ["# ★ Favorites", "b", "# Other scenes", "a"]);
  assert.deepEqual(said(sceneRows([tile("a")], ["gone"], "")), ["# All scenes", "a"]);
});

test("sceneRows: an overlay's scenes follow under their own heading, and can be favorites", () => {
  const tiles = tileInputs([tile("a"), tile("no", "declined"), tile("t", "trial"), tile("b")]);
  assert.deepEqual(said(sceneRows(tiles, [], "")), ["# All scenes", "a", "b", "# More scenes", "t", "no"]);
  assert.deepEqual(said(sceneRows(tiles, ["t"], "")), ["# ★ Favorites", "t", "# Other scenes", "a", "b", "# More scenes", "no"]);
});

test("sceneRows: the search matches names in any case, every word of it, and keeps favorites first", () => {
  assert.deepEqual(sceneRows(core, [], "  BE ").keys, ["bespin", "asteroid-belt"]);
  assert.deepEqual(sceneRows(core, ["asteroid-belt"], "be").keys, ["asteroid-belt", "bespin"]);
  assert.deepEqual(sceneRows(core, [], "belt ast").keys, ["asteroid-belt"]);
  assert.deepEqual(sceneRows(core, [], "yavin 4").keys, ["yavin"]);
  assert.deepEqual(sceneRows(core, ["endor"], "zzz"), { rows: [], keys: [] });
  assert.deepEqual(sceneRows(core, [], "   ").keys, keys);
});

test("move: up and down step and stop at the ends; home, end and the page keys jump", () => {
  assert.equal(move(keys, keys[0], "down"), keys[1]);
  assert.equal(move(keys, keys[1], "up"), keys[0]);
  assert.equal(move(keys, keys[0], "up"), keys[0]);
  assert.equal(move(keys, keys[17], "down"), keys[17]);
  assert.equal(move(keys, keys[3], "home"), keys[0]);
  assert.equal(move(keys, keys[3], "end"), keys[17]);
  assert.equal(move(keys, keys[0], "pagedown"), keys[10]);
  assert.equal(move(keys, keys[12], "pagedown"), keys[17]);
  assert.equal(move(keys, keys[12], "pageup"), keys[2]);
  assert.equal(move(keys, keys[3], "x"), keys[3]);
  assert.equal(move([], "endor", "down"), "endor", "an empty list moves nothing");
  assert.equal(move(keys, "gone", "down"), keys[0]);
});

test("nowOn: the cursor stays on its scene while it is listed, else goes to the first match", () => {
  assert.equal(nowOn(["a", "b"], "b"), "b");
  assert.equal(nowOn(["a", "b"], "c"), "a");
  assert.equal(nowOn([], "c"), "c", "no match: the preview keeps its scene");
});

test("favorites: starring adds at the end, starring again takes it out, and the list given is left alone", () => {
  const was = ["a"];
  assert.deepEqual(toggleFavorite(was, "b"), ["a", "b"]);
  assert.deepEqual(toggleFavorite(["a", "b"], "a"), ["b"]);
  assert.deepEqual(was, ["a"]);
  assert.deepEqual(toggleFavorite(null, "a"), ["a"]);
  assert.deepEqual(favoritesOf(["a", 3, "a", "", null, "b"]), ["a", "b"]);
  assert.deepEqual(favoritesOf("a"), []);
});

test("pickFor: a pick asks for the scene's own pair, never a pinned look", () => {
  assert.equal(pickFor("endor"), "endor:auto");
  assert.equal(pickFor(null), null);
});

test("spokenRow: the name, then what is true of it; the row the keyboard is on says which pictures show", () => {
  const t = tile("endor");
  assert.equal(spokenRow(t, {}), "Endor");
  assert.equal(spokenRow(t, { fav: true, shown: true }), "Endor, favorite, shown now");
  assert.equal(spokenRow(t, { here: true, day: false }), "Endor, night pictures");
  assert.equal(spokenRow(tile("lab", "declined"), { here: true, day: true, shown: true }), "Lab, declined, shown now, day pictures");
});

test("dialogSize: the size the picker had, inside a half-screen window on a 1728 px wide screen, and its parts fit it", () => {
  const { width, height } = dialogSize();
  assert.deepEqual({ width, height }, { width: 834, height: 500 });
  assert.ok(width <= 1728 / 2 - 16);
  assert.equal(SPLIT.left + SPLIT.gap + RIGHT + 2 * SPLIT.pad, width);
  assert.ok(BODY.left <= height && BODY.right <= height, `${BODY.left} and ${BODY.right} px`);
  assert.ok(Math.floor(LIST_H / ROW_H) >= 11, "eleven scenes show without scrolling");
  assert.ok(PANE.h >= 160, "a large picture");
});

test("picker: the Appearance and Rotate rows' choices, the config's own interval last", () => {
  assert.deepEqual(appearanceChoices().map((c) => [c.key, c.label]), [["system", "Follow Mac"], ["light", "Light"], ["dark", "Dark"]]);
  const fixed = [["off", "Off"], ["hourly", "Hourly"], ["4h", "Every 4 hours"], ["daily", "Daily"]];
  assert.deepEqual(rotateChoices(0).map((c) => [c.key, c.label]), fixed);
  assert.deepEqual(rotateChoices(undefined).map((c) => [c.key, c.label]), fixed);
  assert.deepEqual(rotateChoices(45).map((c) => [c.key, c.label]), [...fixed, ["custom", "Every 45 min"]]);
});

test("typedQuery: a character joins the search, backspace takes one off, and a chord or a named key types nothing", () => {
  assert.equal(typedQuery("cr", "a", "a"), "cra");
  assert.equal(typedQuery("", "shift-c", "C"), "C");
  assert.equal(typedQuery("small", "space", " "), "small ");
  assert.equal(typedQuery("", "space", " "), null, "a first space finds nothing");
  assert.equal(typedQuery("cr", "backspace", undefined), "c");
  assert.equal(typedQuery("", "backspace", undefined), null);
  for (const [k, c] of [["cmd-a", "a"], ["alt-r", "®"], ["ctrl-n", "n"], ["left", undefined], ["left", "left"], ["f5", "f5"]]) assert.equal(typedQuery("x", k, c), null, k);
});
