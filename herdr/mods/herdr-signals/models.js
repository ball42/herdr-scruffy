// Model families and chip labels for the rail's model chips. Pure: the record
// is claude/model.js's {app, session, id, name, provider, at}.

export const FAMILIES = ["opus", "sonnet", "haiku", "fable", "codex", "other"];

// The family word anywhere in a Claude id, then up to two 1-2 digit version
// parts ("-5-5"); a trailing date or "-v1:0" is not a version.
const CLAUDE = /(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/;
const GPT = /^gpt-\d+(?:\.\d+)?/;
const CODEX_ID = /^(?:gpt-|o\d)/;

const text = (v) => (typeof v === "string" && v ? v : null);
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The family of a model id for an agent app; "unknown" when there is no id. */
export function modelFamily(app, id) {
  if (app === "codex") return "codex";
  const s = text(id);
  if (!s) return "unknown";
  if (CODEX_ID.test(s.toLowerCase())) return "codex";
  const m = CLAUDE.exec(s.toLowerCase());
  return m ? m[1] : "other";
}

/** The record only when it belongs to this app and session (both set). */
export function pickRecord(record, app, session) {
  if (!record || !app || !session) return null;
  return record.app === app && record.session === session ? record : null;
}

/** Records by `${app}|${session}`; where two files hold one session, the newest `at` wins. */
export function indexRecords(models) {
  const out = new Map();
  for (const rec of Object.values(models ?? {})) {
    if (!rec || !text(rec.app) || !text(rec.session)) continue;
    const key = `${rec.app}|${rec.session}`;
    const old = out.get(key);
    if (!old || (Number(rec.at) || 0) >= (Number(old.at) || 0)) out.set(key, rec);
  }
  return out;
}

/**
 * The record for an agent: the one whose app and session match its names-file
 * session (a background session's is under its own key, bg-<session>, or from
 * an older hook under the terminal that started it), else model/<address> when it
 * also passes pickRecord.
 */
export function recordFor(index, models, address, app, session) {
  if (!app || !session) return null;
  return index?.get(`${app}|${session}`) ?? pickRecord(models?.[address], app, session);
}

/** Supplement a local Codex pane only while its live feed matches the names-file session. */
export function codexTelemetry(feed, address, app, session, now) {
  if (app !== "codex" || !session || !Number.isFinite(feed?.at) || feed.at > now || now - feed.at > 15_000) return null;
  const entry = feed.sessions?.[address];
  if (entry?.session !== session || !text(entry.id)) return null;
  const ctxLeft = Number.isInteger(entry.ctxLeft) && entry.ctxLeft >= 0 && entry.ctxLeft <= 100 ? entry.ctxLeft : null;
  return { record: { app, session, id: entry.id, provider: text(entry.provider), effort: text(entry.effort) }, ctxLeft, ...(entry.limits ? { limits: entry.limits } : {}) };
}

/** Context is per pane. Account windows can come from another verified live pane. */
export function footerCodex(feed, agents, terminal, now) {
  const panes = agents.filter((a) => a.app === "codex" && !a.address.includes("/"));
  const reading = (a) => codexTelemetry(feed, a.address, a.app, a.session, now);
  const active = panes.find((a) => a.address === terminal);
  const live = active ? reading(active) : null;
  const latest = panes.map((a) => reading(a)?.limits)
    .filter((limits) => Number.isFinite(limits?.at))
    .sort((a, b) => b.at - a.at)[0];
  return { present: panes.length > 0, focused: Boolean(active), ctxLeft: live?.ctxLeft ?? null, limits: Number.isFinite(live?.limits?.at) ? live.limits : latest ?? null };
}

/** An Antigravity pane, by what it reported or by Herdr's program key. */
const antigravity = (app, program) => app === "antigravity" || program?.key === "antigravity";

/** The program's icon for a chip ({path, tint}), or null when Herdr has none. */
const iconOf = (program) => (text(program?.icon) ? { path: program.icon, tint: program.tint === true } : null);

/**
 * The chip for an agent: family, label, short word, letter, provider, known.
 * An Antigravity pane (`program`: Herdr's, with its icon) also carries
 * `icon` {path, tint}, and reads "Antigravity" where no model is known.
 */
export function modelChip(record, app, program = null) {
  const chip = modelWord(record, app, antigravity(app, program));
  const icon = antigravity(app, program) ? iconOf(program) : null;
  return icon ? { ...chip, icon } : chip;
}

function modelWord(record, app, anti) {
  const id = text(record?.id);
  if (!record || !id) {
    const label = anti ? "Antigravity" : text(app) && app !== "claude-code" && app !== "codex" ? app : "model ?";
    return { family: "unknown", label, short: label === "model ?" ? "?" : label, letter: label === "model ?" ? "?" : label.charAt(0).toUpperCase(), provider: null, known: false };
  }
  const family = modelFamily(record.app ?? app, id);
  const p = text(record.provider)?.toLowerCase() ?? null;
  const provider = p && p !== "anthropic" && p !== "openai" ? p : null;
  let short;
  let base;
  if (family === "codex") {
    short = "Codex";
    const g = GPT.exec(id.toLowerCase());
    base = `Codex ${app === "codex" ? id : g?.[0] ?? id}`;
  } else if (family === "other") {
    base = text(record.name) ?? id;
    short = base.split(/\s+/)[0];
  } else {
    short = title(family);
    const v = CLAUDE.exec(id.toLowerCase());
    base = v[2] ? `${short} ${v[2]}${v[3] ? `.${v[3]}` : ""}` : short;
  }
  const effort = app === "codex" ? text(record.effort) : null;
  return {
    family,
    label: provider ? `${base} · ${title(provider)}` : base,
    short,
    letter: short.charAt(0).toUpperCase(),
    provider,
    known: true,
    ...(effort ? { effort } : {}),
  };
}
