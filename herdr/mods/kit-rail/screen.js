// The text of a terminal's screen, read inside Herdr: no program is started. Herdr can read a terminal only while a
// view shows it, so null means "ask hc". What comes back is what `hc read --lines 40` prints for the same
// terminal, or the card would change its words with the view.
import { PERMISSION_READ_LINES, TAIL_LINES, tailLines } from "./answer.js";

const ABOVE = Number(PERMISSION_READ_LINES); // rows of history over the screen
const AT_ONCE = 128; // the most rows terminalRows() gives

const whole = (n) => (Number.isInteger(n) && n > 0 ? n : null);

/** Whether a view shows the terminal, so Herdr can read it. */
export function inView(address, { terminalRows }) {
  try { return terminalRows(address, 0, 1) !== null; } catch { return false; }
}

/** `herdr` is Herdr's {terminalRows, terminals, panes}; `height` the screen's rows as hc last gave them, or null. */
export function screenText(address, { terminalRows, terminals, panes }, height = null) {
  try {
    const total = terminalRows(address, 0, 1)?.total;
    if (!whole(total)) return null;
    const scroll = panes().find((p) => p.terminal === address)?.scroll; // null for a full-screen program
    const screen = whole(scroll?.len) ?? whole(terminals().find((t) => t.address === address)?.rows) ?? whole(height);
    if (!screen) return null; // reading too far up could find a prompt answered long ago
    const start = Math.max(0, total - screen - ABOVE);
    const rows = [];
    for (let at = start; at < total;) {
      const got = terminalRows(address, at, Math.min(AT_ONCE, total - at))?.rows;
      if (!got?.length) return null;
      rows.push(...got);
      at += got.length;
    }
    const text = joined(rows);
    // hc finds a full-screen program's earlier lines by scrolling it; a screen too bare for the card needs them.
    if (!scroll && start === 0 && tailLines(text).length < TAIL_LINES) return null;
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
