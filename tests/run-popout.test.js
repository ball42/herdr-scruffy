// The rail's button that asks another mod to open a Claude's Run cards
// (docs/addons.md, Opening Run cards in another mod).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const card = (id, state = null) => ({ id, label: `label-${id}`, command: `command-${id}`, state });
const clean = { state: "done", exit: 0 };

/** A drawn rail whose one Claude, t1, has `runs`; `draw()` draws it again. */
function rail(runs, { offer = { label: "demo" }, dismissed = {}, share = false } = {}) {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {}, foreground: "#fff", background: "#000", accent: "#8fbf6a", border: "#444", chrome: "#111", dim: "#888", muted: "#aaa", hover: "#333", raised: "#222", selected: "#555" });
  const agent = {
    address: "t1", name: "alpha-repo", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
    attention: { kind: null }, card: "run", ask: null, ask_text: null, hint: null, pr: null, runs, snoozed: null, model: null,
  };
  host.shared["herdr-kit"] = { agents: [agent], rows: [], tabs: {}, runOpen: offer };
  host.shared["kit.runsDismissed"] = dismissed;
  host.shared["kit.share"] = share;
  const r = new Rail();
  const cx = fakeCx();
  r.init({}, cx);
  return { draw: () => r.render(cx) };
}

const calls = (el, k) => el.calls.filter((c) => c[0] === k).map((c) => c[1]);
const last = (el, k) => calls(el, k).at(-1);
const kids = (el) => el.calls.flatMap(([k, a]) => (k === "child" ? [a] : k === "children" && Array.isArray(a) ? a : [])).filter((x) => x?.calls);
const walk = (el) => [el, ...kids(el).flatMap(walk)];
const byId = (el, id) => walk(el).find((x) => last(x, "id") === id);
const button = (el) => byId(el, "runs-open-t1");
/** The drawn tree as data, without the button. */
const plain = (v) => {
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "function") return "fn";
  if (!v?.calls) return v;
  return v.calls.filter(([, a]) => !(a?.calls && last(a, "id") === "runs-open-t1")).map(plain);
};
/** Clicks the button; returns how often the click was kept from the card under it. */
function press(el) {
  let stopped = 0;
  last(button(el), "on_click")({}, { stop_propagation: () => { stopped++; }, notify() {} });
  return stopped;
}

test("two cards and an offer: the button sits before Clear, and says what it does", () => {
  const el = rail([card("a"), card("b")]).draw();
  const head = kids(byId(el, "runs-head-t1")).map((x) => last(x, "id"));
  assert.deepEqual(head.slice(-2), ["runs-open-t1", "runs-clear-t1"]);
  assert.equal(last(button(el), "child"), "⤢ demo");
  assert.equal(last(button(el), "tooltip"), "Open these in demo");
});

test("no offer: no button, and the rest of the rail is drawn the same", () => {
  const without = rail([card("a"), card("b")], { offer: null }).draw();
  assert.ok(byId(without, "runs-head-t1"), "the RUNS line is there");
  assert.equal(button(without), undefined);
  assert.equal(JSON.stringify(plain(without)), JSON.stringify(plain(rail([card("a"), card("b")]).draw())));
});

test("one card, or all but one dismissed: no button", () => {
  assert.equal(button(rail([card("a")]).draw()), undefined);
  assert.equal(button(rail([card("a"), card("b"), card("c")], { dismissed: { "t1:a": true, "t1:b": true } }).draw()), undefined);
});

test("share mode: no button, and it goes when share mode turns on", () => {
  assert.equal(button(rail([card("a"), card("b")], { share: true }).draw()), undefined);
  const r = rail([card("a"), card("b")]);
  assert.ok(button(r.draw()));
  host.shared["kit.share"] = true;
  assert.equal(button(r.draw()), undefined);
});

test("a press asks for the shown cards by id, in the rail's order, with no label or command", () => {
  const before = Date.now();
  const el = rail([card("a", clean), card("b"), card("gone"), card("c")], { dismissed: { "t1:gone": true } }).draw();
  assert.equal(press(el), 1, "the click doesn't reach the card");
  const req = host.shared["kit.run.open"];
  assert.deepEqual(Object.keys(req).sort(), ["address", "at", "ids"]);
  assert.equal(req.address, "t1");
  assert.deepEqual(req.ids, ["b", "c", "a"]);
  assert.ok(req.at >= before && req.at <= Date.now());
});

test("a numbered set's steps go in order", () => {
  const step = (id, n) => ({ ...card(id), step: n, of: 2 });
  press(rail([step("s1", 1), step("s2", 2), card("x")]).draw());
  assert.deepEqual(host.shared["kit.run.open"].ids, ["s1", "s2", "x"]);
});

test("a card without an id is left out, and with no ids there is no button", () => {
  const bare = (n) => ({ label: `bare ${n}`, command: `true ${n}`, state: null });
  press(rail([bare(1), card("b")]).draw());
  assert.deepEqual(host.shared["kit.run.open"].ids, ["b"]);
  assert.equal(button(rail([bare(1), bare(2)]).draw()), undefined);
});

test("a long label is cut, so Clear stays in reach, and the tooltip has all of it", () => {
  const label = "x".repeat(40);
  const b = button(rail([card("a"), card("b")], { offer: { label } }).draw());
  assert.equal(last(b, "max_w"), 120);
  assert.equal(calls(b, "truncate").length, 1);
  assert.equal(last(b, "tooltip"), `Open these in ${label}`);
});

test("both buttons on the RUNS line are as bright as Copy, not dimmed", () => {
  const el = rail([card("a"), card("b")]).draw();
  const copy = walk(el).find((x) => last(x, "child") === "Copy");
  assert.equal(last(copy, "text_color"), "#fff");
  for (const id of ["runs-open-t1", "runs-clear-t1"]) assert.equal(last(byId(el, id), "text_color"), last(copy, "text_color"), id);
});
