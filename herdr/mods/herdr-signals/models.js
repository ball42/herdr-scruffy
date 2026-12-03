// Model families and chip labels for the rail's model chips. Pure: the record
// is claude/model.js's {app, session, id, name, provider, at}.

export const FAMILIES = ["opus", "sonnet", "haiku", "fable", "codex", "other"];

// The family word anywhere in a Claude id, then up to two 1-2 digit version
// parts ("-5-5"); a trailing date or "-v1:0" is not a version.
const CLAUDE = /(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/;
const GPT = /^gpt-\d+(?:\.\d+)?/;

const text = (v) => (typeof v === "string" && v ? v : null);
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The family of a model id for an agent app; "unknown" when there is no id. */
export function modelFamily(app, id) {
  if (app === "codex") return "codex";
  const s = text(id);
  if (!s) return "unknown";
  const m = CLAUDE.exec(s.toLowerCase());
  return m ? m[1] : "other";
}

/** The record only when it belongs to this app and session (both set). */
export function pickRecord(record, app, session) {
  if (!record || !app || !session) return null;
  return record.app === app && record.session === session ? record : null;
}

/** The chip for an agent: family, label, short word, letter, provider, known. */
export function modelChip(record, app) {
  const id = text(record?.id);
  if (!record || !id) {
    const label = text(app) && app !== "claude-code" ? app : "model ?";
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
    base = `Codex ${g ? g[0] : id}`;
  } else if (family === "other") {
    base = text(record.name) ?? id;
    short = base.split(/\s+/)[0];
  } else {
    short = title(family);
    const v = CLAUDE.exec(id.toLowerCase());
    base = v[2] ? `${short} ${v[2]}${v[3] ? `.${v[3]}` : ""}` : short;
  }
  return {
    family,
    label: provider ? `${base} · ${title(provider)}` : base,
    short,
    letter: short.charAt(0).toUpperCase(),
    provider,
    known: true,
  };
}
