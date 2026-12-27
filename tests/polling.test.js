// herdr-signals/polling.js and scripts/copies.mjs: how many copies of the kit poll, as ./install.sh --check says it.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FRESH_MS, GAP_MS, MARK_MS, SETTLE_MS, countCopies, markStep } from "../herdr/mods/herdr-signals/polling.js";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "copies.mjs");
const S = 1_000;
const NOW = 1_800_000_000_000;
const homes = [];
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });

test("a copy marks its first poll, then renews the mark every MARK_MS and keeps its start", () => {
  const first = markStep(null, NOW);
  assert.deepEqual(first, { from: NOW, at: NOW });
  assert.equal(markStep(first, NOW + MARK_MS - 1), null);
  assert.deepEqual(markStep(first, NOW + MARK_MS), { from: NOW, at: NOW + MARK_MS });
});

test("after a gap, or a clock set back, a copy's stretch starts again", () => {
  const mark = { from: NOW - 3_600 * S, at: NOW };
  assert.deepEqual(markStep(mark, NOW + GAP_MS + 1), { from: NOW + GAP_MS + 1, at: NOW + GAP_MS + 1 });
  assert.deepEqual(markStep(mark, NOW - S), { from: NOW - S, at: NOW - S });
});

// The kit was installed two days ago and Herdr started yesterday, unless the test says otherwise.
const count = (marks, more = {}) => countCopies({ marks, now: NOW, since: NOW - 48 * 3_600 * S, started: NOW - 24 * 3_600 * S, ...more });
const long = { from: NOW - 3_600 * S, at: NOW - 5 * S };

test("one fresh mark is one copy, and two that overlap are two", () => {
  assert.deepEqual(count([long]), { state: "counted", copies: 1, ago: 5 * S });
  assert.equal(count([long, { from: NOW - 600 * S, at: NOW - 9 * S }]).copies, 2);
  assert.equal(count([long, { from: NOW - 600 * S, at: NOW }, { from: NOW - 300 * S, at: NOW }]).copies, 3);
});

test("a copy that stopped as the next one started isn't counted, though its mark is still fresh", () => {
  assert.equal(count([{ from: NOW - 900 * S, at: NOW - 45 * S }, { from: NOW - 40 * S, at: NOW - 3 * S }]).copies, 1);
});

test("a copy that took the poll back is one copy, not two", () => {
  // It polled, a second one did, and it polls again: its stretch started afresh (main.js standsDown).
  assert.equal(count([{ from: NOW - 32 * S, at: NOW - 2 * S }, { from: NOW - 55 * S, at: NOW - 34 * S }]).copies, 1);
});

test("what can't be known is said so, never one copy", () => {
  assert.equal(count([]).state, "none");
  assert.equal(count([{ from: NOW - 900 * S, at: NOW - FRESH_MS - 1 }]).state, "none", "an old mark");
  assert.equal(count([{ from: NOW + 900 * S, at: NOW + 900 * S }]).state, "none", "a mark from a clock that was ahead");
  assert.equal(count([{ from: NOW - SETTLE_MS + 1, at: NOW }]).state, "young", "another copy may not have marked yet");
  assert.equal(count([{ from: NOW - 50 * S, at: NOW - 50 * S }]).state, "young", "seen polling once, however long ago");
  assert.equal(count([long], { started: NOW - 49 * 3_600 * S }).state, "older", "a copy from before the marks may run in this Herdr");
  assert.equal(count([long], { started: null }).state, "older");
  assert.equal(count([long], { since: null }).state, "older");
  assert.equal(count([long], { bad: 1 }).state, "unread");
});

test("a start in the very second the marks came in doesn't count as after it", () => {
  const since = NOW - 48 * 3_600 * S;
  assert.equal(count([long], { since, started: since + 900 }).state, "older");
  assert.equal(count([long], { since, started: since + S }).state, "counted");
});

test("a mark from before Herdr last started is of a copy that ended with it", () => {
  const restarted = { started: NOW - 3 * S };
  assert.equal(count([long], restarted).state, "none", "the new Herdr's copy hasn't marked yet");
  assert.equal(count([long, { from: NOW - 600 * S, at: NOW - 9 * S }], restarted).state, "none", "nor are two old ones two");
  assert.equal(count([long, { from: NOW, at: NOW }], restarted).state, "young");
});

test("two copies that poll too seldom to join their marks up are never called one", () => {
  // poll_ms of 70 s: every mark begins a stretch of its own.
  let a = null, b = null;
  for (let t = 0; t < 600; t++) {
    const now = NOW + t * S;
    if (t % 70 === 0) a = markStep(a, now) ?? a;
    if (t % 70 === 35) b = markStep(b, now) ?? b;
    assert.notDeepEqual([count([a, b].filter(Boolean), { now }).state, count([a, b].filter(Boolean), { now }).copies], ["counted", 1], `${t} s`);
  }
});

test("two copies that poll half a minute apart, as with the display off, are never called one", () => {
  let a = null, b = null;
  const said = new Set();
  for (let t = 0; t < 600; t++) {
    const now = NOW + t * S;
    if (t % 30 === 0) a = markStep(a, now) ?? a;
    if (t >= 100 && t % 30 === 29) b = markStep(b, now) ?? b;
    const c = count([a, b].filter(Boolean), { now });
    if (b) { said.add(c.state + c.copies); assert.notDeepEqual([c.state, c.copies], ["counted", 1], `${t} s`); }
  }
  assert.ok(said.has("counted2"));
});

test("two copies are two, whatever else isn't known", () => {
  const two = [long, { from: NOW - 5 * S, at: NOW }];
  assert.deepEqual(count(two, { started: null, bad: 1 }), { state: "counted", copies: 2, ago: 0 });
});

/** A made-up Mac: marks as [from, at] seconds ago, when the marks came in, when Herdr started. */
function mac(marks, { since = 7_200, started = 3_600, app = null } = {}) {
  const h = mkdtempSync(join(tmpdir(), "copies-"));
  homes.push(h);
  const kit = join(h, "kit"), herdr = join(h, "herdr");
  mkdirSync(join(kit, "polling"), { recursive: true });
  mkdirSync(herdr);
  const now = Date.now();
  if (since !== null) writeFileSync(join(kit, "polling", "since"), `${Math.floor(now / S) - since}\n`);
  if (started !== null) {
    writeFileSync(join(herdr, "herdr-app.sock"), "");
    utimesSync(join(herdr, "herdr-app.sock"), now / S - started, now / S - started);
  }
  marks.forEach((m, i) => writeFileSync(join(kit, "polling", `${i}.json`), typeof m === "string" ? m : JSON.stringify({ app: app ?? herdr, from: now - m[0] * S, at: now - m[1] * S })));
  return { kit, herdr };
}
function said({ kit, herdr }) {
  const r = spawnSync(process.execPath, [SCRIPT, kit, herdr], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim().split("\n").length, 1, r.stdout);
  return r.stdout.trim();
}

test("the line: one copy is ok, more is a warning with what to do, and the rest can't tell", () => {
  assert.match(said(mac([[600, 3]])), /^ok 1 copy of the kit is polling Herdr \(herdr-signals, last seen \d+ s ago\)$/);
  assert.match(said(mac([[600, 3], [300, 2]])), /^warn 2 copies of the kit are polling Herdr .*: quit and reopen Herdr/);
  assert.match(said(mac([])), /^\? can't tell how many copies of the kit poll Herdr: none .* last minute.* open Herdr/i);
  assert.match(said(mac([[10, 1]])), /^\? can't tell .*check again in a minute/i);
  assert.match(said(mac([[600, 3]], { started: 9_000 })), /^\? can't tell .*: 1 says so, .*quit and reopen Herdr once/i);
  assert.match(said(mac([[600, 3]], { since: null })), /^\? can't tell .*\.\/install\.sh/);
  assert.match(said(mac([[600, 3], "{nope"])), /^\? can't tell .*couldn't be read/);
});

test("a copy in another Herdr's window, with a home of its own, isn't counted", () => {
  assert.match(said(mac([[600, 3]], { app: "/elsewhere/herdr" })), /^\? can't tell/);
});

test("no folder at all can't tell, and the check writes nothing", () => {
  const m = mac([[600, 3]]);
  const files = () => readdirSync(m.kit, { recursive: true }).map((f) => [f, statSync(join(m.kit, f)).mtimeMs]);
  const before = files();
  said(m);
  assert.deepEqual(files(), before);
  rmSync(join(m.kit, "polling"), { recursive: true });
  assert.match(said(m), /^\? can't tell/);
  assert.deepEqual(readdirSync(m.kit), []);
});
