import { test } from "node:test";
import assert from "node:assert/strict";
import { initialCardState, cardStep, buildCard, buildBackCard, askLine, saidLine, waitedTag, mergeWaited, stoppedAsk } from "../herdr/mods/herdr-signals/card.js";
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
const fin = (name, minutes, extra = {}) => ({ address: name, kind: "done", name, minutes, ...extra });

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

test("buildCard: questions are quoted, longest wait first, then one block per finished Claude", () => {
  const d = buildCard([
    wait("late", 1794267299000, { ask: "Run it?", card: "ask" }),
    fin("quick", 4),
    wait("early", 1794267210999, { ask: "Which\npage?", card: "decide" }),
    wait("quiet", null, { card: "nonsense" }),
    fin("slow", 23, { place: "feat/`tick`", said: "Shipped the fix; all green." }),
    fin("long", 95, { place: "main" }),
  ], { since: 0, scene: ENDOR }).embeds[0].description;
  assert.equal(d, [
    "◆ **early** · <t:1794267210:R>\n> Which page?",
    "? **late** · <t:1794267299:R>\n> Run it?",
    "✋ **quiet**",
    "✓ **long** · 1h 35m · `main`",
    "✓ **slow** · 23m · `feat/tick`\n> Shipped the fix; all green.",
    "✓ **quick** · 4m",
  ].join("\n\n"));
});

test("saidLine: the reply's first line, cut to 120 characters", () => {
  assert.equal(saidLine("\n  Merged   PR #70.  \nThen the docs."), "Merged PR #70.");
  const long = saidLine("z".repeat(400));
  assert.equal(long.length, 120);
  assert.ok(long.endsWith("…"));
  assert.equal(saidLine(null), "");
  assert.equal(saidLine("  \n "), "");
  assert.equal(saidLine("```js run `it`"), "js run `it`", "no fence to swallow the blocks after it");
});

test("buildCard: many finished replies still keep the description under 4000", () => {
  const items = Array.from({ length: 200 }, (_, i) => fin(`claude-${i}`, 9, { place: "b".repeat(300), said: "s".repeat(119) }));
  const d = buildCard(items).embeds[0].description;
  assert.ok(d.length <= 4000, `${d.length}`);
  assert.match(d, /… and \d+ more$/);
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

const MIN = 60_000;
const waiter = (name, since, until, extra = {}) => ({ address: name, name, since, until, ask: null, card: null, ...extra });

test("buildBackCard: once the user is back the card keeps who waited and who finished, in the past tense", () => {
  const now = new Date(2026, 11, 10, 17, 31).getTime();
  const card = buildBackCard({
    now,
    since: now - 60 * MIN,
    at: now - MIN,
    waited: [
      waiter("answered", now - 50 * MIN, now - 38 * MIN, { ask: "Which\npage?", card: "decide" }),
      waiter("still", now - 20 * MIN, null, { ask: "Run it?", card: "ask" }),
      waiter("nowhen", null, null),
    ],
    done: [fin("quick", 4, { place: "main", said: "All green." }), fin("slow", 23)],
    scene: ENDOR,
  }, { done: "#3fb950" });
  assert.deepEqual(card.allowed_mentions, { parse: [] });
  assert.ok(!("username" in card) && !("avatar_url" in card));
  const e = card.embeds[0];
  assert.equal(e.title, "✓ Back at 17:31 · 3 waited on you · 2 finished");
  assert.equal(e.color, 0x3fb950, "done, so it no longer reads as asking");
  assert.equal(e.description, [
    "◆ **answered** · waited 12m\n> Which page?",
    "? **still** · waited 20m\n> Run it?",
    "✋ **nowhen** · waited",
    "✓ **slow** · 23m",
    "✓ **quick** · 4m · `main`\n> All green.",
  ].join("\n\n"));
  assert.ok(!/<t:/.test(e.description), "no live clock that keeps ticking");
  assert.equal(e.footer.text, `Endor · ${AWAY_LINES.endor.clear}`);
});

test("buildBackCard: counts in the title only for what there was", () => {
  const now = new Date(2026, 11, 10, 17, 31).getTime();
  const title = (c) => buildBackCard({ now, waited: [], done: [], ...c }).embeds[0].title;
  assert.equal(title({ done: [fin("g", 6)] }), "✓ Back at 17:31 · 1 finished");
  assert.equal(title({ waited: [waiter("w", now - MIN, null)] }), "✓ Back at 17:31 · 1 waited on you");
  assert.equal(title({}), "✓ Back at 17:31");
  assert.equal(buildBackCard({ now, waited: [], done: [] }).embeds[0].description, undefined);
  assert.equal(buildBackCard({ now, waited: [], done: [] }).embeds[0].color, 0x58a6ff);
});

test("buildBackCard: a card from an older copy (addresses only) still counts who waited", () => {
  const e = buildBackCard({ now: 0, waited: ["t1", "t2", waiter("named", null, null)], done: [] }).embeds[0];
  assert.match(e.title, / · 3 waited on you$/);
  assert.equal(e.description, "✋ **named** · waited\n\n✋ 2 more waited on you");
});

test("buildBackCard: a long back card stays under Discord's 4000", () => {
  const waited = Array.from({ length: 60 }, (_, i) => waiter(`w${i}`, 0, MIN, { ask: "q".repeat(500) }));
  const done = Array.from({ length: 60 }, (_, i) => fin(`d${i}`, 5, { said: "s".repeat(120), place: "p" }));
  const d = buildBackCard({ now: 0, waited, done }).embeds[0].description;
  assert.ok(d.length <= 4000, `${d.length}`);
  assert.match(d, /… and \d+ more$/);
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
  assert.deepEqual(state.episode.waited.map((w) => [w.address, w.name, w.since, w.until]), [["t1", "name-t1", 2_000, 70_000]], "it still counts as having waited, until it was answered");
});

test("who waited keeps their question and wait while away; a new question updates it", () => {
  const { state } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "blocked", { ask: "Q1", card: "ask" })], 2],
    [[a("t1", "blocked", { ask: "Q1", card: "ask" })], 62],
    [[a("t1", "blocked", { ask: "Q2", card: "decide" })], 64],
  ]);
  assert.deepEqual(state.episode.waited, [{ address: "t1", name: "name-t1", ask: "Q2", card: "decide", since: 2_000, until: null }]);
});

test("a finished Claude carries its branch and the first line of its reply", () => {
  const { actions } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "done", { place: "feat/x", said: "Merged it.\nThen more." })], 250],
  ]);
  assert.deepEqual(actions[0].items.map((i) => [i.place, i.said]), [["feat/x", "Merged it."]]);
});

test("a reply that lands a poll after the finish is added, until that Claude starts again", () => {
  const { actions, state } = run([
    [[a("t1", "working"), a("t2", "working")], 0],
    [[a("t1", "done"), a("t2", "working")], 250],
    [[a("t1", "done", { said: "Late reply." }), a("t2", "working")], 252],
    [[a("t1", "working"), a("t2", "working")], 260],
    [[a("t1", "done", { said: "Next turn, too short to tell." }), a("t2", "working")], 262],
  ]);
  assert.deepEqual(actions.map((x) => [x.type, x.items[0].said ?? null]), [["post", null], ["edit", "Late reply."]]);
  assert.equal(state.episode.items[0].said, "Late reply.");
});

test("a reply never lands on an earlier finish that had none", () => {
  const { state } = run([
    [[a("t1", "working")], 0],
    [[a("t1", "done")], 250],
    [[a("t1", "working")], 260],
    [[a("t1", "done", { said: "Second." })], 500],
  ]);
  assert.deepEqual(state.episode.items.map((i) => i.said ?? null), [null, "Second."]);
});

test("a turn missed between polls: its reply doesn't land on the finish before it", () => {
  const frames = (late) => [
    [[a("t1", "working", { promptAt: 1_000 }), a("t2", "working")], 1],
    [[a("t1", "done", { since: 249_000, promptAt: 1_000 }), a("t2", "working")], 250],
    [[a("t1", "done", { said: "It answered.", ...late }), a("t2", "working")], 252],
  ];
  // Prompted at 249.5 s, done again by 251 s: no poll saw it work.
  const missed = run(frames({ since: 251_000, promptAt: 249_500 }));
  assert.deepEqual(missed.state.episode.items.map((i) => i.said), [null]);
  assert.deepEqual(missed.actions.map((x) => x.type), ["post"], "nothing changed on the card");
  // The same reply from the turn that finished, its tab looked at since (Herdr then restarts `since`).
  const own = run(frames({ since: 251_000, promptAt: 1_000 }));
  assert.deepEqual(own.state.episode.items.map((i) => i.said), ["It answered."]);
});

test("a wait answered on the poll the user is back on ends at that poll, not one still open", () => {
  const { state } = run([
    [[a("t1", "working"), a("t2", "working"), a("t3", "working")], 0],
    [[a("t1", "blocked"), a("t2", "blocked"), a("t3", "working")], 2],
    [[a("t1", "blocked"), a("t2", "blocked"), a("t3", "blocked")], 62],
  ]);
  const { ended } = cardStep(state, [a("t1", "working"), a("t2", "blocked"), a("t3", "blocked")], 130_000, HERE);
  assert.deepEqual(ended.waited.map((w) => [w.address, w.since, w.until]), [["t1", 2_000, 130_000], ["t2", 2_000, null]], "t3 never got on the card");
  assert.equal(state.episode.waited[0].until, null, "the state handed in is left as it was");
});

test("the stretch the user just ended is handed back, for the back card", () => {
  let st = run([[[a("t1", "working")], 0], [[a("t1", "blocked")], 2], [[a("t1", "blocked")], 62]]).state;
  const out = cardStep(st, [a("t1", "blocked")], 70_000, HERE);
  assert.equal(out.ended.waited[0].address, "t1");
  assert.equal(out.state.episode, null);
  assert.equal(cardStep(out.state, [a("t1", "blocked")], 72_000, HERE).ended, null);
});

test("mergeWaited: one record per Claude, the newer one wins, an old address-only list kept", () => {
  assert.deepEqual(mergeWaited(["t9", waiter("t1", 1, null)], [waiter("t1", 1, 5)]), ["t9", waiter("t1", 1, 5)]);
  assert.deepEqual(mergeWaited(undefined, null), []);
  assert.deepEqual(mergeWaited(["t1"], [waiter("t1", 1, null)]), [waiter("t1", 1, null)]);
});

test("a copy that starts inside a question's grace still sends it; at the Mac it stays the baseline", () => {
  const asked = (cfg) => run([[[a("t1", "blocked", { since: 1_000_000 })], 1040, cfg], [[a("t1", "blocked", { since: 1_000_000 })], 1062]]).actions.length;
  assert.equal(asked(AWAY), 1);
  assert.equal(asked(HERE), 0);
});

test("buildBackCard: a return nobody saw has no time", () => {
  const e = buildBackCard({ now: null, at: 30 * MIN, waited: [waiter("w", 10 * MIN, null, { ask: "Go?" })], done: [] }).embeds[0];
  assert.equal(e.title, "✓ Earlier · 1 waited on you");
  assert.equal(e.description, "✋ **w** · waited 20m\n> Go?", "still waiting when last seen: up to the copy's last word");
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
  const resume = { since: 5_000, waited: [waiter("t1", 1_000, null), waiter("t8", 2_000, 3_000)], done: [fin("g", 6)] };
  const cfg = { ...AWAY, resume };
  let out = cardStep(initialCardState(), [a("t1", "blocked", { since: 1_000 })], 900_000, cfg);
  assert.equal(out.action, null);
  out = cardStep(out.state, [a("t1", "blocked", { since: 1_000 })], 902_000, cfg);
  assert.equal(out.action.type, "edit");
  assert.deepEqual(out.action.items.map((i) => i.address), ["t1", "g"]);
  assert.equal(out.state.episode.since, 5_000);
  assert.deepEqual(out.state.episode.waited.map((w) => w.address), ["t1", "t8"]);
});

test("an agent that stopped without finishing is told as that, not as a finish", () => {
  const stuck = a("t1", "blocked", { since: 300_000, card: "stopped", ask: stoppedAsk("May I push?") });
  const { actions } = run([
    [[a("t1", "working")], 1],
    [[a("t1", "done", { said: "May I push?" })], 300],
    [[stuck], 480],
  ]);
  assert.deepEqual(actions.map((x) => x.items.map((i) => i.kind)), [["done"], ["blocked"]], "the finish leaves the card");
  const e = buildCard(actions[1].items).embeds[0];
  assert.equal(e.title, "name-t1 is waiting on you");
  assert.equal(e.description, "■ **name-t1** · <t:300:R>\n> Stopped without finishing: May I push?");
  assert.equal(stoppedAsk(null), "Stopped without finishing");
});
