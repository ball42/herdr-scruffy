// Decides when Discord hears about agents, and what the message looks like.
// One card per stretch away from this Mac: the first item posts it (one phone
// buzz), later changes edit it in place (Discord doesn't notify edits), and the
// user's return shrinks it to one line. away-claim.js picks the copy that sends.
// Pure: no herdr globals, no I/O.
import { awayLine } from "./away-lines.js";
import { DONE } from "./colour.js";
import { SCENES } from "./scenes.js";
import { herdrSince } from "./since.js";

const MAX_DESCRIPTION = 4000;
const MAX_ASK = 120;
const MAX_TITLE_NAME = 120; // Discord refuses a title past 256
const MAX_FINISHED = 12; // names on the finished line
// The input-kind glyphs the rail uses (kit-rail/look.js CARD_GLYPHS).
const CARD_GLYPHS = { run: "▶", decide: "◆", ask: "?" };

/** A blocked Claude's question, on one line, cut to MAX_ASK characters. */
export function askLine(ask) {
  if (typeof ask !== "string") return "";
  const one = ask.replace(/\s+/g, " ").trim();
  return one.length > MAX_ASK ? `${one.slice(0, MAX_ASK - 1).trimEnd()}…` : one;
}

export function initialCardState() {
  return { started: false, agents: {}, episode: null };
}

/**
 * One poll. `snapshot` is [{address, status, since?, name, focused, ask?, card?}]
 * (`since` is Herdr's own time for the status, see since.js), `now` ms,
 * `cfg` is {away, graceSeconds, doneMinSeconds, resume?}. A row with
 * `snoozed` set is followed but never put on the card. `resume` is the card a
 * copy now gone left open ({since, waited, done}, away-claim.js): a copy that
 * starts while the user is away goes on with it. The episode is
 * {items, since, waited, sig}, `waited` being every address that was on it blocked.
 * @returns {{state: object, action: null | {type: "post"|"edit", items: object[]}}}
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
      finished.push({ address: a.address, kind: "done", name: a.name, minutes: Math.round((now - workingSince) / 60000) });
    }

    if (a.status !== "working" && a.status !== "blocked") workingSince = null;
    agents[a.address] = { status: a.status, workingSince, blockedSince, skip };
  }

  const next = { started: true, agents, episode: state.episode };
  if (!state.started || !cfg.away) {
    // Being here ends the stretch; the next one gets a new card. No `sig`: a resumed card is always redrawn.
    next.episode = resume ? { items: resume.done, since: resume.since, waited: resume.waited, sig: null } : null;
    return { state: next, action: null };
  }

  const blocked = snapshot
    .filter((a) => {
      const s = agents[a.address];
      return a.status === "blocked" && !a.snoozed && !s.skip && s.blockedSince !== null &&
        now - s.blockedSince >= cfg.graceSeconds * 1000;
    })
    .map((a) => ({ address: a.address, kind: "blocked", name: a.name, ask: a.ask ?? null, card: a.card ?? null, since: agents[a.address].blockedSince }));
  const done = [...(state.episode ? state.episode.items.filter((i) => i.kind === "done") : []), ...finished];
  const items = [...blocked, ...done];
  if (!state.episode && items.length === 0) return { state: next, action: null };

  const sig = items.map((i) => `${i.kind}:${i.address}:${i.name}:${i.card ?? ""}:${i.ask ?? ""}`).join("|");
  const waited = [...new Set([...(state.episode?.waited ?? []), ...blocked.map((i) => i.address)])];
  next.episode = { items, since: state.episode?.since ?? now, waited, sig };
  if (!state.episode) return { state: next, action: { type: "post", items } };
  return { state: next, action: sig === state.episode.sig ? null : { type: "edit", items } };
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

function finishedLine(done) {
  const rest = done.length - MAX_FINISHED;
  const names = done.slice(0, MAX_FINISHED).map((i) => `**${i.name}** ${i.minutes}m`).join(" · ");
  return `✓ Finished: ${names}${rest > 0 ? ` · … and ${rest} more` : ""}`;
}

// No `username` or `avatar_url`: either one overrides what the webhook is called in Discord.
const body = (embed) => ({ allowed_mentions: { parse: [] }, embeds: [embed] });

/**
 * The webhook body: one embed, who waits first (the longest wait on top), then
 * the finished on one line, in needs-you if anything is blocked, else done.
 * `since` and `scene` ({key, label}) pick the footer's line; `colors` is the
 * shown scene's {needs, done} (kit.tones dark), without it Tatooine's.
 */
export function buildCard(items, { since = 0, scene = null } = {}, colors = {}) {
  const blocked = items.filter((i) => i.kind === "blocked").sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity) || 0);
  const done = items.filter((i) => i.kind === "done").sort((a, b) => b.minutes - a.minutes);

  const blocks = [...blocked.map(waitingBlock), ...(done.length ? [finishedLine(done)] : [])];
  let description = "";
  for (let n = 0; n < blocks.length; n++) {
    const rest = blocks.length - n - 1;
    const candidate = description ? `${description}\n\n${blocks[n]}` : blocks[n];
    const tail = rest > 0 ? `\n\n… and ${rest} more` : "";
    if ((candidate + tail).length > MAX_DESCRIPTION) {
      description = `${description}\n\n… and ${blocks.length - n} more`;
      break;
    }
    description = candidate;
  }

  const line = scene ? awayLine(scene.key, since, blocked.length > 0) : null;
  return body({
    title: cardTitle(blocked, done),
    ...(description ? { description } : {}),
    color: blocked.length ? embedColour(colors.needs, SCENES.tatooine.needs.dark) : embedColour(colors.done, DONE.dark),
    ...(scene ? { footer: { text: [scene.label, line].filter(Boolean).join(" · ") } } : {}),
  });
}

/**
 * What the card becomes once the user is back: one line, so old cards stop
 * asking for anyone. `now` null: nobody saw the return (Herdr was closed).
 */
export function buildBackCard({ now, waited, finished }, colors = {}) {
  const title = [now === null ? "✓ Earlier" : `✓ Back at ${clock(now)}`, waited ? `${waited} waited on you` : null, finished ? `${finished} finished` : null].filter(Boolean).join(" · ");
  return body({ title, color: embedColour(colors.done, DONE.dark) });
}
