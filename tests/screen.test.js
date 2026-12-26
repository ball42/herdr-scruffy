// kit-rail/screen.js: a terminal's screen read inside Herdr says what `hc read` says, and says nothing (so hc is
// asked) where it can't be sure of that.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/herdr-stub.js";
import { terminal } from "./support/terminal.js";

const { screenText } = await import("../herdr/mods/kit-rail/screen.js");
const { PERMISSION_READ_LINES, parsePermission, tailLines } = await import("../herdr/mods/kit-rail/answer.js");

const count = (n, word = "line") => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`);
/** Herdr as screenText asks it, with `t` shown at `address`. */
const herdr = (t, { address = "t1", rows = t.height, pane = true } = {}) => ({
  terminalRows: (a, from, n) => (a === address ? t.rows(from, n) : null),
  terminals: () => [{ address: "t9", rows: 3 }, { address, rows }],
  panes: () => (pane ? [{ terminal: "t9", scroll: null }, { terminal: address, scroll: t.scroll }] : []),
});
const read = (t, o = {}) => screenText(o.address ?? "t1", herdr(t, o));
/** What the card draws from each. */
const same = (t, o) => {
  const text = read(t, o);
  assert.notEqual(text, null, "read inside Herdr");
  assert.equal(text, t.hcRead(Number(PERMISSION_READ_LINES)).replace(/\n+$/, "").replace(/\n?\[hc\][^\n]*$/, ""));
  assert.deepEqual(tailLines(text), tailLines(t.hcRead(Number(PERMISSION_READ_LINES))));
};

test("a shell with history, one with little, wide letters, wrapped lines and gaps read as hc reads them", () => {
  same(terminal(count(200)));
  same(terminal(["$ "]));
  same(terminal(["$ ls", "", "a   b", "trailing   ", "日本語 と 🚀 done", "x".repeat(95) + " end", "word ".repeat(30)]));
  same(terminal([...count(60), "y".repeat(130), "", ""]));
});

test("a terminal taller than one read is read whole, in blocks of 128 rows", () => {
  const t = terminal(count(400), { height: 200 });
  same(t);
  assert.ok(t.asked.every(([, n]) => n <= 128));
});

test("only the screen and 40 rows above it: a prompt answered long ago isn't found again", () => {
  const old = [" Do you want to proceed?", " ❯ 1. Yes", "   2. No"];
  assert.equal(parsePermission(read(terminal([...old, ...count(100)]))), null);
  assert.ok(parsePermission(read(terminal([...count(100), ...old]))));
});

test("a full-screen agent's screen is read here, without hc's own note under it", () => {
  const t = terminal(count(40), { height: 20, full: true, older: null });
  assert.match(t.hcRead(40), /\[hc\] only its screen/);
  same(t);
});

test("a full-screen agent whose screen holds under 15 lines is left to hc, which scrolls it", () => {
  const t = terminal(count(6), { height: 20, full: true, older: count(30, "older") });
  assert.equal(read(t), null);
  assert.equal(read(t, { pane: false }), null, "nor where no pane says which kind it is");
});

test("the screen's height comes from its pane, the terminal or hc; with none of them hc reads it", () => {
  const t = terminal(count(200));
  same(t, { rows: null });
  same(t, { pane: false });
  const blind = herdr(t, { rows: null, pane: false });
  assert.equal(screenText("t1", blind), null);
  assert.equal(screenText("t1", blind, 10), read(t));
  // A pane that isn't attached says nothing about a terminal shown elsewhere: its whole history is not its screen.
  const old = [" Do you want to proceed?", " ❯ 1. Yes", "   2. No"];
  const tile = { ...herdr(terminal([...old, ...count(100)]), { rows: null }), panes: () => [{ terminal: "t1", scroll: null }] };
  assert.equal(screenText("t1", tile), null);
  assert.equal(parsePermission(screenText("t1", tile, 10)), null);
});

test("another machine's terminal reads the same while a view shows it", () => {
  same(terminal(count(200)), { address: "mini/t7" });
});

test("no view, a read that fails and one that comes back empty: null, so hc is asked", () => {
  const h = herdr(terminal(count(30)));
  assert.equal(screenText("t2", h), null);
  assert.equal(screenText("t1", { ...h, terminalRows: () => { throw new Error("no"); } }), null);
  assert.equal(screenText("t1", { ...h, terminalRows: (_a, from) => (from ? { total: 90, rows: [] } : { total: 90, rows: [] }) }), null);
});
