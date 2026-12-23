// Words on the glass bars (the tab bar, the sidebar, the status bar): over a scene's picture each bar is
// a see-through tint (glass.js), so what is behind a word can be any colour between the tint laid over
// black and the tint laid over white. This takes a theme's quiet and state colours toward its text colour
// just as far as they need to read 4.5:1 on both, plain and with the pointer on them.
// herdr-signals' copy is the source; kit-tabs and kit-spaces hold the same file, since a mod can't
// import from another's folder (tests/look.test.js). Pure.

const hex6 = (h) => typeof h === "string" && /^#[0-9a-fA-F]{6}$/.test(h);
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (cs) => "#" + cs.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
const luminance = (h) => {
  const [r, g, b] = channels(h).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** `top` (#rrggbb or #rrggbbaa) laid over the solid `base` at `opacity`; null when it isn't a colour. */
const over = (top, base, opacity = 1) => {
  if (typeof top !== "string" || !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(top)) return null;
  const a = (top.length === 9 ? parseInt(top.slice(7, 9), 16) / 255 : 1) * opacity;
  const t = channels(top);
  return toHex(channels(base).map((v, i) => t[i] * a + v * (1 - a)));
};

/** How strongly the current space's row is tinted with the accent (kit-spaces current()). */
export const CURRENT_TINT = 0.14;

/** The background of the layout node `id` in `root` (layout()): a bar's glass tint, or null. */
export function tintOf(root, id) {
  if (!root || typeof root !== "object") return null;
  if (root.id === id) return root.background ?? null;
  for (const c of root.children ?? []) {
    const hit = tintOf(c, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * The colours a bar can be behind its words. A solid bar is the theme's chrome; over a picture chrome is
 * clear (dress.js) and the bar is `tint` over anything from black to white.
 */
export function barFills(t, tint) {
  if (hex6(t?.chrome)) return [t.chrome];
  const ends = ["#000000", "#ffffff"].map((picture) => over(tint, picture)).filter(Boolean);
  return ends.length ? ends : [t?.background].filter(hex6);
}

const INKED = ["muted", "dim", "blocked", "done", "ansi1", "ansi2"];
const made = new Map(); // the last few answers: a bar draws often, its colours change seldom

/**
 * `t` with its quiet and state colours made to read on a bar with this `tint` (tintOf). `current` adds the
 * current space's accent under the words, and `needs` a colour to ink the same way, as `needsInk`.
 */
export function barTheme(t, tint, { current = false, needs = null } = {}) {
  const from = { ...Object.fromEntries(INKED.map((k) => [k, t?.[k]])), needsInk: needs };
  const key = JSON.stringify([tint, t?.chrome, t?.background, t?.foreground, t?.hover, t?.accent, current, from]);
  let inks = made.get(key);
  if (!inks) {
    const bare = barFills(t, tint);
    const under = current && hex6(t?.accent) ? bare.map((f) => over(t.accent, f, CURRENT_TINT)) : bare;
    const fills = [...under, ...under.map((f) => over(t?.hover, f)).filter(Boolean)];
    inks = Object.fromEntries(Object.entries(from).filter(([, c]) => c != null).map(([k, c]) => [k, readable(c, t?.foreground, fills)]));
    if (made.size >= 16) made.clear();
    made.set(key, inks);
  }
  return { ...t, ...inks };
}

/** `c`, taken a twentieth at a time toward `fg` until it reads 4.5:1 on every one of `fills`; `fg` when nothing short of it does. */
function readable(c, fg, fills) {
  if (!hex6(c) || !hex6(fg)) return c;
  const [a, b] = [channels(c), channels(fg)];
  for (let i = 0; i < 20; i++) {
    const ink = i === 0 ? c : toHex(a.map((v, n) => v + (b[n] - v) * (i / 20)));
    if (fills.every((f) => ratio(ink, f) >= 4.5)) return ink;
  }
  return fg;
}
