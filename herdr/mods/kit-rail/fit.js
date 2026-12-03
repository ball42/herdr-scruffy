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

/**
 * "full" (the label), "short" (the family word) or "letter", by the row's
 * width in logical px and its name's length. Never null: a row with no
 * width yet (before the first layout) gets "full".
 */
export function chipSize(railWidth, nameLen) {
  if (!(railWidth > 0)) return "full";
  const room = railWidth - FIXED - PER_CHAR * Math.min(Math.max(nameLen || 0, 0), FIT_NAME_CHARS);
  return room >= FULL_ROOM ? "full" : room >= SHORT_ROOM ? "short" : "letter";
}
