// Restarting Herdr. Herdr's own app.restart can quit and never open again, so the kit has one command that runs it,
// herdr-signals.restart, with scripts/reopen.sh watching first. Everything else asks through that one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { kitLabel } from "../herdr/mods/kit-keys/keys.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n")
  .filter((f) => /\.(js|mjs|cjs|json|sh|py)$/.test(f) && !f.startsWith("tests/"));
const linesWith = (re) => files.flatMap((f) => {
  let text;
  try { text = readFileSync(ROOT + f, "utf8"); } catch { return []; } // deleted, not committed yet
  return text.split("\n").filter((l) => re.test(l)).map((l) => [f, l.trim()]);
});

test("one call of app.restart in the whole kit: herdr-signals' restart command", () => {
  const hits = linesWith(/app\.restart/).filter(([f, l]) => !(f === "herdr/mods/kit-keys/keys.js" && l.includes('"app.restart": "Restart Herdr"')));
  assert.deepEqual(hits.filter(([, l]) => !/^(\/\/|\*|\/\*|#)/.test(l)), [["herdr/mods/herdr-signals/main.js", 'run("app.restart");']]);
});

test("every notification that asks for a restart opens the dialog that asks first, or names the command", () => {
  const notices = linesWith(/notify\(\{.*Restart Herdr/);
  assert.deepEqual(notices.map(([f]) => f.split("/")[2]).sort(), ["herdr-signals", "kit-pane", "kit-rail"]);
  for (const [f, l] of notices) {
    if (l.includes("Run: herdr-app do herdr-signals.restart")) continue; // that dialog is what couldn't open
    assert.match(l, /action: \{ name: "herdr-signals\.ask-restart" \}/, f);
    assert.match(l, /Click here/, f);
  }
});

test("both commands have a name on the key sheet, for a key of your own", () => {
  assert.equal(kitLabel("herdr-signals.restart"), "Restart Herdr now");
  assert.equal(kitLabel("herdr-signals.ask-restart"), "Restart Herdr, asking first");
});
