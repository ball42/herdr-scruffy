import { runRoom } from "./run-fit.js";
import { pillPx, textPx } from "./text-px.js";

// Which word a model chip carries at the room a rail row has (look.js modelChip
// sizes). The name gives way to the chip's letter before the chip drops to one,
// but a name is never given less than FIT_NAME_CHARS characters of room.

/** Fixed row cost in px: list and card padding, status glyph, ctx figure, gaps. */
const FIXED = 80;
/** Px per name character at 12.5 px, and how many characters of a name count. */
const PER_CHAR = 7;
const FIT_NAME_CHARS = 14;
/** Room left after the name that "Opus 5.5" (full) and "Opus" (short) need. */
const FULL_ROOM = 75;
const SHORT_ROOM = 48;
/** What a program icon in the chip costs: 11 px and its 4 px gap. */
export const ICON_ROOM = 15;
/** What the "cold in 10m" mark costs: 11 characters at 10.5 px, and its gap. */
export const COLD_IN_ROOM = 64;

/**
 * "full" (the label), "short" (the family word) or "letter", by the row's
 * width in logical px and its name's length. Never null: a row with no
 * width yet (before the first layout) gets "full".
 * @param opts {pad: px the row loses to its tray's padding and edge (tray.js TRAY_H_PAD; 0 outside a tray), icon: the chip carries a program icon, coldIn: the row counts down to cold}
 */
export function chipSize(railWidth, nameLen, { pad = 0, icon = false, coldIn = false } = {}) {
  if (!(railWidth > 0)) return "full";
  const room = railWidth - pad - (icon ? ICON_ROOM : 0) - (coldIn ? COLD_IN_ROOM : 0) - FIXED - PER_CHAR * Math.min(Math.max(nameLen || 0, 0), FIT_NAME_CHARS);
  return room >= FULL_ROOM ? "full" : room >= SHORT_ROOM ? "short" : "letter";
}

const HEAD_GAP = 7; // the open card's first line: gap(7)
const HEAD_RING = 2; // its focus ring, 1 px both sides
const MARK = 16; // a state's glyph
const CARD_MARK = 11; // ▶ ◆ ?
const CHIP_SIDES = 10;
const BOLD = 1.06; // the name is semibold; text-px.js measured medium
const NAME_LEAST = 8; // characters of a name that say whose card it is
const OPEN = "↗ open";
const OPEN_SHORT = "↗";

/**
 * The open card's first line on a rail `width` px wide: `{chip, open, own}`. `chip` is the model chip's size, `open`
 * what the button to its terminal says, `own` whether the chip and the context figure take a line of their own.
 * Words give way until the name's first characters have room, since the card must say whose it is.
 * @param p {name, glyph: the words that stand for its state's glyph, or null, mark: whether it has a ▶ ◆ ?, model: {full, short, letter}, icon, ctx: "18%" or null}
 */
export function openHead(width, { name, glyph, mark, model, icon, ctx }) {
  const all = { chip: "full", open: OPEN, own: false };
  const line = runRoom(width, { open: true });
  if (line === null) return all;
  const chars = [...name];
  const least = Math.min(textPx(name, 12.5), textPx(`${chars.slice(0, NAME_LEAST).join("")}…`, 12.5)) * BOLD;
  const fits = ({ chip, open, own }) => {
    const word = icon && chip === "letter" ? 11 : textPx(model[chip], 10.5) + (icon ? ICON_ROOM : 0);
    const items = [glyph ? textPx(glyph, 11) : MARK, mark ? CARD_MARK : null, least, own ? null : word + CHIP_SIDES, own || !ctx ? null : textPx(ctx, 10.5) * BOLD, pillPx(open), pillPx("▴")].filter((x) => x !== null);
    return items.reduce((s, x) => s + x, 0) + HEAD_GAP * (items.length - 1) <= line - HEAD_RING;
  };
  const plans = [all, { ...all, chip: "short" }, { ...all, chip: "letter" }, { ...all, chip: "letter", open: OPEN_SHORT }, { ...all, own: true }];
  return plans.find(fits) ?? { chip: "full", open: OPEN_SHORT, own: true };
}
