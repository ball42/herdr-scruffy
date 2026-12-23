// Fitting a Run card's row to its card. Its buttons keep their width and a mod can't measure text, so a row with
// more than fits pushed its last button over the card's edge. These say what each row gives up, words before
// buttons: a time goes to the tooltip, the command's preview too, and then the buttons take a line of their own. Pure.
import { CARD_PAD, OPEN_PAD } from "./here.js";
import { TRAY_H_PAD } from "./tray.js";
import { pillPx, textPx } from "./text-px.js";

export const GAP = 5; // a row's gap(5)
const EDGE = 4; // a needs-you card's 2 px border, both sides: the widest
const LIST = 17; // the list's p(8) both sides and the rail's left edge
const STRIP_CARD = 220;
const CMD_LEAST = 20; // px under which a command's preview says nothing
const LABEL = 11;
const NOTE = 10.5;
const FIRST_MOST = 90; // a longer first word may be cut

/** The px a Run card's row has: on a strip card, in an open card, or on the rail `width` px wide. Null while that is unknown. */
export function runRoom(width, { strip = false, open = false } = {}) {
  if (strip) return STRIP_CARD - CARD_PAD.l - CARD_PAD.r - EDGE;
  if (!(width > 0)) return null;
  const pad = open ? OPEN_PAD : CARD_PAD;
  return width - LIST - TRAY_H_PAD - pad.l - pad.r - EDGE;
}

const sum = (list) => list.reduce((s, x) => s + x, 0) + GAP * Math.max(0, list.length - 1);
const pills = (list) => list.filter(Boolean).map(pillPx);
/** What a label needs for its first word, with the "▶" or "2/3" before it. */
const firstWord = (label) => Math.min(FIRST_MOST, textPx(String(label).split(" ").slice(0, /^(▶|\d+\/\d+) /.test(label) ? 2 : 1).join(" "), LABEL));

/**
 * A Run that finished clean: `{age, own, up, show}`. `age` its time shows (else it is in the tooltip), `own` its
 * buttons take a line of their own, `up` ✕ stays beside the label when they do, `show` ▸ stays.
 * @param p {label, ago, log, go, show, x} the texts drawn, null for one that isn't
 */
export function donePlan(room, { label, ago, log, go, show, x }) {
  const full = { age: Boolean(ago), own: false, up: false, show: true };
  if (room === null) return full;
  const least = [textPx("✓", LABEL), firstWord(label)];
  const time = ago ? [textPx(ago, NOTE)] : [];
  if (sum([...least, ...time, ...pills([log, go, show, x])]) <= room) return full;
  if (sum([...least, ...pills([log, go, show, x])]) <= room) return { ...full, age: false };
  const up = sum(pills([log, go, show, x])) > room;
  return {
    age: Boolean(ago) && sum([...least, ...time, ...(up ? pills([x]) : [])]) <= room,
    own: true, up, show: sum(pills([log, go, show, ...(up ? [] : [x])])) <= room,
  };
}

const COPIED = "✓ Copied";
const COPIED_SHORT = "✓ Copy";

/**
 * A Run to do, or one that failed: `{cmd, up, copied}`. `cmd` its command's preview shows (else it is in the label's
 * tooltip), `up` ✕ goes up beside the label, `copied` what Copy says once pressed. The room for that word is
 * counted from the start, so no button moves when Copy is pressed.
 * @param p {before, show, x}: the texts of the buttons before Copy, and of ▸ and ✕, null for one that isn't drawn
 */
export function openPlan(room, { before, show, x }) {
  const need = (copy, last) => sum(pills([...before, copy, show, ...last]));
  const said = (last, extra = 0) => (room === null || need(COPIED, last) + extra <= room ? COPIED : COPIED_SHORT);
  if (room === null || (need("Copy", [x]) + GAP + CMD_LEAST <= room && need(COPIED_SHORT, [x]) + GAP <= room)) return { cmd: true, up: false, copied: said([x], GAP) };
  const up = need(COPIED_SHORT, [x]) > room;
  return { cmd: false, up, copied: said(up ? [] : [x]) };
}
