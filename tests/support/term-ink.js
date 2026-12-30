// What a day theme's terminal words read like over its scene's picture, and which of them can be taken for another.
// Every function takes a theme file and gives a list of faults, empty when there are none, so any scene's theme can be
// held to the same numbers.
import { contrast, deltaE, deltaESim, deuteranope, mix } from "../../herdr/mods/herdr-signals/colour.js";
import { DEFAULT_LOOK } from "../../herdr/mods/herdr-signals/dress.js";

const NAMES = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];
export const slotName = (i) => (i === 8 ? "grey" : (i > 8 ? "bright " : "") + NAMES[i % 8]);

/** The ground of a terminal word over one patch of the picture: the theme's background is a see-through fill over it. */
export const ground = (theme, patch) => mix(patch, theme.background, DEFAULT_LOOK.terminal_opacity);

/** Least contrast over the middle patch by day, by slot. Slot 0 is left out: black is the text's own colour. */
export const DAY_MID = { 1: 4.5, 2: 4.5, 3: 4.5, 4: 4.5, 5: 4.5, 6: 4.5, 7: 3, 8: 4.5, 9: 4.5, 10: 4.5, 11: 4.5, 12: 3, 13: 3, 14: 3, 15: 3 };
/** Least contrast over the darkest patch by day, for the words above that are held to 4.5:1 (grey is quiet by design). */
export const DAY_DARK = 3;
/** Least lightness contrast between red and green, to the eye and with deuteranopia. */
export const RED_GREEN = 1.2;
/** Least distance (deltaESim) between two words of different meaning. */
export const APART = 5;
/** Least distance (deltaE) between a colour and its bright twin. */
export const TWIN = 2.9;

const pair = ({ ansi }, i, j) => `${slotName(i)} ${ansi[i]} and ${slotName(j)} ${ansi[j]}`;

/** Words too faint over the picture by day. `under` is the picture's entry in luma.json. */
export function faintByDay(theme, under) {
  const faults = [];
  const check = (i, patch, least) => {
    const c = contrast(theme.ansi[i], ground(theme, under[patch]));
    if (c < least) faults.push(`${slotName(i)} ${theme.ansi[i]} is ${c.toFixed(2)}:1 over the ${patch} patch, not ${least}:1`);
  };
  for (const [i, least] of Object.entries(DAY_MID).map(([i, n]) => [Number(i), n])) {
    check(i, "mid", least);
    if (least >= 4.5 && i !== 8) check(i, "dark", DAY_DARK);
  }
  return faults;
}

const bytes = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** `top` laid over `base` at `a`, as Herdr draws it: on the screen's own values (a test window's shot gave them back). */
const laid = (top, base, a) => { const t = bytes(top); return "#" + bytes(base).map((v, i) => Math.round(t[i] * a + v * (1 - a)).toString(16).padStart(2, "0")).join(""); };

/**
 * Words too faint in a pane without the keyboard, which Herdr veils: the theme's background laid over the whole pane at
 * `veil`. Body text is held to 4.5:1 and the six colours to 3:1, over the middle patch; black, white and grey, and the
 * bright ones by day, are quiet there without a veil too.
 */
export function faintUnderVeil(theme, under, veil) {
  const { background: bg, foreground, ansi } = theme;
  const behind = laid(bg, laid(bg, under.mid, DEFAULT_LOOK.terminal_opacity), veil);
  return [["text", foreground, 4.5], ...[1, 2, 3, 4, 5, 6].map((i) => [slotName(i), ansi[i], 3])]
    .map(([name, c, least]) => [name, c, least, contrast(laid(bg, c, veil), behind)])
    .filter(([, , least, c]) => c < least)
    .map(([name, c, least, got]) => `${name} ${c} is ${got.toFixed(2)}:1 under the veil, not ${least}:1`);
}

/** Red and green words as light as each other, which leaves only their hue to tell them apart. */
export function redLikeGreen(theme) {
  const faults = [];
  for (const [r, g] of [[1, 2], [9, 10]]) {
    const [red, green] = [theme.ansi[r], theme.ansi[g]];
    for (const [how, c] of [["", contrast(red, green)], [" with deuteranopia", contrast(deuteranope(red), deuteranope(green))]]) {
      if (c < RED_GREEN) faults.push(`${pair(theme, r, g)} differ in lightness by ${c.toFixed(2)}:1${how}, not ${RED_GREEN}:1`);
    }
  }
  return faults;
}

const near = (theme, pairs) => pairs
  .map(([i, j]) => [i, j, deltaESim(theme.ansi[i], theme.ansi[j])])
  .filter(([, , d]) => d < APART)
  .map(([i, j, d]) => `${pair(theme, i, j)} are ${d.toFixed(1)} apart with deuteranopia, not ${APART}`);

/** Red words that can be taken for yellow ones. */
export const redLikeYellow = (theme) => near(theme, [[1, 3], [9, 11]]);

/** Blue words, green ones among them (a blue too, in this kit), that can be taken for each other, for magenta or for cyan ones. */
export const blueLikeOthers = (theme) => near(theme, [[4, 2], [4, 5], [4, 6], [2, 5], [12, 14]]);

/** Colours that look the same as their bright twin. */
export const sameAsBright = ({ ansi }) => [1, 2, 3, 4, 5, 6, 7]
  .filter((i) => deltaE(ansi[i], ansi[i + 8]) < TWIN)
  .map((i) => `${pair({ ansi }, i, i + 8)} are ${deltaE(ansi[i], ansi[i + 8]).toFixed(1)} apart, not ${TWIN}`);
