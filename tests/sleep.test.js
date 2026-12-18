// ☾ Sleep and ☾ Wake (herdr-signals/sleep.js): when a finished Claude may be ended, what its prompt holds, and how a sleeping one is kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXIT_COMMAND, SLEEP_SETTLE_MS, canOffer, dropSleep, promptDraft, readPromptTap, readSleeping, sleepRefusal, sleepStart, sleepStep, wakeCommand, wakeRows } from "../herdr/mods/herdr-signals/sleep.js";
import { PIN_GRACE_MS } from "../herdr/mods/herdr-signals/pins.js";
import { RESUME_KEEP_MS } from "../herdr/mods/herdr-signals/resume.js";

const S1 = "11111111-2222-4333-8444-555555555555";
const S2 = "99999999-2222-4333-8444-555555555555";
const row = (over = {}) => ({ address: "t1", app: "claude-code", status: "done", session: S1, background: 0, card: null, ...over });
const RULE = "─".repeat(40);
const screen = (prompt, more = []) => ["⏺ All done.", "", RULE, prompt, ...more, RULE, "  Opus ~/work", "  ⏵⏵ auto mode on"].join("\n");

test("a finished Claude Code here is offered Sleep; others are not", () => {
  assert.equal(canOffer(row()), true);
  assert.equal(canOffer(row({ status: "idle" })), true);
  assert.equal(canOffer(row({ status: "working" })), false);
  assert.equal(canOffer(row({ status: "blocked" })), false);
  assert.equal(canOffer(row({ app: "codex" })), false);
  assert.equal(canOffer(row({ address: "mini/t1" })), false, "another machine's");
  assert.equal(canOffer(null), false);
});

test("each refusal says why in words", () => {
  const why = (over, opts) => sleepRefusal(row(over), opts);
  assert.equal(why({}, { draft: "" }), null);
  assert.equal(why({ status: "working" }), "It's working.");
  assert.equal(why({ status: "blocked" }), "It's waiting on you.");
  assert.equal(why({ status: "unknown" }), "It hasn't finished.");
  assert.equal(why({ background: 2 }), "It left work running in the background.");
  assert.equal(why({ card: "run" }), "It has open Run or Ask cards.");
  assert.equal(why({ card: "ask" }), "It has open Run or Ask cards.");
  assert.equal(why({ group: "r-1" }), "It's part of a group an add-on is running.");
  assert.equal(why({}, { draft: "half a thought" }), "Something is typed in its prompt. Send it or clear it first.");
  assert.equal(why({}, { draft: null }), "Its prompt couldn't be read, so it was left running.");
  assert.equal(why({ app: "codex" }), "Only a Claude Code agent on this computer can sleep.");
  assert.equal(why({ address: "mini/t1" }), "Only a Claude Code agent on this computer can sleep.");
  assert.equal(why({ session: null }), "Its session isn't known, so it couldn't be woken again.");
  assert.equal(sleepRefusal(undefined), "It isn't on the rail any more.");
  assert.equal(why({}), null, "the prompt is checked only once it has been read");
});

test("the prompt is read from the screen: empty, typed, or not known", () => {
  assert.equal(promptDraft(screen("❯ ")), "");
  assert.equal(promptDraft(screen("❯")), "");
  assert.equal(promptDraft(screen("❯ post the release notes")), "post the release notes");
  assert.equal(promptDraft(screen("❯ first line", ["  second line"])), "first line\nsecond line");
  assert.equal(promptDraft(["╭" + "─".repeat(30) + "╮", "│ > typed here    │", "╰" + "─".repeat(30) + "╯"].join("\n")), "typed here");
  assert.equal(promptDraft("$ ls\nfile\n$ "), null, "no prompt box: not known");
  assert.equal(promptDraft(""), null);
  assert.equal(promptDraft(undefined), null);
  assert.equal(promptDraft("> quoted line in a reply\nmore"), null, "a > line without a rule above isn't the prompt");
});

test("going to sleep, asleep, and failing to sleep", () => {
  const panes = [{ terminal: "t1" }];
  let s = sleepStart({}, "t1", { session: S1, name: "alpha", cwd: "/work", space: "s1", space_name: "S" }, 1000);
  assert.equal(s.t1.asleep, null);
  let step = sleepStep(s, { agents: [{ address: "t1", session: S1 }], panes, now: 2000 });
  assert.equal(step.state.t1.asleep, null, "still running: on its way");
  step = sleepStep(s, { agents: [], panes, now: 3000 });
  assert.equal(step.state.t1.asleep, 3000, "gone from its terminal: asleep");
  assert.equal(step.changed, true);
  const failed = sleepStep(s, { agents: [{ address: "t1", session: S1 }], panes, now: 1000 + SLEEP_SETTLE_MS });
  assert.deepEqual(failed.failed, ["t1"]);
  assert.deepEqual(failed.state, {});
});

test("a sleeping agent stays past the Resume rows' day, until woken or dismissed", () => {
  const asleep = { t1: { session: S1, name: "alpha", cwd: "/work", space: "s1", space_name: "S", at: 0, asleep: 10, lost: null } };
  const later = 10 + RESUME_KEEP_MS + 3600_000;
  const step = sleepStep(asleep, { agents: [], panes: [{ terminal: "t1" }], now: later });
  assert.equal(step.changed, false);
  assert.deepEqual(wakeRows(step.state, {}, {}, later, 60_000).map((r) => [r.address, r.name, r.asleep, r.ended]), [["t1", "alpha", true, 10]]);
  assert.deepEqual(sleepStep(asleep, { agents: [{ address: "t1", session: S1 }], panes: [], now: later }).state, {}, "woken in its terminal");
  assert.deepEqual(sleepStep(asleep, { agents: [{ address: "t9", session: S1 }], panes: [{ terminal: "t1" }], now: later }).state, {}, "its session runs elsewhere");
  assert.deepEqual(sleepStep(asleep, { agents: [{ address: "t1", session: S2 }], panes: [], now: later }).state, {}, "another agent runs there");
  assert.deepEqual(dropSleep(asleep, "t1"), {});
});

test("a terminal that's gone keeps its entry through a restart's grace, with no row", () => {
  const asleep = { t1: { session: S1, name: "alpha", cwd: null, space: "s1", space_name: "S", at: 0, asleep: 10, lost: null } };
  const a = sleepStep(asleep, { agents: [], panes: [], now: 100 });
  assert.equal(a.state.t1.lost, 100);
  assert.deepEqual(wakeRows(a.state, {}, {}, 100, 60_000), []);
  assert.equal(sleepStep(a.state, { agents: [], panes: [{ terminal: "t1" }], now: 200 }).state.t1.lost, null, "back: the row returns");
  assert.deepEqual(sleepStep(a.state, { agents: [], panes: [], now: 100 + PIN_GRACE_MS }).state, {});
});

test("Wake rows carry the session's length and a press on its way", () => {
  const asleep = { t1: { session: S1, name: "alpha", cwd: null, space: "s1", space_name: "S", at: 0, asleep: 10, lost: null } };
  const [r] = wakeRows(asleep, { t1: { session_id: S1, turns: 86 } }, { t1: 500 }, 1000, 60_000);
  assert.equal(r.turns, 86);
  assert.equal(r.starting, true);
  assert.equal(wakeRows(asleep, { t1: { session_id: S2, turns: 86 } }, {}, 1000, 60_000)[0].turns, null);
});

test("waking types the resume command, through cd when the shell moved", () => {
  const e = { session: S1, cwd: "/work" };
  assert.equal(wakeCommand(e, "/work"), `claude --resume '${S1}'`);
  assert.equal(wakeCommand(e, "/tmp"), `cd '/work' && claude --resume '${S1}'`);
  assert.equal(wakeCommand({ session: "not-a-uuid" }, "/work"), null);
  assert.equal(EXIT_COMMAND, "/exit");
});

test("sleeping.json: a torn or odd file is no entries, an odd entry is left out", () => {
  const good = { session: S1, name: "alpha", cwd: "/work", space: "s1", space_name: "S", at: 5, asleep: 6, lost: null };
  assert.deepEqual(readSleeping(JSON.stringify({ t1: good })), { t1: good });
  assert.deepEqual(readSleeping('{"t1": {"sess'), {});
  assert.deepEqual(readSleeping(null), {});
  assert.deepEqual(readSleeping("[]"), {});
  assert.deepEqual(readSleeping(JSON.stringify({ t1: { ...good, session: "x" }, "m/t2": good, t3: { ...good, at: "soon" } })), {});
  assert.equal(readSleeping(JSON.stringify({ t1: { ...good, name: 7 } })).t1.name, "t1");
});

// The prompt tap (claude/prompt-tap) records whether text is typed in the box and the dim suggestion it shows.
const tap = (over = {}) => ({ session: S1, typed: false, suggestion: "post the release 3 announcement to discord", at: 1, ...over });
const SUGGESTED = screen("❯ post the release 3 announcement to discord");

test("a prompt that shows only Claude Code's suggestion may sleep", () => {
  const draft = promptDraft(SUGGESTED);
  assert.equal(draft, "post the release 3 announcement to discord", "the screen alone can't tell it from typed text");
  assert.equal(sleepRefusal(row(), { draft, tap: tap() }), null);
  // Wrapped across lines on a narrow pane, it is still the same suggestion.
  const wrapped = promptDraft(screen("❯ post the release 3 announce", ["  ment to discord"]));
  assert.equal(sleepRefusal(row(), { draft: wrapped, tap: tap() }), null);
});

test("text the person typed is still refused, whatever the suggestion was", () => {
  const typed = "Something is typed in its prompt. Send it or clear it first.";
  const draft = promptDraft(SUGGESTED);
  assert.equal(sleepRefusal(row(), { draft, tap: tap({ typed: true }) }), typed, "taken with Tab, or typed out word for word");
  assert.equal(sleepRefusal(row(), { draft: "half a thought", tap: tap() }), typed, "not the suggestion on record");
  assert.equal(sleepRefusal(row(), { draft, tap: tap({ suggestion: null }) }), typed, "no suggestion on record");
  assert.equal(sleepRefusal(row(), { draft, tap: tap({ session: S2 }) }), typed, "another session's record");
  assert.equal(sleepRefusal(row(), { draft }), typed, "no record at all: as before");
  assert.equal(sleepRefusal(row(), { draft, tap: null }), typed);
});

test("the tap's record is read back, and an odd one is none", () => {
  const rec = { v: 1, session: S1, typed: false, suggestion: "go on", at: 5 };
  assert.deepEqual(readPromptTap(JSON.stringify(rec)), { session: S1, typed: false, suggestion: "go on", at: 5 });
  assert.deepEqual(readPromptTap(JSON.stringify({ ...rec, suggestion: null })), { session: S1, typed: false, suggestion: null, at: 5 });
  assert.equal(readPromptTap(JSON.stringify({ ...rec, v: 2 })), null, "a newer shape");
  assert.equal(readPromptTap(JSON.stringify({ ...rec, typed: "no" })), null);
  assert.equal(readPromptTap(JSON.stringify({ ...rec, session: "" })), null);
  assert.equal(readPromptTap(JSON.stringify({ ...rec, suggestion: 3 })), null);
  assert.equal(readPromptTap('{"v":1,"sess'), null, "caught half written");
  assert.equal(readPromptTap(null), null);
  assert.equal(readPromptTap("[]"), null);
});
