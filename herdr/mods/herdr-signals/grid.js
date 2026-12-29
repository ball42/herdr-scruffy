// The grid view: the current space's Claudes tiled, each tile a kit-pane
// header over its terminal, bordered by attention. Over nine in one space, the
// urgent ones get tiles and the rest become a chip strip; all-spaces tiles everyone. Pure: no herdr globals.

import { GRID_NODE, sceneFor } from "./scenes.js";

const MAX_TILES = 9;
// The picture Herdr's settings show: the one layout has one, in focus or grid.
export const GRID_PREVIEW = "layouts/scruffy.svg";
export function gridPreview() {
  return GRID_PREVIEW;
}
// ponytail: all-spaces tiles everyone, so tiles shrink past ~20 Claudes; cap it if that bites.
const colsFor = (n) => (n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4);
const URGENT = { blocked: 0, done: 1 };
// The same dark and light tones as kit-rail's look.js; needs-you follows the scene (spec.scene).
const DONE = { dark: "#58a6ff", light: "#0969da" };
function border(kind, light, scene, alerts = {}) {
  const tone = light ? "light" : "dark";
  if (kind === "blocked") return { width: 2, color: alerts.needs ?? sceneFor(scene).needs[tone] };
  if (kind === "done") return { width: 1, color: alerts.done ?? DONE[tone] };
  return { width: 1, color: "border" };
}

/** Whether a `#rrggbb` background is light (luminance over half); a copy of look.js's. */
export function isLight(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}

/**
 * @param prevOrder tile addresses from the last layout: tiles already placed
 *   keep their places, so a tile never moves under the user's cursor.
 *   Urgency picks which Claudes get tiles and where newcomers go; a newcomer
 *   whose add-on badge links where a placed tile's does (the same piece of
 *   work) lands right after it.
 * @param spotlight an address to show alone, the rest of the space as cards;
 *   ignored unless that Claude is in `currentSpace`.
 * @param all tile every space's Claudes, not just `currentSpace`'s (kit.gridAll).
 * Pinned Claudes (row `pinned`) come first and always get tiles.
 * @returns {{cols, tiles, chips, cards, spotlight, all}} for `currentSpace`.
 */
export function gridSpec(agents, currentSpace, prevOrder = [], spotlight = null, all = false) {
  const inView = all ? agents : agents.filter((a) => a.space === currentSpace);
  // One on a machine out of reach that Herdr doesn't list has no terminal to tile: it is a chip, or a card on the strip.
  const gone = inView.filter((a) => a.away?.gone);
  const here = inView.filter((a) => !a.away?.gone);
  const spot = here.find((a) => a.address === spotlight);
  if (spot) {
    return { cols: 1, tiles: [spot], chips: [], cards: inView.filter((a) => a !== spot), spotlight: spot.address, all };
  }
  // Stable: pinned, then blocked, then done, then the model's own order.
  const tier = (a) => (a.pinned ? -1 : URGENT[a.attention.kind] ?? 2);
  const ordered = here
    .map((a, i) => ({ a, i }))
    .sort((x, y) => tier(x.a) - tier(y.a) || x.i - y.i)
    .map(({ a }) => a);
  const cap = all ? Infinity : MAX_TILES;
  const picked = ordered.slice(0, cap);
  const placed = (addr) => prevOrder.indexOf(addr);
  const place = (a) => {
    const i = placed(a.address);
    if (i >= 0) return i;
    const key = a.badge?.url;
    const mate = key ? picked.find((b) => b.badge?.url === key && placed(b.address) >= 0) : null;
    return mate ? placed(mate.address) + 0.5 : Infinity;
  };
  const tiles = picked
    .map((a, i) => ({ a, i }))
    .sort((x, y) => place(x.a) - place(y.a) || x.i - y.i)
    .map(({ a }) => a);
  const n = tiles.length;
  return { cols: colsFor(n), tiles, chips: [...ordered.slice(cap), ...gone], cards: [], spotlight: null, all };
}

/**
 * The card strip's height under a spotlight. It never follows the pointer. `plain` has room for a card's name, two
 * lines under it and the row the pointer adds: a card with more words leaves some out (kit-rail strip-lines.js), and
 * only one with more buttons or links than that is taller (`bare` its name and edges, `acts` a row of buttons, `each` a
 * line, `hidden` the row that counts hidden Run cards). `runs` has room for one Run card with its buttons too. A card
 * with a Run card, or one that stopped without finishing, also takes a `line` for each further line under its name and a `pill` for each
 * further row of buttons; a `set` is a numbered set's header, a `gap` its missing steps, and `more` the
 * "+2 more on the rail": the strip draws one Run card and counts the rest (kit-rail stripRuns), so however
 * many there are it stops at `most`: the height of a card with every line and row there is, so none is ever cut
 * off, and only a card that has them makes the strip that tall. The tallest card sets it (kit-rail cell() fixes the line height;
 * tests/strip-height.test.js adds it up). `shown` is launch.js shownRuns: a dismissed Run card takes no room of its own.
 */
export const STRIP = { plain: 104, runs: 148, line: 17, pill: 23, set: 24, gap: 16, more: 21, most: 329, bare: 45.6, acts: 23.3, each: 16.3, hidden: 24.3 };
export function stripHeight(cards, shown = null, now = Date.now()) {
  return Math.max(STRIP.plain, ...(cards ?? []).map((a) => cardHeight(a, shown, now)));
}

/** What one strip card needs (STRIP). */
function cardHeight(a, shown, now) {
  const all = a.runs ?? [];
  const runs = all.filter((r) => !shown || !r.id || shown.has(`${a.address}-${r.id}`));
  const kind = a.attention?.kind;
  const quiet = a.status === "done" || a.status === "idle";
  const compact = quiet && a.app !== "codex" && !String(a.address).includes("/") && typeof a.ctx_left === "number" && a.ctx_left <= COMPACT_AT; // look.js canCompact
  if (!runs.length && !a.stopped) {
    const links = [a.badge?.url || a.badge?.action, a.pr?.state === "OPEN", a.away].filter(Boolean).length;
    const words = [a.hint && !a.badge?.url && !a.badge?.action, kind === "blocked" ? a.ask : a.card && a.ask_text, a.said && !a.away, kind && a.attention.since, a.tool].filter(Boolean).length;
    return Math.max(STRIP.plain, Math.ceil(STRIP.bare + Math.min(links + words, Math.max(links, 2)) * STRIP.each
      + STRIP.acts * (1 + (compact ? 1 : 0) + (a.can_sleep ? 1 : 0)) + (all.length ? STRIP.hidden : 0)));
  }
  const lines = [
    a.hint, a.pr?.state === "OPEN", a.stopped, a.stopped?.words, // stopped: that it did, and its last words
    ...(kind === "blocked" ? [a.ask, !a.stopped && a.attention.since] : [a.card && a.ask_text, kind === "done" && a.said, kind === "done" && a.attention.since, !kind]), // !kind: a tool line comes and goes as it works, so it always counts
  ].filter(Boolean).length;
  const pills = [
    a.stopped,
    compact,
    a.can_sleep, // ☾ Sleep, on a line of its own beside the snooze buttons
    runs.some((r) => resultLost(r.state, now)),
  ].filter(Boolean).length;
  const steps = runs.filter((r) => r.step);
  return Math.min(STRIP.most, (runs.length ? STRIP.runs : STRIP.plain) + Math.max(0, lines - 2) * STRIP.line + pills * STRIP.pill
    + (steps.length ? STRIP.set : 0) + (steps.length && steps.length < steps[0].of ? STRIP.gap : 0) + (runs.length && all.length > 1 ? STRIP.more : 0) + (!runs.length && all.length ? STRIP.pill : 0));
}

const COMPACT_AT = 15; // look.js CTX_CRITICAL: at this much context left a card offers ⟲ compact
/** Whether a run's result didn't reach its agent, so its card has a line with Copy (look.js undelivered). */
const resultLost = (s, now) => Boolean(s?.note) && (s.note.sent === "no" || Boolean(s.ended && now - s.ended > SEND_FOR));

/** What a re-layout depends on; names and hints redraw on their own. */
export function gridSignature(spec) {
  return `${spec.scene ?? "-"}|${spec.needs ?? "-"}|${spec.done ?? "-"}|${spec.light ? "light" : "dark"}|${spec.all ? "all" : "one"}|${spec.cols}|${spec.tiles.map((a) => `${a.address}:${a.attention.kind ?? "-"}`).join(",")}|${spec.chips.length > 0}|${spec.spotlight ?? "-"}|${spec.cards?.length ? spec.strip ?? stripHeight(spec.cards) : false}`;
}

function tile(a, light, scene, alerts) {
  return {
    id: `tile-${a.address}`,
    type: "column",
    border: border(a.attention.kind, light, scene, alerts),
    children: [
      { id: `tile-${a.address}-head`, type: "block", size: { px: 28 }, content: { mod: "kit-pane", props: a.address } },
      { id: `tile-${a.address}-term`, type: "block", content: { terminal: a.address } },
    ],
  };
}

function prune(node, ids) {
  if (!node.children) return;
  node.children = node.children.filter((c) => !ids.has(c.id));
  for (const c of node.children) prune(c, ids);
}

function find(node, id) {
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}

function sizes(node, out = {}) {
  if (node.size && (node.id.startsWith("tile-") || node.id.startsWith("grid-row-"))) out[node.id] = node.size;
  for (const c of node.children ?? []) sizes(c, out);
  return out;
}

function restore(node, kept) {
  if (kept[node.id] && (node.id.startsWith("tile-") || node.id.startsWith("grid-row-"))) node.size = { ...kept[node.id] };
  for (const c of node.children ?? []) restore(c, kept);
}

/**
 * Herdr's layout() folds a one-child column into its child, so a one-row grid
 * comes back without `main`: its row (or a lone tile) sits where main was.
 * Puts an empty `main` back in place of the grid's nodes and returns it, or
 * null when the layout has no grid either.
 */
function refold(node) {
  const kids = node.children ?? [];
  const at = kids.findIndex((c) => GRID_NODE.test(c.id));
  if (at >= 0) {
    const main = { id: "main" };
    if (kids[at].id === "kit-grid" && kids[at].size) main.size = kids[at].size;
    node.children = kids.filter((c) => !GRID_NODE.test(c.id));
    node.children.splice(at, 0, main);
    return main;
  }
  for (const c of kids) {
    const hit = refold(c);
    if (hit) return hit;
  }
  return null;
}

/** Addresses the grid cycles through: pinned first, then the model's order. */
export function gridAddresses(agents, currentSpace, all = false) {
  const here = (all ? agents : agents.filter((a) => a.space === currentSpace)).filter((a) => !a.away?.gone);
  return [...here.filter((a) => a.pinned), ...here.filter((a) => !a.pinned)].map((a) => a.address);
}

/**
 * What a spotlight key does in `view` (kit.view): in the grid it moves the
 * spotlight ({spot: 1 | -1}); anywhere else it is the space key it shadows
 * (global cmd-alt-] / cmd-alt-[ are space.next / space.prev), so
 * layout:scruffy binding it doesn't take space switching away in focus.
 * Null for any other command.
 */
export function spotKey(c, view) {
  if (c !== "spot-next" && c !== "spot-prev") return null;
  const dir = c === "spot-next" ? 1 : -1;
  if (view === "grid") return { spot: dir };
  return { run: dir === 1 ? "space.next" : "space.prev" };
}

/**
 * The next (dir > 0) or previous address after `current`, wrapping around.
 * `list` is addresses, rows with `address`, or a spec ({tiles, chips, cards}).
 * Unknown or null `current` starts at the first.
 */
export function spotNext(list, current, dir = 1) {
  const items = Array.isArray(list) ? list : [...list.tiles, ...(list.cards ?? []), ...list.chips];
  const addrs = items.map((x) => (typeof x === "string" ? x : x.address));
  if (!addrs.length) return null;
  const i = addrs.indexOf(current);
  if (i < 0) return addrs[0];
  const step = dir === "prev" || dir < 0 ? -1 : 1;
  return addrs[(i + step + addrs.length) % addrs.length];
}

// A landing request older than this is dropped: the grid switch it was for
// never happened, and a later cmd-shift-g shouldn't act on it.
const LANDING_TTL_MS = 5000;

/**
 * Where a focus-view rail click lands once the grid is built. `req` is
 * {address, at, spot} from shared "kit.gridFocus"; `tiles` are the grid's tile
 * addresses. "wait" until the model has moved to the Claude's space (the
 * rail focused it, which switches spaces); "focus" its tile; "spotlight" it
 * when it has no tile (focus on an untiled terminal would leave the grid) or
 * the request asks for that (`spot`);
 * "drop" a request that is stale or names a Claude that is gone.
 */
export function gridLanding(req, agents, currentSpace, all, tiles, now) {
  if (!req || now - req.at > LANDING_TTL_MS) return "drop";
  const a = agents.find((x) => x.address === req.address);
  if (!a) return "drop";
  if (!all && a.space !== currentSpace) return "wait";
  return !req.spot && tiles.includes(req.address) ? "focus" : "spotlight";
}

/**
 * Whether to send the keyboard to a Claude's terminal now: the rail asked
 * (shared "kit.land" {address, space, grid, at}, kit-rail/land.js) after a card
 * click. `st` is {space, view}: the shown space and the view. Returns the
 * address once its space is shown (and the grid, when the click opened it),
 * "drop" for a request older than LANDING_TTL_MS, or null to wait.
 */
export function landPick(want, st, now) {
  if (!want?.address) return null;
  if (now - want.at > LANDING_TTL_MS) return "drop";
  if (want.space && st.space !== want.space) return null;
  if (want.grid && st.view !== "grid") return null;
  return want.address;
}

/**
 * Whether Herdr reports the keyboard on `address`: `f` is focused(). In the
 * grid the Claude is a layout terminal block, which focused() reports with no
 * pane; with a pane set the keyboard is on the model pane behind the grid.
 */
export function landed(f, address, view) {
  return f?.terminal === address && (view !== "grid" || f.pane == null);
}

/**
 * One landing check once landPick has named `pick`: whether to send
 * pane.focus again, and whether the request is done. `mem` is
 * {tries, from, afterTile}: sends so far, the terminal focused() named at the
 * first send, and sends since that space's tiles were published. `st` is
 * {f, view, tiled, blocked, maxTries}: focused(), the view, whether the published
 * grid tiles this space with `pick` in it, whether a kit dialog holds the
 * keyboard, and the send cap. Returns {send, done, mem}.
 *   done: it landed; a dialog is up; the person is on a terminal that is
 *         neither the target nor where they came from (a null or stale reading
 *         is not moving on); the cap is hit; or two sends went out after the tile.
 */
export function landStep(pick, st, mem) {
  const m = mem ?? { tries: 0, from: null, afterTile: 0 };
  const t = st.f?.terminal ?? null;
  const movedOn = m.tries > 0 && t !== null && t !== pick && t !== m.from;
  if (landed(st.f, pick, st.view) || st.blocked || movedOn || m.tries >= st.maxTries || m.afterTile >= LAND_AFTER_TILE) {
    return { send: false, done: true, mem: m };
  }
  return {
    send: true, done: false,
    mem: { tries: m.tries + 1, from: m.tries === 0 ? t : m.from, afterTile: m.afterTile + (st.tiled ? 1 : 0) },
  };
}

/** Sends allowed once the space's tiles are published: the re-tile race is over by then. */
const LAND_AFTER_TILE = 2;

/**
 * Returns a copy of `base` with the grid for `spec` in a `kit-grid` node where `main` was. Tiles and
 * rows keep the `size` they have in `base` (matched by id), so a tile the user
 * resized survives a re-tile.
 */
export function gridLayout(base, spec) {
  // Herdr's mod runtime has no structuredClone; layouts are plain JSON.
  const out = JSON.parse(JSON.stringify(base));
  out.preview = gridPreview();
  const kept = sizes(out);
  // The grid is for terminals. layout() can collapse the hidden `panel`
  // column into `panel-body` and lose `hidden`, so drop both outright.
  prune(out, new Set(["panel", "panel-body"]));
  const main = find(out, "main") ?? refold(out);
  if (!main) throw new Error("layout has no node with id 'main'");
  // The grid node takes main's place rather than sitting inside it, and a
  // tile header's props is its bare address: Herdr refuses a layout.set
  // argument nested more than 16 levels deep (tests/grid.test.js pins it).
  // On Herdr's newer main layout main is in the "sheet" with the panel. With the panel gone the
  // grid takes the sheet's place, one level up, or it would be 17 deep (tests/sheet-base.test.js).
  const sheet = find(out, "sheet");
  const slot = sheet?.children?.length === 1 && sheet.children[0] === main ? sheet : main;
  const keep = slot.size;
  for (const k of Object.keys(slot)) delete slot[k];
  slot.id = "kit-grid";
  if (keep) slot.size = keep;
  if (!spec.tiles.length) {
    slot.type = "block";
    slot.content = { mod: "kit-rail" };
    return out;
  }
  const rows = [];
  for (let i = 0; i < spec.tiles.length; i += spec.cols) {
    rows.push({ id: `grid-row-${rows.length}`, type: "row", children: spec.tiles.slice(i, i + spec.cols).map((a) => tile(a, spec.light, spec.scene, { needs: spec.needs, done: spec.done })) });
  }
  if (spec.cards?.length) {
    rows.push({ id: "grid-cards", type: "block", size: { px: spec.strip ?? stripHeight(spec.cards) }, content: { mod: "kit-rail", props: { strip: true } } });
  }
  if (spec.chips.length) {
    rows.push({ id: "grid-chips", type: "block", size: { px: 30 }, content: { mod: "kit-rail", props: { compact: true } } });
  }
  slot.type = "column";
  slot.children = rows;
  restore(slot, kept);
  return out;
}

/**
 * Whether to hand the grid back to the focus view. The grid shows only
 * Claudes, so a new tab, or focus on a terminal with no tile, would be
 * invisible there. `now` is {space, tabs, terminal, tiles, all}. The first
 * call after entering (prev null) and a space switch only record. In all-spaces
 * mode `tabs` holds every space's tabs, so a space switch is not special (every
 * tab is already known); flipping the mode only records.
 */
export function gridLeave(prev, now) {
  const all = !!now.all;
  const state = { space: now.space, tabs: now.tabs, terminal: now.terminal, all };
  if (!prev || prev.all !== all || (!all && prev.space !== now.space)) return { leave: false, state };
  const newTab = now.tabs.some((t) => !prev.tabs.includes(t));
  const moved = now.terminal !== prev.terminal && now.terminal !== null && !now.tiles.includes(now.terminal);
  return { leave: newTab || moved, state };
}
