// A terminal as Herdr's two readers give it, for a test that compares them: `lines` are what the program printed.
// `rows()` stands in for terminalRows() and `hcRead()` for `hc read --lines <n>` as hc prints it: a wrapped line
// in one piece, no spaces at a line's end, no blank lines at the screen's, and hc's own note under a full-screen
// program it can't scroll.
const WIDE = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Emoji_Presentation}/u;

/** @param full a full-screen program: no history of its own; `older` is what hc finds by scrolling it, or null when it can't. */
export function terminal(lines, { cols = 40, height = 10, full = false, older = [], state = "working" } = {}) {
  const rows = [];
  for (const line of lines) {
    let cells = [], used = 0;
    for (const { segment } of new Intl.Segmenter().segment(line)) {
      const wide = WIDE.test(segment);
      if (used + (wide ? 2 : 1) > cols) { rows.push({ cells, wrapped: true }); cells = []; used = 0; }
      cells.push({ text: segment === " " ? "" : segment, wide });
      used += wide ? 2 : 1;
    }
    for (; used < cols; used++) cells.push({ text: "", wide: false });
    rows.push({ cells, wrapped: false });
  }
  const blank = () => ({ cells: Array.from({ length: cols }, () => ({ text: "", wide: false })), wrapped: false });
  while (rows.length < height) rows.push(blank());
  if (full) rows.splice(0, rows.length - height);
  const asked = [];
  return {
    asked,
    height,
    scroll: full ? null : { total: rows.length, offset: 0, len: height, from_bottom: 0 },
    rows(from, count) {
      asked.push([from, count]);
      return { total: rows.length, rows: rows.slice(from, from + Math.min(count, 128)) };
    },
    hcRead(n) {
      const seen = rows.slice(Math.max(0, rows.length - height - n));
      const out = [];
      let line = "";
      for (const r of seen) {
        line += r.cells.map((c) => c.text || " ").join("");
        if (!r.wrapped) { out.push(line.replace(/ +$/, "")); line = ""; }
      }
      const text = [...(full && older ? older.slice(-n) : []), ...out].join("\n").replace(/\n+$/, "");
      return `${text}\n${full && !older ? `[hc] only its screen: it is ${state}; read again once it stops for its history\n` : ""}`;
    },
  };
}
