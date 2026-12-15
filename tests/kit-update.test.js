// kit-update's pure half (update.js): what update.sh prints, and what the dialog says for it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dialogSize, dialogView, isRunning, parseShow, parseState, versionPx } from "../herdr/mods/kit-update/update.js";
import { UPDATE_DIALOG } from "../herdr/mods/herdr-signals/strip-fit.js";

const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);
const READY = { root: "/kit dir", from: "v0.1.59", to: "v0.1.60", target: SHA, total: 3, changes: [{ text: "One", pr: "#80" }] };
const NONE = { root: "/kit dir", none: true };
const state = (step, over = {}) => ({ step, target: SHA, from: "v0.1.59", to: "v0.1.60", total: 3, log: "/l/update.log", restart: null, reason: null, ...over });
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
    changes: [{ text: "An update button", pr: "#80" }, { text: "a = b (#7) again", pr: null }, { text: "Plain", pr: null }],
  });
});

test("parseShow: a refusal, nothing newer, and text that says neither", () => {
  assert.deepEqual(parseShow("root=/k\nrefuse=Not on main (on x).\n"), { root: "/k", refuse: "Not on main (on x)." });
  assert.deepEqual(parseShow("root=\nrefuse=No install record yet.\n"), { root: "", refuse: "No install record yet." });
  assert.deepEqual(parseShow("root=/k\nnone=1\n"), { root: "/k", none: true, current: null });
  for (const bad of ["", null, "root=/k\n", "root=/k\nfrom=a\nto=b\ntarget=abc\ntotal=1\n"]) assert.equal(parseShow(bad), null, String(bad));
});

test("parseState: every key, empty ones as null, and no state without a known step", () => {
  assert.deepEqual(parseState(`step=done\ntarget=${SHA}\nfrom=v1\nto=v2\ntotal=3\nlog=/a b/l\nrestart=restart Herdr to load x=y\n`),
    { step: "done", target: SHA, from: "v1", to: "v2", total: 3, log: "/a b/l", restart: "restart Herdr to load x=y", reason: null });
  assert.deepEqual(parseState(`step=failed\ntarget=${SHA}\nfrom=\nto=\ntotal=\nlog=/l\nreason=Gone.\n`),
    { step: "failed", target: SHA, from: null, to: null, total: null, log: "/l", restart: null, reason: "Gone." });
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

test("dialogView: ready, with the changes and how many more there are", () => {
  const v = view({});
  assert.deepEqual([v.kind, v.title, v.from, v.to], ["ready", "A newer version is ready", "v0.1.59", "v0.1.60"]);
  assert.deepEqual(labels(v), ["Not now", "Update"]);
  assert.deepEqual(v.changes, READY.changes);
  assert.equal(v.more, 2);
  assert.equal(view({ show: { ...READY, total: 1 } }).more, 0);
});

test("dialogView: updating, step by step; asked but not yet answered counts", () => {
  const asked = view({ waiting: true });
  assert.deepEqual([asked.kind, asked.title, asked.from, asked.to], ["updating", "Updating", "v0.1.59", "v0.1.60"]);
  assert.deepEqual(labels(asked), ["Hide"]);
  const first = [["now", "Downloading", "3 changes"], ["todo", "Installing", null], ["todo", "Ready", null]];
  assert.deepEqual(steps(asked), first);
  assert.deepEqual(steps(view({ state: state("download") })), first);
  assert.deepEqual(steps(view({ state: state("install", { total: 1 }) })), [["done", "Downloaded", "1 change"], ["now", "Installing", "Your Claudes keep running"], ["todo", "Ready", null]]);
  assert.equal(view({ waiting: true, state: state("failed") }).kind, "updating", "Try again: the old failure is not the answer");
});

test("dialogView: a running step shows over everything, a missing or refusing show too", () => {
  for (const show of [null, NONE, { root: "", refuse: "No." }]) assert.equal(view({ show, state: state("install") }).kind, "updating");
});

test("dialogView: done, with the restart step only when install asked for one", () => {
  const plain = view({ show: NONE, state: state("done") });
  assert.deepEqual([plain.kind, plain.title, plain.from, plain.to], ["done", "You're up to date", null, "v0.1.60"]);
  assert.deepEqual(labels(plain), ["Done"]);
  assert.deepEqual(steps(plain), [["done", "Downloaded", "3 changes"], ["done", "Installed", "Mods reloaded, layout rebuilt"], ["done", "Ready", null]]);
  const again = view({ show: NONE, state: state("done", { restart: "restart Herdr to load the new mods: kit-x" }) });
  assert.deepEqual(labels(again), ["Later", "Restart Herdr"]);
  assert.deepEqual(steps(again)[2], ["restart", "Restart Herdr when you like", "The new parts load then. Your Claudes keep running."]);
  assert.equal(again.log, "/l/update.log");
});

test("parseShow: none=1 names the version installed", () => {
  assert.deepEqual(parseShow("root=/k\nnone=1\ncurrent=v0.1.74\n"), { root: "/k", none: true, current: "v0.1.74" });
  assert.deepEqual(parseShow("root=/k\nnone=1\n"), { root: "/k", none: true, current: null });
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
