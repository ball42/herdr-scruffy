// kit-jump's main.js under a stubbed Herdr: it lists every Claude, filters as you type, and Enter goes there.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitJump } = await import("../herdr/mods/kit-jump/main.js");

const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00" });
const row = (address, name, status, space = "s1", extra = {}) => ({ address, name, space, space_name: `Space ${space}`, status, settled: false, ...extra });

function start({ agents, view = "focus", grid = {}, share = false }) {
  resetHost();
  host.themeJson = THEME;
  host.props = { overlay: "ov1" };
  host.shared["herdr-kit"] = { agents };
  host.shared["kit.view"] = view;
  host.shared["kit.share"] = share;
  host.shared["kit.grid"] = grid;
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {} });
  cx.stop_propagation = () => {};
  const view_ = new KitJump();
  view_.init({}, cx);
  return { view: view_, cx };
}

const AGENTS = [row("t1", "api server", "blocked"), row("t2", "docs", "done", "s2"), row("t3", "web", "working", "s2", {}), row("t4", "old", "done", "s1", { settled: true })];
const type = (view, cx, text) => { for (const ch of text) view.key({ keystroke: ch, key_char: ch }, cx); };

test("kit-jump lists every Claude from every space, in rail order, with a state word", () => {
  const { view } = start({ agents: AGENTS });
  assert.deepEqual(view.rows.map((r) => [r.address, r.state]), [["t1", "blocked"], ["t2", "done"], ["t3", "working"], ["t4", "settled"]]);
});

test("kit-jump: Enter in the focus view focuses the picked Claude and closes", () => {
  const { view, cx } = start({ agents: AGENTS });
  type(view, cx, "doc");
  assert.equal(view.state.query, "doc");
  view.key({ keystroke: "enter" }, cx);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t2" }]]);
  assert.deepEqual(host.closed, ["ov1"]);
});

test("kit-jump: Enter in the grid spotlights while a spotlight is up, else focuses (the rail card click's rule)", () => {
  let { view, cx } = start({ agents: AGENTS, view: "grid", grid: { space: "s1", spotlight: "t4", tiles: ["t1", "t4"] } });
  type(view, cx, "api");
  view.key({ keystroke: "enter" }, cx);
  assert.deepEqual(host.sets.find(([k]) => k === "kit.spotlight"), ["kit.spotlight", "t1"]);
  assert.deepEqual(host.runs, []);
  ({ view, cx } = start({ agents: AGENTS, view: "grid", grid: { space: "s1", tiles: ["t1"] } }));
  type(view, cx, "web");
  view.key({ keystroke: "enter" }, cx);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t3" }]]);
});

test("kit-jump: Escape closes without going anywhere; Enter with no match stays open", () => {
  let { view, cx } = start({ agents: AGENTS });
  view.key({ keystroke: "escape" }, cx);
  assert.deepEqual(host.closed, ["ov1"]);
  assert.deepEqual(host.runs, []);
  ({ view, cx } = start({ agents: AGENTS }));
  type(view, cx, "zzz");
  view.key({ keystroke: "enter" }, cx);
  assert.deepEqual(host.closed, []);
  assert.deepEqual(host.runs, []);
});

test("kit-jump renders without throwing, with and without matches", () => {
  const { view, cx } = start({ agents: AGENTS });
  assert.ok(view.render(cx));
  type(view, cx, "zzz");
  assert.ok(view.render(cx));
});

test("kit-jump while sharing: rows are placeholders, a real name finds nothing, Enter still goes to the right Claude", () => {
  const { view, cx } = start({ agents: AGENTS, share: true });
  assert.deepEqual(view.rows.map((r) => r.name), ["Agent 1", "Agent 2", "Agent 3", "Agent 4"]);
  assert.ok(view.rows.every((r) => /^space [AB]$/.test(r.space)));
  type(view, cx, "docs");
  view.key({ keystroke: "enter" }, cx);
  assert.deepEqual(host.runs, [], "a real name matches nothing");
  // "claude 2" is what the placeholder said before: it still goes to the second agent.
  for (const query of ["agent 2", "claude 2"]) {
    const again = start({ agents: AGENTS, share: true });
    type(again.view, again.cx, query);
    again.view.key({ keystroke: "enter" }, again.cx);
    assert.deepEqual(host.runs, [["agent.focus", { terminal: "t2" }]], query);
  }
  const { view: open, cx: ocx } = start({ agents: AGENTS });
  type(open, ocx, "claude");
  assert.equal(open.render(ocx) && open.state.query, "claude");
  open.key({ keystroke: "enter" }, ocx);
  assert.deepEqual(host.runs, [], "with names shown, claude is only a word to look for");
});
