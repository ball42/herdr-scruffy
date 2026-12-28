// kit-update's pure half (update.js): what update.sh prints, and what the dialog says for it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyRows, dialogSize, dialogView, isRunning, parseShow, parseState, rowHeights, versionPx } from "../herdr/mods/kit-update/update.js";
import { scrollRow } from "../herdr/mods/kit-update/scroll-row.js";
import { UPDATE_DIALOG } from "../herdr/mods/herdr-signals/strip-fit.js";

const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);
const GROUPS = [{ name: "v0.1.60", changes: [{ text: "One", pr: "#80" }, { text: "Two", pr: null }] }, { name: "Your kit's own changes", changes: [{ text: "Three", pr: null }] }];
const READY = { root: "/kit dir", from: "v0.1.59", to: "v0.1.60", target: SHA, total: 3, groups: GROUPS };
const NONE = { root: "/kit dir", none: true };
const state = (step, over = {}) => ({ step, target: SHA, from: "v0.1.59", to: "v0.1.60", total: 3, log: "/l/update.log", restart: null, reason: null, groups: GROUPS, ...over });
const view = (o) => dialogView({ show: READY, state: null, waiting: false, followed: false, ...o });
const labels = (v) => v.buttons.map((b) => b.label);
const steps = (v) => v.steps.map((s) => [s.mark, s.label, s.note]);

test("kit-update: the dialog's size is the one herdr-signals opens", () => {
  assert.deepEqual(dialogSize(), { width: 513, height: 500 });
  assert.deepEqual(UPDATE_DIALOG, dialogSize());
});

test("parseShow: an update, with each subject's PR number taken off its end", () => {
  const text = `root=/kit dir\nfrom=v0.1.59\nto=v0.1.60\ntarget=${SHA}\ntotal=23\nchange=An update button (#80)\nchange=a = b (#7) again\nchange=Plain\n`;
  assert.deepEqual(parseShow(text), {
    root: "/kit dir", from: "v0.1.59", to: "v0.1.60", target: SHA, total: 23,
    groups: [{ name: null, changes: [{ text: "An update button", pr: "#80" }, { text: "a = b (#7) again", pr: null }, { text: "Plain", pr: null }] }],
  });
});

test("parseShow: the changes by version, in the order printed, their Markdown as plain text; a group with none is left out", () => {
  const text = `root=/k\nfrom=v1\nto=v3\ntarget=${SHA}\ntotal=3\ngroup=v3\nchange=\`cmd-alt-u\` says **why**, see [the docs](https://x.y/z)\ngroup=v2\ngroup=Your kit's own changes\nchange=group=a\nchange=Mine (#4)\n`;
  assert.deepEqual(parseShow(text).groups, [
    { name: "v3", changes: [{ text: "cmd-alt-u says why, see the docs", pr: null }] },
    { name: "Your kit's own changes", changes: [{ text: "group=a", pr: null }, { text: "Mine", pr: "#4" }] },
  ]);
});

test("parseShow: a refusal, nothing newer, and text that says neither", () => {
  assert.deepEqual(parseShow("root=/k\nrefuse=Not on main (on x).\n"), { root: "/k", refuse: "Not on main (on x)." });
  assert.deepEqual(parseShow("root=\nrefuse=No install record yet.\n"), { root: "", refuse: "No install record yet." });
  assert.deepEqual(parseShow("root=/k\nnone=1\n"), { root: "/k", none: true, current: null, commit: null });
  for (const bad of ["", null, "root=/k\n", "root=/k\nfrom=a\nto=b\ntarget=abc\ntotal=1\n"]) assert.equal(parseShow(bad), null, String(bad));
});

test("parseState: every key, empty ones as null, and no state without a known step", () => {
  assert.deepEqual(parseState(`step=done\ntarget=${SHA}\nfrom=v1\nto=v2\ntotal=3\nlog=/a b/l\ngroup=v2\nchange=One (#80)\nrestart=restart Herdr to load x=y\n`),
    { step: "done", target: SHA, from: "v1", to: "v2", total: 3, log: "/a b/l", restart: "restart Herdr to load x=y", reason: null, groups: [{ name: "v2", changes: [{ text: "One", pr: "#80" }] }] });
  assert.deepEqual(parseState(`step=failed\ntarget=${SHA}\nfrom=\nto=\ntotal=\nlog=/l\nreason=Gone.\n`),
    { step: "failed", target: SHA, from: null, to: null, total: null, log: "/l", restart: null, reason: "Gone.", groups: [] });
  for (const bad of ["", null, undefined, "step=\n", "step=later\n"]) assert.equal(parseState(bad), null);
  assert.deepEqual(["download", "install", "done", "failed"].filter((s) => isRunning(state(s))), ["download", "install"]);
  assert.equal(isRunning(null), false);
});

test("dialogView: loading until both answers are in", () => {
  for (const v of [view({ show: null }), view({ state: undefined })]) {
    assert.equal(v.kind, "loading");
    assert.deepEqual(labels(v), ["Close"]);
  }
});

test("dialogView: ready, with every change; an overlay's own alone names one version, not v → v", () => {
  const v = view({});
  assert.deepEqual([v.kind, v.title, v.from, v.to], ["ready", "A newer version is ready", "v0.1.59", "v0.1.60"]);
  assert.deepEqual(labels(v), ["Not now", "Update"]);
  assert.deepEqual(v.groups, GROUPS);
  const own = view({ show: { ...READY, from: "v0.1.60" } });
  assert.deepEqual([own.kind, own.title, own.from, own.to], ["ready", "Your kit has new changes", null, "v0.1.60"]);
});

test("dialogView: updating, step by step; asked but not yet answered counts", () => {
  const asked = view({ waiting: true });
  assert.deepEqual([asked.kind, asked.title, asked.from, asked.to], ["updating", "Updating", "v0.1.59", "v0.1.60"]);
  assert.deepEqual(labels(asked), ["Hide"]);
  const first = [["now", "Downloading", "3 changes"], ["todo", "Installing", null], ["todo", "Ready", null]];
  assert.deepEqual(steps(asked), first);
  assert.deepEqual(steps(view({ state: state("download") })), first);
  assert.deepEqual(steps(view({ state: state("install", { total: 1 }) })), [["done", "Downloaded", "1 change"], ["now", "Installing", "Your agents keep running"], ["todo", "Ready", null]]);
  assert.equal(view({ waiting: true, state: state("failed") }).kind, "updating", "Try again: the old failure is not the answer");
});

test("dialogView: a running step shows over everything, a missing or refusing show too", () => {
  for (const show of [null, NONE, { root: "", refuse: "No." }]) assert.equal(view({ show, state: state("install") }).kind, "updating");
});

test("dialogView: up to date another way, with a restart still waiting, asks for it", () => {
  const cur = { ...NONE, current: "v0.1.74", commit: "b".repeat(40) };
  const v = view({ show: cur, state: state("done", { restart: "restart Herdr to load new glyph art" }) });
  assert.deepEqual([v.kind, labels(v)], ["current", ["Later", "Restart Herdr"]]);
  assert.deepEqual(steps(v).map(([mark]) => mark), ["restart"]);
  assert.deepEqual(labels(view({ show: cur, state: state("done") })), ["Close"]);
});

test("dialogView: done, with the restart step only when install asked for one", () => {
  const plain = view({ show: NONE, state: state("done") });
  assert.deepEqual([plain.kind, plain.title, plain.from, plain.to], ["done", "You're up to date", "v0.1.59", "v0.1.60"]);
  assert.deepEqual(plain.groups, GROUPS, "what changed stays");
  assert.deepEqual(labels(plain), ["Done"]);
  assert.deepEqual(steps(plain), [["done", "Installed", "Mods reloaded, layout rebuilt"]]);
  const again = view({ show: NONE, state: state("done", { restart: "restart Herdr to load the new mods: kit-x" }) });
  assert.deepEqual(labels(again), ["Later", "Restart Herdr"]);
  assert.deepEqual(steps(again)[1], ["restart", "Restart Herdr when you like", "The new parts load then. Your agents keep running."]);
  assert.equal(again.log, "/l/update.log");
});

test("parseShow: none=1 names the version installed", () => {
  assert.deepEqual(parseShow("root=/k\nnone=1\ncurrent=v0.1.74\n"), { root: "/k", none: true, current: "v0.1.74", commit: null });
  assert.equal(parseShow(`root=/k\nnone=1\ncommit=${SHA}\n`).commit, SHA);
});

// The check key: Checking…, then the offer, up to date with the version, or why it couldn't check.
test("dialogView: a check asked for shows Checking until it answers, and Enter has nothing to press", () => {
  for (const check of [{ state: "checking" }]) {
    const v = view({ show: null, state: undefined, check });
    assert.deepEqual([v.kind, v.title, labels(v)], ["checking", "Checking for updates…", ["Close"]]);
  }
});

test("dialogView: after a check, up to date names the version; offline or no telling says why it couldn't check", () => {
  const done = (o = {}) => ({ state: "done", offline: false, problem: null, ...o });
  const cur = { ...NONE, current: "v0.1.74" };
  assert.deepEqual([view({ show: cur, check: done() }).kind, view({ show: cur, check: done() }).title], ["current", "You're up to date (v0.1.74)"]);
  const off = view({ show: cur, check: done({ offline: true }) });
  assert.deepEqual([off.kind, off.title], ["unchecked", "Couldn't check for updates"]);
  assert.match(off.reason, /couldn't reach/i);
  assert.match(off.reason, /v0\.1\.74/);
  const why = view({ show: null, state: undefined, check: done({ problem: "No install record yet. Run ./install.sh in the checkout first." }) });
  assert.deepEqual([why.kind, why.reason, labels(why)], ["unchecked", "No install record yet. Run ./install.sh in the checkout first.", ["Close"]]);
  // An update on offer from the last fetch is still an offer.
  assert.equal(view({ check: done({ offline: true }) }).kind, "ready");
  assert.equal(view({ check: done() }).kind, "ready");
});

test("dialogView: current when nothing is newer and no update ended in done", () => {
  for (const s of [null, state("failed")]) {
    const v = view({ show: NONE, state: s });
    assert.deepEqual([v.kind, v.title], ["current", "You're up to date"]);
    assert.deepEqual(labels(v), ["Close"]);
  }
});

test("dialogView: how an update this dialog followed ended shows, though the checkout can't update now", () => {
  const show = { root: "/k", refuse: "Not on main." };
  const failed = view({ show, state: state("failed", { reason: "Update failed: install." }), followed: true });
  assert.deepEqual([failed.kind, failed.reason], ["failed", "Update failed: install."]);
  assert.equal(view({ show, state: state("done"), followed: true }).kind, "done");
  assert.equal(view({ show, state: null, followed: true }).kind, "refused");
});

test("dialogView: refused, whatever an update this dialog didn't follow left", () => {
  for (const s of [null, state("done"), state("failed")]) {
    const v = view({ show: { root: "/k", refuse: "Not on main." }, state: s });
    assert.deepEqual([v.kind, v.title, v.reason], ["refused", "Can't update yet", "Not on main."]);
    assert.deepEqual(labels(v), ["Close"]);
  }
});

test("dialogView: failed for the version on offer, in a fresh copy too; for another one ready wins unless followed", () => {
  const v = view({ state: state("failed", { reason: "Update failed: install." }) });
  assert.deepEqual([v.kind, v.title, v.reason, v.log], ["failed", "The update didn't finish", "Update failed: install.", "/l/update.log"]);
  assert.deepEqual(labels(v), ["Close", "Try again"]);
  const old = state("failed", { target: OTHER });
  assert.equal(view({ state: old }).kind, "ready");
  assert.equal(view({ state: old, followed: true }).kind, "failed");
});

test("dialogView: an old done doesn't hide a newer version; the one this dialog followed stays", () => {
  assert.equal(view({ state: state("done", { target: OTHER }) }).kind, "ready");
  assert.equal(view({ state: state("done", { target: OTHER }), followed: true }).kind, "done");
});

test("dialogView: Update, Try again and Restart Herdr do what they say, and the last button is the main one", () => {
  const ids = (v) => v.buttons.map((b) => b.id);
  assert.deepEqual(ids(view({})), ["close", "update"]);
  assert.deepEqual(ids(view({ state: state("failed") })), ["close", "again"]);
  assert.deepEqual(ids(view({ show: NONE, state: state("done", { restart: "r" }) })), ["close", "restart"]);
});

test("versionPx: the mock's size for two versions, smaller for long names", () => {
  assert.equal(versionPx("v0.1.59", "v0.1.60"), 32);
  assert.equal(versionPx(null, "v0.1.60"), 32);
  assert.ok(versionPx("v0.1.59-12-gabc1234", "abc1234") < 32);
});

test("dialogView: up to date is said only when the last check found nothing newer", () => {
  const done = (o = {}) => ({ state: "done", offline: false, problem: null, ...o });
  // A newer version came out while this one went in.
  const next = view({ show: { ...READY, to: "v0.1.61", target: OTHER }, state: state("done"), followed: true });
  assert.deepEqual([next.kind, next.title, next.to], ["done", "Update installed", "v0.1.60"]);
  assert.deepEqual(next.buttons, [{ id: "next", label: "See v0.1.61" }, { id: "close", label: "Done" }], "it is shown before it can be installed");
  assert.deepEqual(next.groups, GROUPS);
  const own = view({ show: { ...READY, target: OTHER }, state: state("done", { restart: "r" }), followed: true });
  assert.deepEqual(labels(own), ["Later", "See what's newer", "Restart Herdr"]);
  assert.equal(view({ show: { root: "/k", refuse: "Not on main." }, state: state("done"), followed: true }).title, "Update installed");
  // The check key, offline: the last update's list stays, but not its claim.
  const off = view({ show: { ...NONE, current: "v0.1.60", commit: SHA }, state: state("done"), check: done({ offline: true }) });
  assert.deepEqual([off.kind, off.title, off.groups], ["unchecked", "Couldn't check for updates", GROUPS]);
  for (const v of [next, own, off]) assert.equal(v.title.includes("up to date"), false);
});

test("dialogView: opened again, the last update's list stays while it is what is installed", () => {
  const done = { state: "done", offline: false, problem: null };
  const same = view({ show: { ...NONE, current: "v0.1.60", commit: SHA }, state: state("done"), check: done });
  assert.deepEqual([same.kind, same.title, same.from, same.to, same.groups], ["done", "You're up to date", "v0.1.59", "v0.1.60", GROUPS]);
  // Installed by hand since: the state file's update is an old one.
  const since = view({ show: { ...NONE, current: "v0.1.62", commit: OTHER }, state: state("done"), check: done });
  assert.deepEqual([since.kind, since.title], ["current", "You're up to date (v0.1.62)"]);
});

test("bodyRows: one row for each thing drawn, in order", () => {
  const rows = bodyRows(view({ show: NONE, state: state("done") }));
  assert.deepEqual(rows.map((r) => r.kind), ["step", "head", "change", "change", "head", "change"]);
  assert.deepEqual(bodyRows({ kind: "unchecked", reason: "No.", steps: [], groups: GROUPS }).map((r) => r.kind).slice(0, 2), ["said", "head"]);
  assert.equal(rowHeights(rows).length, rows.length);
  const long = [{ kind: "change", change: { text: "x".repeat(300), pr: null } }, { kind: "change", change: { text: "x", pr: null } }];
  assert.ok(rowHeights(long)[0] > rowHeights(long)[1], "a wrapped change is taller");
});

// A list as Herdr scrolls it: a revealed row moves it the least it can.
function scroller(heights, viewport) {
  const content = heights.reduce((a, b) => a + b, 0);
  const s = { offset: 0, last: null };
  s.press = (key, guess = heights) => {
    const row = scrollRow(key, guess, { offset: s.offset, viewport, content }, s.last);
    if (row === null) return null;
    s.last = { row, offset: s.offset };
    const top = heights.slice(0, row).reduce((a, b) => a + b, 0);
    if (top < s.offset) s.offset = top;
    else if (top + heights[row] > s.offset + viewport) s.offset = top + heights[row] - viewport;
    return row;
  };
  return s;
}

test("scrollRow: each down and up moves the list, to both ends, home and end jump, and other keys don't", () => {
  const heights = [36, 34, 74, 54, 34, 36, 94, 34, 54, 34, 74];
  const total = heights.reduce((a, b) => a + b, 0);
  for (const guess of [heights, heights.map((h, i) => (i % 2 ? h * 1.3 : h * 0.8))]) {
    const s = scroller(heights, 200);
    for (let i = 0, was = -1; s.offset < total - 200; i++) {
      was = s.offset;
      s.press("down", guess);
      if (s.offset === was) s.press("down", guess); // a wrong guess costs one press, never a stuck list
      if (s.offset === was) s.press("down", guess);
      assert.ok(s.offset > was, `press ${i} moved it`);
    }
    for (let was; s.offset > 0;) {
      was = s.offset;
      for (let n = 0; n < 3 && s.offset === was; n++) s.press("up", guess);
      assert.ok(s.offset < was);
    }
    s.press("end", guess);
    assert.equal(s.offset, total - 200);
    s.press("pageup", guess);
    assert.ok(s.offset < total - 300);
    s.press("home", guess);
    assert.equal(s.offset, 0);
  }
  assert.equal(scroller(heights, 200).press("enter"), null);
  });
