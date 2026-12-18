import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_TAP, sessionOf, tapRecord, tapStep, tapPath } from "../claude/prompt-tap/hooks/tap.js";

test("the box starts empty, with no suggestion", () => {
  assert.deepEqual(EMPTY_TAP, { typed: false, suggestion: null });
});

test("a shown suggestion is kept while the box is empty", () => {
  const s = tapStep(EMPTY_TAP, { kind: "suggest", text: "post the release notes", shown: true });
  assert.deepEqual(s, { typed: false, suggestion: "post the release notes" });
});

test("a suggestion that didn't show is none", () => {
  const s = tapStep({ typed: false, suggestion: "old" }, { kind: "suggest", text: "new", shown: false });
  assert.deepEqual(s, { typed: false, suggestion: null });
});

test("text in the box is typed; an emptied box is not", () => {
  const shown = tapStep(EMPTY_TAP, { kind: "suggest", text: "run the tests", shown: true });
  const typed = tapStep(shown, { kind: "box", text: "fix the" });
  assert.equal(typed.typed, true);
  // Taking the suggestion with Tab puts it in the box: that's typed text now.
  assert.equal(tapStep(shown, { kind: "box", text: "run the tests" }).typed, true);
  assert.deepEqual(tapStep(typed, { kind: "box", text: "" }), { typed: false, suggestion: "run the tests" });
});

test("a box that can't be read counts as typed", () => {
  assert.equal(tapStep(EMPTY_TAP, { kind: "box", text: undefined }).typed, true);
});

test("a sent prompt drops the suggestion and empties the box", () => {
  assert.deepEqual(tapStep({ typed: true, suggestion: "x" }, { kind: "submit" }), EMPTY_TAP);
});

test("an event it doesn't know changes nothing", () => {
  const s = { typed: true, suggestion: null };
  assert.equal(tapStep(s, { kind: "other" }), s);
  assert.equal(tapStep(s, null), s);
});

test("the record names the session and when it was written", () => {
  const rec = JSON.parse(tapRecord({ typed: false, suggestion: "go" }, "abc-123", 1700000000000));
  assert.deepEqual(rec, { v: 1, session: "abc-123", typed: false, suggestion: "go", at: 1700000000000 });
});

test("the session is the transcript file's name", () => {
  assert.equal(sessionOf("/home/u/.claude/projects/-p/0b1c2d3e-aaaa-bbbb-cccc-1234567890ab.jsonl"), "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab");
  assert.equal(sessionOf(""), null);
  assert.equal(sessionOf(undefined), null);
  assert.equal(sessionOf("/x/notes.txt"), null);
});

test("the record lives under the terminal's address, and only a plain one", () => {
  assert.equal(tapPath("/home/u", "t4z8"), "/home/u/.cache/herdr-chat/prompt/t4z8.json");
  assert.equal(tapPath("/home/u", "../x"), null);
  assert.equal(tapPath("/home/u", ""), null);
  assert.equal(tapPath("/home/u", undefined), null);
  assert.equal(tapPath("", "t1"), null);
});
