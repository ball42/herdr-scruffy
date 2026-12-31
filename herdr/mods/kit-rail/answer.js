// Pure helpers for answering a blocked Claude Code session from the rail:
// parse the permission prompt, build the key/text steps. No gpui, no I/O.

import { FAR_CONFIRM_MS, FAR_MISSES, farPrompt, permsUp, samePerm } from "./far.js";

// How free text reaches a focused input: pasted as one block (the paste presses Enter itself).
export const TEXT_METHOD = "paste";
export const PERMISSION_READ_LINES = "40";

export function isRemote(address) {
  return String(address).includes("/");
}

export function parsePermission(screen) {
  const lines = String(screen || "").split("\n");
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].includes("Do you want to proceed?")) { at = i; break; }
  }
  if (at < 0) return null;
  const options = [];
  for (const l of lines.slice(at + 1)) {
    const m = l.match(/^\s*(?:❯\s*)?(\d+)\.\s+(.+?)\s*$/);
    if (m) options.push({ n: Number(m[1]), label: m[2] });
    else if (options.length && l.trim() === "") break;
  }
  const no = options.find((o) => /^No\b/.test(o.label));
  if (options.length < 2 || !no) return null;
  return { options, deny: no.n };
}

// Only the Codex command and file-edit dialogs use these choices.
const CODEX_PERMISSION = /^Would you like to (?:run the following command|make the following edits)\?$/;
const CODEX_CONFIRM = /^Press enter to confirm or esc to cancel(?: or .+ to open (?:the )?thread)?$/i;
const CODEX_OPTION = /^(?:[›❯]\s*)?([1-9])\.\s+(.+)$/;
const CODEX_WRAP = 4; // the most lines a narrow pane breaks Codex's question or footer into

/** How many lines from `at`, joined, are the sentence `re` matches (the longest such run), or 0. */
function wrappedLines(lines, at, re) {
  let text = "", found = 0;
  for (let n = 1; n <= CODEX_WRAP && lines[at + n - 1]; n++) {
    text += (n > 1 ? " " : "") + lines[at + n - 1];
    if (re.test(text)) found = n;
  }
  return found;
}

export function parseCodexPermission(screen) {
  const raw = String(screen || "").split("\n");
  const lines = raw.map((line) => line.trim());
  const start = lines.findLastIndex((_line, index) => wrappedLines(lines, index, CODEX_PERMISSION));
  if (start < 0) return null;
  const top = start + wrappedLines(lines, start, CODEX_PERMISSION); // the first line under the question
  const end = lines.findIndex((_line, index) => index >= top && wrappedLines(lines, index, CODEX_CONFIRM));
  if (end < 0) return null;
  const after = end + wrappedLines(lines, end, CODEX_CONFIRM);
  if (lines.slice(after).some((line) => line && !/^\[hc\] only its screen:/.test(line))) return null;
  const body = lines.slice(top, end);
  const menu = body.findIndex((line) => /^(?:[›❯]\s*)?1\. Yes, proceed\s*\(y\)$/.test(line));
  if (menu < 1) return null;
  const options = [];
  for (const line of body.slice(menu).filter(Boolean)) {
    const item = CODEX_OPTION.exec(line);
    if (item) options.push({ n: Number(item[1]), label: item[2] });
    else if (options.length) options.at(-1).label += ` ${line}`;
  }
  for (const [index, option] of options.entries()) {
    const action = option.label.match(/\s*\((y|p|a|esc)\)$/);
    if (!action || option.n !== index + 1) return null;
    option.key = action[1];
    option.label = option.label.slice(0, action.index);
  }
  const deny = options.at(-1);
  if (options.length < 2 || options.length > 3 || deny.key !== "esc" || !/^No, and tell Codex\b/.test(deny.label)) return null;
  if (options.length === 3 && (!["p", "a"].includes(options[1].key) || !/^Yes, and don.t ask again\b/.test(options[1].label))) return null;
  const request = raw.slice(top, top + menu).join("\n");
  const detail = body.slice(0, menu).join("\n").trim();
  if (!detail) return null;
  return { app: "codex", options, deny: deny.n, question: lines.slice(start, top).join(" "), detail, request };
}

// Antigravity exposes the active question in the terminal, not the Claude hook.
export function parseAntigravityQuestion(screen) {
  const lines = String(screen ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  const start = lines.findLastIndex((line) => line.startsWith("Question 1/1: "));
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && line === "↑/↓ Navigate · enter Select · esc Skip");
  if (end < 0 || lines.slice(end + 1).some((line) => !/^(?:esc to cancel\b|\[hc\] )/.test(line))) return null;
  const question = [lines[start].slice("Question 1/1: ".length)];
  const items = [];
  for (const line of lines.slice(start + 1, end)) {
    const option = /^(>\s*)?(\d+)\. (.+)$/.exec(line);
    if (option) {
      if (Number(option[2]) !== items.length + 1) return null;
      items.push({ selected: Boolean(option[1]), label: [option[3]] });
    } else {
      (items.at(-1)?.label ?? question).push(line);
    }
  }
  if (items.length < 3 || items.at(-1).label.join(" ") !== "Write-in..." ||
      items.filter((item) => item.selected).length !== 1) return null;
  return {
    question: menuText(question.join(" ")),
    options: items.slice(0, -1).map((item) => menuText(item.label.join(" "))),
    cursor: items.findIndex((item) => item.selected),
  };
}

const menuText = (text) => String(text ?? "").trim().replace(/\s+/g, " ");

export function matchesAntigravityQuestion(question, status) {
  return Boolean(question && status?.app === "antigravity" && status.state === "blocked" &&
    status.kind === "question" && menuText(status.msg) === question.question);
}

export function sameAntigravityQuestion(a, b) {
  return Boolean(a && b && a.question === b.question && JSON.stringify(a.options) === JSON.stringify(b.options));
}

export function permissionSteps(p, choice) {
  if ("n" in choice) return [{ keys: [String(choice.n)] }];
  const reason = choice.deny.trim();
  if (!reason) return [{ keys: [String(p.deny)] }];
  return [{ keys: Array(p.deny - 1).fill("down") }, { keys: ["tab"] }, { text: reason }];
}

export function menuSteps(menu, answers) {
  const qs = menu.questions;
  if (answers.length !== qs.length) return null;
  const steps = [];
  for (let qi = 0; qi < qs.length; qi++) {
    const { multi, options } = qs[qi];
    const { picks, other } = answers[qi];
    const len = options.length;
    const otherN = len + 1;
    if (new Set(picks).size !== picks.length) return null;
    if (picks.some((n) => !Number.isInteger(n) || n < 1 || n > otherN)) return null;
    const hasOther = picks.includes(otherN);
    if (hasOther && !String(other || "").trim()) return null;
    const last = qi === qs.length - 1;
    if (!multi) {
      if (picks.length !== 1) return null;
      if (!hasOther) steps.push({ keys: [String(picks[0])] });
      else {
        if (len) steps.push({ keys: Array(len).fill("down") });
        steps.push({ text: other });
      }
    } else {
      if (!picks.length) return null;
      if (!last && !hasOther) {
        steps.push({ keys: picks.map(String) }, { keys: ["right"] });
      } else {
        const walk = [];
        for (let i = 1; i <= len; i++) {
          if (picks.includes(i)) walk.push("enter");
          walk.push("down");
        }
        steps.push({ keys: walk });
        if (hasOther) steps.push({ text: other }, { keys: ["enter"] });
        steps.push({ keys: ["down", "enter"] });
      }
    }
  }
  if (qs.length > 1 || qs[0].multi) steps.push({ keys: ["1"] });
  return steps;
}

export function replySteps(text) {
  return text ? [{ reply: text }] : [];
}

export function nextToOpen(agents, answered) {
  const ok = (a) => a.address !== answered && !a.snoozed && !a.away;
  const blocked = agents.find((a) => ok(a) && a.attention?.kind === "blocked");
  if (blocked) return blocked.address;
  const done = agents.find((a) => ok(a) && a.attention?.kind === "done" && a.ask_text);
  return done ? done.address : null;
}

export function canAutoOpen(open) {
  return !open || !open.draft;
}

export const KEY_GAP_MS = 120;
export const CONFIRM_MS = 8000;
const POLL_MS = 400;

/** Herdr's status of the terminal, {state, kind, msg, …}, or null when it can't be read. */
export async function readStatus(address, h) {
  try {
    const r = await h.hc(["get", address, "--json"]);
    if (r.code !== 0) return null;
    const s = JSON.parse(r.stdout)?.status;
    return s && typeof s === "object" ? s : null;
  } catch {
    return null;
  }
}

function stepArgs(address, step) {
  if (step.keys) return ["keys", address, ...step.keys];
  if ("text" in step) return ["send", "--force", address, step.text];
  if ("reply" in step) return ["send", address, step.reply];
  return null;
}

// Confirm the status and (for Codex) reread the displayed command and options. "failed" only while nothing was
// typed: once hc has been asked to type, an error means the key may still have arrived, so that is "stuck".
async function deliverAnswer(address, argsList, shown, h, verify = null) {
  const now = await readStatus(address, h);
  if (!now) return "failed";
  if (now.state !== shown.state || now.kind !== shown.kind || now.msg !== shown.msg) return "moved";
  if (verify) {
    const checked = await verify(now);
    if (typeof checked === "string") return checked;
    if (checked) argsList = checked;
  }
  for (let i = 0; i < argsList.length; i++) {
    if (i > 0) await h.sleep(KEY_GAP_MS);
    let r;
    try { r = await h.hc(argsList[i]); } catch { return "stuck"; }
    if (r.code !== 0) return "stuck";
  }
  // On another machine each look can take a while, so the clock counts too, and a link that is gone ends it.
  const far = isRemote(address);
  const clock = () => (far ? (h.now ?? Date.now)() : 0);
  const from = clock();
  let missed = 0;
  for (let waited = 0; Math.max(waited, clock() - from) < (far ? FAR_CONFIRM_MS : CONFIRM_MS); waited += POLL_MS) {
    await h.sleep(POLL_MS);
    const s = await readStatus(address, h);
    if (s && (s.state !== shown.state || s.msg !== shown.msg)) return "sent";
    missed = s ? 0 : missed + 1;
    if (far && missed >= FAR_MISSES) return "stuck";
  }
  return "stuck";
}

/**
 * Why `a`'s prompt on another machine can't be answered from here (far.js farPrompt), or null. Codex's permission
 * is read whole from its screen, which its own send reads again.
 */
export function farWhy(kind, a, status, got) {
  if (kind === "permission" && a.app === "codex") return null;
  const named = (p) => saysPrompt(status?.msg, p);
  if (kind === "permission" && a.perm && named(a.perm) === false) return "other";
  const why = farPrompt(kind, a, status, got);
  if (why || kind !== "permission") return why;
  // An allowed command stays listed while it runs. With more than one, Herdr's words have to name the card's alone.
  const rest = permsUp(got.names).filter((p) => !samePerm(p, a.perm));
  return rest.length && (named(a.perm) !== true || rest.some((p) => named(p) === true)) ? "other" : null;
}

/** The check just before typing on another machine: what is up there is what `ask` ({kind, a, perm}) was picked for. */
function farCheck(address, ask, h) {
  const { kind, a, perm } = ask;
  const screen = async () => {
    if (kind === "reply") return "";
    try { const r = await h.hc(["read", address, "--lines", PERMISSION_READ_LINES]); return r.code === 0 ? r.stdout : undefined; } catch { return undefined; }
  };
  const names = async () => { try { return await h.names(a); } catch { return undefined; } };
  const reads = Promise.all([names(), screen()]); // beside the status: one trip's time, not three
  return async (now) => {
    const [file, text] = await reads;
    if (file === undefined || text === undefined) return "failed";
    const why = farWhy(kind, a, now, { names: file, screen: text });
    if (why) return why === "other" ? "moved" : "failed";
    if (kind === "permission" && JSON.stringify(parsePermission(text)) !== JSON.stringify(perm)) return "moved";
    return null;
  };
}

/**
 * Resolves "sent"; "moved" (another prompt, nothing typed); "failed" (it couldn't be read, nothing typed); or
 * "stuck" (typed, or may have been, and the prompt is still there). Generic replies never send Escape.
 * For another machine `ask` is what the answer is for, {kind, a (the agent as its card shows it), perm (its
 * options)}, and `h.names(a)` reads its names file there: without them nothing can be checked, so nothing is typed.
 */
export async function sendAnswer(address, steps, shown, h, ask = null) {
  if (!steps.length || steps.some((s) => s.keys?.includes("esc"))) return "failed";
  const args = steps.map((s) => stepArgs(address, s));
  if (args.includes(null)) return "failed";
  if (!isRemote(address)) return deliverAnswer(address, args, shown, h);
  return ask?.a && h.names ? deliverAnswer(address, args, shown, h, farCheck(address, ask, h)) : "failed";
}

/** Send only the shortcut the verified Codex permission prompt advertised for this choice. */
export async function sendCodexPermission(address, permission, choice, shown, h) {
  const option = permission?.options.find((item) => item.n === choice);
  if (permission?.app !== "codex" || !["y", "p", "a", "esc"].includes(option?.key)) return "failed";
  return deliverAnswer(address, [["keys", address, option.key]], shown, h, async (now) => {
    if (now.app !== "codex" || now.state !== "blocked" || now.kind !== "permission") return "moved";
    let screen;
    try { screen = await h.hc(["read", address, "--lines", PERMISSION_READ_LINES]); } catch { return "failed"; }
    if (screen.code !== 0) return "failed";
    if (JSON.stringify(parseCodexPermission(screen.stdout)) !== JSON.stringify(permission)) return "moved";
    return null;
  });
}

export function sendAntigravityQuestion(address, question, choice, shown, h) {
  if (!Number.isInteger(choice) || !question?.options[choice]) return "failed";
  return deliverAnswer(address, [], shown, h, async (now) => {
    if (!matchesAntigravityQuestion(question, now)) return "moved";
    let screen;
    try { screen = await h.hc(["read", address, "--lines", PERMISSION_READ_LINES]); } catch { return "failed"; }
    if (screen.code !== 0) return "failed";
    const current = parseAntigravityQuestion(screen.stdout);
    if (!sameAntigravityQuestion(current, question)) return "moved";
    const delta = choice - current.cursor;
    const walk = Array(Math.abs(delta)).fill(delta < 0 ? "up" : "down");
    return [["keys", address, ...walk, "enter"]];
  });
}

/**
 * Types `text` into a done or idle Claude's terminal, the same path as a rail
 * reply (sendAnswer with a reply step). Reads the status first as the "prompt
 * shown". Resolves as sendAnswer does. `a` is the agent as the rail shows it, for one on another machine.
 */
export async function sendReply(address, text, h, a = null) {
  const shown = await readStatus(address, h);
  if (!shown) return "failed";
  if (shown.state !== "done" && shown.state !== "idle") return "moved"; // busy or asking by now, whatever the model said
  return sendAnswer(address, replySteps(text), shown, h, { kind: "reply", a });
}

/** Types "/compact" into a done or idle Claude's terminal. */
export function sendCompact(address, h) {
  return sendReply(address, "/compact", h);
}

// ---- The expanded card's view helpers (pure). ----

export const TAIL_LINES = 15;
// What hc adds under a screen it couldn't scroll: about the reading, not on the screen.
const HC_NOTE = /^\[hc\] (?:only its screen|incomplete):/;

/** The last `n` non-empty lines of a screen, right-trimmed. */
export function tailLines(screen, n = TAIL_LINES) {
  const lines = String(screen || "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
  if (HC_NOTE.test(lines.at(-1) ?? "")) lines.pop();
  return lines.slice(-n);
}

/**
 * The text before a plain Enter landed in a multi-line box: `prev` when `cur`
 * is `prev` with one newline put in, else `cur` unchanged.
 */
export function dropEnter(prev, cur) {
  const p = String(prev ?? ""), c = String(cur ?? "");
  if (c.length !== p.length + 1) return c;
  let i = 0;
  while (i < p.length && p[i] === c[i]) i++;
  return c[i] === "\n" && c.slice(i + 1) === p.slice(i) ? p : c;
}

/** No picks yet, one entry per question. */
export function blankAnswers(menu) {
  return (menu?.questions ?? []).map(() => ({ picks: [], other: "" }));
}

/**
 * Picks option `n` (1-based; options.length + 1 is Other) of question `qi`:
 * single-select replaces, multi-select toggles. Returns new answers.
 */
export function pickOption(answers, menu, qi, n) {
  const q = menu?.questions?.[qi];
  if (!q || !Number.isInteger(n) || n < 1 || n > q.options.length + 1) return answers;
  return answers.map((a, i) => {
    if (i !== qi) return a;
    if (!q.multi) return { ...a, picks: [n] };
    return { ...a, picks: a.picks.includes(n) ? a.picks.filter((x) => x !== n) : [...a.picks, n].sort((x, y) => x - y) };
  });
}

/**
 * What the card is asking about, for "a prompt that's gone": a blocked Claude
 * by its menu, permission and ask; a done or idle one (the same thing seen or
 * not) by its question; anything else by its status.
 */
export function promptKey(a) {
  // A permission that queues behind a menu changes nothing on screen, so the picks made so far stay.
  if (a.status === "blocked") return `blocked␟${a.ask ?? ""}␟${JSON.stringify(a.menu ?? null)}␟${JSON.stringify(a.menu ? null : a.perm ?? null)}`;
  if (a.status === "done" || a.status === "idle") return `answered␟${a.ask_text ?? ""}`;
  return String(a.status ?? "");
}

/**
 * The kind of answer the card is for: "permission", "menu", "reply" or null.
 * `shown` is the Herdr status read when the card opened ({state, kind, msg}).
 */
export function blockKind(a, shown) {
  if (a.status === "blocked") {
    if (a.menu) return "menu";
    if (a.perm || shown?.kind === "permission") return "permission";
    if (shown?.kind === "question") return "menu";
    return null;
  }
  // One that stopped without finishing takes a reply whether or not its last words were a question.
  if ((a.status === "done" || a.status === "idle") && (a.ask_text || a.stopped)) return "reply";
  return null;
}

/** Whether Herdr's own message ("approve Bash: npm test") is for the prompt `perm`; null when it names no prompt. (A copy is in herdr-signals/perms.js.) */
export function saysPrompt(msg, perm) {
  const m = String(msg ?? "").match(/^approve\s+([^:\s]+)(?::\s*(.*))?$/s);
  if (!m) return null;
  const squash = (s) => String(s ?? "").replace(/\s+/g, "");
  const got = squash(m[2]).replace(/(…|\.\.\.)$/, "");
  const want = squash(perm.detail);
  const cut = Array.from(String(perm.detail ?? "")).length >= 300; // the model keeps no more of it (names.js)
  return m[1] === perm.tool && (want.startsWith(got) || want.endsWith(got) || (cut && got.startsWith(want)));
}

/**
 * The agent as the open card draws it. Herdr's own message names the prompt on screen ("approve Bash: npm
 * test"); when that is another prompt than the hook's, the hook's words go and Herdr's stand in for them.
 */
export function permOnScreen(a, shown) {
  if (!a?.perm || a.menu || saysPrompt(shown?.msg, a.perm) !== false) return a;
  return { ...a, perm: null, ask: null };
}

/** Whether the rail can answer it: parsed data and, for an agent on another machine, `far` "ok": the same prompt was read there. */
export function canAnswer(kind, a, perm, far = null) {
  if (isRemote(a.address) && far !== "ok") return false;
  if (kind === "permission") return Boolean(perm);
  if (kind === "menu") return Boolean(a.menu);
  if (kind === "reply") return Boolean(a.ask_text || a.stopped);
  return false;
}

/** The tool a permission is for: the hook's, else Herdr's "approve Bash: …". */
export function permTool(a, shown) {
  return a.perm?.tool || String(shown?.msg ?? "").match(/^approve\s+([^:\s]+)/)?.[1] || null;
}

/** The small-caps kind line: "✋ PERMISSION · Bash", "◆ DECISION · 2 questions", "? QUESTION". */
export function kindLabel(kind, a, shown) {
  if (kind === "permission") {
    const tool = permTool(a, shown);
    return tool ? `✋ PERMISSION · ${tool}` : "✋ PERMISSION";
  }
  if (kind === "menu") {
    const n = a.menu?.questions?.length ?? 0;
    return n ? `◆ DECISION · ${n} ${n === 1 ? "question" : "questions"}` : "◆ DECISION";
  }
  if (kind === "reply") return a.stopped && !a.ask_text ? null : "? QUESTION";
  return null;
}

/** The picks of a fresh prompt: none made, the first question current, no Deny box. */
export function freshPicks(menu) {
  return { answers: blankAnswers(menu), q: 0, permPick: null, denyOpen: false };
}

/**
 * Whether the status read for the "same prompt" check is out of date: the
 * model's status no longer matches it (done turned idle, say) and no read for
 * that status has been asked for yet (`asked`).
 */
export function staleShown(status, shown, asked) {
  return Boolean(shown) && status !== shown.state && status !== asked;
}

const plain = (s) => String(s ?? "").replace(/(\*\*|__)(.+?)\1/g, "$2").replace(/`([^`]*)`/g, "$1").replace(/\s+/g, " ").trim();

/**
 * The lines of a done Claude's last reply for the open card, or [] when there
 * is nothing to peek at. A closing question the card already shows above its
 * reply box is left out, so it doesn't read twice.
 */
export function saidLines(a) {
  if (!(a?.status === "done" || a?.status === "idle" || a?.status === "away") || typeof a.said !== "string") return [];
  const ask = plain(a.ask_text);
  return a.said.split("\n").map((l) => l.trim()).filter((l) => l && !(ask && plain(l) === ask));
}

/** The one-line peek on a collapsed done card, or on one that wanted you before its machine went: the reply's first paragraph, or null. */
export function saidGist(a) {
  if (a?.attention?.kind !== "done" && !a?.away?.wanted) return null;
  return saidLines({ ...a, ask_text: null })[0] ?? null;
}
