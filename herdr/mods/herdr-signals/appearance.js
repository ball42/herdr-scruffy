// Herdr's own light/dark setting: settings.json's `appearance` is "light" or
// "dark", and absent means the system's. Herdr's Settings screen (Look,
// Appearance) edits the same key the same way, so the picker's row and that
// screen always agree. A layout's choices (options.js) are kept in the same
// file, under layouts.<layout>, and the kit's own buttons for them write there. Pure: no herdr globals, no I/O.

export const APPEARANCES = ["system", "light", "dark"];

const BAD = "herdr-signals: Herdr's settings.json isn't valid JSON: fix it first";

/** settings.json's text as an object ({} for no file), or null when it isn't one. */
function parse(text) {
  if (text === null || text === undefined) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** {mode, problem} from settings.json's text (null when there is no file). */
export function readAppearance(text) {
  const v = parse(text);
  if (!v) return { mode: "system", problem: BAD };
  return { mode: v.appearance === "light" || v.appearance === "dark" ? v.appearance : "system", problem: null };
}

/**
 * {text, problem}: settings.json's new text with only `appearance` changed to
 * `mode`. A null text means write nothing: it is already so, the mode is
 * unknown, or the file is bad.
 */
export function setAppearance(text, mode) {
  const v = parse(text);
  if (!v) return { text: null, problem: BAD };
  if (!APPEARANCES.includes(mode)) return { text: null, problem: null };
  const next = { ...v };
  if (mode === "system") delete next.appearance;
  else next.appearance = mode;
  if (next.appearance === v.appearance) return { text: null, problem: null };
  return { text: JSON.stringify(next, null, 2) + "\n", problem: null };
}

/**
 * {text, problem}: settings.json's new text with only `layout`'s choice `key` set to `value`, as Herdr's Settings
 * saves it. A null text means write nothing: it is already so, or the file is bad.
 */
export function setLayoutOption(text, layout, key, value) {
  const v = parse(text);
  const isMap = (x) => x === undefined || (x !== null && typeof x === "object" && !Array.isArray(x));
  if (!v || !isMap(v.layouts) || !isMap(v.layouts?.[layout])) return { text: null, problem: BAD };
  if (v.layouts?.[layout]?.[key] === value) return { text: null, problem: null };
  return { text: JSON.stringify({ ...v, layouts: { ...v.layouts, [layout]: { ...v.layouts?.[layout], [key]: value } } }, null, 2) + "\n", problem: null };
}
