import { test } from "node:test";
import assert from "node:assert/strict";
import { initialCardState, cardStep, buildCard, buildBackCard, askLine, waitedTag } from "../herdr/mods/herdr-signals/card.js";
import { AWAY_LINES, awayLine } from "../herdr/mods/herdr-signals/away-lines.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const AWAY = { away: true, graceSeconds: 60, doneMinSeconds: 180 };
const HERE = { ...AWAY, away: false };
const a = (address, status, extra = {}) => ({ address, status, name: `name-${address}`, focused: false, ...extra });

// Runs [snapshot, seconds, cfg?] frames; returns every action and the final state.
function run(frames) {
  let state = initialCardState();
  const actions = [];
  for (const [snap, sec, cfg] of frames) {
    const out = cardStep(state, snap, sec * 1000, cfg ?? AWAY);
    state = out.state;
    if (out.action) actions.push(out.action);
  }
  return { state, actions };
}

test("first poll is baseline", () => {
  const { actions } = run([[[a("t1", "blocked")], 0], [[a("t1", "blocked")], 120]]);
  assert.equal(actions.length, 0);
});

test("no push while at the mac", () => {
  const { actions } = run([
    [[a("t1", "working")], 0, HERE],
    [[a("t1", "blocked")], 2, HERE],
    [[a("t1", "blocked")], 300, HERE],
  ]);
  assert.equal(actions.length, 0);
});

test("switching tabs at the mac never pushes", () => {
  const { actions } = run([
    [[a("t1", "working", { focused: true })], 0, HERE],
    [[a("t1", "blocked", { focused: true })], 2, HERE],
    [[a("t1", "blocked", { focused: false })], 90, HERE],
  ]);
  assert.equal(actions.length, 0);
});

test("blocked under grace never pushes", () => {
  const { actions } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "blocked")], 2],
    [[a("t1", "blocked")], 50],
    [[a("t1", "working")], 55],
  ]);
  assert.equal(actions.length, 0);
});

test("blocked past grace while away posts once", () => {
  const { actions } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "blocked")], 2],
    [[a("t1", "blocked")], 62],
    [[a("t1", "blocked")], 64],
    [[a("t1", "blocked")], 200],
  ]);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].type, "post");
  assert.deepEqual(actions[0].items.map((i) => [i.address, i.kind, i.name]), [["t1", "blocked", "name-t1"]]);
});

test("second claude edits the same card", () => {
  const { actions } = run([
    [[a("t1", "working"), a("t2", "working")], 0],
    [[a("t1", "blocked"), a("t2", "working")], 2],
    [[a("t1", "blocked"), a("t2", "blocked")], 62],
    [[a("t1", "blocked"), a("t2", "blocked")], 130],
  ]);
  assert.deepEqual(actions.map((x) => x.type), ["post", "edit"]);
  assert.equal(actions[1].items.length, 2);
});

test("back at the mac ends the episode, next away posts new", () => {
  const { actions } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "blocked")], 2],
    [[a("t1", "blocked")], 62],
    [[a("t1", "working")], 70, HERE],
    [[a("t1", "blocked")], 80],
    [[a("t1", "blocked")], 150],
  ]);
  assert.deepEqual(actions.map((x) => x.type), ["post", "post"]);
});

test("long turn done while away joins card", () => {
  const { actions } = run([
    [[a("t1", "idle")], 0],
    [[a("t1", "working")], 2],
    [[a("t1", "done")], 250],
  ]);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].items[0].kind, "done");
  assert.equal(actions[0].items[0].minutes, 4);
});

test("short turn stays silent", () => {
  const { actions } = run([
    [[a("t1", "idle")], 0],
    [[a("t1", "working")], 2],
    [[a("t1", "done")], 60],
  ]);
  assert.equal(actions.length, 0);
});

test("a claude already blocked at startup is not sent", () => {
  const { actions } = run([[[a("t1", "blocked")], 0], [[a("t1", "blocked")], 500]]);
  assert.equal(actions.length, 0);
});

test("card caps long lists", () => {
  const items = Array.from({ length: 400 }, (_, i) => ({ address: `t${i}`, kind: "blocked", name: `claude-number-${i}` }));
  const d = buildCard(items, 0).embeds[0].description;
  assert.ok(d.length <= 4000);
  assert.match(d, /… and \d+ more$/);
});

test("no mentions allowed", () => {
  const c = buildCard([{ address: "t1", kind: "blocked", name: "@everyone" }], 0);
  assert.deepEqual(c.allowed_mentions, { parse: [] });
});

test("askLine: one line, cut to 120 characters", () => {
  assert.equal(askLine("Run\n  the   tests?"), "Run the tests?");
  const long = askLine("y".repeat(300));
  assert.equal(long.length, 120);
  assert.ok(long.endsWith("…"));
  assert.equal(askLine(null), "");
});

test("buildCard: long questions still keep the description under 4000", () => {
  const items = Array.from({ length: 80 }, (_, i) => ({ address: `a${i}`, kind: "blocked", name: `n${i}`, ask: "q".repeat(500), card: "ask" }));
  const d = buildCard(items, 0).embeds[0].description;
  assert.ok(d.length <= 4000, `${d.length}`);
  assert.match(d, /… and \d+ more$/);
});

test("cardStep: blocked items carry ask and card, and a new question edits the card", () => {
  let st = initialCardState();
  ({ state: st } = cardStep(st, [a("x", "working")], 0, AWAY));
  ({ state: st } = cardStep(st, [a("x", "blocked", { ask: "Q1", card: "ask" })], 1000, AWAY));
  let out = cardStep(st, [a("x", "blocked", { ask: "Q1", card: "ask" })], 62000, AWAY);
  assert.equal(out.action.type, "post");
  assert.deepEqual([out.action.items[0].ask, out.action.items[0].card], ["Q1", "ask"]);
  out = cardStep(out.state, [a("x", "blocked", { ask: "Q2", card: "decide" })], 64000, AWAY);
  assert.equal(out.action?.type, "edit");
  assert.equal(out.action.items[0].ask, "Q2");
});

test("the wait time rides on blockedSince, and time passing alone never edits the card", () => {
  const cfg = { away: true, graceSeconds: 60, doneMinSeconds: 180 };
  let st = initialCardState();
  st = cardStep(st, [a("t1", "working")], 0, cfg).state;
  st = cardStep(st, [a("t1", "blocked")], 1000, cfg).state;
  const post = cardStep(st, [a("t1", "blocked")], 62_000, cfg);
  assert.equal(post.action.type, "post");
  assert.equal(post.action.items[0].since, 1000);
  const later = cardStep(post.state, [a("t1", "blocked")], 600_000, cfg);
  assert.equal(later.action, null);
});

test("buildCard: the embed takes the shown scene's resolved colours", () => {
  const colors = { needs: "#ffd84d", done: "#3fb950" };
  assert.equal(buildCard([{ address: "t1", kind: "blocked", name: "a" }], 0, colors).embeds[0].color, 0xffd84d);
  assert.equal(buildCard([{ address: "t2", kind: "done", name: "b", minutes: 6 }], 0, colors).embeds[0].color, 0x3fb950);
  assert.equal(buildCard([{ address: "t1", kind: "blocked", name: "a" }], 0, { needs: "junk" }).embeds[0].color, 0xfd9f01, "a bad colour falls back");
});

test("a reload mid-block keeps the start Herdr reports, and still counts the block as sent", () => {
  const blocked = [a("t1", "blocked", { since: 1_000 })];
  let st = cardStep(initialCardState(), [a("t1", "working", { since: 500 })], 600, AWAY).state;
  st = cardStep(st, blocked, 2_000, AWAY).state;
  assert.equal(st.agents.t1.blockedSince, 1_000);
  const reloaded = cardStep(initialCardState(), blocked, 900_000, AWAY);
  assert.equal(reloaded.state.agents.t1.blockedSince, 1_000);
  assert.equal(cardStep(reloaded.state, blocked, 990_000, AWAY).action, null);
});

test("a reload mid-turn keeps the turn's start, so its finish is still told with its full length", () => {
  const st = cardStep(initialCardState(), [a("t1", "working", { since: 60_000 })], 600_000, AWAY).state;
  assert.equal(st.agents.t1.workingSince, 60_000);
  const out = cardStep(st, [a("t1", "done", { since: 660_000 })], 660_000, AWAY);
  assert.deepEqual(out.action.items.map((i) => [i.kind, i.minutes]), [["done", 10]]);
});

test("a permission prompt mid-turn keeps the turn's start when Herdr reports since", () => {
  let st = cardStep(initialCardState(), [a("t1", "working", { since: 1_000 })], 2_000, AWAY).state;
  st = cardStep(st, [a("t1", "blocked", { since: 100_000 })], 101_000, AWAY).state;
  st = cardStep(st, [a("t1", "working", { since: 110_000 })], 111_000, AWAY).state;
  assert.deepEqual([st.agents.t1.workingSince, st.agents.t1.blockedSince], [1_000, null]);
});

test("without a usable since from Herdr, the card's clocks keep the times they saw", () => {
  for (const since of [undefined, null, 99_999_999]) {
    let st = cardStep(initialCardState(), [a("t1", "working", { since })], 1_000, AWAY).state;
    st = cardStep(st, [a("t1", "blocked", { since })], 5_000, AWAY).state;
    st = cardStep(st, [a("t1", "blocked", { since })], 9_000, AWAY).state;
    assert.deepEqual([st.agents.t1.workingSince, st.agents.t1.blockedSince], [1_000, 5_000], String(since));
  }
});

const ENDOR = { key: "endor", label: "Endor" };
const wait = (name, since, extra = {}) => ({ address: name, kind: "blocked", name, since, ask: null, card: null, ...extra });
const fin = (name, minutes) => ({ address: name, kind: "done", name, minutes });

test("buildCard: the webhook keeps the name and picture set in Discord", () => {
  const body = buildCard([wait("web-app", 0)], { since: 0, scene: ENDOR });
  assert.ok(!("username" in body) && !("avatar_url" in body));
});

test("buildCard: the title names who has waited longest", () => {
  const title = (items) => buildCard(items).embeds[0].title;
  assert.equal(title([wait("p", 5)]), "p is waiting on you");
  assert.equal(title([wait("p", 5), wait("q", 1)]), "q and 1 other are waiting on you");
  assert.equal(title([wait("p", 5), wait("q", 1), wait("r", 9), fin("g", 6)]), "q and 2 others are waiting on you");
  assert.equal(title([fin("g", 6)]), "g finished");
  assert.equal(title([fin("g", 6), fin("h", 4)]), "2 finished while you were out");
  assert.equal(title([]), "Nobody is waiting on you");
  assert.ok(title([wait("n".repeat(400), 5)]).length <= 256, "Discord refuses a longer title");
});

test("buildCard: questions are quoted, longest wait first, and the finished share a line", () => {
  const d = buildCard([
    wait("late", 1794267299000, { ask: "Run it?", card: "ask" }),
    fin("quick", 4),
    wait("early", 1794267210999, { ask: "Which\npage?", card: "decide" }),
    wait("quiet", null, { card: "nonsense" }),
    fin("slow", 23),
  ], { since: 0, scene: ENDOR }).embeds[0].description;
  assert.equal(d, [
    "◆ **early** · <t:1794267210:R>\n> Which page?",
    "? **late** · <t:1794267299:R>\n> Run it?",
    "✋ **quiet**",
    "✓ Finished: **slow** 23m · **quick** 4m",
  ].join("\n\n"));
});

test("buildCard: needs-you colour while anyone waits, done otherwise", () => {
  assert.equal(buildCard([wait("a", 0), fin("g", 6)]).embeds[0].color, 0xfd9f01, "Tatooine's needs-you without tones");
  assert.equal(buildCard([fin("g", 6)]).embeds[0].color, 0x58a6ff);
  assert.equal(buildCard([]).embeds[0].color, 0x58a6ff);
});

test("buildCard: the footer is the scene's line, the same for a whole stretch", () => {
  const foot = (since, items = [wait("a", 0)], scene = ENDOR) => buildCard(items, { since, scene }).embeds[0].footer?.text;
  assert.equal(foot(5_000), foot(5_000, [wait("a", 0), wait("b", 0)]));
  assert.ok(foot(5_000).startsWith("Endor · "));
  assert.equal(new Set([0, 1, 2].map((s) => foot(s * 1000))).size, 3, "stretches differ");
  assert.equal(foot(5_000, [fin("g", 6)]), `Endor · ${AWAY_LINES.endor.clear}`);
  assert.equal(foot(0, undefined, { key: "overlay-scene", label: "Elsewhere" }), "Elsewhere", "a scene with no lines says its name");
  assert.equal(foot(0, undefined, null), undefined);
});

test("every core scene has three waiting lines and a clear one, short and all different", () => {
  assert.deepEqual(Object.keys(AWAY_LINES).sort(), Object.keys(SCENES).sort());
  const all = Object.values(AWAY_LINES).flatMap((l) => { assert.equal(l.waiting.length, 3); return [...l.waiting, l.clear]; });
  assert.equal(new Set(all).size, all.length);
  for (const l of all) assert.ok(l.length > 0 && l.length <= 70, l);
  assert.equal(awayLine("constructor", 0, true), null);
});

test("buildBackCard: one line once the user is back", () => {
  const now = new Date(2026, 11, 10, 17, 31).getTime();
  const title = (c) => buildBackCard({ now, ...c }).embeds[0].title;
  assert.equal(title({ waited: 2, finished: 3 }), "✓ Back at 17:31 · 2 waited on you · 3 finished");
  assert.equal(title({ waited: 0, finished: 1 }), "✓ Back at 17:31 · 1 finished");
  assert.equal(title({ waited: 1, finished: 0 }), "✓ Back at 17:31 · 1 waited on you");
  const e = buildBackCard({ now, waited: 1, finished: 0 }, { done: "#3fb950" });
  assert.deepEqual([e.embeds[0].color, e.allowed_mentions, e.embeds[0].description], [0x3fb950, { parse: [] }, undefined]);
});

test("a question settled while away takes its Claude off the card", () => {
  const { actions, state } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "blocked")], 2],
    [[a("t1", "blocked")], 62],
    [[a("t1", "working")], 70],
    [[a("t1", "working")], 72],
  ]);
  assert.deepEqual(actions.map((x) => [x.type, x.items.length]), [["post", 1], ["edit", 0]]);
  assert.deepEqual(state.episode.waited, ["t1"], "it still counts as having waited");
});

test("a copy that starts inside a question's grace still sends it; at the Mac it stays the baseline", () => {
  const asked = (cfg) => run([[[a("t1", "blocked", { since: 1_000_000 })], 1040, cfg], [[a("t1", "blocked", { since: 1_000_000 })], 1062]]).actions.length;
  assert.equal(asked(AWAY), 1);
  assert.equal(asked(HERE), 0);
});

test("buildBackCard: a return nobody saw has no time", () => {
  assert.equal(buildBackCard({ now: null, waited: 1, finished: 0 }).embeds[0].title, "✓ Earlier · 1 waited on you");
});

test("a snoozed Claude never reaches the card, and does once its snooze ends", () => {
  const z = { snoozed: true };
  const { actions } = run([
    [[a("t1", "working", z), a("t2", "working", z)], 0],
    [[a("t1", "blocked", z), a("t2", "working", z)], 2],
    [[a("t1", "blocked", z), a("t2", "done", z)], 300],
    [[a("t1", "blocked"), a("t2", "done")], 302],
  ]);
  assert.deepEqual(actions.map((x) => [x.type, x.items.map((i) => i.address)]), [["post", ["t1"]]]);
});

test("a fresh copy resumes an open card: who still waits is on it, and the finished stay", () => {
  const resume = { since: 5_000, waited: ["t1", "t8"], done: [fin("g", 6)] };
  const cfg = { ...AWAY, resume };
  let out = cardStep(initialCardState(), [a("t1", "blocked", { since: 1_000 })], 900_000, cfg);
  assert.equal(out.action, null);
  out = cardStep(out.state, [a("t1", "blocked", { since: 1_000 })], 902_000, cfg);
  assert.equal(out.action.type, "edit");
  assert.deepEqual(out.action.items.map((i) => i.address), ["t1", "g"]);
  assert.equal(out.state.episode.since, 5_000);
  assert.deepEqual(out.state.episode.waited, ["t1", "t8"]);
});
