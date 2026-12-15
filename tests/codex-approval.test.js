// Codex's own permission prompts, as codex-cli 0.177.4 drew them in a 110, 60 and 38 column terminal
// (tests/fixtures/codex-prompts), and the rail answering them from its open card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { parseCodexPermission } from "../herdr/mods/kit-rail/answer.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const screenOf = (name) => readFileSync(new URL(`./fixtures/codex-prompts/${name}.txt`, import.meta.url), "utf8");
const keysOf = (p) => p.options.map((o) => o.key);
const flat = (s) => s.replace(/\s+/g, " ");
const HC_NOTE = "[hc] only its screen: it is blocked; history is not scrolled in this state\n";

for (const width of [110, 60, 38]) {
  test(`a real command prompt ${width} columns wide: the command, its reason and three choices`, () => {
    const p = parseCodexPermission(screenOf(`command-${width}`));
    assert.equal(p.question, "Would you like to run the following command?");
    assert.match(p.detail, /^Environment: local\n/);
    assert.match(p.detail, /\n\$ touch approved\.txt$/);
    assert.match(flat(p.detail), /Reason: Allow touch approved\.txt to run in this folder outside the read-only sandbox\?/);
    assert.deepEqual(keysOf(p), ["y", "p", "esc"]);
    assert.deepEqual(p.options.map((o) => o.label), [
      "Yes, proceed", "Yes, and don't ask again for commands that start with `touch approved.txt`", "No, and tell Codex what to do differently"]);
  });

  test(`a real file-edit prompt ${width} columns wide: the file and three choices`, () => {
    const p = parseCodexPermission(screenOf(`edit-${width}`));
    assert.equal(p.question, "Would you like to make the following edits?");
    assert.match(p.detail.replace(/\n/g, ""), /Destination: ?\/private\/tmp\/scratch\/codex-work\/notes\.txt$/);
    assert.deepEqual(keysOf(p), ["y", "a", "esc"]);
  });

  test(`a real script prompt ${width} columns wide keeps the whole script`, () => {
    const p = parseCodexPermission(screenOf(`script-${width}`));
    assert.ok(flat(p.detail).endsWith('$ printf "one\\n" > a.txt && touch b.txt; ls | wc -l'), p.detail);
    assert.deepEqual(keysOf(p), ["y", "p", "esc"]);
  });
}

test("a wrapped prompt still has to be the live one, and whole", () => {
  const narrow = screenOf("command-38");
  assert.ok(parseCodexPermission(narrow + HC_NOTE), "hc's own note may follow");
  assert.equal(parseCodexPermission(narrow + "\n› Ask Codex to do anything\n"), null, "answered: the composer is back");
  assert.equal(parseCodexPermission(narrow.replace(/ {2}cancel\n$/, "")), null, "its last line is cut off");
  assert.equal(parseCodexPermission(narrow.replace("  Would you like to run the\n", "")), null, "its first line has scrolled away");
  assert.equal(parseCodexPermission(narrow.replace("  Would you like to run the\n", "$&\n")), null, "a blank line ends a wrapped line");
});

test("Codex's other prompts are left to the terminal", () => {
  const s = screenOf("command-110");
  const ask = "Would you like to run the following command?";
  for (const other of ["Would you like to grant these permissions?", "Would you like to send input to the existing terminal?",
    'Do you want to approve network access to "example.com"?']) {
    assert.equal(parseCodexPermission(s.replace(ask, other)), null, other);
  }
  const deny = "  3. No, and tell Codex";
  assert.equal(parseCodexPermission(s.replace(deny, "  3. Yes, and allow these permissions for this session (a)\n  4. No, and tell Codex")), null, "a fourth choice");
  assert.equal(parseCodexPermission(s.replace("Yes, and don't ask again for commands", "Yes, and allow this host for commands")), null, "a broader second choice");
});

// ---- The open card, from the pick to the key. ----

const agent = (over) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked" }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});

/** A rail with a card open on a blocked agent; `term` is its terminal: {app, state, kind, msg, screen}. */
async function opened(term) {
  resetHost();
  const a = agent({ app: term.app });
  host.shared["herdr-kit"] = { agents: [a] };
  host.exec = async (_cmd, args) => {
    const hc = args.slice(args.indexOf("hc") + 1);
    const { screen, ...status } = term;
    if (hc[0] === "get") return { code: 0, stderr: "", stdout: JSON.stringify({ status }) };
    if (hc[0] === "keys") { term.state = "working"; term.kind = null; }
    return { code: 0, stderr: "", stdout: hc[0] === "read" ? screen : "" };
  };
  const cx = fakeCx();
  const r = new Rail();
  r.init({}, fakeCx()); // its own cx: init waits for key commands for good
  r.answer.remember = () => {};
  r.answer.expand(a, cx);
  await cx.settle();
  await cx.advance(1);
  // The send sleeps between reads, so its task runs beside the clock rather than in cx's list, which waits for each.
  const live = { ...cx, stop_propagation() {}, spawn(fn) { fn(live); return { cancel() {} }; } };
  const press = async (ks) => {
    r.answer.key({ keystroke: ks }, live);
    for (let i = 0; i < 5; i++) {
      for (let n = 0; n < 10; n++) await new Promise((go) => setImmediate(go));
      await cx.advance(100);
    }
  };
  const sent = () => host.execs.map(([, args]) => args.slice(args.indexOf("hc") + 1)).filter(([what]) => what === "keys" || what === "send");
  return { r, cx, press, sent };
}

const codex = (name) => ({ app: "codex", state: "blocked", kind: "permission", msg: "approval", screen: screenOf(name) });

test("each Codex choice waits for its own confirm, then sends the one key Codex shows for it", async () => {
  for (const [name, keys] of [["command-110", ["y", "p", "esc"]], ["edit-38", ["y", "a", "esc"]]]) {
    for (const [i, key] of keys.entries()) {
      const { press, sent, r } = await opened(codex(name));
      await press(String(i + 1));
      assert.equal(r.answer.open.permPick, i + 1);
      assert.deepEqual(sent(), [], "a pick alone sends nothing");
      await press("enter");
      assert.deepEqual(sent(), [["keys", "t1", key]], `${name} choice ${i + 1}`);
    }
  }
});

test("Enter with nothing picked sends no keys", async () => {
  const { press, sent } = await opened(codex("command-110"));
  await press("enter");
  assert.deepEqual(sent(), []);
});

for (const [what, change] of [
  ["asks about another command", (t) => { t.screen = t.screen.replace("$ touch approved.txt", "$ rm approved.txt"); }],
  ["became a file edit", (t) => { t.screen = screenOf("edit-110"); }],
  ["was answered in the terminal", (t) => { t.state = "working"; t.kind = null; }],
  ["closed, though the status hasn't caught up", (t) => { t.screen = "• Ran touch approved.txt\n\n› Ask Codex to do anything\n"; }],
]) {
  test(`a Codex prompt that ${what} before the confirm gets no keys`, async () => {
    const term = codex("command-110");
    const { r, press, sent } = await opened(term);
    await press("1");
    change(term);
    await press("enter");
    assert.deepEqual(sent(), []);
    assert.equal(r.answer.open.moved, true, "the card says the prompt changed");
    assert.equal(r.answer.open.permPick, null, "and the old pick is gone");
  });
}

test("a Codex prompt the rail can't answer takes no pick and no keys", async () => {
  const term = codex("command-110");
  term.screen = term.screen.replace("Would you like to run the following command?", "Would you like to grant these permissions?");
  const { r, press, sent } = await opened(term);
  assert.equal(r.answer.open.perm, null);
  await press("1");
  await press("enter");
  assert.equal(r.answer.open.permPick, null);
  assert.deepEqual(sent(), []);
});

test("a Claude permission prompt is still answered by its number", async () => {
  const screen = " Bash command\n\n   touch approved.txt\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again\n   3. No\n\n Esc to cancel · Tab to amend";
  const { press, sent } = await opened({ app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: touch approved.txt", screen });
  await press("2");
  await press("enter");
  assert.deepEqual(sent(), [["keys", "t1", "2"]]);
});
