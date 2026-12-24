// A machine Herdr can't reach: which ones, since when, and what its agents' rows look like meanwhile. Herdr
// says "unavailable" of a machine's layout (machines()) and nothing of when, and gives its reason only through
// `hc machine ls`. Its docs don't say whether such a machine's agents stay in agents(), so the last rows it
// had are kept here and shown either way. Pure: no herdr globals, no I/O.
import { splitAddress } from "./remote.js";
import { clockTime } from "./usage.js";

/** How often Herdr is asked why, while a machine is out of reach. */
export const WHY_EVERY_MS = 10_000;
const WHY_MAX = 200;

/**
 * The machines out of reach: {[name]: {since, asked, shown, why}}. `shown` is false until Herdr's own list has
 * been asked (`asked`), and stays so while that says "connected": a layout that can't be read is not a machine that is down.
 * One that is loading is still what it was. One that is back, or was removed, goes.
 * @param list machines()
 */
export function downStep(prev, list, now) {
  const out = {};
  for (const { name, layout } of list ?? []) {
    if (!name || layout === "ready") continue;
    const had = prev?.[name];
    if (had) out[name] = had;
    else if (layout === "unavailable") out[name] = { since: now, asked: false, shown: false, why: null };
  }
  return out;
}

/** `hc machine ls --json`'s answer as {[name]: {state, why}}; {} when it isn't one, which leaves the layout's word standing. */
export function parseMachines(text) {
  let list = null;
  try { list = JSON.parse(text)?.machines; } catch { /* not an answer */ }
  const line = (v) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, WHY_MAX) : null);
  return Object.fromEntries((Array.isArray(list) ? list : []).filter((m) => typeof m?.name === "string").map((m) => [m.name, { state: line(m.state), why: line(m.why) }]));
}

/** `down` with what Herdr said about each machine. */
export function withReasons(down, said) {
  return Object.fromEntries(Object.entries(down).map(([m, d]) => [m, { ...d, asked: true, shown: said[m]?.state !== "connected", why: said[m]?.why ?? null }]));
}

/** "3:40p", or "Fri 3:40p" for another day. */
export function sinceText(since, now) {
  return clockTime(since / 1000, new Date(since).toDateString() !== new Date(now).toDateString());
}

/** What is published as kit.machinesDown: [{machine, since, when, why}] by name, or null when every machine answers. */
export function downList(down, now) {
  const list = Object.entries(down).filter(([, d]) => d.shown).sort(([a], [b]) => (a < b ? -1 : 1)).map(([machine, d]) => ({ machine, since: d.since, when: sinceText(d.since, now), why: d.why }));
  return list.length ? list : null;
}

/** kit.machinesDown read back after a reload, as downStep's state. */
export function readDown(list) {
  return Object.fromEntries((Array.isArray(list) ? list : []).filter((d) => typeof d?.machine === "string" && Number.isFinite(d.since)).map((d) => [d.machine, { since: d.since, asked: true, shown: true, why: typeof d.why === "string" ? d.why : null }]));
}

/**
 * The agents' rows with those of a machine out of reach as they last were, each with `away` ({machine, since, when,
 * why}; `gone` when Herdr doesn't list the agent now, so nothing can open its terminal).
 * @param raw the rows from agents() now
 * @param kept the last call's `kept`: {[machine]: its rows while it was last ready}
 * @returns {{rows, kept}}
 */
export function holdRows(raw, kept, list, down, now) {
  const next = {};
  const of = (m) => raw.filter((a) => splitAddress(a.address).machine === m);
  for (const { name, layout } of list ?? []) if (name) next[name] = layout === "ready" ? of(name) : kept?.[name] ?? of(name);
  const live = new Map(raw.map((a) => [a.address, a]));
  const held = Object.entries(down).filter(([, d]) => d.shown || !d.asked).map(([m]) => m).sort();
  const rows = raw.filter((a) => !held.includes(splitAddress(a.address).machine));
  for (const m of held) {
    const d = down[m];
    const away = d.shown ? { machine: m, since: d.since, when: sinceText(d.since, now), why: d.why } : null;
    const was = next[m]?.length ? next[m] : of(m);
    rows.push(...was.map((a) => ({ ...a, focused: live.get(a.address)?.focused ?? false, ...(away ? { away: live.has(a.address) ? away : { ...away, gone: true } } : {}) })));
  }
  // Herdr's own order: this computer, then the machines by name. So a card stays where it was.
  const at = (a) => splitAddress(a.address).machine ?? "";
  if (held.length) rows.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
  return { rows, kept: next };
}

/** A run on a machine out of reach: whether it still goes isn't known. */
const awayRun = (r) => (r.state?.state === "running" ? { ...r, state: { ...r.state, state: "away" } } : r);

/**
 * The model with the agents in `rows` that are away as such: what they last said stays, but one is neither
 * working nor waiting on you (`away.wanted` says it was, so its card stays a card), has nothing to answer and no running Run, and flares nothing.
 */
export function markAway(model, rows) {
  const away = new Map(rows.filter((a) => a.away).map((a) => [a.address, a.away]));
  if (!away.size) return model;
  const tabs = { ...model.tabs };
  const agents = model.agents.map((a) => {
    if (!away.has(a.address)) return a;
    if (tabs[a.tab]) tabs[a.tab] = { ...tabs[a.tab], kind: null, pulse: false, since: null, away: true };
    return {
      ...a, away: { ...away.get(a.address), ...(a.attention.kind ? { wanted: true } : {}) }, status: "away", attention: { kind: null, since: null, pulse: false },
      said: [a.said, a.ask ?? a.ask_text].filter(Boolean).join("\n") || null,
      ask: null, ask_text: null, card: null, menu: null, perm: null, tool: null, stopped: null, background: 0, subagents: 0, cold: null, cold_in: null,
      runs: a.runs.map(awayRun),
    };
  });
  return { ...model, agents, tabs };
}
