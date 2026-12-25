// The open card's first line on a narrow rail: whose card it is comes before the words of its chip and buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { across, around } from "./support/across.js";
import { kidsOf } from "./support/layout.js";
import { textPx } from "../herdr/mods/kit-pane/text-px.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const all = (el, out = []) => { if (typeof el !== "string") { out.push(el); for (const k of kidsOf(el)) all(k, out); } return out; };
const words = (el) => all(el).flatMap((e) => kidsOf(e).filter((k) => typeof k === "string"));
const agent = (over = {}) => ({
  address: "t1", name: "radar overlay", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 9,
  attention: { kind: "blocked", since: 1, pulse: false }, card: "decide", ask: "May I?", ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [], menu: null, perm: null,
  snoozed: null, model: { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O" }, ...over,
});

/** The rail's list has these px beside its cards: its own p(8) and edge, and the tray's sides. */
const BESIDE = 17 + 14;
function head(a, width, zoom = 1) {
  resetHost();
  host.props = {};
  host.settings = { zoom };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#333333", selected: "#444444", border: "#444444", accent: "#8fbf6a" });
  host.shared = { "herdr-kit": { agents: [a], current_space: "s1" } };
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }), spawn() {}, stop_propagation() {} };
  const r = new Rail();
  r.init({}, cx);
  r.answer.expand(a, cx);
  const root = r.render(cx);
  if (width) last(root, "on_size_change")({ width: width * zoom, height: 600 * zoom }, cx);
  const drawn = all(r.render(cx));
  const byId = (id) => drawn.find((e) => last(e, "id") === id);
  const row = byId("rail-head-t1");
  const name = kidsOf(row).find((k) => typeof k !== "string" && words(k)[0] === a.name);
  const card = byId("rail-t1");
  // What the name is left with: the row less its other parts.
  const left = width ? width - BESIDE - around(card) - around(row) - across(row) : Infinity;
  return { left, row, card, text: words(card), byId, name };
}
const first8 = (name) => (name.length > 8 ? `${name.slice(0, 8)}…` : name);

for (const [what, over] of Object.entries({
  "a waiting agent": {}, "a plain one": { status: "idle", attention: { kind: null }, card: null, ask: null },
  "a done one with a wide name": { name: "MAMMOTH-WORKER", status: "done", attention: { kind: "done", since: 1 }, card: "ask", ask: null, ask_text: "Ok?" },
  "a snoozed one": { status: "done", attention: { kind: null }, snoozed: true, snooze_until: 9e6, card: "ask", ask: null },
  "one with an icon": { model: { family: "gemini", label: "Gemini 3 Pro", short: "Gemini", letter: "G", icon: { path: "x.svg", tint: true } } },
  "one with no model": { model: null },
})) {
  test(`an open card on a 260 px rail shows whose it is, with its model, its context and both buttons: ${what}`, () => {
    for (const zoom of [1, 1.25]) for (const width of [260, 300, 340]) {
      const a = agent(over);
      const h = head(a, width, zoom);
      const need = textPx(first8(a.name), 12.5);
      assert.ok(h.left >= need, `${width}: ${h.left} px for ${need}`);
      assert.ok(h.text.includes("9%"), h.text.join(" | "));
      assert.ok(h.text.some((w) => (a.model ? [a.model.label, a.model.short, a.model.letter] : ["model ?", "?"]).includes(w)) || a.model?.icon, h.text.join(" | "));
      for (const [id, say] of [["open-t1", /^Open the terminal/], ["fold-t1", /^Close the card/]]) assert.match(last(h.byId(id), "accessibility_label"), say);
      assert.ok(words(h.byId("open-t1"))[0].startsWith("↗"));
    }
  });
}

test("a wide rail's open card, or one whose width isn't known yet, keeps its full words on one line", () => {
  for (const width of [440, null]) {
    const h = head(agent(), width);
    const row = words(h.row);
    for (const w of ["radar overlay", "Opus 5.5", "9%", "↗ open", "▴"]) assert.ok(row.includes(w), `${w} in ${row.join(" | ")}`);
  }
});
test.after(() => { host.props = {}; host.settings = {}; });
