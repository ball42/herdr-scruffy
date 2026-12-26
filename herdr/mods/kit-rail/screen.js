// The text of a terminal's screen, read inside Herdr: no program is started. Herdr can read a terminal only while a
// view shows it, so null means "ask hc". What comes back is what `hc read --lines 40` prints for the same
// terminal, or the card would change its words with the view.
import { PERMISSION_READ_LINES, TAIL_LINES, tailLines } from "./answer.js";

const ABOVE = Number(PERMISSION_READ_LINES); // rows of history over the screen
const AT_ONCE = 128; // the most rows terminalRows() gives

const whole = (n) => (Number.isInteger(n) && n > 0 ? n : null);

/** `herdr` is Herdr's {terminalRows, terminals, panes}. */
export function screenText(address, { terminalRows, terminals, panes }) {
  try {
    const total = terminalRows(address, 0, 1)?.total;
    if (!whole(total)) return null;
    // A pane has no scroll while a full-screen program has it: such a terminal is its screen and no more.
    const pane = panes().find((p) => p.terminal === address);
    const height = whole(terminals().find((t) => t.address === address)?.rows) ?? whole(pane?.scroll?.len) ?? (pane ? total : null);
    if (!height) return null;
    const rows = [];
    for (let at = Math.max(0, total - height - ABOVE); at < total;) {
      const got = terminalRows(address, at, Math.min(AT_ONCE, total - at))?.rows;
      if (!got?.length) return null;
      rows.push(...got);
      at += got.length;
    }
    const text = joined(rows);
    // hc finds a full-screen program's earlier lines by scrolling it; a screen too bare for the card needs them.
    if (!pane?.scroll && total <= height && tailLines(text).length < TAIL_LINES) return null;
    return text;
  } catch {
    return null;
  }
}

/** Rows as hc prints them: a wrapped line in one piece, no spaces at a line's end, no blank lines at the end. */
function joined(rows) {
  const lines = [];
  let line = "";
  rows.forEach((row, i) => {
    line += row.cells.map((c) => c.text || " ").join("");
    if (row.wrapped && i < rows.length - 1) return;
    lines.push(line.replace(/ +$/, ""));
    line = "";
  });
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines.join("\n");
}
