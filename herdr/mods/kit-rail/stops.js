// The rail's Tab stops. Every row and button takes a focus handle from here by its id, so the keyboard
// belongs to "alpha's row" or "alpha's Copy" and not to a place in the list: rows can reorder and a row
// can change shape under it. The handles are made once, in the view's init, and lent out as elements are
// drawn. Pure: the view passes the function that makes one.

/** More than a full rail draws; past it a button is still a Tab stop, only one the rail can't follow. */
export const HANDLES = 320;

export const rowId = (address) => `row:${address}`;

export class Stops {
  constructor(make, size = HANDLES) {
    this.free = Array.from({ length: size }, make);
    this.gone = []; // handles of elements no longer drawn that still have the keyboard: never lent out in that state
    this.part = null;
    this.byId = new Map(); // id -> {id, handle, row, n, part}
    this.drawn = new Set();
    this.enter(null);
  }

  /** Starts a frame. */
  begin() {
    this.free.push(...this.gone.filter((h) => !focusedOn(h)));
    this.gone = this.gone.filter(focusedOn);
    this.drawn.clear();
    this.enter(null);
  }

  /** What is drawn next belongs to `row` (an agent's address, or another row's key), called `name`, the list's child `n`. */
  enter(row, name = null, n = -1) {
    this.row = row;
    this.name = name;
    this.n = n;
  }

  /** The handle of the element `id`, drawn in the row entered last; null when there are none left. */
  take(id) {
    this.drawn.add(id);
    const had = this.byId.get(id);
    if (had) return Object.assign(had, { row: this.row, n: this.n, part: this.part }).handle;
    const handle = this.free.pop() ?? null;
    if (handle) this.byId.set(id, { id, handle, row: this.row, n: this.n, part: this.part });
    return handle;
  }

  /** Ends a frame: takes back the handles of what wasn't drawn. The one of them with the keyboard, or null. */
  end() {
    let lost = null;
    for (const [id, e] of this.byId) {
      if (this.drawn.has(id)) continue;
      this.byId.delete(id);
      if (focusedOn(e.handle)) { lost = e; this.gone.push(e.handle); } else this.free.push(e.handle);
    }
    return lost;
  }

  get(id) {
    return this.byId.get(id) ?? null;
  }

  /** The element with the keyboard, {id, handle, row, n, part}, or null. */
  current() {
    for (const e of this.byId.values()) if (focusedOn(e.handle)) return e;
    return null;
  }

  /** Puts the keyboard on `id`; false when it isn't drawn. */
  focus(id) {
    const e = this.get(id);
    e?.handle.focus();
    return Boolean(e);
  }
}

const focusedOn = (h) => h.is_focused?.() === true;

// The stops of the rail being drawn, set for the length of its render.
let live = null;
export const drawingWith = (stops) => { live = stops; };

/** What is drawn next is in the piece `key` of the open card (ladder.js). Returns the piece it was in. */
export function inPart(key) {
  const was = live?.part ?? null;
  if (live) live.part = key;
  return was;
}

/** A label as it is spoken: without the glyph in front ("▶ Run" is "Run"). */
export const spoken = (label) => String(label ?? "").replace(/^[^\p{L}\p{N}]+/u, "");

/** `what` with the row's agent after it: "Copy the reply, alpha". */
export const named = (what) => (live?.name ? `${what}, ${live.name}` : what);

/** Makes `el` a Tab stop: its role, its spoken name and its handle. Enter and Space on it count as a click. */
export function stop(el, id, label, role = "button") {
  el.role(role).accessibility_label(label).tab_index(0);
  const handle = live?.take(id);
  return handle ? el.track_focus(handle) : el;
}

/** look.js's pill as a Tab stop: `say` is its spoken name where the label isn't enough. */
export const pillStop = (el, id, label, t, say) => stop(el, id, named(say ?? spoken(label))).focus((s) => s.border_color(t.foreground));

/** The row an arrow key goes to among `list` (addresses in the rail's order), from the element `at`; `rowOf` is each one's place. */
export function stepRow(list, at, dir, rowOf = {}) {
  if (!list.length) return null;
  const i = list.indexOf(at?.row);
  if (i >= 0) return list[Math.max(0, Math.min(list.length - 1, i + dir))];
  // On another kind of row (an add-on's, the order button): the nearest session that way, else the end it came past.
  const n = at?.n ?? -1;
  const way = dir > 0 ? list.find((a) => rowOf[a] > n) : list.findLast((a) => rowOf[a] < n);
  return way ?? (dir > 0 ? list.at(-1) : list[0]);
}

/** A row's state in words. */
export function stateWords(a) {
  const kind = a.attention?.kind;
  const state = a.away ? `can't reach ${a.away.machine} since ${a.away.when}` : a.settled ? "settled" : a.snoozed ? "snoozed" : a.stopped ? "stopped without finishing"
    : kind === "blocked" || a.status === "blocked" ? "needs you" : kind === "done" ? "done" : a.status;
  const runs = a.runs?.length ?? 0;
  return [a.name, state, kind === "blocked" ? a.ask : null, runs ? `${runs} Run ${runs === 1 ? "card" : "cards"}` : null].filter(Boolean).join(", ");
}
