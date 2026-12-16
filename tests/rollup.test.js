import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPlanPath, parseCheckboxes, planProgress, subagentCount } from "../herdr/mods/herdr-signals/rollup.js";
import { cacheMinutesOf, isPlanPath, planPathOf, subStarted, subStopped } from "../claude/rollup.js";
import { COLD_LABEL, coldInLabel, coldInTip, coldTip, planLabel, planTip, subsLabel, subsTip } from "../herdr/mods/kit-rail/marks.js";

test("subagentCount counts only while working or blocked", () => {
  const list = [{ id: "a", at: 1000 }, { id: "b", at: 2000 }];
  assert.equal(subagentCount(list, "working", 3000), 2);
  assert.equal(subagentCount(list, "blocked", 3000), 2);
  for (const s of ["done", "idle", undefined]) assert.equal(subagentCount(list, s, 3000), 0, String(s));
});

test("subagentCount drops entries older than 2 hours, and junk", () => {
  const now = 3 * 3600_000;
  const list = [{ id: "old", at: 0 }, { id: "new", at: now - 60_000 }, null, { id: 5, at: now }, { id: "x" }];
  assert.equal(subagentCount(list, "working", now), 1);
  assert.equal(subagentCount(null, "working", now), 0);
  assert.equal(subagentCount([], "working", now), 0);
});

test("parseCheckboxes reads - and * bullets, either x, numbered items; skips fenced code", () => {
  const text = ["# Plan", "- [ ] one", "* [x] two", "  - [X] three", "1. [ ] four", "- [] nope", "- [ ]", "```", "- [ ] in code", "```", "text - [ ] mid"].join("\n");
  assert.deepEqual(parseCheckboxes(text), [
    { done: false, text: "one" }, { done: true, text: "two" }, { done: true, text: "three" }, { done: false, text: "four" }, { done: false, text: "" },
  ]);
});

test("planProgress counts and names the next unchecked task", () => {
  assert.deepEqual(planProgress("- [x] a\n- [ ] b\n- [ ] c\n"), { done: 1, total: 3, next: "b" });
  assert.deepEqual(planProgress("- [x] a\r\n- [X] b\r\n"), { done: 2, total: 2, next: null });
  assert.equal(planProgress("no boxes here"), null);
  assert.equal(planProgress(""), null);
  assert.equal(planProgress(null), null);
});

test("cleanPlanPath and isPlanPath agree on what a plan is", () => {
  const cases = [
    ["/work/app/docs/superpowers/plans/2026-01-01-x.md", true],
    ["/work/app/PLAN.md", true],
    ["/work/app/docs/superpowers/plans/sub/x.md", false],
    ["/work/app/docs/plans/x.md", false],
    ["/work/app/README.md", false],
    ["/work/app/MYPLAN.md", false],
    ["/work/app/docs/superpowers/plans/x.txt", false],
  ];
  for (const [p, ok] of cases) {
    assert.equal(isPlanPath(p), ok, p);
    assert.equal(cleanPlanPath(p) !== null, ok, p);
  }
  assert.equal(cleanPlanPath("docs/superpowers/plans/x.md"), null);
  assert.equal(cleanPlanPath("/a/../docs/superpowers/plans/x.md"), null);
  assert.equal(cleanPlanPath(null), null);
});

test("planPathOf takes Read, Edit and Write on a plan; resolves a relative path against cwd", () => {
  const f = "/w/docs/superpowers/plans/p.md";
  for (const t of ["Read", "Edit", "Write"]) assert.equal(planPathOf(t, { file_path: f }, "/w"), f);
  assert.equal(planPathOf("Bash", { file_path: f }, "/w"), null);
  assert.equal(planPathOf("Read", { file_path: "/w/src/a.js" }, "/w"), null);
  assert.equal(planPathOf("Read", { file_path: "docs/superpowers/plans/p.md" }, "/w"), f);
  assert.equal(planPathOf("Read", { file_path: "PLAN.md" }, undefined), null);
  assert.equal(planPathOf("Read", undefined, "/w"), null);
});

test("subStarted and subStopped keep a de-duplicated list", () => {
  let l = subStarted(null, "a", 1);
  l = subStarted(l, "b", 2);
  l = subStarted(l, "a", 3);
  assert.deepEqual(l, [{ id: "b", at: 2 }, { id: "a", at: 3 }]);
  assert.deepEqual(subStopped(l, "b"), [{ id: "a", at: 3 }]);
  assert.deepEqual(subStopped(l, "zzz"), l);
  assert.deepEqual(subStarted(l, undefined, 9), l);
  let big = [];
  for (let i = 0; i < 80; i++) big = subStarted(big, `s${i}`, i);
  assert.equal(big.length, 50);
});

test("cacheMinutesOf reads the newest main reply that wrote to the cache", () => {
  const reply = (m5, h1, extra = {}) => JSON.stringify({ type: "assistant", message: { usage: { cache_creation: { ephemeral_5m_input_tokens: m5, ephemeral_1h_input_tokens: h1 } } }, ...extra });
  assert.equal(cacheMinutesOf(reply(0, 900)), 60);
  assert.equal(cacheMinutesOf(reply(900, 0)), 5);
  assert.equal(cacheMinutesOf(reply(10, 900)), 5, "both: the shorter one");
  assert.equal(cacheMinutesOf([reply(900, 0), reply(0, 900)].join("\n")), 60, "the newest wins");
  assert.equal(cacheMinutesOf([reply(0, 900), reply(0, 0)].join("\n")), 60, "a reply that only read says nothing");
  assert.equal(cacheMinutesOf([reply(0, 900), reply(900, 0, { isSidechain: true })].join("\n")), 60, "a sub-agent's reply is skipped");
  assert.equal(cacheMinutesOf([reply(0, 900).slice(20), '{"cache_creation" junk'].join("\n")), null);
  for (const t of ["", null, undefined]) assert.equal(cacheMinutesOf(t), null);
});

test("cold countdown text: minutes, then under a minute", () => {
  assert.equal(coldInLabel(8), "cold in 8m");
  assert.equal(coldInLabel(0), "cold in <1m");
  for (const n of [null, undefined, -1, 1.5, "8"]) assert.equal(coldInLabel(n), null, String(n));
  assert.match(coldInTip(8), /expires in about 8 min/);
  assert.match(coldInTip(0), /expires in under a minute/);
});

test("mark text: cold tip adds /compact when context is high, sub-agents and plan labels", () => {
  assert.equal(COLD_LABEL, "cold");
  assert.match(coldTip({ cold: 12, ctx_left: 80 }), /^Idle 12 min: .*re-reads the whole context/);
  assert.doesNotMatch(coldTip({ cold: 12, ctx_left: 80 }), /compact/);
  assert.doesNotMatch(coldTip({ cold: 12, ctx_left: null }), /compact/);
  assert.match(coldTip({ cold: 12, ctx_left: 40 }), /40% of context is left; try \/compact/);
  assert.equal(subsLabel(3), "⋯3");
  assert.equal(subsLabel(0), null);
  assert.equal(subsTip(1), "1 sub-agent running");
  assert.equal(subsTip(2), "2 sub-agents running");
  assert.equal(planLabel({ done: 3, total: 7 }), "3/7");
  assert.equal(planLabel(null), null);
  assert.equal(planTip({ file: "p.md", done: 3, total: 7, next: "Write tests" }), "Plan p.md: 3 of 7 done. Next: Write tests");
  assert.equal(planTip({ file: "p.md", done: 7, total: 7, next: null }), "Plan p.md: 7 of 7 done.");
});
