// Every button of a Run card's row is inside its card, at the rail's normal width and on the spotlight's strip, and
// the label shows its first word at least.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { around, across, rowsIn } from "./support/across.js";
import { kidsOf, layout } from "./support/layout.js";
import { textPx } from "../herdr/mods/kit-pane/fit.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const all = (el, out = []) => { if (typeof el !== "string") { out.push(el); for (const k of kidsOf(el)) all(k, out); } return out; };
const words = (el) => all(el).flatMap((e) => kidsOf(e).filter((k) => typeof k === "string"));
const byId = (el, id) => all(el).find((e) => last(e, "id") === id);

const NOW = 1_000_000;
const RUN = { id: "a", label: "Restart the site", command: "cd ~/site\nnpm run build\nnpm start", state: null };
const DONE = { state: "done", exit: 0, ended: NOW - 240_000, log: "/x" };
const FAILED = { state: "done", exit: 127, ended: NOW - 240_000, log: "/x" };
const agent = (runs, over = {}) => ({
  address: "t2", name: "bravo", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked", since: 1, pulse: true }, card: "decide", ask: "Proceed?", ask_text: null, hint: null, pr: null, runs, asks: [], snoozed: null, model: null, ...over,
});
const spot = { ...agent([]), address: "t1", name: "alpha" };

/** The card of `a` as the rail draws it `width` px wide, or on the strip; with the px inside its padding and border. */
function draw(a, { width = null, more = {}, here = null, copied = null } = {}) {
  resetHost();
  const real = Date.now;
  Date.now = () => NOW;
  try {
    host.props = width ? {} : { strip: true };
    host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" });
    host.panes = [{ pane: "p2", terminal: "t2", cwd: "/x" }];
    host.focused = here ? { terminal: here } : null;
    host.shared = { "herdr-kit": { agents: [spot, a], current_space: "s1" }, "kit.grid": { spotlight: "t1" }, "kit.view": width ? "focus" : "grid", ...more };
    const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) };
    const r = new Rail();
    r.init({}, cx);
    r.copied = copied;
    let root = r.render(cx);
    if (width) {
      last(root, "on_size_change")({ width, height: 800 }, { notify() {} });
      root = r.render(cx);
    }
    const card = byId(root, "rail-t2");
    // What the elements around the card take from the rail: its own edge, the list's padding and the space's tray.
    const path = (el) => (el === card ? [el] : typeof el === "string" ? null : kidsOf(el).map(path).filter(Boolean).map((p) => [el, ...p])[0] ?? null);
    const outer = path(root);
    const start = width ?? 220;
    const from = width ? outer : outer.slice(outer.findIndex((e) => last(e, "w") === 220));
    const room = from.reduce((w, el) => w - (width || el === card ? around(el) : 0), start);
    return { card, room };
  } finally {
    Date.now = real;
    host.props = {};
    host.focused = null;
  }
}

/** The rows of the Run card `key` that hold a button or its label, each held to the card. */
function holds({ card, room }, what, key = "t2-a") {
  const row = byId(card, `run-${key}`);
  assert.ok(row, `${what}: the Run card is drawn`);
  for (const line of rowsIn(row)) {
    const need = across(line);
    assert.ok(need <= room, `${what}: a row needs ${need.toFixed(1)} px of ${room}: ${words(line).join(" | ")}`);
  }
  const lb = byId(row, `run-lb-${key}`);
  const line = rowsIn(row).find((l) => kidsOf(l).includes(lb));
  const label = kidsOf(lb)[0];
  const first = label.split(" ").slice(0, /^[▶\d]/.test(label) ? 2 : 1).join(" ");
  const left = room - across(line);
  assert.ok(left >= textPx(first, 11), `${what}: "${first}" needs ${textPx(first, 11).toFixed(1)} px and has ${left.toFixed(1)}`);
  return row;
}

const BUTTONS = ["run-go-t2-a", "run-log-t2-a", "run-pv-t2-a", "run-x-t2-a"];

test("a finished and a failed Run keep every button inside the card, on the rail at 260 px and on a strip card", () => {
  for (const [where, o] of [["the rail", { width: 260 }], ["the rail, the row you're in", { width: 260, here: "t2" }], ["the strip", {}]]) {
    for (const [how, state] of [["finished", DONE], ["failed", FAILED], ["stopped", { state: "stopped", ended: NOW, log: "/x" }]]) {
      for (const ago of [240_000, 5 * 3_600_000 + 59 * 60_000]) {
        const s = { ...state, ended: NOW - ago };
        const row = holds(draw(agent([{ ...RUN, state: s }]), o), `${how} on ${where}`);
        for (const id of [...BUTTONS, ...(how === "finished" ? [] : ["run-cp-t2-a"])]) assert.ok(byId(row, id), `${how} on ${where}: ${id} stays`);
        assert.ok(words(row).some((w) => (how === "finished" ? w.startsWith("✓") : w.startsWith("✗"))), "the result keeps its glyph");
      }
    }
  }
});

test("so does a card not run yet, one that asks before it runs again, and one just copied", () => {
  for (const o of [{ width: 260 }, {}]) {
    holds(draw(agent([RUN]), o), "not run");
    for (const state of [null, FAILED]) {
      const row = holds(draw(agent([{ ...RUN, state }]), { ...o, copied: "t2-a" }), "copied");
      assert.ok(words(row).some((w) => /^✓ Cop/.test(w)), "it says it was copied");
    }
  }
});

test("a finished step of a set, and a log that waits for the focus view, fit a strip card", () => {
  const step = (n, state) => ({ ...RUN, id: `s${n}`, step: n, of: 2, state });
  holds(draw(agent([step(1, DONE), step(2, DONE)])), "a set that ran clean", "t2-s1");
  for (const state of [DONE, FAILED]) {
    const more = { "kit.afterView": { view: "focus", address: "t2", argv: ["less", "-R", "/x"], log: "/x" } };
    const row = holds(draw(agent([{ ...RUN, state }]), { more }), "a log that waits");
    assert.ok(words(row).includes("◌ Opening in Focus…"));
  }
});

test("a time that had no room is in the tooltip, and a wide rail keeps a finished Run on one line", () => {
  const wide = holds(draw(agent([{ ...RUN, state: DONE }]), { width: 420 }), "wide");
  assert.equal(rowsIn(wide).length, 1);
  assert.ok(words(wide).includes("4m ago"));
  const slim = holds(draw(agent([{ ...RUN, state: DONE }]), { width: 260 }), "260");
  assert.ok(words(slim).includes("4m ago") || last(byId(slim, "run-lb-t2-a"), "tooltip").includes("4m ago"));
  const failed = holds(draw(agent([{ ...RUN, state: FAILED }]), { width: 260 }), "260");
  const cmd = byId(failed, "run-cmd-t2-a");
  assert.ok(cmd || last(byId(failed, "run-lb-t2-a"), "tooltip").includes(RUN.command), "the command is still there to read");
});

test("at the rail's least width no row is wider than its card: buttons go to another line", () => {
  for (const state of [null, DONE, FAILED]) {
    const { card, room } = draw(agent([{ ...RUN, state }]), { width: 200 });
    for (const line of rowsIn(byId(card, "run-t2-a"))) {
      const wraps = line.calls.some(([k]) => k === "flex_wrap");
      const need = wraps ? Math.max(...kidsOf(line).map((k) => across(k))) : across(line);
      assert.ok(need <= room, `${need} px of ${room}: ${words(line).join(" | ")}`);
    }
  }
});

test("a finished Run on a strip card is no taller than one still to run", () => {
  assert.ok(layout(byId(draw(agent([{ ...RUN, state: DONE }])).card, "run-t2-a")) <= layout(byId(draw(agent([RUN])).card, "run-t2-a")));
});
