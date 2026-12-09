#!/usr/bin/env node
// Launch claude tabs the way a fleet runner does, through launch-tab.js, and
// report whether each launch came back with its terminal. Closes the tabs after.
//
//   node scripts/launch-probe.js --space <space id> [--count 5] [--folder <dir>] [--keep]
//
// Each tab runs `claude --model haiku` with a one-line task, focus off. Exits 0
// only when every launch returned a terminal.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const HERDR = process.env.HERDR_APP || "herdr-app";
const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.lastIndexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };

const space = opt("space");
const count = Number(opt("count", 5));
const folder = opt("folder", join(HERE, ".."));
const extra = argv.includes("--wait") ? ["--wait", opt("wait")] : [];
if (!space || !(count > 0)) {
  process.stderr.write("usage: launch-probe.js --space <space id> [--count 5] [--folder <dir>] [--keep]\n");
  process.exit(64);
}

let opened = 0;
const tabs = [];
for (let i = 1; i <= count; i++) {
  const name = `launch-probe-${i}-${process.pid}`;
  const args = { space, name, folder, focus: false,
    argv: ["claude", "--permission-mode", "default", "--model", "haiku", "-n", name],
    task: "Reply with only the word ok. Use no tools." };
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(HERE, "launch-tab.js"), JSON.stringify(args), ...extra], { encoding: "utf8" });
  let out = {};
  try { out = JSON.parse(r.stdout); } catch { /* reported below */ }
  if (r.status === 0 && out.terminal) { opened++; tabs.push(out.tab); }
  const how = r.status === 0 ? (out.recovered ? "recovered" : "answered") : `exit ${r.status}`;
  console.log(`${i}\t${name}\t${how}\t${out.terminal ?? "-"}\t${Date.now() - t0} ms${out.error ? `\t${out.error}` : ""}`);
}
console.log(`${opened}/${count} launches returned a terminal`);
if (!argv.includes("--keep")) {
  for (const id of tabs) spawnSync(HERDR, ["do", "tab.close", JSON.stringify({ id, confirmed: true })], { encoding: "utf8" });
}
process.exit(opened === count ? 0 : 1);
