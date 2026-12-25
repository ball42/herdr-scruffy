import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";

const { ARROW_MODES, arrowAction, listArrows, flaring, switchVia } = await import("../herdr/mods/kit-rail/arrow.js");

const ag = (address, blocked = false, pulse = true, snoozed = false, space = "s1") =>
  ({ address, name: address, space, attention: { kind: blocked ? "blocked" : "idle", pulse }, snoozed });

test("flaring: blocked, unseen and not snoozed", () => {
  assert.equal(flaring(ag("a", true)), true);
  assert.equal(flaring(ag("a", true, false)), false);
  assert.equal(flaring(ag("a", true, true, true)), false);
  assert.equal(flaring({ ...ag("a"), attention: { kind: "done", pulse: true } }), false);
});

/** Rows of `h` px each, one under the other. */
const spans = (hs) => { let y = 0; return hs.map((h) => { const from = y; y += h; return { from, to: y }; }); };
const none = { before: null, after: null };

test("listArrows: with every row in view there is no arrow, however the agents are ordered", () => {
  const agents = [ag("a", true), ag("here"), ag("b", true)];
  assert.deepEqual(listArrows(agents, spans([40, 20, 90]), "here", { left: 0, view: 200, full: 200, total: 150 }), none);
  assert.deepEqual(listArrows(agents, spans([40, 20, 90]), null, { left: 0, view: 200, full: 200, total: 150 }), none);
});

test("listArrows: each end names the agent out of view there, with how many more", () => {
  const agents = [ag("a", true), ag("b"), ag("c", true), ag("d", true), ag("e", true)];
  const s = spans([50, 200, 60, 30, 90]);
  assert.deepEqual(listArrows(agents, s, null, { left: 60, view: 250, full: 250, total: 430 }), {
    before: { address: "a", name: "a", more: 0 }, after: { address: "d", name: "d", more: 1 },
  });
  assert.equal(listArrows(agents, s, "a", { left: 60, view: 250, full: 250, total: 430 }).before, null, "never the one you're in");
});

test("listArrows: a row cut by the edge is out of view, one taller than the list isn't while it fills it", () => {
  const agents = [ag("a"), ag("b", true)];
  assert.equal(listArrows(agents, spans([100, 100]), null, { left: 0, view: 150, full: 150, total: 200 }).after.address, "b");
  assert.deepEqual(listArrows(agents, spans([100, 400]), null, { left: 150, view: 150, full: 150, total: 500 }), none);
});

test("listArrows: nothing is claimed before Herdr has laid the list out, nor of a row whose place isn't known", () => {
  const agents = [ag("a", true), ag("b", true)];
  assert.deepEqual(listArrows(agents, spans([100, 100]), null, null), none);
  assert.deepEqual(listArrows(agents, spans([100, 100]), null, { left: 0, view: 0, total: 200 }), none);
  assert.deepEqual(listArrows(agents, [null, null], null, { left: 0, view: 50, total: 200 }), none);
});

test("listArrows: one seen, snoozed or done gets no arrow", () => {
  const agents = [ag("x"), ag("a", true, false), ag("b", true, true, true), { ...ag("c"), attention: { kind: "done", pulse: true } }];
  assert.deepEqual(listArrows(agents, spans([90, 90, 90, 90]), null, { left: 0, view: 90, full: 90, total: 360 }), none);
});

test("arrowAction: each mode, an unknown one, and a row that's gone", () => {
  assert.deepEqual(arrowAction("scroll-switch", 4), { scroll: 4, flash: true, switch: true });
  assert.deepEqual(arrowAction("scroll", 4), { scroll: 4, flash: true, switch: false });
  assert.deepEqual(arrowAction("switch", 4), { scroll: null, flash: false, switch: true });
  assert.deepEqual(arrowAction("bogus", 2), { scroll: 2, flash: true, switch: true });
  assert.deepEqual(arrowAction(undefined, 2), { scroll: 2, flash: true, switch: true });
  assert.deepEqual(arrowAction("scroll", -1), { scroll: null, flash: false, switch: false });
  assert.deepEqual(ARROW_MODES, ["scroll-switch", "scroll", "switch"]);
});

const { arrowButton } = await import("../herdr/mods/kit-rail/arrow.js");
const T = { foreground: "#e6edf3", muted: "#8b949e", hover: "#222222", chrome: "#161b22", border: "#30363d" };
/** Every [name, ...args] call in an element and its children. */
const calls = (e) => e.calls.flatMap((c) => [c, ...(c[0] === "child" && c[1]?.calls ? calls(c[1]) : [])]);
const texts = (e) => calls(e).filter((c) => c[0] === "child" && typeof c[1] === "string").map((c) => c[1]).join(" ");

test("arrowButton: a named button with the direction, ✋, the name and +N", () => {
  let clicked = 0;
  const b = arrowButton({ dir: "up", target: { address: "a", name: "claude · beta", more: 1 }, lit: true, t: T, onClick: () => clicked++ });
  assert.ok(calls(b).some((c) => c[0] === "id" && c[1] === "alert-arrow-up"));
  const words = texts(b);
  for (const w of ["▲", "✋", "claude · beta", "+1"]) assert.ok(words.includes(w), `${w} in ${words}`);
  assert.ok(calls(b).some((c) => c[0] === "tooltip" && c[1] === "Needs you: claude · beta"));
  const click = calls(b).find((c) => c[0] === "on_click");
  click[1]({}, {});
  assert.equal(clicked, 1);
  assert.equal(calls(b).find((c) => c[0] === "opacity")[1], 0.7);
});

test("arrowButton: unlit, no +N for one, and each direction's glyph", () => {
  const b = arrowButton({ dir: "right", target: { address: "a", name: "x", more: 0 }, lit: false, t: T, onClick: () => {} });
  assert.equal(calls(b).find((c) => c[0] === "opacity")[1], 0);
  assert.ok(!texts(b).includes("+"));
  for (const [dir, g] of [["down", "▼"], ["left", "◀"], ["right", "▶"]]) {
    assert.ok(texts(arrowButton({ dir, target: { address: "a", name: "x", more: 0 }, lit: false, t: T, onClick: () => {} })).includes(g));
  }
});

test("ARROW_MODES is herdr-signals' list (two copies: mods import only their own folder)", async () => {
  const signals = await import("../herdr/mods/herdr-signals/config.js");
  assert.deepEqual(ARROW_MODES, signals.ARROW_MODES);
});

test("listArrows: each side points at the Claude that blocked last (the one behind the sound)", () => {
  const at = (address, since) => ({ ...ag(address, true), attention: { kind: "blocked", pulse: true, since } });
  const agents = [at("old", 1_000), at("new", 9_000), ag("mid"), at("b1", 5_000), at("b2", 8_000)];
  const got = listArrows(agents, spans([50, 50, 50, 50, 50]), null, { left: 100, view: 50, full: 50, total: 250 });
  assert.deepEqual(got.before, { address: "new", name: "new", more: 1 });
  assert.deepEqual(got.after, { address: "b2", name: "b2", more: 1 });
});

test("switchVia: the grid swaps the spotlight like a card click; elsewhere focus the Claude", () => {
  assert.equal(switchVia("grid"), "card");
  assert.equal(switchVia("focus"), "focus");
  assert.equal(switchVia(undefined), "focus");
});

test("arrowButton: the name caps its width; the arrow is a named Tab stop with a ring", () => {
  const b = arrowButton({ dir: "down", target: { address: "a", name: "a very long name indeed", more: 0 }, lit: false, t: T, onClick: () => {} });
  assert.ok(calls(b).some((c) => c[0] === "max_w" && c[1] === 140));
  assert.ok(calls(b).some((c) => c[0] === "tab_index" && c[1] === 0));
  assert.ok(calls(b).some((c) => c[0] === "role" && c[1] === "button"));
  assert.ok(calls(b).some((c) => c[0] === "accessibility_label" && c[1] === "Needs you: a very long name indeed"));
  assert.ok(calls(b).some((c) => c[0] === "focus"));
});
