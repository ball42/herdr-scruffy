import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");

/** Every string and number in an element's builder calls, in order, children included. */
function words(el, out = []) {
  const calls = el?.calls;
  if (!Array.isArray(calls)) { if (typeof el === "string") out.push(el); return out; }
  for (const [, ...args] of calls) for (const a of args) if (a && typeof a === "object" && !Array.isArray(a) && Array.isArray(a.calls)) words(a, out); else if (typeof a === "string") out.push(a); else if (Array.isArray(a)) a.forEach((x) => words(x, out));
  return out;
}

function agent(over = {}) {
  return {
    address: "t1", name: "alpha-repo", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
    attention: { kind: null }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null,
    model: { family: "codex", label: "Codex gpt-6.2", short: "Codex", letter: "C", provider: "openai", known: true },
    ...over,
  };
}

function header({ props, agents, terminal = "t1", view }) {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  host.props = props;
  host.panes = [{ pane: "p1", terminal, cwd: "/home/test/repo", title: "x", status: "idle", program: { name: "claude", agent: true } }];
  host.shared["herdr-kit"] = { agents };
  if (view) host.shared["kit.view"] = view;
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  return words(v.render(cx));
}

test("a pane header and a grid tile header both show the agent's model chip", () => {
  assert.ok(header({ props: { pane: "p1" }, agents: [agent()] }).includes("Codex gpt-6.2"), "pane");
  assert.ok(header({ props: "t1", agents: [agent()], view: "grid" }).includes("Codex gpt-6.2"), "tile");
});

test("the chip comes after the name", () => {
  const w = header({ props: { pane: "p1" }, agents: [agent()] });
  assert.ok(w.indexOf("Codex gpt-6.2") > w.indexOf("alpha-repo"));
});

test("an agent with no model record shows model ?", () => {
  const w = header({ props: { pane: "p1" }, agents: [agent({ model: undefined })] });
  assert.ok(w.includes("model ?"));
});

test("a renamed terminal shows its name, and share mode hides it", () => {
  const draw = (share, name) => {
    header({ props: { pane: "p1" }, agents: [] });
    host.panes = [{ pane: "p1", terminal: "t1", cwd: "/home/test/repo", title: "zsh", name, status: null, program: { name: "zsh", shell: true } }];
    host.shared["kit.share"] = share;
    const v = new KitPane();
    const cx = fakeCx();
    v.init({}, cx);
    return words(v.render(cx));
  };
  assert.ok(draw(false, "▶ Build the site").includes("▶ Build the site"));
  assert.ok(!draw(true, "▶ Build the site").some((x) => /Build the site/.test(x)), "a card's label can say what the work is");
  assert.ok(draw(false, null).includes("zsh"));
});

test("a header with no published agent (a plain shell) has no chip", () => {
  const w = header({ props: { pane: "p1" }, agents: [] });
  assert.ok(!w.includes("model ?") && !w.some((x) => /Codex/.test(x)));
});
