// kit-scenes' pure logic: the list with its search and favorites, the cursor, and the dialog's sizes. No herdr
// globals here; main.js draws and wires it, and preview.js draws a scene's day and night.

/**
 * Everything a row and the preview draw, worked out once from kit.scenes (main.js does this in init, never in
 * render). Entries that aren't a scene are skipped. An overlay's scene is the one that carries a `status`.
 */
export function tileInputs(scenes) {
  if (!Array.isArray(scenes)) return [];
  return orderTiles(scenes
    .filter((s) => s && typeof s.key === "string" && typeof s.label === "string" && s.thumbs && s.needs)
    .map((s) => ({
      key: s.key,
      label: s.label,
      thumbs: { dark: s.thumbs.dark, light: s.thumbs.light },
      needs: { dark: s.needs.dark, light: s.needs.light },
      glyph: s.glyph ?? s.asks ?? "",
      theme: s.theme ?? null,
      walls: s.walls ?? null,
      shows: s.shows ?? null,
      ...(typeof s.status === "string" ? { status: s.status } : {}),
    })));
}

/** Declined tiles after the rest (core's and trial ones), each group in its own order. */
export function orderTiles(tiles) {
  return [...tiles.filter((t) => t.status !== "declined"), ...tiles.filter((t) => t.status === "declined")];
}

/** A list of scene keys as kept: strings only, each once. */
export const favoritesOf = (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === "string" && k !== ""))] : []);

/** The favorites with `key` starred, at the end, or no longer starred. */
export function toggleFavorite(favorites, key) {
  const list = favoritesOf(favorites);
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

/**
 * The list as drawn: {rows, keys}. A row is {head} or {tile, fav}; `keys` are the scenes' alone, in the same
 * order, for the cursor. The favorites come first in the order they were starred, then the rest of the catalog
 * in its own order, then an overlay's scenes. `query` keeps the names that have every word of it.
 */
export function sceneRows(tiles, favorites, query) {
  const wanted = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hits = tiles.filter((t) => wanted.every((w) => t.label.toLowerCase().includes(w)));
  const favs = favoritesOf(favorites).map((k) => hits.find((t) => t.key === k)).filter(Boolean);
  const rest = hits.filter((t) => !favs.includes(t));
  const groups = [
    ["★ Favorites", favs],
    [favs.length ? "Other scenes" : "All scenes", rest.filter((t) => t.status === undefined)],
    ["More scenes", rest.filter((t) => t.status !== undefined)],
  ].filter(([, list]) => list.length);
  return {
    rows: groups.flatMap(([head, list]) => [{ head }, ...list.map((tile) => ({ tile, fav: favs.includes(tile) }))]),
    keys: groups.flatMap(([, list]) => list.map((t) => t.key)),
  };
}

const PAGE = 10; // rows a page key moves

/** The scene a cursor key goes to from `at`: it stops at the ends. Another key, or an empty list, moves nothing. */
export function move(keys, at, key) {
  const last = keys.length - 1;
  const i = keys.indexOf(at);
  const to = { up: i - 1, down: i + 1, pageup: i - PAGE, pagedown: i + PAGE, home: 0, end: last }[key];
  return to === undefined || last < 0 ? at : keys[Math.max(0, Math.min(last, to))];
}

/** The scene the cursor is on once the list has changed: the same one, else the first; with none listed it stays. */
export const nowOn = (keys, at) => (keys.includes(at) ? at : keys[0] ?? at);

/** What a pick asks herdr-signals for: ":auto" is the scene's own pair, so its look follows Herdr's appearance whichever one is previewed. */
export const pickFor = (key) => (key ? `${key}:auto` : null);

/** A row as a screen reader says it. The selected one ends with the pictures being shown. */
export function spokenRow(tile, { fav = false, shown = false, here = false, day = false }) {
  return [tile.label, fav && "favorite", tile.status === "declined" && "declined", shown && "shown now", here && (day ? "day pictures" : "night pictures")].filter(Boolean).join(", ");
}

/** The Appearance row: Herdr's own light/dark setting (kit.appearance). */
export function appearanceChoices() {
  return [{ key: "system", label: "Follow Mac" }, { key: "light", label: "Light" }, { key: "dark", label: "Dark" }];
}

/** The Rotate row (kit.rotate): the presets, then the config's own interval when it has one. */
export function rotateChoices(minutes) {
  return [
    { key: "off", label: "Off" }, { key: "hourly", label: "Hourly" }, { key: "4h", label: "Every 4 hours" }, { key: "daily", label: "Daily" },
    ...(minutes > 0 ? [{ key: "custom", label: `Every ${minutes} min` }] : []),
  ];
}

/**
 * The search after a key outside its box, or null for a key that types nothing: a character joins it (never a first
 * space), backspace takes the last one off. As in the jump picker and the key sheet, a chord types nothing.
 */
export function typedQuery(query, keystroke, char) {
  if (keystroke === "backspace") return query === "" ? null : [...query].slice(0, -1).join("");
  if (typeof char !== "string" || [...char].length !== 1 || char < " " || /^(ctrl|cmd|alt)-/.test(keystroke)) return null;
  return char === " " && query === "" ? null : query + char;
}

// The sizes, in px. 834 wide fits a half-screen window on a 1728 px wide screen (mods can't read the window's width).
const SIZE = { width: 834, height: 500 };
/** The two columns: the dialog's padding, the list's width and the space between them. */
export const SPLIT = { pad: 16, left: 236, gap: 16 };
export const RIGHT = SIZE.width - 2 * SPLIT.pad - SPLIT.left - SPLIT.gap;
export const TITLE_H = 28;
export const FIND_H = 30;
export const GAP = 8;
export const ROW_H = 32;
export const THUMB = { w: 44, h: 25 };
export const LIST_H = SIZE.height - 2 * SPLIT.pad - TITLE_H - FIND_H - 2 * GAP;
export const HEAD_H = 28; // the scene's name and its buttons
export const PANE = { w: RIGHT, h: 166 }; // one look of the preview
export const SETTING = 28; // the Appearance row, and the Rotate row
export const HINT_H = 20;
/** Each column's height in the dialog. */
export const BODY = {
  left: 2 * SPLIT.pad + TITLE_H + FIND_H + 2 * GAP + LIST_H,
  right: 2 * SPLIT.pad + HEAD_H + 2 * PANE.h + 3 * GAP + 2 * SETTING + HINT_H,
};

/** The dialog's exact content size in px. */
export const dialogSize = () => ({ ...SIZE });
