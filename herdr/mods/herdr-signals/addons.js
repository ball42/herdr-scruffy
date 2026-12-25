// The add-on contract (docs/addons.md). An add-on is a mod listed in the
// config's `addons`; make-layout gives it a 0-px block beside the strip so it
// runs, and it publishes through these shared keys. herdr-signals reads them
// each poll and the rail draws them; with nothing published, nothing shows.
// Pure: no herdr globals, no I/O.
import { SETTLEABLE, settledNow } from "./settle.js";

export const ADDON_KEYS = {
  badges: "kit.addon.badges",
  rows: "kit.addon.rows",
  buttons: "kit.addon.buttons",
  guestButtons: "kit.addon.guestButtons",
  grouped: "kit.addon.grouped",
  stopped: "kit.addon.stopped",
  press: "kit.addon.press",
  runOpen: "kit.addon.runOpen",
  since: "kit.addon.since", // the core's own: when it started
};

const PRESS = "press-";
export const MAX_ROWS = 20;
export const MAX_BUTTONS = 4;
export const MAX_LINES = 20; // per `top` row, apart from MAX_ROWS
const MAX_SHORT = 40;
const MAX_MARK = 4;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => typeof v === "string" && v.length > 0;
/**
 * Only web links, with no whitespace or control characters: a click hands the
 * url to open_url. Any other reader of these urls (a Stream Deck plugin hands
 * them to `open`) should use the same rule; tests/support/addon-urls.json holds the cases.
 */
export function goodLink(v) {
  return typeof v === "string" && /^https?:\/\/[^\s\u0000-\u001f\u007f-\u009f]+$/i.test(v);
}
const link = goodLink;
const shortText = (v) => typeof v === "string" && v.length > 0 && [...v].length <= MAX_SHORT;
const mark = (v) => typeof v === "string" && v.trim().length > 0 && [...v].length <= MAX_MARK;
const optional = (v, ok) => v === undefined || ok(v);

/** A Badge copy, or null when malformed. */
function badge(v) {
  if (!isObj(v) || !text(v.text)) return null;
  if (!optional(v.url, link) || !optional(v.tone, (t) => t === "bright" || t === "dim")) return null;
  if (!optional(v.action, (a) => isObj(a) && text(a.id) && typeof a.tip === "string")) return null;
  if (!optional(v.short, shortText)) return null;
  const out = { text: v.text };
  if (v.short !== undefined) out.short = v.short;
  if (v.url !== undefined) out.url = v.url;
  if (v.tone !== undefined) out.tone = v.tone;
  if (v.action !== undefined) out.action = { id: v.action.id, tip: v.action.tip };
  return out;
}

/** One line under a `top` row: an agent the add-on groups there. */
function line(v) {
  if (!isObj(v) || !text(v.address) || !text(v.text)) return null;
  if (!optional(v.sub, (s) => typeof s === "string") || !optional(v.since, (n) => Number.isFinite(n) && n > 0)) return null;
  const out = { address: v.address, text: v.text };
  if (v.sub) out.sub = v.sub;
  if (v.since !== undefined) out.since = v.since;
  return out;
}

function row(v) {
  if (!isObj(v) || !text(v.id) || !text(v.text)) return null;
  if (!optional(v.sub, (s) => typeof s === "string") || !optional(v.url, link)) return null;
  if (!optional(v.side, shortText) || !optional(v.press, text) || !optional(v.top, (b) => typeof b === "boolean") || !optional(v.lines, Array.isArray) || !optional(v.needs, mark)) return null;
  const out = { id: v.id, text: v.text };
  if (v.sub !== undefined) out.sub = v.sub;
  if (v.url !== undefined) out.url = v.url;
  if (v.side !== undefined) out.side = v.side;
  if (v.press !== undefined) out.press = v.press;
  if (v.top) out.top = true;
  if (v.top && v.needs !== undefined) out.needs = v.needs;
  const lines = v.top ? keepList(v.lines, line, MAX_LINES, "address") : [];
  if (lines.length) out.lines = lines;
  return out;
}

function button(v) {
  if (!isObj(v) || !text(v.id) || !text(v.glyph) || !text(v.label) || typeof v.tip !== "string") return null;
  if (!optional(v.short, shortText) || !optional(v.alert, shortText)) return null;
  const out = { id: v.id, glyph: v.glyph, label: v.label, tip: v.tip };
  if (v.short !== undefined) out.short = v.short;
  if (v.alert !== undefined) out.alert = v.alert;
  return out;
}

/** Up to `max` good entries of `list`, the first with each `key` winning; a throwing entry is dropped. */
function keepList(list, parse, max, key = "id") {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const v of list) {
    if (out.length >= max) break;
    let e = null;
    try { e = parse(v); } catch { e = null; }
    if (e && !seen.has(e[key])) { seen.add(e[key]); out.push(e); }
  }
  return out;
}

/**
 * One key's items, if its envelope ({at, items}) was published at or after
 * `since` (the core's start: shared state outlives a restart, and a terminal
 * address can come back as a different Claude). Else undefined.
 */
function itemsOf(env, since) {
  if (!isObj(env)) return undefined;
  const at = env.at;
  if (typeof at !== "number" || !Number.isFinite(at) || at < since) return undefined;
  return env.items;
}

/**
 * What add-ons published, checked: `raw` is {badges, rows, buttons}, each as
 * read from ADDON_KEYS, an envelope {at, items}. A key stamped before `since`
 * (or without a numeric stamp) counts as empty. Anything malformed is
 * dropped; it never throws.
 * @returns {{badges: {[address: string]: object}, rows: object[], buttons: object[]}}
 */
export function readAddon(raw, since = 0) {
  const out = { badges: {}, rows: [], buttons: [] };
  try {
    if (!isObj(raw)) return out;
    const badges = itemsOf(raw.badges, since);
    if (isObj(badges)) {
      for (const [addr, v] of Object.entries(badges)) {
        if (addr === "__proto__") continue; // JSON.parse makes it an own key; assigning it would swap the prototype
        let b = null;
        try { b = badge(v); } catch { b = null; }
        if (b) out.badges[addr] = b;
      }
    }
    out.rows = keepList(itemsOf(raw.rows, since), row, MAX_ROWS);
    out.buttons = keepList(itemsOf(raw.buttons, since), button, MAX_BUTTONS);
  } catch {
    return { badges: {}, rows: [], buttons: [] };
  }
  return out;
}

/**
 * The Claudes an add-on shows as one group (kit.addon.grouped, {at, items:
 * {[address]: group id}}), checked like readAddon: {[address]: group id}.
 */
export function readGrouped(raw, since = 0) {
  const out = {};
  try {
    const items = itemsOf(raw, since);
    if (!isObj(items)) return out;
    for (const [addr, g] of Object.entries(items)) if (addr !== "__proto__" && shortText(g)) out[addr] = g;
  } catch {
    return {};
  }
  return out;
}

/**
 * The agents an add-on says stopped without finishing (kit.addon.stopped, {at,
 * items: {[address]: {since}}}), checked like readAddon: {[address]: {since}},
 * `since` the epoch ms their turn ended.
 */
export function readStopped(raw, since = 0) {
  const out = {};
  try {
    const items = itemsOf(raw, since);
    if (!isObj(items)) return out;
    for (const [addr, v] of Object.entries(items)) {
      if (addr !== "__proto__" && isObj(v) && typeof v.since === "number" && Number.isFinite(v.since) && v.since > 0) out[addr] = { since: v.since };
    }
  } catch {
    return {};
  }
  return out;
}

/**
 * `agents` with `stopped: {since}` on each one an add-on says stopped without
 * finishing. Only a done or idle agent can have: one that is working or asking
 * again isn't stopped, however late the add-on is to say so. One the user
 * settled (`left`, kit.settle: the card's Leave it) is left alone until its next turn.
 */
export function markStopped(agents, stopped, left = {}) {
  if (!Object.keys(stopped).length) return agents;
  return agents.map((a) => (Object.hasOwn(stopped, a.address) && SETTLEABLE.has(a.status) && !settledNow(left?.[a.address], a.status)
    ? { ...a, stopped: stopped[a.address] } : a));
}

/** How long a guest's offer (strip buttons, opening Run cards) stands without being published again. */
export const GUEST_TTL_MS = 60000;
export const RUN_OPEN_TTL_MS = GUEST_TTL_MS;

/**
 * The strip's add-on buttons: the listed add-on's `own` first, then those of a
 * running mod `addons` doesn't list (kit.addon.guestButtons, {at, items}),
 * MAX_BUTTONS in all, an id already taken dropped. The guest has a key of its own,
 * since a listed add-on owns kit.addon.buttons and each key has one writer. It is
 * judged by its age too: a mod that quits leaves its key behind.
 */
export function withGuestButtons(own, raw, since, now) {
  try {
    if (!isObj(raw) || !(Math.abs(now - raw.at) <= GUEST_TTL_MS)) return own;
    const guests = keepList(itemsOf(raw, since), button, MAX_BUTTONS);
    return [...own, ...guests.filter((g) => !own.some((b) => b.id === g.id))].slice(0, MAX_BUTTONS);
  } catch {
    return own;
  }
}

/**
 * Another mod's offer to open a Claude's Run cards (kit.addon.runOpen, {at,
 * label}), checked: {label}, or null when it's malformed, from before `since`,
 * or stamped over RUN_OPEN_TTL_MS from `now` either way. A mod that quits
 * leaves its key behind, and a clock set back would keep one fresh for good.
 */
export function readRunOpen(raw, since, now) {
  try {
    if (!isObj(raw)) return null;
    const { at, label } = raw;
    if (typeof at !== "number" || !Number.isFinite(at) || at < since || Math.abs(now - at) > RUN_OPEN_TTL_MS) return null;
    return shortText(label) ? { label } : null;
  } catch {
    return null;
  }
}

/** The model with `group` on each grouped Claude's row; the rail and the counts leave those out. */
export function withGroups(model, grouped) {
  if (!Object.keys(grouped).length) return model;
  return { ...model, agents: model.agents.map((a) => (Object.hasOwn(grouped, a.address) ? { ...a, group: grouped[a.address] } : a)) };
}

/**
 * Names with add-on badges: a badged Claude's hint becomes the badge's text,
 * and `rawHint` keeps the hint it had. Addresses not in `names` are ignored.
 */
export function withBadges(names, badges) {
  const out = {};
  for (const [addr, n] of Object.entries(names)) {
    const b = isObj(badges) && Object.hasOwn(badges, addr) ? badges[addr] : null;
    out[addr] = b ? { ...n, hint: b.text, rawHint: n.rawHint ?? n.hint ?? null, badge: b } : n;
  }
  return out;
}

// A mod folder name: no path parts or spaces.
const MOD = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/** One 0-px block per add-on both listed in `addons` and present in `present`, in config order. Never hidden: a hidden block never starts its mod. */
export function addonBlocks(addons, present) {
  if (!Array.isArray(addons) || !Array.isArray(present)) return [];
  const have = new Set(present);
  const out = [];
  for (const name of addons) {
    if (typeof name !== "string" || !MOD.test(name) || !have.has(name) || out.some((b) => b.content.mod === name)) continue;
    out.push({ id: `addon-${name}`, type: "block", size: { px: 0 }, content: { mod: name } });
  }
  return out;
}

/**
 * A copy of `layout` with `blocks` right after the herdr-signals strip, as its
 * siblings (not under the root, where a 0-px block would add a divider). Old
 * add-on blocks are replaced. No strip, no change.
 */
export function withAddons(layout, blocks) {
  const out = JSON.parse(JSON.stringify(layout));
  const parentOf = (n) => {
    if (!isObj(n) || !Array.isArray(n.children)) return null;
    if (n.children.some((c) => isObj(c) && c.id === "signals")) return n;
    for (const c of n.children) { const p = parentOf(c); if (p) return p; }
    return null;
  };
  const parent = parentOf(out);
  if (!parent) return out;
  const kept = parent.children.filter((c) => !(isObj(c) && typeof c.id === "string" && c.id.startsWith("addon-")));
  const at = kept.findIndex((c) => isObj(c) && c.id === "signals") + 1;
  parent.children = [...kept.slice(0, at), ...JSON.parse(JSON.stringify(blocks)), ...kept.slice(at)];
  return out;
}

/** The id a `press-<id>` mod command presses, else null (Herdr passes a mod command only as a string). */
export function pressCommand(c) {
  return typeof c === "string" && c.startsWith(PRESS) && c.length > PRESS.length ? c.slice(PRESS.length) : null;
}

/** A Claude's name on the Discord away card: `name (short)` when its badge has a short, else the name. */
export function cardName(n) {
  const short = n?.badge?.short;
  return short ? `${n.name} (${short})` : n?.name;
}

/**
 * Longest badge text the deck gets, in code points. The deck plugin refuses a
 * text over this, and refuses a whole report over 4096 bytes, which freezes
 * every key, so a longer text is clipped here, never sent whole.
 */
export const MAX_DECK_TEXT = 200;

/** `s` cut to `max` code points, its last one "…" when it was cut. */
function clip(s, max) {
  const cps = [...s];
  return cps.length > max ? `${cps.slice(0, max - 1).join("")}…` : s;
}

/**
 * Longest badge url the deck gets, in UTF-8 bytes (what the deck's 4096-byte
 * limit counts). A link can't be clipped like the text, so a longer one goes as
 * null: the badge still shows, without a link.
 */
export const MAX_DECK_URL = 2048;

/** Whether `s` is over `max` UTF-8 bytes, counted without encoding it. */
function utf8Over(s, max) {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (n > max) return true;
  }
  return false;
}

/** The focused Claude's badge as the Stream Deck gets it: {text, url, short}, nulls for the missing parts. */
export function deckBadge(b) {
  if (!b) return null;
  const url = typeof b.url === "string" && !utf8Over(b.url, MAX_DECK_URL) ? b.url : null;
  return { text: clip(b.text, MAX_DECK_TEXT), url, short: b.short ?? null };
}
