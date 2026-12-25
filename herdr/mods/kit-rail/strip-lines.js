// Which lines a card of the spotlight's strip draws. The strip is short and its height doesn't follow the pointer
// (herdr-signals/grid.js stripHeight), so where the buttons need the room a card's words give way: never a button,
// nor a line that is one (a link), nor that its machine can't be reached. A card with a Run card, or one that
// stopped, has its lines counted in the strip's height and keeps them all. Pure.
import { SNOOZE_CHOICES } from "./look.js";
import { CARD_PAD } from "./here.js";
import { pillPx } from "./text-px.js";

export const STRIP_LINE = 1.3; // a strip card's line height, times each line's text size
export const STRIP_PLAIN = 104; // px: grid.js STRIP.plain, until Herdr has told the strip's own height
export const STRIP_CARD = 220; // px: a card's width (arrow.js CELL)

const GAP = 2; // the card's gap(2)
const SIDES = 13; // the strip's py(6) and its top border
const NAME = 12.5 * STRIP_LINE;
const LINE = 11 * STRIP_LINE + GAP;
const PILL = 11 * STRIP_LINE + 4; // its py(1) and border
const BUTTONS = PILL + 3 + GAP; // a row of them, pt(3)
const HIDDEN = PILL + 4 + GAP; // "▶ 2 hidden" and Show, mt(4)
const WRAP = PILL + 5; // each further line of a row that wraps, gap(5)

/** The first to give way first: how long, the tool, the last words, the badge's words, and the question last. */
const ORDER = ["since", "tool", "said", "hint", "ask"];

/** How many lines the row of a pointed-at card's buttons takes: `more` are the labels after the snooze buttons, which stay together. */
export function buttonLines(a, more = []) {
  const quiet = a.status === "done" || a.status === "idle";
  const zz = a.settled ? ["unsettle"] : a.snoozed && !a.snooze_focus ? ["end snooze"] : [...SNOOZE_CHOICES.map(([, label]) => label), ...(quiet ? ["✓ settle"] : [])];
  const room = STRIP_CARD - CARD_PAD.l - CARD_PAD.r - 2;
  let [lines, x] = [1, zz.reduce((s, w) => s + pillPx(w), 0) + 4 * (zz.length - 1)];
  for (const w of more.map(pillPx)) { if (x + 5 + w > room) { lines++; x = w; } else x += 5 + w; }
  return lines;
}

/**
 * The keys of `lines` to leave out of a card in a strip `tall` px high.
 * @param lines [{key, link}]: what the card has to draw, `link` for one that can be pressed
 * @param under {needs: it has the 2 px needs-you border, compact, hidden: whether it has that row, buttons: buttonLines, 0 without the pointer}
 */
export function dropLines(lines, tall, { needs = false, compact = false, hidden = false, buttons = 0 } = {}) {
  const room = tall - SIDES - 2 * (CARD_PAD.y + (needs ? 2 : 1)) - NAME
    - (compact ? BUTTONS : 0) - (hidden ? HIDDEN : 0) - (buttons ? BUTTONS + (buttons - 1) * WRAP : 0);
  const fit = Math.floor((room + 0.5) / LINE);
  const gone = new Set();
  for (const key of ORDER) {
    if (lines.length - gone.size <= fit) break;
    if (lines.some((l) => l.key === key && !l.link)) gone.add(key);
  }
  return gone;
}
