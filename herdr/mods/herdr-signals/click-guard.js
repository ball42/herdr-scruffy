// The focus view and the grid put different buttons in the same place, and the change can be up before the second of
// two quick clicks lands. So for a moment after a view shows, clicks on it do nothing. A click made while the old view is
// still on screen goes to that one, whose buttons line it up (look.js viewThen), and keys are never held. Pure: main.js
// draws the element that hears the clicks.

/** How long clicks do nothing once a view shows, ms. */
export const HOLD_MS = 300;
/** The longest they do nothing for a view that never says it has shown, ms: a report that doesn't come can't freeze the window. */
export const LATE_MS = 1500;

export class ClickGuard {
  /** `now` is the clock, ms. */
  constructor(now) {
    this.now = now;
    this.view = null; // the view on screen
    this.at = -Infinity; // when it first was
    this.next = null; // the view last drawn, which may not be on screen yet
    this.drawnAt = -Infinity;
  }

  /** `view` is being drawn: it is on screen soon, and `shown` says when. */
  drawn(view) {
    if (view === this.next) return;
    this.next = view;
    this.drawnAt = this.now();
  }

  /** `view` has been laid out: it is what the next click sees. */
  shown(view) {
    if (view === this.view) return;
    this.view = view;
    this.at = this.now();
  }

  /** Whether a click on a screen drawn for `view` does nothing. */
  holds(view) {
    if (view !== "focus" && view !== "grid") return false; // another layout
    if (view === this.view) return this.now() - this.at < HOLD_MS;
    return view === this.next && this.now() - this.drawnAt < LATE_MS; // about to show, or it just has
  }
}
