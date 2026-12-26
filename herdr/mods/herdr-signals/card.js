// Decides when Discord hears about agents, and what the message looks like.
// One card per stretch away from this Mac: the first item posts it (one phone
// buzz), later changes edit it in place (Discord doesn't notify edits), and the
// user's return turns it to done: it keeps who waited, on what, and who finished
// with what they said, stamped with the time they came back, so it reads as a
// record and no longer as a call. away-claim.js picks the copy that sends.
// Pure: no herdr globals, no I/O.
import { awayLine } from "./away-lines.js";
import { DONE } from "./colour.js";
import { SCENES } from "./scenes.js";
import { herdrSince } from "./since.js";

const MAX_DESCRIPTION = 4000;
const MAX_ASK = 120;
const MAX_TITLE_NAME = 120; // Discord refuses a title past 256
const MAX_PLACE = 60; // a finished Claude's branch
// The input-kind glyphs the rail uses (kit-rail/look.js CARD_GLYPHS).
const CARD_GLYPHS = { run: "▶", decide: "◆", ask: "?", stopped: "■" };

/** What the card says of an agent that stopped without finishing: that, then its last words (model.js lastWords). */
export function stoppedAsk(words) {
  return words ? `Stopped without finishing: ${words}` : "Stopped without finishing";
}

/** A blocked Claude's question, on one line, cut to MAX_ASK characters. */
export function askLine(ask) {
  if (typeof ask !== "string") return "";
  const one = ask.replace(/\s+/g, " ").trim();
  return one.length > MAX_ASK ? `${one.slice(0, MAX_ASK - 1).trimEnd()}…` : one;
}

/** The first line of a Claude's last reply (the name hook's `said`), cut like a question. */
export function saidLine(said) {
  if (typeof said !== "string") return "";
  // A code fence on the line would swallow the card's later blocks in Discord.
  return askLine((said.split("\n").find((l) => l.trim()) ?? "").replace(/`{3,}/g, ""));
}

const waitedKey = (w) => (typeof w === "string" ? w : typeof w?.address === "string" ? w.address : null);

/**
 * Who waited in a stretch, one record per Claude ({address, name, ask, card,
 * since, until}), `newer` over `older`. An older copy of the mod kept
 * addresses only: such an entry stays, but never replaces a record.
 */
export function mergeWaited(older, newer) {
  const out = [];
  const at = new Map();
  for (const w of [...(Array.isArray(older) ? older : []), ...(Array.isArray(newer) ? newer : [])]) {
    const k = waitedKey(w);
    if (k === null) continue;
    if (!at.has(k)) { at.set(k, out.length); out.push(w); } else if (typeof w !== "string") out[at.get(k)] = w;
  }
  return out;
}

export function initialCardState() {
  return { started: false, agents: {}, episode: null };
}

/**
 * One poll. `snapshot` is [{address, status, since?, name, focused, ask?, card?, place?, said?, promptAt?}]
 * (`since` is Herdr's own time for the status, see since.js; `place` the branch, repo or
 * space a finish is told with, `said` the name hook's last reply, `promptAt` when it
 * last saw a prompt), `now` ms,
 * `cfg` is {away, graceSeconds, doneMinSeconds, resume?}. A row with
 * `snoozed` set is followed but never put on the card. `resume` is the card a
 * copy now gone left open ({since, waited, done}, away-claim.js): a copy that
 * starts while the user is away goes on with it. The episode is
 * {items, since, waited, sig}, `waited` being a record of each Claude that was on
 * it blocked (mergeWaited), its `until` set once it stops waiting. A finish whose
 * reply lands a poll late takes it then, while that Claude is still done and has
 * had no prompt since. A row
 * with `card` "stopped" stopped without finishing, so its last turn leaves the finishes.
 * @returns {{state: object, action: null | {type: "post"|"edit", items: object[]}, ended?: object | null}}
 * `ended` is the episode the user's return just closed, for the back card: a wait
 * answered by this poll ends at it, one still open has no `until`.
 */
export function cardStep(state, snapshot, now, cfg) {
  const agents = {};
  const finished = [];
  const resume = !state.started && cfg.away ? cfg.resume ?? null : null;

  for (const a of snapshot) {
    const prev = state.agents[a.address];
    const prevStatus = prev ? prev.status : null;
    let workingSince = prev ? prev.workingSince : null;
    let blockedSince = prev ? prev.blockedSince : null;
    // The last finish told is still this Claude's latest turn: a reply that lands late belongs to it.
    let turnDone = prev ? prev.turnDone === true : false;
    if (a.status !== "done" && a.status !== "idle") turnDone = false;
    // Blocked before the mod started counts as already sent.
    const since = herdrSince(a.since, now);
    // Not one still in its grace while the user is away: the copy before this one can't have sent it.
    const unsent = cfg.away && since !== null && now - since < cfg.graceSeconds * 1000;
    let skip = prev ? prev.skip : !state.started && !resume && !unsent && a.status === "blocked";
    if (prev && a.status !== prevStatus) skip = false;

    // A permission prompt mid-turn (working → blocked → working) keeps the turn's start.
    if (a.status === "working" && prevStatus !== "working" && prevStatus !== "blocked") workingSince = since ?? now;
    if (a.status === "working" && workingSince === null) workingSince = since ?? now;
    if (a.status === "blocked") blockedSince = since ?? (prevStatus === "blocked" ? blockedSince : now);
    if (a.status !== "blocked") blockedSince = null;

    // Herdr reports "idle" instead of "done" when the tab is focused, so both end a turn.
    if (
      state.started && !a.snoozed && prevStatus === "working" && (a.status === "done" || a.status === "idle") &&
      workingSince !== null && now - workingSince >= cfg.doneMinSeconds * 1000
    ) {
      finished.push({
        address: a.address, kind: "done", name: a.name, at: since ?? now, minutes: Math.round((now - workingSince) / 60000),
        place: typeof a.place === "string" && a.place ? cut(a.place, MAX_PLACE) : null, said: saidLine(a.said) || null,
      });
      turnDone = true;
    }

    if (a.status !== "working" && a.status !== "blocked") workingSince = null;
    agents[a.address] = { status: a.status, workingSince, blockedSince, skip, turnDone };
  }

  const blocked = snapshot
    .filter((a) => {
      const s = agents[a.address];
      return a.status === "blocked" && !a.snoozed && !s.skip && s.blockedSince !== null &&
        now - s.blockedSince >= cfg.graceSeconds * 1000;
    })
    .map((a) => ({ address: a.address, kind: "blocked", name: a.name, ask: a.ask ?? null, card: a.card ?? null, since: agents[a.address].blockedSince }));

  const next = { started: true, agents, episode: state.episode };
  if (!state.started || !cfg.away) {
    // Being here ends the stretch; the next one gets a new card. No `sig`: a resumed card is always redrawn.
    next.episode = resume ? { items: resume.done ?? [], since: resume.since, waited: mergeWaited([], resume.waited), sig: null } : null;
    return { state: next, action: null, ended: state.started && state.episode ? endedNow(state.episode, blocked, now) : null };
  }

  const stuck = new Set(blocked.filter((i) => i.card === "stopped").map((i) => i.address));
  const done = withLateReplies([...(state.episode ? state.episode.items.filter((i) => i.kind === "done") : []), ...finished], snapshot, agents)
    .filter((i) => !stuck.has(i.address));
  const items = [...blocked, ...done];
  if (!state.episode && items.length === 0) return { state: next, action: null };

  const sig = items.map((i) => `${i.kind}:${i.address}:${i.name}:${i.card ?? ""}:${i.ask ?? ""}:${i.said ?? ""}`).join("|");
  const waited = waitedNow(state.episode?.waited ?? [], blocked, now);
  next.episode = { items, since: state.episode?.since ?? now, waited, sig };
  if (!state.episode) return { state: next, action: { type: "post", items } };
  return { state: next, action: sig === state.episode.sig ? null : { type: "edit", items } };
}

/** The stretch as the user's return leaves it: a wait answered by this poll is closed, and nobody new joins. */
function endedNow(episode, blocked, now) {
  const on = new Set(episode.waited.map(waitedKey));
  return { ...episode, waited: waitedNow(episode.waited, blocked.filter((b) => on.has(b.address)), now) };
}

/**
 * The latest finish of each Claude still done, given its reply once the name hook has written it.
 * A prompt after the finish means a whole turn ran between two polls: the reply is that turn's.
 */
function withLateReplies(done, snapshot, agents) {
  const row = new Map(snapshot.map((a) => [a.address, a]));
  const seen = new Set();
  const out = [...done];
  for (let n = out.length - 1; n >= 0; n--) {
    const i = out[n];
    if (seen.has(i.address)) continue;
    seen.add(i.address);
    const a = row.get(i.address);
    const later = Number.isFinite(i.at) && Number.isFinite(a?.promptAt) && a.promptAt > i.at;
    const said = agents[i.address]?.turnDone && !later ? saidLine(a?.said) : "";
    if (!i.said && said) out[n] = { ...i, said };
  }
  return out;
}

/** Each record of who waited, brought up to this poll: one blocked now is (re)written, one no longer is closed at `now`. */
function waitedNow(before, blocked, now) {
  const record = (i) => ({ address: i.address, name: i.name, ask: askLine(i.ask) || null, card: i.card, since: i.since, until: null });
  const live = new Map(blocked.map((i) => [i.address, i]));
  const out = mergeWaited([], before).map((w) => {
    const b = live.get(waitedKey(w));
    if (b) return record(b);
    return typeof w === "object" && w.until == null ? { ...w, until: now } : w;
  });
  const had = new Set(out.map(waitedKey));
  for (const b of blocked) if (!had.has(b.address)) out.push(record(b));
  return out;
}

/**
 * " · <t:1794267210:R>": Discord draws it as "12 minutes ago" and keeps it
 * current in the app, so the card stays right without an edit per minute.
 */
export function waitedTag(since) {
  return typeof since === "number" && Number.isFinite(since) ? ` · <t:${Math.floor(since / 1000)}:R>` : "";
}

function clock(ms) {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** A "#rrggbb" as Discord's integer colour, or `fallback`'s. */
const embedColour = (hex, fallback) => parseInt((/^#[0-9a-fA-F]{6}$/.test(hex ?? "") ? hex : fallback).slice(1), 16);

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

function cardTitle(blocked, done) {
  if (blocked.length) {
    const who = cut(blocked[0].name, MAX_TITLE_NAME);
    const more = blocked.length - 1;
    return more ? `${who} and ${more} ${more === 1 ? "other" : "others"} are waiting on you` : `${who} is waiting on you`;
  }
  if (done.length) return done.length === 1 ? `${cut(done[0].name, MAX_TITLE_NAME)} finished` : `${done.length} finished while you were out`;
  return "Nobody is waiting on you";
}

/** "◆ **name** · <waited>", its question quoted under it. */
function waitingBlock(i) {
  const ask = askLine(i.ask);
  return `${CARD_GLYPHS[i.card] ?? "✋"} **${i.name}**${waitedTag(i.since)}${ask ? `\n> ${ask}` : ""}`;
}

/** 23 as "23m", 95 as "1h 35m". */
function span(minutes) {
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "✓ **name** · 23m · `branch`", the first line of its reply quoted under it. */
function finishedBlock(i) {
  const place = typeof i.place === "string" ? cut(i.place.replace(/`/g, "").trim(), MAX_PLACE) : "";
  const head = [`✓ **${i.name}**`, Number.isFinite(i.minutes) ? span(i.minutes) : null, place ? `\`${place}\`` : null].filter(Boolean).join(" · ");
  const said = saidLine(i.said);
  return said ? `${head}\n> ${said}` : head;
}

/** "◆ **name** · waited 12m", its question quoted under it: a wait that is over, so no live clock. */
function waitedBlock(w, end) {
  const stop = w.until ?? end;
  const mins = Number.isFinite(w.since) && Number.isFinite(stop) ? ` ${span(Math.max(1, Math.round((stop - w.since) / 60000)))}` : "";
  const ask = askLine(w.ask);
  return `${CARD_GLYPHS[w.card] ?? "✋"} **${w.name}** · waited${mins}${ask ? `\n> ${ask}` : ""}`;
}

/** The blocks, joined, with as many as fit in Discord's description and "… and N more" for the rest. */
function describe(blocks) {
  let description = "";
  for (let n = 0; n < blocks.length; n++) {
    const rest = blocks.length - n - 1;
    const candidate = description ? `${description}\n\n${blocks[n]}` : blocks[n];
    const tail = rest > 0 ? `\n\n… and ${rest} more` : "";
    if ((candidate + tail).length > MAX_DESCRIPTION) {
      description = description ? `${description}\n\n… and ${blocks.length - n} more` : `… and ${blocks.length - n} more`;
      break;
    }
    description = candidate;
  }
  return description;
}

const byMinutes = (done) => [...done].sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));

// No `username` or `avatar_url`: either one overrides what the webhook is called in Discord.
const body = (embed) => ({ allowed_mentions: { parse: [] }, embeds: [embed] });

/**
 * The webhook body: one embed, who waits first (the longest wait on top), then
 * one block per finished Claude (longest turn first), in needs-you if anything
 * is blocked, else done.
 * `since` and `scene` ({key, label}) pick the footer's line; `colors` is the
 * shown scene's {needs, done} (kit.tones dark), without it Tatooine's.
 */
export function buildCard(items, { since = 0, scene = null } = {}, colors = {}) {
  const blocked = items.filter((i) => i.kind === "blocked").sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity) || 0);
  const done = byMinutes(items.filter((i) => i.kind === "done"));
  const description = describe([...blocked.map(waitingBlock), ...done.map(finishedBlock)]);

  const line = scene ? awayLine(scene.key, since, blocked.length > 0) : null;
  return body({
    title: cardTitle(blocked, done),
    ...(description ? { description } : {}),
    color: blocked.length ? embedColour(colors.needs, SCENES.tatooine.needs.dark) : embedColour(colors.done, DONE.dark),
    ...(scene ? { footer: { text: [scene.label, line].filter(Boolean).join(" · ") } } : {}),
  });
}

/**
 * What the card becomes once the user is back: the same people, in done's
 * colour and the past tense, stamped with the time of the return, so it stops
 * asking for anyone and still says what happened. `waited` is the stretch's
 * records (mergeWaited; a bare address from an older copy is only counted),
 * `done` its finished items. `now` null: nobody saw the return (Herdr was
 * closed), so it says "Earlier" and a wait still open ends at `at`, the
 * holder's last word. `since` and `scene` give the footer the scene's clear line.
 */
export function buildBackCard({ now, at = null, since = 0, waited = [], done = [], scene = null }, colors = {}) {
  const list = Array.isArray(waited) ? waited : [];
  const named = list.filter((w) => typeof w?.name === "string" && typeof w.address === "string")
    .sort((a, b) => (Number.isFinite(a.since) ? a.since : Infinity) - (Number.isFinite(b.since) ? b.since : Infinity) || 0);
  const bare = list.filter((w) => waitedKey(w) !== null).length - named.length;
  const finished = byMinutes(Array.isArray(done) ? done : []);
  const count = named.length + bare;
  const title = [now === null ? "✓ Earlier" : `✓ Back at ${clock(now)}`, count ? `${count} waited on you` : null, finished.length ? `${finished.length} finished` : null].filter(Boolean).join(" · ");
  const description = describe([
    ...named.map((w) => waitedBlock(w, now ?? at)),
    ...(bare > 0 ? [`✋ ${bare} more waited on you`] : []),
    ...finished.map(finishedBlock),
  ]);
  const line = scene ? awayLine(scene.key, since ?? 0, false) : null;
  return body({
    title,
    ...(description ? { description } : {}),
    color: embedColour(colors.done, DONE.dark),
    ...(scene ? { footer: { text: [scene.label, line].filter(Boolean).join(" · ") } } : {}),
  });
}
