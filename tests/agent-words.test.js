// The kit tracks any agent Herdr does, so what a mod shows says "agent". Claude is
// named only where the feature works for Claude Code alone, and each place is listed here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeStrings, strings } from "./support/claude-words.mjs";

const MODS = new URL("../herdr/mods/", import.meta.url).pathname;

// {file, text, why}: `text` is the whole string. A new entry needs a reason the code backs.
const CLAUDE_ONLY = [
  { file: "herdr-signals/hooks-note.js", text: "Claude Code's hooks aren't installed, so names, questions and context can't show.\\nIn the folder you installed from, run ./install.sh --hooks", why: "the name hook is Claude Code's, and the note shows only for Claude Code" },
  { file: "herdr-signals/hooks-note.js", text: "Claude Code's hooks are installed, but no session here has run them.\\nOne opened before they were added needs a restart.", why: "the same" },
  { file: "kit-rail/first-open.js", text: "⚠ Claude Code hooks are off", why: "the card for the same missing hooks" },
  { file: "herdr-signals/strip-fit.js", text: "Claude", why: "the provider's name on Claude's own usage meter, beside Codex and Antigravity" },
  { file: "kit-rail/expand.js", text: "Deny: tell Claude what to do instead", why: "only Claude Code's permission prompt takes a reason with No" },
  { file: "kit-rail/decisions.js", text: "Claude", why: "the name written to the decisions log for an agent with none: stored data, not a label" },
  { file: "herdr-signals/sleep.js", text: "Only a Claude Code agent on this computer can sleep.", why: "Sleep ends and resumes the session with Claude Code's own /exit and --resume, so it refuses any other agent" },
];

test("what the mods show says agent, and names Claude only where it is Claude's alone", () => {
  const found = claudeStrings(MODS);
  const allowed = (s) => CLAUDE_ONLY.some((a) => a.file === s.file && a.text === s.text);
  assert.deepEqual(found.filter((s) => !allowed(s)), [], "say \"agent\", or add it to CLAUDE_ONLY with the reason");
  const gone = CLAUDE_ONLY.filter((a) => found.filter((s) => s.file === a.file && s.text === a.text).length !== 1);
  assert.deepEqual(gone, [], "each entry is one string still in the code");
});

test("strings: reads quotes and templates, not comments, regexes or code", () => {
  const src = [
    "// Claude a", "/* Claude b */", "const a = 'Claude c'; // it's Claude d",
    "const r = /[\"'/]Claude e/; const q = x / 2 / y;",
    "const t = `Claude f ${n === 1 ? \"Claude g\" : `${n} Claudes`} h`;", "const isClaude = 1;",
  ].join("\n");
  assert.deepEqual(strings(src).filter((s) => s.text.includes("Claude")).map((s) => [s.line, s.text]),
    [[3, "Claude c"], [5, "Claude f "], [5, "Claude g"], [5, " Claudes"]]);
});
