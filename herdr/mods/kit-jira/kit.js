// kit-jira's side of the add-on contract (docs/addons.md): the shared key
// names, the {at, items} envelope, its config, when to publish and poll, and
// where to look for acli. Pure: no herdr globals, no I/O.
import { siteUrl, validProjects } from "./tickets.js";

// A mod can't import herdr-signals/addons.js, so the names are literals.
// kit-jira writes `badges` and `rows` only (never `buttons` or `press`), and
// with `jira_publish` off it writes neither: only its own `feed`.
export const KEYS = {
  badges: "kit.addon.badges",
  rows: "kit.addon.rows",
  feed: "kit.jira",
  since: "kit.addon.since", // herdr-signals writes it: when it started
};

export const TICK_MS = 2000; // herdr-signals' default poll
// Well under the contract's 60 s. herdr-signals ignores what was published before
// its own start, so a copy older than that goes out again at once (publishDue).
export const REPUBLISH_MS = 15_000;
export const SEARCH_MS = 60_000; // Jira status drifts slowly
export const MINE_MS = 300_000; // the list only changes when tickets are assigned or moved
// A key Jira rejected on its own is asked about alone this often, outside the batch.
export const BAD_MS = 15 * 60_000;

export const NAME = "kit-jira";

export const DEFAULTS = {
  jira_url: "",
  acli: "",
  jira_projects: [],
  jira_mine: false,
  jira_mine_jql: 'assignee = currentUser() AND statusCategory = "In Progress" ORDER BY updated DESC',
  jira_publish: true,
};

// Herdr is a GUI app, so its PATH may miss Homebrew's folders: look there first.
export const ACLI_PLACES = ["/opt/homebrew/bin/acli", "/usr/local/bin/acli", "acli"];

/**
 * The user's config.json text -> {cfg, listed, problems}. `listed` is whether
 * `addons` names kit-jira: unlisted, the mod does nothing at all. A bad value
 * keeps its default and adds a problem line.
 */
export function readJiraConfig(text) {
  const problems = [];
  let user = {};
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) user = parsed;
      else problems.push("config.json isn't a JSON object");
    } catch {
      problems.push("config.json isn't valid JSON");
    }
  }
  const cfg = { ...DEFAULTS, jira_projects: [] };
  if ("jira_url" in user) {
    cfg.jira_url = siteUrl(user.jira_url);
    if (!cfg.jira_url && user.jira_url !== "") problems.push("jira_url isn't an http(s) address; badges carry no link");
  }
  if (typeof user.acli === "string") cfg.acli = user.acli.trim();
  if ("jira_projects" in user) {
    cfg.jira_projects = validProjects(user.jira_projects);
    if (!Array.isArray(user.jira_projects)) problems.push("jira_projects isn't a list; every project is searched");
  }
  for (const k of ["jira_mine", "jira_publish"]) if (typeof user[k] === "boolean") cfg[k] = user[k];
  if (typeof user.jira_mine_jql === "string" && user.jira_mine_jql.trim()) cfg.jira_mine_jql = user.jira_mine_jql.trim();
  const listed = Array.isArray(user.addons) && user.addons.includes(NAME);
  return { cfg, listed, problems };
}

/** Where to run acli from, in order: the config's path alone, else ACLI_PLACES. */
export function acliPlaces(cfg) {
  return cfg?.acli ? [cfg.acli] : [...ACLI_PLACES];
}

/** One key's value as the contract wants it. */
export function envelope(items, at) {
  return { at, items };
}

/**
 * kit.jira, for an add-on that owns the badge and row keys itself: the
 * tickets the Claudes are named after, each Claude's key, and what kit-jira
 * would publish. `at` is the publish; `good_at` is the last search turn Jira
 * answered in full (null before one), so kept statuses can be told from fresh;
 * `mine_good_at` is the same for the "my tickets" search behind the rows.
 */
export function feed(tickets, keys, items, rowItems, at, goodAt = null, mineGoodAt = null) {
  return { at, good_at: goodAt, mine_good_at: mineGoodAt, tickets, keys, badges: items, rows: rowItems };
}

/** The model's agents (shared("herdr-kit").agents), or [] for anything else. */
export function modelAgents(model) {
  const list = model && typeof model === "object" ? model.agents : null;
  return Array.isArray(list) ? list.filter((a) => a && typeof a === "object" && typeof a.address === "string") : [];
}

/** Publish a key when its value changed, its last copy is getting old, or herdr-signals started after it (`since`, kit.addon.since; one from the future says nothing). */
export function publishDue(sig, last, now, since = null) {
  return !last || sig !== last.sig || now - last.at >= REPUBLISH_MS || (Number.isFinite(since) && since <= now && last.at < since);
}

/** Search when there are keys and acli is usable: on a new key set, else once a minute. */
export function searchDue(keys, last, now) {
  if (!keys.length || last.busy || last.off) return false;
  return keys.join(",") !== last.sig || now - last.at >= SEARCH_MS;
}

/**
 * Split the keys for one search turn. `bad` maps each key Jira rejected on its
 * own to when it was last asked about. The batch leaves those out, so one bad
 * name can't fail it and set off a search per key every minute; each bad key
 * is asked about alone once BAD_MS has passed (`retry`). A key no Claude is
 * named after any more is dropped from `bad`, so a new name gets a fresh look.
 */
export function splitKeys(keys, bad, now) {
  const kept = {};
  const batch = [];
  const retry = [];
  for (const k of keys) {
    if (!(k in bad)) { batch.push(k); continue; }
    kept[k] = bad[k];
    if (now - bad[k] >= BAD_MS) retry.push(k);
  }
  return { batch, retry, bad: kept };
}

/**
 * Whether a failed search's error names the key, as Jira's does for a key that
 * isn't one (`The value 'UTF-8' does not exist for the field 'key'.`). An
 * outage or a timeout names no key, so it never marks a key bad.
 */
export function rejectsKey(stderr, key) {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_-])${esc}($|[^A-Za-z0-9_-])`).test(String(stderr ?? ""));
}

/** "My tickets" right away, then every 5 minutes. */
export function mineDue(last, now) {
  if (last.busy || last.off) return false;
  return last.at === null || now - last.at >= MINE_MS;
}

/**
 * Whether an exec rejection means the program isn't there (exec "can't start"
 * it). Only that moves on to the next place; a timeout or any other failure is retried.
 */
export function isMissing(e) {
  const text = `${e?.code ?? ""} ${e?.message ?? e ?? ""}`;
  return /ENOENT|No such file or directory/i.test(text);
}

/** The fields the badges are built from, so a new model only republishes when they move. */
export function badgeSig(agents) {
  return JSON.stringify(agents.map((a) => [a.address, a.name ?? null, a.rawHint ?? null, a.pr ?? null]));
}
