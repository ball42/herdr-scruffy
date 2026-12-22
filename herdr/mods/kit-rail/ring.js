// The focus border of the rail's card-sized buttons: a 1 px border that is always
// there, clear until the keyboard is on the button, so nothing moves when it shows.
export const focusRing = (el, t) => el.border(1).border_color("#00000000").focus((s) => s.border_color(t.foreground));

/** The same around a line of text, its pixel taken back outside so the line sits where a plain one does. */
export const lineRing = (el, t) => focusRing(el, t).mt(-1).mb(-1).ml(-1).mr(-1).rounded(3);

/**
 * An agent's row with the keyboard: a 2 px border over whatever border the row has, the extra taken out of
 * its padding `pad` (here.js), so nothing in it moves. Every row's border and padding come to pad + 1, a
 * needs-you one's (2 px already) to pad + 2.
 */
export function rowRing(el, t, pad, needs) {
  const by = needs ? 0 : 1;
  return el.focus((s) => {
    s.border(2).border_color(t.foreground).pl(pad.l - by).pr(pad.r - by);
    return pad.y === undefined ? s : s.py(pad.y - by);
  });
}
