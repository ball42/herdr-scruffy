// The rail's two orders: Spaces order (Herdr's, the default) and Active first (working and needs-you agents on top, each back in its place once quiet), the rail's button that switches them, and herdr-signals keeping the choice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { ORDERS, listedAgents, orderChoices, orderNote, railOrderOf } = await import("../herdr/mods/kit-rail/order.js");
const { pillPx, textPx } = await import("../herdr/mods/kit-rail/text-px.js");
const { RAIL_ORDERS, chooseRailOrder, holdFor, holdPlace, isActive, openCard, orderPress, orderRail, railList, readRailOrder, validRailOrder, withRailConfig } = await import("../herdr/mods/herdr-signals/rail-order.js");
const { railRows } = await import("../herdr/mods/kit-rail/here.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const ag = (address, space, status, more = {}) => ({
  address, name: address, space, space_name: space.toUpperCase(), status, tool: null, ctx_left: 80,
  attention: { kind: status === "blocked" ? "blocked" : status === "done" ? "done" : null, since: null, pulse: false },
  card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: false, model: null, ...more,
});
const addrs = (list) => list.map((a) => a.address);

// Herdr's order: space a (a1 idle, a2 working), space b (b1 done, b2 blocked), space c (c1 idle).
const fleet = () => [ag("a1", "a", "idle"), ag("a2", "a", "working"), ag("b1", "b", "done"), ag("b2", "b", "blocked"), ag("c1", "c", "idle")];

test("Spaces order is Herdr's order, untouched, and the default for anything unknown", () => {
  assert.deepEqual(addrs(orderRail(fleet(), "spaces")), ["a1", "a2", "b1", "b2", "c1"]);
  for (const v of [undefined, null, "", "urgency", 3]) {
    assert.equal(railOrderOf(v), "spaces");
    assert.deepEqual(addrs(orderRail(fleet(), v)), ["a1", "a2", "b1", "b2", "c1"]);
  }
});

test("Active first lifts working and needs-you agents, each group in space order", () => {
  assert.deepEqual(addrs(orderRail(fleet(), "active")), ["a2", "b2", "a1", "b1", "c1"]);
});

test("an agent that stopped without finishing counts as needing you; a snoozed or settled one is never lifted", () => {
  assert.equal(isActive(ag("x", "a", "idle", { stopped: { since: 1, words: null } })), true);
  assert.equal(isActive(ag("x", "a", "blocked", { snoozed: true })), false);
  assert.equal(isActive(ag("x", "a", "working", { snoozed: true })), false);
  assert.equal(isActive(ag("x", "a", "done")), false);
  assert.equal(isActive(ag("x", "a", "idle")), false);
});

test("a state change moves a card in Active first only, and back to its own place when it goes quiet", () => {
  const before = fleet();
  const after = fleet().map((a) => (a.address === "c1" ? { ...a, status: "working" } : a));
  // Spaces order: c1 stays last.
  assert.deepEqual(addrs(orderRail(after, "spaces")), addrs(orderRail(before, "spaces")));
  // Active first: c1 rises behind the other active ones (space order among them), nothing else moves.
  assert.deepEqual(addrs(orderRail(after, "active")), ["a2", "b2", "c1", "a1", "b1"]);
  // It finishes: back to its place in space order.
  const done = after.map((a) => (a.address === "c1" ? { ...a, status: "done" } : a));
  assert.deepEqual(addrs(orderRail(done, "active")), addrs(orderRail(before, "active")));
});

test("both orders are named and the one in use wears a ✓, in its words and its spoken name", () => {
  assert.deepEqual(ORDERS, ["spaces", "active"]);
  const s = orderChoices("spaces", 260);
  assert.equal(s.head, "Order:");
  assert.deepEqual(s.choices.map((c) => [c.order, c.text, c.on]), [["spaces", "✓ Spaces", true], ["active", "↑ Active first", false]]);
  assert.deepEqual(s.choices.map((c) => c.say), ["Rail order: Spaces, in use", "Rail order: Active first, not in use"]);
  const a = orderChoices("active", 260);
  assert.deepEqual(a.choices.map((c) => c.text), ["≡ Spaces", "✓ Active first"]);
  assert.deepEqual(a.choices.map((c) => c.say), ["Rail order: Spaces, not in use", "Rail order: Active first, in use"]);
  for (const c of [...s.choices, ...a.choices]) assert.match(c.tip, c.on ? /^In use: / : /^Put /, c.text);
});

test("down to a 200 px rail the words shorten, and both orders and the mark stay", () => {
  for (const order of ORDERS) {
    for (let w = 200; w <= 420; w++) {
      const { head, choices } = orderChoices(order, w);
      const px = (head ? textPx(head, 11) + 6 : 0) + choices.reduce((n, c) => n + pillPx(c.text), 0) + 4;
      assert.ok(px <= w - 17, `${order} at ${w}: ${px} px`);
      assert.equal(choices.filter((c) => c.text.startsWith("✓ ")).length, 1);
      assert.ok(choices[0].text.endsWith(" Spaces") && /Active/.test(choices[1].text));
    }
    const words = (o, w) => orderChoices(o, w).choices[1].text.slice(2);
    for (let w = 200; w <= 420; w++) assert.equal(words("spaces", w), words("active", w), "a press never changes the words");
    assert.equal(orderChoices(order, 200).choices[1].text.slice(2), "Active");
    assert.equal(orderChoices(order, null).choices[1].text.slice(2), "Active", "no width yet: the words that always fit");
    assert.match(orderChoices(order, 200).choices[1].say, /Active first/, "its spoken name stays whole");
  }
});

test("a press that moves no card says why", () => {
  const press = (agents, from, to, open = null, held = null) => orderPress(agents, from, to, open, held);
  // Something moves: nothing to say.
  assert.equal(press(fleet(), "spaces", "active"), null);
  assert.equal(press(fleet(), "active", "spaces"), null);
  // The only working agent is already first, whichever way it was pressed.
  const first = [ag("a1", "a", "working"), ag("a2", "a", "idle"), ag("b1", "b", "done")];
  assert.deepEqual(press(first, "spaces", "active"), { why: "top", address: "a1" });
  assert.deepEqual(press(first, "active", "active"), { why: "top", address: "a1" });
  assert.deepEqual(press(first, "active", "spaces"), { why: "spaces" });
  assert.deepEqual(press([ag("a1", "a", "working"), ag("a2", "a", "blocked"), ag("b1", "b", "idle")], "spaces", "active"), { why: "top", count: 2 });
  // Nothing to lift.
  assert.deepEqual(press([ag("a1", "a", "idle"), ag("b1", "b", "done")], "spaces", "active"), { why: "none" });
  assert.deepEqual(press([], "spaces", "active"), { why: "none" });
  assert.deepEqual(press([ag("a1", "a", "idle"), ag("b1", "b", "working", { snoozed: true })], "spaces", "active"), { why: "snoozed", address: "b1" });
  // An agent an add-on groups isn't on the rail.
  assert.deepEqual(press([ag("a1", "a", "idle"), ag("b1", "b", "working", { group: "g" })], "spaces", "active"), { why: "none" });
  // c1's card was open before it started working: it is held, and pressing Active first again can't lift it.
  const quiet = [ag("a1", "a", "idle"), ag("b1", "b", "idle"), ag("c1", "c", "idle")];
  const { held } = railList(quiet, "active", "c1", null);
  const busy = quiet.map((a) => (a.address === "c1" ? { ...a, status: "working" } : a));
  assert.deepEqual(press(busy, "active", "active", "c1", held), { why: "open", address: "c1" });
  assert.equal(press(busy, "spaces", "active", "c1", null), null, "opened in Spaces order, it rises with the press");
});

test("the line names the agent as the rail does, and goes by itself", () => {
  const agents = [{ address: "a1", name: "Architect" }, { address: "b1", name: "a session with a very long name indeed" }];
  const say = (n, now = 1000) => orderNote({ at: 1000, ...n }, agents, now);
  assert.equal(say({ why: "top", address: "a1" }), "Architect is already on top");
  assert.equal(say({ why: "top", count: 2 }), "The 2 active agents are already on top");
  assert.equal(say({ why: "none" }), "Nothing here is working or needs you");
  assert.equal(say({ why: "open", address: "a1" }), "Architect stays put while its card is open");
  assert.equal(say({ why: "snoozed", address: "a1" }), "Architect is snoozed, so it stays put");
  assert.equal(say({ why: "spaces" }), "Already in the spaces list's order");
  assert.equal(say({ why: "top", address: "gone" }), "That agent is already on top");
  assert.ok(say({ why: "top", address: "b1" }).length < 48);
  assert.equal(say({ why: "none" }, 60_000), null, "one left behind isn't shown");
  for (const n of [null, undefined, "x", { why: "none" }, { why: "zz", at: 1000 }]) assert.equal(orderNote(n, agents, 1000), null);
});

test("RAIL_ORDERS is kit-rail's list (two copies: mods import only their own folder)", () => {
  assert.deepEqual(RAIL_ORDERS, ORDERS);
});

test("config rail_order: a known order, else the default and a problem for the strip", () => {
  assert.deepEqual(validRailOrder(undefined), { order: "spaces", problem: null });
  assert.deepEqual(validRailOrder("active"), { order: "active", problem: null });
  const bad = validRailOrder("urgent");
  assert.equal(bad.order, "spaces");
  assert.match(bad.problem, /rail_order: "urgent" isn't spaces or active/);
});

test("rail-order.json keeps a click across restarts, until the config's rail_order is edited", () => {
  // No file: the config's order.
  assert.deepEqual(readRailOrder(null, "spaces"), { order: "spaces", config: "spaces" });
  assert.deepEqual(readRailOrder("not json", "active"), { order: "active", config: "active" });
  // A click made over the same config value holds.
  const saved = JSON.stringify(chooseRailOrder(readRailOrder(null, "spaces"), "active", "spaces"));
  assert.deepEqual(readRailOrder(saved, "spaces"), { order: "active", config: "spaces" });
  // The config was edited since: it wins.
  assert.deepEqual(readRailOrder(saved, "active"), { order: "active", config: "active" });
  assert.deepEqual(withRailConfig({ order: "active", config: "spaces" }, "spaces"), { order: "active", config: "spaces" });
  assert.deepEqual(withRailConfig({ order: "spaces", config: "spaces" }, "active"), { order: "active", config: "active" });
  // A bad stored order or want changes nothing.
  assert.deepEqual(readRailOrder(JSON.stringify({ order: "x", config: "spaces" }), "spaces"), { order: "spaces", config: "spaces" });
  const st = { order: "spaces", config: "spaces" };
  assert.equal(chooseRailOrder(st, "sideways", "spaces"), st);
  assert.equal(chooseRailOrder(st, "spaces", "spaces"), st, "the one in use: nothing to keep");
});

test("a space split by Active first keeps its ended agents at the foot of its last tray", () => {
  const list = orderRail(fleet(), "active");
  const { rows } = railRows(list, { resume: [{ address: "a9", space: "a", name: "gone" }] });
  const kinds = rows.map((r) => `${r.kind}:${r.a.address}`);
  assert.deepEqual(kinds, ["claude:a2", "claude:b2", "claude:a1", "resume:a9", "claude:b1", "claude:c1"]);
  // Two trays for space a, each with its own heading row.
  assert.deepEqual(rows.filter((r) => r.a.space === "a").map((r) => r.tray.pos), ["only", "first", "last"]);
});

/** Every element under `el`, itself first. */
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));

function draw(order) {
  resetHost();
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", chrome: "#101010", raised: "#202020", border: "#303030", muted: "#a0a0a0", dim: "#808080", hover: "#404040", selected: "#505050", accent: "#58a6ff" });
  host.shared["kit.scene"] = "tatooine";
  if (order) host.shared["kit.railOrder"] = order;
  host.shared["kit.railList"] = railList(fleet(), order, null, null).list;
  host.shared["herdr-kit"] = { current_space: "a", agents: fleet(), rows: [] };
  const r = new Rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  r.init({}, cx);
  return { root: r.render(cx), cx, r };
}
const shownOrder = (root) => words(root).filter((w) => /^[abc]\d$/.test(w));

test("the rail draws both orders, each a named Tab stop that asks herdr-signals for itself", () => {
  for (const [order, drawn] of [[null, ["a1", "a2", "b1", "b2", "c1"]], ["active", ["a2", "b2", "a1", "b1", "c1"]]]) {
    const { root, cx } = draw(order);
    assert.deepEqual(shownOrder(root), drawn);
    for (const id of ["spaces", "active"]) {
      const b = byId(root, `rail-order-${id}`);
      const on = id === (order ?? "spaces");
      assert.equal(call(b, "role"), "button");
      assert.equal(call(b, "tab_index"), 0);
      assert.ok(call(b, "track_focus"), "the rail follows the keyboard on it");
      assert.match(call(b, "accessibility_label"), on ? /, in use$/ : /, not in use$/);
      assert.equal(words(b).some((w) => w.startsWith("✓ ")), on);
      assert.ok(call(b, "tooltip"));
      call(b, "on_click")({}, { ...cx, stop_propagation() {} });
      assert.equal(host.shared["kit.railOrderWant"], id);
    }
    assert.equal(byId(root, "rail-order-note"), undefined);
  }
});

test("the rail shows why a press moved nothing, over the list, so no card shifts under the pointer", () => {
  const { r, cx } = draw("active");
  host.shared["kit.railOrderNote"] = { why: "top", address: "a2", at: Date.now() };
  const note = byId(r.render(cx), "rail-order-note");
  assert.deepEqual(words(note), ["a2 is already on top"]);
  assert.ok(note.calls.some(([k]) => k === "absolute"));
  assert.equal(call(note, "accessibility_label"), "a2 is already on top");
  host.shared["kit.share"] = true;
  assert.ok(!words(byId(r.render(cx), "rail-order-note")).some((w) => /a2/.test(w)), "share mode names no agent");
});

test("an open card holds its place in Active first until it closes, then moves", () => {
  const before = orderRail(fleet(), "active"); // a2, b2, a1, b1, c1
  // b1's card opens: the hold is its place now.
  const held = holdFor(null, "b1", before, "active");
  assert.deepEqual(held, { address: "b1", index: 3 });
  // Answered, b1 starts working: Active first would lift it, the hold keeps it where it was.
  const after = fleet().map((a) => (a.address === "b1" ? { ...a, status: "working", attention: { kind: null } } : a));
  const lifted = orderRail(after, "active");
  assert.deepEqual(addrs(lifted), ["a2", "b1", "b2", "a1", "c1"]);
  const again = holdFor(held, "b1", lifted, "active");
  assert.equal(again, held, "the hold is kept while the same card stays open");
  assert.deepEqual(addrs(holdPlace(lifted, again)), ["a2", "b2", "a1", "b1", "c1"]);
  // The box closes: no hold, and the card goes to its new place.
  assert.equal(holdFor(again, null, lifted, "active"), null);
  assert.deepEqual(addrs(holdPlace(lifted, null)), ["a2", "b1", "b2", "a1", "c1"]);
});

test("a hold is only for Active first, and survives a shorter list", () => {
  assert.equal(holdFor(null, "b1", fleet(), "spaces"), null, "Spaces order never moves a card");
  assert.equal(holdFor(null, "zz", fleet(), "active"), null, "a card not on the rail has no place to hold");
  const opened = holdFor(null, "c1", orderRail(fleet(), "active"), "active");
  assert.deepEqual(opened, { address: "c1", index: 4 });
  // Two agents leave: the card goes to the end, not past it.
  const fewer = fleet().filter((a) => a.address !== "a1" && a.address !== "b1").map((a) => (a.address === "c1" ? { ...a, status: "working" } : a));
  assert.deepEqual(addrs(holdPlace(orderRail(fewer, "active"), opened)), ["a2", "b2", "c1"]);
  // Another card opened: the hold moves to it.
  const list = orderRail(fleet(), "active");
  assert.deepEqual(holdFor(opened, "a1", list, "active"), { address: "a1", index: 2 });
});

test("railList: the addresses the rail shows, with the open card's hold in them", () => {
  const a = railList(fleet(), "active", null, null);
  assert.deepEqual(a, { list: ["a2", "b2", "a1", "b1", "c1"], held: null });
  const open = railList(fleet(), "active", "b1", a.held);
  assert.deepEqual(open.held, { address: "b1", index: 3 });
  const after = fleet().map((x) => (x.address === "b1" ? { ...x, status: "working" } : x));
  assert.deepEqual(railList(after, "active", "b1", open.held).list, ["a2", "b2", "a1", "b1", "c1"], "open: it stays");
  assert.deepEqual(railList(after, "active", null, open.held).list, ["a2", "b1", "b2", "a1", "c1"], "closed: it moves");
  // An add-on's grouped agent has no card, so it isn't listed.
  assert.deepEqual(railList(fleet().map((x) => (x.address === "a1" ? { ...x, group: "g" } : x)), "spaces", null, null).list, ["a2", "b1", "b2", "c1"]);
});

test("openCard reads the open card's address out of kit.railOpen", () => {
  assert.equal(openCard("t1 1797904065661"), "t1");
  assert.equal(openCard("vps/t1 5"), "vps/t1");
  for (const v of [null, undefined, "", 3]) assert.equal(openCard(v), null);
});

test("the rail draws the list herdr-signals published, and its own agents' order before there is one", () => {
  assert.deepEqual(addrs(listedAgents(fleet(), ["c1", "gone", "a1"])), ["c1", "a1"]);
  assert.deepEqual(addrs(listedAgents(fleet(), null)), ["a1", "a2", "b1", "b2", "c1"]);
});
