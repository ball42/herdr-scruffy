// The key hint beside an open card's button stays inside the card at the rail's default width: on the button's line
// when there is room, else on its own, wrapped. A mod can't measure text, so its width is estimated on the wide side.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { OPEN_PAD } = await import("../herdr/mods/kit-rail/here.js");
const { TRAY_H_PAD } = await import("../herdr/mods/kit-rail/tray.js");

const has = (el, k) => el.calls.some(([n]) => n === k);
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const kids = (el) => el.calls.flatMap(([k, ...a]) => (k === "child" ? a : k === "children" ? a.flat() : [])).filter((x) => typeof x === "string" || Array.isArray(x?.calls));
const find = (el, text, up = null) => {
  if (typeof el === "string") return null;
  if (kids(el).includes(text)) return { el, up };
  for (const c of kids(el)) { const hit = find(c, text, el); if (hit) return hit; }
  return null;
};
/** The rail's default 260 px, less its edge, the list's and the tray's padding and edges, and the card's own: 8 + 8 + 1, TRAY_H_PAD, and OPEN_PAD with a 2 px outline. */
const ROOM = 260 - 17 - TRAY_H_PAD - OPEN_PAD.l - OPEN_PAD.r - 4;
const wide = (text, size) => [...text].length * size * 0.6;

const T = { foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" };
const blocked = { address: "t1", name: "alpha", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80, attention: { kind: "blocked", since: 1, pulse: false }, card: null, ask: "Go?", ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [], snoozed: null, model: null };
const PERM = { options: [{ n: 1, label: "Yes" }, { n: 2, label: "Yes, always" }, { n: 3, label: "No" }], deny: 3, question: "Allow it?" };
const question = (n) => ({ questions: Array.from({ length: n }, (_, i) => ({ question: `Which ${i}?`, header: "Pick", options: [{ label: "A" }, { label: "B" }] })) });

function open(a, o) {
  resetHost();
  host.themeJson = JSON.stringify(T);
  const r = new Rail();
  r.init({}, { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) });
  r.width = 260;
  r.answer.open = { address: "t1", key: "k", q: 0, answers: [{ picks: [1] }, { picks: [1] }], shown: null, tail: [], read: true, error: null, moved: false, sending: false, perm: null, ...o };
  return r.expanded(a, T, false);
}

for (const [name, a, o, button, hint] of [
  ["a permission being denied", blocked, { shown: { kind: "permission" }, perm: PERM, permPick: 3, denyOpen: true }, "Deny ⏎", "1–3 pick · ⏎ send · Esc close"],
  ["a permission with nothing picked", blocked, { shown: { kind: "permission" }, perm: PERM }, null, "1–3 pick · ⏎ send · Esc close"],
  ["a question", { ...blocked, menu: question(1) }, {}, "Submit ⏎", "numbers pick · ⏎ submit"],
  ["two questions", { ...blocked, menu: question(2) }, {}, "Submit ⏎", "numbers pick · ↓ next question"],
]) {
  test(`${name}: the hint stays in the card at the default width, whole`, () => {
    const el = open(a, o);
    const at = find(el, hint);
    assert.ok(at, "the hint is drawn");
    const size = last(at.el, "text_size");
    const beside = button ? wide(button, 12) + 22 + (last(at.up, "gap") ?? 0) : 0;
    if (button) assert.ok(find(at.up, button), "beside its button");
    if (beside + wide(hint, size) > ROOM) {
      assert.ok(has(at.up, "flex_wrap"), "it may take a line of its own");
      assert.ok(!has(at.el, "flex_none") && last(at.el, "min_w") === 0, "and wrap there");
    }
    for (const cut of ["truncate", "whitespace_nowrap", "overflow_hidden", "line_clamp"]) assert.ok(!has(at.el, cut), `never cut off (${cut})`);
    // Wrapped, no single word is wider than the card.
    for (const word of hint.split(" ")) assert.ok(wide(word, size) < ROOM, word);
  });
}
