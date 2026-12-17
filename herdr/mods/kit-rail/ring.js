// The focus border of the rail's card-sized buttons: a 1 px border that is always
// there, clear until the keyboard is on the button, so nothing moves when it shows.
export const focusRing = (el, t) => el.border(1).border_color("#00000000").focus((s) => s.border_color(t.foreground));
