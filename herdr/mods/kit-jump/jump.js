// kit-jump's pure logic: which agents the picker lists, how a typed query
// matches and ranks them, and the cursor (past sessions are past.js). No herdr globals here; main.js draws
// and wires it.

export const ROW_H = 36;
export const ROWS = 9;
export const HEADER = 64; // px: the heading and the query line
export const PAD = 12;

export const PAST_ROWS = 13; // with past sessions listed too

/** The dialog's exact size in px: the header over its rows, so nothing clips. Keep equal to strip-fit.js JUMP_DIALOG and, with `past` sessions listed, JUMP_PAST_DIALOG. */
export function dialogSize(past = false) {
  return { width: past ? 620 : 560, height: HEADER + (past ? PAST_ROWS : ROWS) * ROW_H + 2 * PAD + 20 };
}

/** The word and glyph a state carries (a glyph and a word, never colour alone). */
export const STATES = {
  blocked: { glyph: "✋", word: "waiting" },
  done: { glyph: "✓", word: "done" },
  working: { glyph: "●", word: "working" },
  idle: { glyph: "·", word: "idle" },
  settled: { glyph: "✓", word: "settled" },
  stopped: { glyph: "■", word: "stopped" },
  away: { glyph: "⊘", word: "offline" },
};

/** The state a row shows: settled beats the rest, one that stopped without finishing isn't done or idle, and anything unknown reads as idle. */
export function stateOf(a) {
  if (a.away) return "away";
  if (a.settled) return "settled";
  if (a.stopped) return "stopped";
  return STATES[a.status] ? a.status : "idle";
}

/**
 * The picker's rows from the model (`herdr-kit`'s `agents`), in rail order:
 * [{address, name, space, state}]. Rows without an address are skipped. While
 * sharing (`share`: the names are placeholders), a row also has `alias`, "claude 2"
 * for "Agent 2": what the placeholder used to say still finds it.
 */
export function jumpRows(agents, share = false) {
  if (!Array.isArray(agents)) return [];
  return agents.filter((a) => a && typeof a.address === "string").map((a) => ({
    address: a.address,
    name: String(a.name ?? a.address),
    space: String(a.space_name ?? ""),
    state: stateOf(a),
    ...(share ? { alias: String(a.name ?? "").toLowerCase().replace(/^agent /, "claude ") } : {}),
  }));
}

const boundary = (text, i) => i === 0 || !/[a-z0-9]/.test(text[i - 1]);

/**
 * How well one lowercase token matches one lowercase text: a prefix beats a
 * word start, which beats a substring, which beats a subsequence (letters in
 * order, tighter and word-initial ones scoring more). Null when it doesn't match.
 */
export function tokenScore(token, text) {
  if (!token) return 0;
  if (text.startsWith(token)) return 1000 - Math.min(text.length - token.length, 100);
  for (let i = 1; i < text.length; i++) {
    if (boundary(text, i) && text.startsWith(token, i)) return 800 - Math.min(i, 100);
  }
  const at = text.indexOf(token);
  if (at >= 0) return 600 - Math.min(at, 100);
  let score = 300;
  let from = 0;
  let last = -1;
  for (const ch of token) {
    const i = text.indexOf(ch, from);
    if (i < 0) return null;
    score += boundary(text, i) ? 6 : 0;
    score -= last >= 0 ? Math.min(i - last - 1, 10) : 0;
    last = i;
    from = i + 1;
  }
  return score;
}

/**
 * A row's score for a query, or null when it doesn't match. Each
 * space-separated token has to match the name or the space name (the space
 * counts for less); the scores add up.
 */
export function rowScore(row, query) {
  const tokens = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const name = row.name.toLowerCase();
  const space = row.space.toLowerCase();
  let total = 0;
  for (const tok of tokens) {
    const own = tokenScore(tok, name);
    const was = row.alias ? tokenScore(tok, row.alias) : null;
    const n = own === null ? was : Math.max(own, was ?? -Infinity);
    const sp = tokenScore(tok, space);
    const best = Math.max(n ?? -Infinity, sp === null ? -Infinity : sp * 0.6);
    if (best === -Infinity) return null;
    total += best;
  }
  return total;
}

/** The rows matching `query`, best first (equal scores keep rail order). An empty query keeps every row in rail order. */
export function jumpFilter(rows, query) {
  const scored = rows.map((r, i) => ({ r, i, s: rowScore(r, query) })).filter((x) => x.s !== null);
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return scored.map((x) => x.r);
}

export const jumpStart = () => ({ query: "", index: 0 });

/**
 * One key press. `ev` is {keystroke, key_char}. Typing edits the query and
 * puts the cursor back on the best match; up and down (or ctrl-p and ctrl-n)
 * move and stop at the ends; backspace deletes; `enter` picks the row under
 * the cursor (`pick` is its address, null when nothing matches); `escape`
 * closes. Unknown keys change nothing. `shown` is the list as drawn, when it
 * holds more than `rows`: Enter on a past session there gives it as `past` and
 * leaves the picker open, since opening one can fail.
 * @returns {{state: {query: string, index: number}, pick: string|null, past?: object, close: boolean, handled: boolean}}
 */
export function jumpStep(state, ev, rows, shown = jumpFilter(rows, state.query)) {
  const ks = ev?.keystroke ?? "";
  const last = Math.max(0, shown.length - 1);
  const keep = (next) => ({ state: next, pick: null, close: false, handled: true });
  if (ks === "escape") return { state, pick: null, close: true, handled: true };
  if (ks === "enter") {
    const row = shown[Math.min(state.index, last)];
    if (row?.past) return { state, pick: null, past: row, close: false, handled: true };
    return { state, pick: row?.address ?? null, close: Boolean(row), handled: true };
  }
  if (ks === "down" || ks === "ctrl-n") return keep({ ...state, index: Math.min(state.index + 1, last) });
  if (ks === "up" || ks === "ctrl-p") return keep({ ...state, index: Math.max(state.index - 1, 0) });
  if (ks === "backspace") return keep({ query: state.query.slice(0, -1), index: 0 });
  const ch = ev?.key_char;
  if (typeof ch === "string" && ch.length === 1 && ch >= " " && !/^(ctrl|cmd|alt)-/.test(ks)) return keep({ query: state.query + ch, index: 0 });
  return { state, pick: null, close: false, handled: false };
}
