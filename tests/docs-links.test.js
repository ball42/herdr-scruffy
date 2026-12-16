// The front page and docs/ link to each other: every relative link and picture must exist, and every #anchor
// must be a heading in the page it points at.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = ["README.md", "CONTRIBUTING.md", ...readdirSync(join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => "docs/" + f)];

const prose = (text) => text.replace(/^```[\s\S]*?^```/gm, "");
/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces to hyphens. */
const anchor = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
const anchors = (file) => [...prose(readFileSync(file, "utf8")).matchAll(/^#{1,6} (.+)$/gm)].map((m) => anchor(m[1]));

function links(page) {
  const text = prose(readFileSync(join(ROOT, page), "utf8")).replace(/`[^`\n]*`/g, "");
  return [...text.matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1] ?? m[2]).filter((l) => !/^[a-z]+:/i.test(l));
}

for (const page of PAGES) {
  test(`${page}: every relative link, picture and anchor exists`, () => {
    for (const link of links(page)) {
      const [path, hash] = link.split("#");
      const file = path ? join(ROOT, dirname(page), path) : join(ROOT, page);
      assert.ok(existsSync(file), link);
      if (hash) assert.ok(anchors(file).includes(hash), link);
    }
  });
}

test("the front page links to every page in docs/", () => {
  const linked = links("README.md").map((l) => l.split("#")[0]);
  for (const page of PAGES.filter((p) => p.startsWith("docs/"))) assert.ok(linked.includes(page), page);
});
