// The Codex icon the footer ships: Herdr's own codex.svg without the white rounded-square tile under the glyph.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const shipped = readFileSync(new URL("../herdr/mods/herdr-signals/codex.svg", import.meta.url), "utf8");
const herdrIcon = join(process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app"), "icons", "codex.svg");
const TILE = /<path d="M19\.503 0H4\.496A4\.496[^"]*" fill="#fff"><\/path>/;

test("the shipped Codex icon has no white tile and keeps the glyph", () => {
  assert.ok(!shipped.includes('fill="#fff"'));
  assert.ok(shipped.startsWith("<svg ") && shipped.includes("<title>Codex</title>") && shipped.includes("lobe-icons-codex"));
  assert.equal((shipped.match(/<path /g) ?? []).length, 1, "the glyph's one path");
});

test("the shipped Codex icon is Herdr's codex.svg with the tile path removed", { skip: !existsSync(herdrIcon) && "Herdr's icons/codex.svg isn't on this machine" }, () => {
  const herdr = readFileSync(herdrIcon, "utf8");
  assert.ok(TILE.test(herdr), "Herdr's copy still has the tile: the shipped copy needs another look");
  assert.equal(shipped, herdr.replace(TILE, ""));
});
