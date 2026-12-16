// kit-jump/past.js: closed sessions in the jump picker. All names here are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageWords, fill, maskPast, parsePast, pastCommands, pastFilter, pastNote, resumeArgv, spaceFor, wantsSearch } from "../herdr/mods/kit-jump/past.js";
import { dialogSize } from "../herdr/mods/kit-jump/jump.js";
import { JUMP_PAST_DIALOG } from "../herdr/mods/herdr-signals/strip-fit.js";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const session = (n, title, extra = {}) => ({
  title, project: "site", project_path: "/code/site", session_id: uuid(n), resume: `cd /code/site && claude --resume ${uuid(n)}`,
  turns: 41, last_at: "2026-12-01T15:00:01Z", fleet: false, transcript: true, ...extra,
});
const parse = (list, canRead = true) => parsePast(JSON.stringify({ sessions: list }), canRead);
const names = (rows) => rows.map((r) => r.name);

test("the dialog with past sessions is the size herdr-signals opens", () => {
  assert.deepEqual(dialogSize(true), JUMP_PAST_DIALOG);
});

test("pastCommands: off unless the list command is set; ~/ is home; one without its placeholder is unset", () => {
  for (const bad of [undefined, null, {}, { past_sessions_command: [] }, { past_sessions_command: "tool" }, { past_sessions_command: [""] }]) assert.equal(pastCommands(bad, "/h"), null);
  assert.deepEqual(pastCommands({ past_sessions_command: ["~/bin/t", "recent"], past_search_command: ["t", "{query}"], past_page_command: ["t", "show"] }, "/h"),
    { list: ["/h/bin/t", "recent"], search: ["t", "{query}"], page: null });
});

test("fill: what was typed stays one argument", () => {
  assert.deepEqual(fill(["t", "--", "{query}"], "{query}", "a b; $(x) $&"), ["t", "--", "a b; $(x) $&"]);
});

test("resumeArgv: only the two known programs, with the session's own UUID", () => {
  const id = uuid(1);
  assert.deepEqual(resumeArgv(`cd '/a b' && claude --resume ${id}`, id), ["claude", "--resume", id]);
  assert.deepEqual(resumeArgv(`codex resume ${id}`, `codex:${id}`), ["codex", "resume", id]);
  for (const bad of [null, "", "claude --resume x", `claude --resume ${uuid(2)}`, `rm -rf x && claude --resume ${id}; y`, `notclaude --resume ${id}`, `claude --resume ${id} --x`]) {
    assert.equal(resumeArgv(bad, id), null, String(bad));
  }
});

test("parsePast: reads the shape, drops what it can't use, and cleans titles", () => {
  const rows = parse([
    session(1, "Fix\tthe\n login \x1b[31m page"), session(1, "the same id again"), { title: "no id" }, null,
    session(2, "", { transcript: false }), session(3, "odd", { resume: "other-tool go" }), { ...session(4, "bad id"), session_id: "-x; y" },
  ]);
  assert.deepEqual(names(rows), ["Fix the login [31m page", "untitled session", "odd"]);
  assert.deepEqual(rows[0].argv, ["claude", "--resume", uuid(1)]);
  assert.deepEqual(rows.slice(1).map((r) => [r.argv, r.why]), [[null, "too old to resume"], [null, "can't be resumed from here"]]);
  assert.deepEqual(names(parse([session(1, "a"), session(2, "b", { transcript: false })], false)), ["a"], "with no page command a session that can only be read isn't listed");
  for (const bad of ["", "nope", "[]", "{}", '{"sessions":{}}', "null"]) assert.equal(parsePast(bad, true), null, bad);
});

test("pastFilter: every word in the title or project, newest first, then the search's own finds", () => {
  const recent = parse([session(1, "Login page"), session(2, "Colours", { project: "login-kit" }), session(3, "Deploy script")]);
  assert.deepEqual(names(pastFilter(recent, undefined, "")), ["Login page", "Colours", "Deploy script"]);
  assert.deepEqual(names(pastFilter(recent, undefined, "LOGIN")), ["Login page", "Colours"]);
  assert.deepEqual(names(pastFilter(recent, undefined, "login col")), ["Colours"]);
  const found = parse([session(9, "Session cookies"), session(1, "Login page")]);
  assert.deepEqual(names(pastFilter(recent, found, "login")), ["Login page", "Colours", "Session cookies"], "a search's finds go last, each session once");
  assert.deepEqual(names(pastFilter(recent, found, "login", new Set([uuid(1)]))), ["Colours", "Session cookies"], "an open session is in the list above");
});

test("pastFilter: a fleet agent's session needs its name typed", () => {
  const recent = parse([session(1, "Night Beacon", { fleet: true }), session(2, "Beacon colours")]);
  assert.deepEqual(names(pastFilter(recent, undefined, "")), ["Beacon colours"]);
  assert.deepEqual(names(pastFilter(recent, undefined, "site")), ["Beacon colours"], "its project isn't its name");
  assert.deepEqual(names(pastFilter(recent, undefined, "be")), ["Beacon colours"], "two letters are too few");
  assert.deepEqual(names(pastFilter(recent, undefined, "beacon")), ["Night Beacon", "Beacon colours"]);
  assert.deepEqual(names(pastFilter([], recent, "lighthouse")), ["Beacon colours"], "nor does a full search bring it in");
});

test("maskPast: no name or project is left to read or find", () => {
  const rows = maskPast(parse([session(1, "Acme login"), session(2, "Night Beacon", { fleet: true }), session(3, "Acme api")]));
  assert.deepEqual(rows.map((r) => [r.name, r.space]), [["Past session 1", ""], ["Past session 2", ""]]);
  assert.deepEqual(pastFilter(rows, undefined, "acme"), []);
  assert.deepEqual(names(pastFilter(rows, undefined, "session 2")), ["Past session 2"]);
});

test("ageWords: one unit, in words", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const ago = (min) => ageWords(now - min * 60_000, now);
  const day = 1440;
  assert.deepEqual([ago(0), ago(5), ago(60), ago(300), ago(day), ago(9 * day), ago(21 * day), ago(61 * day), ago(800 * day), ago(-5)],
    ["just now", "5 min", "1 hour", "5 hours", "1 day", "9 days", "3 weeks", "2 months", "2 years", "just now"]);
  assert.equal(ageWords(null, now), "");
});

test("pastNote: the length before a resume, and why a row can only be read", () => {
  const [a, b, c, d] = parse([session(1, "a"), session(2, "b", { turns: 1 }), session(3, "c", { transcript: false }), session(4, "d", { turns: null })]);
  assert.equal(pastNote(a, true), "41 turns · enter reopens it in the right folder");
  assert.equal(pastNote(a, false), null);
  assert.equal(pastNote(b, true), "1 turn · enter reopens it in the right folder");
  assert.equal(pastNote(c, false), "too old to resume · enter opens the transcript");
  assert.equal(pastNote(d, true), "length not known · enter reopens it in the right folder");
});

test("spaceFor: the space in that folder, else the nearest above, else the shown one, never another machine's", () => {
  const s = (id, folder, extra = {}) => ({ id, folder, machine: null, active: false, ...extra });
  const list = [s("home", "/h", { active: true }), s("code", "/h/code"), s("site", "/h/code/site/"), s("far", "/h/code/site/api", { machine: "box" })];
  assert.equal(spaceFor(list, "/h/code/site", "/h"), "site");
  assert.equal(spaceFor(list, "/h/code/site/api", "/h"), "site");
  assert.equal(spaceFor(list, "/h/code/sitemap", "/h"), "code");
  assert.equal(spaceFor(list, "/h/notes", "/h"), "home", "home is above everything, so it counts only as the shown one");
  assert.equal(spaceFor([s("far", "/x", { machine: "box", active: true }), s("b", "/y")], "/x", "/h"), "b");
  assert.equal(spaceFor([s("far", "/x", { machine: "box" })], "/x", "/h"), null);
});

test("wantsSearch: three letters or more", () => {
  assert.deepEqual(["", "  ", "ab", " ab ", "abc", "a b"].map(wantsSearch), [false, false, false, false, true, true]);
});
