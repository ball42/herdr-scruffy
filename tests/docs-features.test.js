// The features page is skimmed first and searched second: the everyday tasks come first, each with a picture, and no
// bullet runs long. The opt-in table's columns all say what they hold.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const words = (s) => s.split(/\s+/).filter(Boolean).length;

/** The page's bullets, nested ones on their own, each with its following plain lines. */
function bullets(text) {
  const out = [];
  let open = false;
  for (const line of text.split("\n")) {
    if (/^\s*[-*] /.test(line)) { out.push(line.replace(/^\s*[-*] /, "")); open = true; }
    else if (!line.trim() || /^#/.test(line)) open = false;
    else if (open) out[out.length - 1] += " " + line.trim();
  }
  return out;
}

test("docs/features.md opens with the everyday tasks, each a line or two with a picture", () => {
  const [first, second] = read("docs/features.md").split(/^## /m).slice(1);
  assert.match(first, /^Everyday tasks\n/);
  assert.match(second, /^Which agents\n/);
  const tasks = first.split(/^### /m).slice(1);
  assert.ok(tasks.length >= 4 && tasks.length <= 6, `${tasks.length} tasks`);
  for (const task of tasks) {
    const [title, ...body] = task.split("\n");
    assert.match(task, /<img src="shots\/[a-z-]+\.jpg" width="\d+" alt="[^"]{20,}">/, title);
    const said = body.join("\n").split("<img")[0];
    assert.ok(words(said) <= 50, `${title}: ${words(said)} words`);
  }
});

test("docs/features.md: no bullet runs past 80 words", () => {
  const all = bullets(read("docs/features.md"));
  assert.ok(all.length > 50, `only ${all.length} bullets found: has the page's bullet style changed?`);
  for (const b of all) assert.ok(words(b) <= 80, `${words(b)} words: ${b.slice(0, 60)}`);
});

test("docs/settings.md: every table column has a heading", () => {
  const lines = read("docs/settings.md").split("\n");
  const heads = lines.filter((_, i) => /^\|(\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1] ?? ""));
  assert.ok(heads.length >= 2);
  for (const h of heads) for (const cell of h.split("|").slice(1, -1)) assert.ok(cell.trim(), h);
});
