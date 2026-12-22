// The spotlight's card strip is as tall as its cards need: herdr-signals/grid.js gives it a height, kit-rail
// draws the cards, and a mod can't measure text, so this adds up what the rail draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { STRIP, gridLayout, gridSignature, gridSpec, stripHeight } from "../herdr/mods/herdr-signals/grid.js";
import { shownRuns } from "../herdr/mods/herdr-signals/launch.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const num = (v) => (typeof v === "number" ? v : 0);
/** An element's height as laid out: the text in it at its size times the line height, its boxes, gaps, padding and borders. Nothing in a strip card wraps. */
function height(el, line, size = 14) {
  line = last(el, "line_height") ?? line;
  size = last(el, "text_size") ?? size;
  const all = (k) => num(last(el, k));
  const kids = el.calls.flatMap(([k, ...a]) => (k === "child" ? a : k === "children" ? a.flat() : [])).filter((x) => typeof x === "string" || (Array.isArray(x?.calls) && !x.calls.some(([k]) => k === "absolute")));
  const own = kids.map((x) => (typeof x === "string" ? size * line : height(x, line, size)));
  const inner = el.across ? Math.max(0, ...own) : own.reduce((a, b) => a + b, 0) + num(last(el, "gap")) * Math.max(0, own.length - 1);
  const fixed = last(el, "h") ?? last(el, "size");
  const [top, bottom] = [last(el, "pt") ?? all("py"), last(el, "pb") ?? all("py")];
  const box = typeof fixed === "number" ? fixed : inner + top + bottom + all("border") * 2 + all("border_t") + (el.calls.some(([k]) => k === "border_1") ? 2 : 0);
  return box + all("mt");
}

const RUN = { id: "a", label: "Build the site", command: "npm run build", state: null };
const waiting = (over = {}) => ({
  address: "t2", name: "bravo", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked", since: 1, pulse: true }, card: "decide", ask: "Proceed?", ask_text: null, hint: null, pr: null, runs: [RUN], asks: [], snoozed: null, model: null, ...over,
});
const spot = { ...waiting(), address: "t1", name: "alpha", runs: [] };

/** How much of the strip block a card needs: the card, with the strip's own padding and border around it. */
function needs(a, { hover = false } = {}) {
  resetHost();
  host.props = { strip: true };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" });
  host.panes = [{ pane: "p2", terminal: "t2", cwd: "/x" }];
  host.shared = { "herdr-kit": { agents: [spot, a], current_space: "s1" }, "kit.grid": { spotlight: "t1" }, "kit.view": "grid" };
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) };
  const r = new Rail();
  r.init({}, cx);
  if (hover) r.hoverCard = a.address;
  const root = r.render(cx);
  host.props = {};
  const find = (el) => {
    if (Array.isArray(el)) return el.map(find).find(Boolean);
    if (!Array.isArray(el?.calls)) return null;
    if (last(el, "id") === `rail-${a.address}`) return el;
    return el.calls.flatMap(([, ...x]) => x).map((x) => (typeof x === "function" ? null : find(x))).find(Boolean) ?? null;
  };
  const card = find(root);
  assert.ok(card, "the card is drawn in the strip");
  assert.equal(typeof last(card, "line_height"), "number", "its line height is the kit's own, so its height is known");
  return height(card) + num(last(root, "py")) * 2 + num(last(root, "border_t"));
}
const block = (cards, dismissed) => {
  const spec = gridSpec([spot, ...cards], "s1", [], "t1");
  spec.strip = stripHeight(spec.cards, shownRuns(spec.cards, dismissed));
  const base = { id: "root", type: "row", children: [{ id: "main", type: "block" }] };
  const find = (n) => (n.id === "grid-cards" ? n : (n.children ?? []).map(find).find(Boolean));
  return { px: find(gridLayout(base, spec)).size.px, sig: gridSignature(spec) };
};

test("a waiting agent's card with one Run card fits the strip whole, its bottom border too", () => {
  const a = waiting();
  const need = needs(a);
  assert.ok(need > STRIP.plain, `it needs ${need} px, more than the old 104`);
  assert.ok(need <= block([a]).px, `${need} px in ${block([a]).px}`);
});

test("so it does with an add-on's hint line, and with the buttons the pointer adds", () => {
  for (const [what, a, o] of [["a hint", waiting({ hint: "ABC-1 in review" }), {}], ["the pointer on it", waiting(), { hover: true }]]) {
    const need = needs(a, o);
    assert.ok(need <= block([a]).px, `${what}: ${need} px in ${block([a]).px}`);
  }
});

test("a waiting card without a Run fits the short strip, so the terminal above keeps its room", () => {
  const a = waiting({ runs: [], hint: "ABC-1 in review" });
  assert.equal(block([a]).px, STRIP.plain);
  assert.ok(needs(a) <= STRIP.plain, `${needs(a)} px`);
});

test("the strip grows when a Run card comes and shrinks when the last one is dismissed, and the grid is laid out again", () => {
  const before = block([waiting({ runs: [] })]);
  const after = block([waiting()]);
  const gone = block([waiting()], { "t2:a": true });
  assert.equal(before.px, STRIP.plain);
  assert.equal(after.px, STRIP.runs);
  assert.equal(gone.px, STRIP.plain);
  assert.notEqual(before.sig, after.sig);
  assert.equal(before.sig, gone.sig);
});

test("the spotlighted agent's own Run cards don't make the strip taller: it has no card there", () => {
  const spec = gridSpec([{ ...spot, runs: [RUN] }, waiting({ runs: [] })], "s1", [], "t1");
  assert.equal(stripHeight(spec.cards), STRIP.plain);
});
