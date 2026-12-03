import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { BLUE, ORANGE } = await import("../herdr/mods/kit-rail/look.js");
const { hereOutline } = await import("../herdr/mods/kit-rail/here.js");

const HERE = "#5fd4d0";
const t = { foreground: "#fff", muted: "#aaa", dim: "#888", chrome: "#111", raised: "#222", hover: "#333", border: "#444", selected: "#555", background: "#000" };

function rail() {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  const r = new Rail();
  r.init({}, { ...fakeCx(), focus_handle: () => ({ focus() {} }) });
  host.shared["kit.here"] = { here: HERE, hereFill: "#1d2a33" };
  return r;
}

const agent = (kind) => ({
  address: "t1", name: "alpha-repo", space: "s1", space_name: "S", status: kind === "blocked" ? "blocked" : "idle", tool: null, ctx_left: 80,
  attention: { kind }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null, model: null,
});

/** The last value a builder call set on the element. */
const last = (el, k) => el.calls.filter((c) => c[0] === k).at(-1)?.[1];

const draws = {
  card: (r, a, cur) => r.card(a, t, cur),
  chip: (r, a, cur) => r.chip(a, t, cur),
  quiet: (r, a, cur) => r.quiet(a, t, cur),
  open: (r, a, cur) => {
    r.answer.open = { address: a.address, key: "k", q: 0, answers: [], shown: null, tail: [], error: null, moved: false, sending: false };
    return r.expanded(a, t, cur);
  },
};

for (const [name, draw] of Object.entries(draws)) {
  test(`${name}: focused and idle gets the here border in kit.here's colour`, () => {
    const el = draw(rail(), agent(null), true);
    assert.equal(last(el, "border"), 1.5);
    assert.equal(last(el, "border_color"), HERE);
  });

  test(`${name}: not focused has no here border`, () => {
    const el = draw(rail(), agent(null), false);
    assert.notEqual(last(el, "border"), 1.5);
    assert.notEqual(last(el, "border_color"), HERE);
  });

  if (name === "quiet") continue; // quiet() only draws a Claude with no state
  test(`${name}: focused and blocked keeps the needs-you outline`, () => {
    const el = draw(rail(), agent("blocked"), true);
    assert.equal(last(el, "border"), 2);
    assert.equal(last(el, "border_color"), ORANGE);
  });

  test(`${name}: focused and done keeps the done outline`, () => {
    const el = draw(rail(), agent("done"), true);
    assert.equal(last(el, "border"), 1);
    assert.equal(last(el, "border_color"), BLUE);
  });
}

test("hereOutline: a state outline wins, and no focus means no border", () => {
  const el = () => ({ calls: [], border() { this.calls.push(["border"]); return this; }, border_color() { return this; }, pl() { return this; }, pr() { return this; }, py() { return this; } });
  for (const [cur, kind] of [[true, "blocked"], [true, "done"], [false, null]]) {
    const e = el();
    assert.equal(hereOutline(e, cur, kind, { here: HERE }, t, { l: 16, r: 10, y: 6 }), e);
    assert.equal(e.calls.length, 0);
  }
});
