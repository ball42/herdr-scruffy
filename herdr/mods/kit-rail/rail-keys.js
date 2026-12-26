// The rail's keys while it has the keyboard, in one list: the handlers (main.js, expand.js, multi-ui.js) ask it
// which key is which, and the key sheet shows it. **kit-rail's copy is the source**: a mod can't import from
// another's folder, so copy it over kit-keys/rail-keys.js (tests/kit-keys.test.js fails on drift, on a handler that
// names a key itself, and on a row no handler uses).

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * {id, keys, label, shown, window}. `keys` are keystrokes, in the order keyAt() counts them; `shown` is what the
 * sheet draws in their place; `window` marks a row Herdr's window answers itself (a key on a focused button is a click).
 */
export const RAIL_KEYS = [
  { id: "move", keys: ["up", "down"], label: "Move between agents" },
  { id: "across", keys: ["left", "right"], label: "Move between agents, in the grid's row of cards or chips" },
  { id: "step", keys: ["tab", "shift-tab"], label: "Go through the agent's buttons: Run, Copy, Show (the whole command), Snooze and the rest" },
  { id: "open", keys: ["enter", "space"], label: "Open the agent's card, or press the button you're on", window: true },
  { id: "close", keys: ["escape"], label: "Close the open card (or clear the ticked cards), then back to the terminal" },
  { id: "fold", keys: ["escape"], label: "On a Run card shown whole: fold it again" },
  { id: "send", keys: ["enter"], label: "In an open card: send the answer or reply" },
  { id: "next", keys: ["]"], label: "Open the next agent that needs you" },
  { id: "pick", keys: DIGITS, shown: ["1–9"], label: "In an open card: pick that option of a permission or menu (No opens a box for the reason)" },
  { id: "question", keys: ["up", "down"], label: "In an open menu: move between its questions" },
];

/** The keystrokes of the row `id`. An id that isn't in the list throws. */
export const keysOf = (id) => RAIL_KEYS.find((r) => r.id === id).keys;

/** Which of the row's keys `keystroke` is, from 0; -1 for none of them. */
export const keyAt = (id, keystroke) => keysOf(id).indexOf(keystroke);

export const isKey = (id, keystroke) => keyAt(id, keystroke) >= 0;
