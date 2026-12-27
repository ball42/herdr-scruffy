// ./install.sh --check's report on the features that need something outside Herdr: each one's state in plain
// words, and one next step. It only reads files, looks for programs and knocks on the deck's port on this
// computer: it runs no program, asks no agent or tracker anything, and is never drift.
//   <overlay's feature lines> | node scripts/readiness.mjs <kit home> [<fact>=<value>]...
// The facts are what install.sh has already worked out: hooks (yes, plugin or no), card (yes or no), status
// (merge-config.js statusstate), codexdir, codexhook (codex-hooks.mjs check's words, or "inline"), acli (a
// path, "path <where>" or "none"), verbose (1).
// A state is said only on evidence: "working" means something was seen working in the last day. What can't
// be read from here (a sign-in, Codex's trust) is "can't tell", never fine.
// An overlay's features come as lines (docs/addons.md, Overlays), which featureLine writes.
import { accessSync, constants, existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readStdin } from "../claude/stdin.js";

/** Each state's mark and words. A mark never goes without its words. */
export const STATES = {
  working: ["✓", "working"],
  off: ["–", "off"],
  missing: ["!", "missing"],
  stale: ["⟳", "stale"],
  unknown: ["?", "can't tell"],
};
export const DAY_MS = 86_400_000;

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
/** A feature: its state, name, what is known, and the one next step ("" for none). */
export const feature = (state, name, words, next = "") => ({ state: Object.hasOwn(STATES, state) ? state : "unknown", name: clean(name), words: clean(words), next: clean(next) });

/** A feature as the line an overlay's --check prints. */
export const featureLine = (f) => ["feature", f.state, f.name, f.words, f.next].map(clean).join("\t");

/** The features in an overlay's lines. One that can't be read whole is "can't tell". */
export function parseFeatures(text) {
  return text.split("\n").filter((l) => l.startsWith("feature\t")).map((l) => {
    const [, state, name, words, next] = l.split("\t");
    return name ? feature(words ? state : "unknown", name, words || "its check said nothing readable", next) : null;
  }).filter(Boolean);
}

/** How long ago, in words. */
export function ago(ms) {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/**
 * A feature judged by when it was last seen working: `at` in epoch ms, or null when it never was.
 * `did` says what was seen ("Claude Code's hook last ran"), `next` how to see it again.
 */
export function seen(name, at, now, { did, never, next }) {
  if (at === null) return feature("unknown", name, never, next);
  const words = `${did} ${ago(now - at)}`;
  return now - at <= DAY_MS ? feature("working", name, words) : feature("stale", name, words, next);
}

/** The report's lines. Without `verbose` the ones that are off share one line, so what needs a hand stands out. */
export function reportLines(features, { verbose = false } = {}) {
  const width = Math.max(...Object.values(STATES).map(([, w]) => w.length));
  const pad = " ".repeat(width + 6);
  const offs = verbose ? [] : features.filter((f) => f.state === "off");
  const [mark, off] = STATES.off;
  const last = offs.length ? [`  ${mark} ${off.padEnd(width)}  ${offs.map((f) => f.name).join(", ")} (--verbose says how to turn each on)`] : [];
  return ["Features that need something outside Herdr:", ...features.filter((f) => !offs.includes(f)).flatMap((f) => {
    const [mark, words] = STATES[f.state];
    return [`  ${mark} ${words.padEnd(width)}  ${f.name}: ${f.words}`, ...(f.next ? [`${pad}Next: ${f.next}`] : [])];
  }), ...last];
}

const stat = (p) => { try { return statSync(p); } catch { return null; } };
const text = (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const json = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return undefined; } };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** When the newest file in `dir` that `want` picks was written, or null. */
export function newestIn(dir, want = () => true) {
  let files;
  try { files = readdirSync(dir); } catch { return null; }
  const times = files.filter((f) => f.endsWith(".json") && want(f)).map((f) => stat(join(dir, f))?.mtimeMs).filter(Number.isFinite);
  return times.length ? Math.max(...times) : null;
}

const canRun = (p) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile(); } catch { return false; } };
export const expand = (p) => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);

/** Where `program` is, or null: a path as given, a bare name on this shell's PATH. */
export function findProgram(program) {
  const p = expand(program);
  if (p.includes("/")) return canRun(p) ? p : null;
  return (process.env.PATH ?? "").split(delimiter).filter(isAbsolute).map((d) => join(d, p)).find(canRun) ?? null;
}

/** The program a command list runs, past /usr/bin/env and the settings it is given; null for no list. */
export function programOf(command) {
  if (!Array.isArray(command) || !command.length || !command.every((a) => typeof a === "string")) return null;
  if (!/(^|\/)env$/.test(command[0])) return command[0];
  return command.slice(1).find((a) => !/^\w+=/.test(a)) ?? null;
}

/** Whether something takes connections on 127.0.0.1:`port`. */
function listening(port) {
  return new Promise((done) => {
    const s = connect({ host: "127.0.0.1", port });
    const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(1000, () => end(null));
    s.on("connect", () => end(true));
    s.on("error", (e) => end(e.code === "ECONNREFUSED" ? false : null));
  });
}

const HOOKS_NEXT = "./install.sh --hooks, then restart your Claude Code sessions";
const CARD_TRY = "ask it for a Run card for pwd: the rail shows Run and Copy, and Run prints the pane's folder";

/** The Run card hook in Codex: what its hooks.json says, then whether the hook was ever seen to run. */
export function codexCards({ on, dir, said, declined, hooksAt, ranAt, now }) {
  const name = "Run cards from Codex";
  const trust = `in Codex, type /hooks and trust the Run card hook, then ${CARD_TRY}`;
  if (!dir) return feature("off", name, "Codex has no folder on this Mac");
  if (!on) return feature("off", name, "run_cards is off", "set \"run_cards\": true in config.json, then ./install.sh --hooks");
  if (said === "inline") return feature("unknown", name, "your config.toml runs the hook, which this check doesn't read", CARD_TRY.replace("ask it", "ask Codex"));
  if (said === "none") return feature(declined ? "off" : "missing", name, "Codex's hooks.json has no Run card hook", "./install.sh --hooks, then type /hooks in Codex and trust it");
  if (/can't be read/.test(said)) return feature("missing", name, "Codex's hooks.json isn't valid, so no hook in it runs", "fix hooks.json in Codex's folder, then ./install.sh --hooks");
  if (!said) return feature("unknown", name, "couldn't read Codex's hooks", "./install.sh --check again");
  if (said !== "ok") return feature("missing", name, `the hook ${said}`, "./install.sh, then type /hooks in Codex and trust it");
  // The hook writes a mark when Codex runs it, which Codex does only once it is trusted. A hooks.json
  // changed since may need trusting again.
  if (ranAt === null) return feature("unknown", name, "the hook is in, but it hasn't run yet, and whether Codex trusts it can't be read", trust);
  if (hooksAt !== null && ranAt < hooksAt) return feature("unknown", name, "hooks.json changed since the hook last ran, and whether Codex trusts it can't be read", trust);
  return seen(name, ranAt, now, { did: "Codex last ran the hook", never: "", next: `start Codex in a Herdr pane and ${CARD_TRY}` });
}

function commands(name, cfg, keys, turnOn, look) {
  const set = keys.filter((k) => cfg[k] !== undefined && !(Array.isArray(cfg[k]) && !cfg[k].length));
  if (!set.length) return feature("off", name, `${keys[0]} isn't set`, turnOn);
  for (const k of set) {
    const program = programOf(cfg[k]);
    if (program === null) return feature("missing", name, `${k} isn't a list of a program and its arguments`, `fix ${k} in config.json`);
    if (!findProgram(program)) return feature("missing", name, `${program} isn't there, and ${k} runs it`, `install it, or fix ${k} in config.json`);
  }
  return feature("unknown", name, "its program is there, but this check doesn't run it", look);
}

async function coreFeatures(kit, facts, now) {
  const { GH_PATHS } = await import("../herdr/mods/herdr-signals/prs.js");
  const out = [];
  const raw = text(join(kit, "config.json"));
  let cfg = json(join(kit, "config.json"));
  const broken = raw !== null && !isObj(cfg);
  if (!isObj(cfg)) cfg = {};

  // Claude Code's hooks, and what rides on them.
  const hooks = facts.hooks === "yes" || facts.hooks === "plugin";
  const marks = join(kit, "card-rules");
  const claudeAt = newestIn(join(kit, "names"), (f) => json(join(kit, "names", f))?.provider !== "codex");
  const useClaude = "send a prompt to a Claude Code in a Herdr pane, then check again";
  const hookSeen = (name) => (hooks
    ? seen(name, claudeAt, now, { did: "Claude Code's hook last ran", never: "the hook is in, but no Claude Code has run it yet", next: useClaude })
    : feature("missing", name, "Claude Code doesn't have the kit's hook", HOOKS_NEXT));
  out.push(hookSeen("Names and questions"));

  const feeds = facts.status === "wrapped" || facts.status === "wired";
  const ctxTimes = (() => { try { return readdirSync(join(kit, "ctx")).map((f) => stat(join(kit, "ctx", f))?.mtimeMs).filter(Number.isFinite); } catch { return []; } })();
  out.push(feeds
    ? seen("Context meters", ctxTimes.length ? Math.max(...ctxTimes) : null, now, { did: "the status line last reported", never: "the status line is set up, but it hasn't reported yet", next: useClaude })
    : feature("missing", "Context meters", facts.status === "notcommand" ? "your status line isn't a command, so it can't feed them" : "Claude Code's status line doesn't feed them",
      facts.status === "notcommand" ? "make the status line a command, then ./install.sh --hooks" : "./install.sh --hooks"));

  if (broken) {
    out.push(feature("unknown", "Everything set in config.json", "the file isn't valid JSON", "fix ~/.config/herdr-kit/config.json"));
    return out;
  }
  const turnOn = (key, more = "") => `set "${key}": true in config.json${more}`;

  const cards = cfg.run_cards === true;
  const claudeCards = "Run cards from Claude Code";
  if (!cards) out.push(feature("off", claudeCards, "run_cards is off", turnOn("run_cards", ", then ./install.sh --hooks")));
  else if (facts.card !== "yes") out.push(feature("missing", claudeCards, "Claude Code doesn't have the card hook", HOOKS_NEXT));
  else out.push(seen(claudeCards, newestIn(marks, (f) => !f.startsWith("codex-")), now, { did: "a session last had the card rules", never: "the hook is in, but no session has run it yet", next: "restart a Claude Code in a Herdr pane and ask it for a Run card for pwd" }));
  const codexHooks = stat(join(facts.codexdir ?? "", "hooks.json"));
  out.push(codexCards({
    on: cards, dir: Boolean(facts.codexdir) && existsSync(facts.codexdir), said: facts.codexhook ?? "", declined: !hooks,
    hooksAt: codexHooks?.mtimeMs ?? null, ranAt: newestIn(marks, (f) => f.startsWith("codex-")), now,
  }));

  for (const [key, name] of [["sleep_wake", "Sleep and Wake"], ["resume_rows", "Resume rows"]]) {
    out.push(cfg[key] === true ? hookSeen(name) : feature("off", name, `${key} is off`, turnOn(key)));
  }

  const usage = "Usage meter";
  if (cfg.usage_meter !== true) out.push(feature("off", usage, "usage_meter is off", turnOn("usage_meter")));
  else if (!feeds) out.push(feature("missing", usage, "Claude Code's status line doesn't feed it", "./install.sh --hooks"));
  else {
    const at = Number(json(join(homedir(), ".cache", "herdr-chat", "claude-limits.json"))?.at) * 1000 || null;
    out.push(seen(usage, at, now, { did: "the limits were last read", never: "no limits have been read yet", next: useClaude }));
  }

  const prs = "Pull requests";
  if (cfg.pr_status !== true) out.push(feature("off", prs, "pr_status is off", turnOn("pr_status")));
  else {
    const places = typeof cfg.gh === "string" && cfg.gh ? [cfg.gh] : GH_PATHS;
    const gh = places.find(canRun);
    const hosts = text(join(process.env.GH_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "gh"), "hosts.yml"));
    if (!gh) out.push(feature("missing", prs, `no GitHub CLI at ${places.join(" or ")}`, "install gh, or set \"gh\" in config.json to its path"));
    else if (!hosts?.trim()) out.push(feature("missing", prs, "gh isn't signed in", "gh auth login"));
    else out.push(feature("unknown", prs, "gh is there and has signed in, but whether that still works isn't checked here", "gh auth status"));
  }

  const jira = "Jira";
  if (!Array.isArray(cfg.addons) || !cfg.addons.includes("kit-jira")) out.push(feature("off", jira, "addons doesn't list kit-jira", "follow docs/jira.md"));
  else if (!facts.acli) out.push(feature("unknown", jira, "couldn't look for acli", "./install.sh --check again"));
  else if (facts.acli === "none") out.push(feature("missing", jira, "Atlassian's acli isn't installed where kit-jira looks", "install acli, or set \"acli\" in config.json to its path"));
  else if (facts.acli.startsWith("path ")) out.push(feature("unknown", jira, "acli is on this shell's PATH, which Herdr may not see", `set "acli" in config.json to ${facts.acli.slice(5)}`));
  else out.push(feature("unknown", jira, "acli is there, but whether it is signed in isn't checked here", "acli jira auth status"));

  const discord = "Discord away card";
  const hook = typeof cfg.discord_webhook === "string" ? cfg.discord_webhook.trim() : "";
  if (!hook) out.push(feature("off", discord, "discord_webhook is empty", "set \"discord_webhook\" in config.json to your webhook's address"));
  else if (!/^https:\/\/\S+$/.test(hook)) out.push(feature("missing", discord, "discord_webhook isn't an https address", "copy the webhook's address from Discord into config.json"));
  else out.push(feature("unknown", discord, "the webhook is set, but this check sends nothing to it", "leave an agent waiting on you, step away, and look in Discord"));

  const deck = "Deck feed";
  if (cfg.deck !== true) out.push(feature("off", deck, "deck is off", turnOn("deck")));
  else {
    const port = Number.isInteger(cfg.deck_port) && cfg.deck_port > 0 && cfg.deck_port < 65536 ? cfg.deck_port : 47651;
    const up = await listening(port);
    if (up === false) out.push(feature("missing", deck, `nothing on this Mac takes the feed on port ${port}`, "open the Stream Deck app, with the plugin that reads the feed"));
    else if (up === null) out.push(feature("unknown", deck, `port ${port} didn't answer`, "quit and reopen the Stream Deck app"));
    else out.push(feature("unknown", deck, `something takes connections on port ${port}, but whether it draws the feed can't be read`, "look at the deck: its counts match the rail"));
  }

  out.push(commands("Activity line", cfg, ["activity_command"], "set \"activity_command\" in config.json (docs/settings.md)", "look for the 24-hour line in the spaces list"));
  out.push(commands("Past sessions", cfg, ["past_sessions_command", "past_search_command", "past_page_command"], "set \"past_sessions_command\" in config.json (docs/settings.md)", "press cmd-shift-k in Herdr and look under the open agents"));

  const update = "Update button";
  if (cfg.update_check === false) out.push(feature("off", update, "update_check is off", turnOn("update_check")));
  else {
    const root = /^root=(.+)$/m.exec(text(join(kit, "update-source")) ?? "")?.[1];
    if (!root) out.push(feature("missing", update, "no finished install from a git clone is on record", "./install.sh, from a git clone"));
    else if (!existsSync(join(root, ".git"))) out.push(feature("missing", update, `the clone it follows is gone (${root})`, "./install.sh, from the clone you keep"));
    else {
      const dotGit = join(root, ".git");
      const link = stat(dotGit)?.isFile() ? /^gitdir: (.+)$/m.exec(text(dotGit) ?? "")?.[1] : null;
      const at = stat(join(link ? resolve(root, link) : dotGit, "FETCH_HEAD"))?.mtimeMs ?? null;
      out.push(seen(update, at, now, { did: "the clone was last fetched", never: "the clone hasn't been fetched yet", next: "press cmd-alt-u in Herdr, which looks for an update now" }));
    }
  }
  return out;
}

async function main() {
  const [kit, ...rest] = process.argv.slice(2);
  const facts = Object.fromEntries(rest.map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]));
  const overlay = parseFeatures(process.stdin.isTTY ? "" : readStdin().toString("utf8"));
  console.log(reportLines([...await coreFeatures(kit, facts, Date.now()), ...overlay], { verbose: facts.verbose === "1" }).join("\n"));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
