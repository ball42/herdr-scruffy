// The update button's pure half: reading the install record and update.sh's answer, when to ask, and the button's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buttonTexts } from "../herdr/mods/herdr-signals/strip-fit.js";
import { UPDATE_EVERY_MS, checkNotes, parseCheck, parseSource, updateButton, updateChip, updateDue } from "../herdr/mods/herdr-signals/update.js";

test("checkNotes: a fetch that failed and a reason there is no telling, beside the answer", () => {
  assert.deepEqual(checkNotes(""), { offline: false, problem: null });
  assert.deepEqual(checkNotes("count=1\nfetch=failed\n"), { offline: true, problem: null });
  assert.deepEqual(checkNotes("fetch=failed\nproblem=This checkout has no origin/main to compare with.\n"), { offline: true, problem: "This checkout has no origin/main to compare with." });
  assert.equal(parseCheck("count=1\nfetch=failed\n").count, 1, "the answer still reads");
});

test("parseCheck: a version, a count or both; anything else is no update", () => {
  assert.deepEqual(parseCheck("version=v0.1.59\n"), { version: "v0.1.59", count: 0 });
  assert.deepEqual(parseCheck("count=3\n"), { version: null, count: 3 });
  assert.deepEqual(parseCheck("version=v0.1.59\ncount=2\n"), { version: "v0.1.59", count: 2 });
  assert.equal(parseCheck(""), null);
  assert.equal(parseCheck(undefined), null);
  assert.equal(parseCheck("count=0\n"), null, "nothing to install");
  assert.equal(parseCheck("version=$(x)\ncount=-1\n"), null);
  assert.equal(parseCheck("version=v1.2-rc1\n"), null);
});

test("parseCheck: pin=same is an overlay's own change, at the version already installed", () => {
  assert.deepEqual(parseCheck("version=v0.1.71\ncount=3\npin=same\n"), { version: "v0.1.71", count: 3, own: true });
  assert.deepEqual(parseCheck("version=v0.1.72\ncount=1\n"), { version: "v0.1.72", count: 1 });
  assert.deepEqual(parseCheck("version=v0.1.72\ncount=1\npin=x\n"), { version: "v0.1.72", count: 1 });
});

test("parseSource: the checkout and its script, only as absolute paths", () => {
  assert.equal(parseSource(null), null);
  assert.equal(parseSource(""), null);
  assert.equal(parseSource("root=here\nscript=/a/update.sh\n"), null);
  assert.equal(parseSource("root=/a\nscript=update.sh\n"), null);
  assert.equal(parseSource("root=/a\n"), null);
  assert.deepEqual(parseSource("root=/a b\nfollow=main\ncommit=1\nscript=/a b/update.sh\n"), { root: "/a b", script: "/a b/update.sh" });
  assert.deepEqual(parseSource("root=/a=b\nscript=/a=b/update.sh\n"), { root: "/a=b", script: "/a=b/update.sh" });
});

test("updateDue: at once, then every 3 hours, and never while switched off", () => {
  assert.equal(UPDATE_EVERY_MS, 10_800_000);
  assert.equal(updateDue(0, null, true), true);
  assert.equal(updateDue(UPDATE_EVERY_MS - 1, 0, true), false);
  assert.equal(updateDue(UPDATE_EVERY_MS, 0, true), true);
  assert.equal(updateDue(UPDATE_EVERY_MS, 0, false), false);
  assert.equal(updateDue(0, null, false), false);
  assert.equal(updateDue(999, 1000, true), true, "a clock set back would otherwise put the next check off by as much");
  assert.equal(updateDue(999, 1000, false), false);
});

test("updateChip: the accent, in the first ink that reads on it; the text colour when a theme has no plain accent", () => {
  const t = { accent: "#7fd4b0", background: "#0c1a18", foreground: "#cfe3d8" };
  assert.deepEqual(updateChip(t), { fill: "#7fd4b0", ink: "#0c1a18" });
  assert.deepEqual(updateChip({ ...t, background: "#7fd4b0" }), { fill: "#7fd4b0", ink: "#000000" }, "neither of the theme's own reads");
  assert.deepEqual(updateChip({ ...t, accent: null }), { fill: "#cfe3d8", ink: "#0c1a18" });
});

test("updateButton: names the version, else counts the changes", () => {
  assert.equal(updateButton(null), null);
  assert.deepEqual(updateButton({ version: "v0.1.59", count: 2 }), {
    id: "update", glyph: "↑", label: "update v0.1.59", short: "↑ update", tip: "A newer version is ready. Click to see what changed.",
  });
  assert.equal(updateButton({ version: null, count: 3 }).label, "update (3)");
  // An overlay's own changes alone: the version is the installed one, so the button doesn't name it as new.
  assert.equal(updateButton({ version: "v0.1.71", count: 3, own: true }).label, "update your kit");
  // A bare ↑ among the strip's other icons was missed, so the word stays at the narrowest level too.
  assert.deepEqual(buttonTexts("icons", "Hoth", false, null, [updateButton({ version: "v0.1.59", count: 2 })]).addons, ["↑ update"]);
});
