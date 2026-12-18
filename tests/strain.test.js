// A Mac under strain: one short sh per machine, read into a reason in words, shown
// only after two strained readings in a row and gone after two fine ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STRAIN_POLL_MS, STRAIN_SH, parseVitals, strainDue, strainLimits, strainReasons, strainStep, strainShown,
} from "../herdr/mods/herdr-signals/strain.js";

// This Mac's own output, word for word (10 cores, 16 GB, a busy afternoon).
const MAC = [
  "cpus 10",
  "load { 14.62 7.81 4.65 }",
  "swap total = 12288.00M  used = 11529.75M  free = 758.25M  (encrypted)",
  "mem 17179869184",
  "pressure 1",
  "disk /dev/disk3s1   971319460 870247244  62905016    94%    /System/Volumes/Data",
].join("\n");

const LINUX = [
  "cpus 4",
  "load 9.10 20.50 18.00 3/812 44211",
  "swap ",
  "mem ",
  "pressure ",
  "MemTotal:        8000000 kB",
  "SwapTotal:       2000000 kB",
  "SwapFree:         100000 kB",
  "disk /dev/sda1 100000000 97000000 3000000 97% /",
].join("\n");

const LIM = strainLimits({});

test("parseVitals reads macOS output", () => {
  const v = parseVitals(MAC);
  assert.equal(v.cpus, 10);
  assert.equal(v.load, 7.81, "the 5-minute average");
  assert.equal(Math.round(v.swapUsed / 2 ** 20), 11530);
  assert.equal(v.mem, 17179869184);
  assert.equal(v.pressure, 1);
  assert.equal(v.disk, 94);
});

test("parseVitals reads Linux output", () => {
  const v = parseVitals(LINUX);
  assert.equal(v.cpus, 4);
  assert.equal(v.load, 20.5);
  assert.equal(v.swapUsed, 1_900_000 * 1024);
  assert.equal(v.mem, 8_000_000 * 1024);
  assert.equal(v.pressure, null);
  assert.equal(v.disk, 97);
});

test("parseVitals: no output or odd output is not known, never a throw", () => {
  for (const bad of [null, undefined, "", "   ", "garbage\nmore garbage", "cpus \nload \nswap \nmem \npressure \ndisk ", 42, "cpus -3\nload {x y z}\ndisk /dev/x a b c 140% /"]) {
    assert.equal(parseVitals(bad), null, String(bad));
  }
  // Part of a reading is still a reading: only the disk came back.
  assert.deepEqual(parseVitals("disk /dev/x 1 1 1 50% /"), { cpus: null, load: null, swapUsed: null, mem: null, pressure: null, disk: 50 });
});

test("strainReasons: this Mac's busy afternoon is not strained at the defaults", () => {
  assert.deepEqual(strainReasons(parseVitals(MAC), LIM), []);
});

test("strainReasons: each reason in words, past its threshold", () => {
  const v = { cpus: 10, load: 41.2, swapUsed: 15 * 2 ** 30, mem: 16 * 2 ** 30, pressure: 4, disk: 96 };
  assert.deepEqual(strainReasons(v, LIM), ["disk 96% full", "memory pressure critical", "15 GB swapped on 16 GB memory", "load 41 on 10 cores"]);
  assert.deepEqual(strainReasons(parseVitals(LINUX), LIM), ["disk 97% full", "load 21 on 4 cores"]);
});

test("strainReasons: a missing figure is never a reason", () => {
  assert.deepEqual(strainReasons({ cpus: null, load: 900, swapUsed: null, mem: 16, pressure: null, disk: null }, LIM), []);
  assert.deepEqual(strainReasons(null, LIM), null);
});

test("strainLimits: config keys over the defaults; a bad value keeps the default", () => {
  assert.deepEqual(LIM, { load: 4, swap: 85, disk: 95 });
  assert.deepEqual(strainLimits({ strain_load_per_core: 2, strain_swap_percent: 50, strain_disk_percent: 80 }), { load: 2, swap: 50, disk: 80 });
  assert.deepEqual(strainLimits({ strain_load_per_core: "x", strain_swap_percent: -1, strain_disk_percent: 400 }), LIM);
});

test("strainStep: two strained readings in a row to appear, two fine ones to go", () => {
  let s = strainStep(null, ["disk 96% full"]);
  assert.equal(strainShown(s), null, "one reading is not enough");
  s = strainStep(s, ["disk 96% full"]);
  assert.equal(strainShown(s), "disk 96% full");
  s = strainStep(s, []);
  assert.equal(strainShown(s), "disk 96% full", "one fine reading keeps it");
  s = strainStep(s, ["disk 97% full"]);
  assert.equal(strainShown(s), "disk 97% full", "the newest reason");
  s = strainStep(s, []);
  s = strainStep(s, []);
  assert.equal(strainShown(s), null);
  // A strained reading between fine ones doesn't flicker it on.
  s = strainStep(s, ["load 41 on 10 cores"]);
  s = strainStep(s, []);
  s = strainStep(s, ["load 41 on 10 cores"]);
  assert.equal(strainShown(s), null);
});

test("strainStep: a late or missing reading is not known: never strained, never fine", () => {
  let s = strainStep(strainStep(null, ["disk 96% full"]), ["disk 96% full"]);
  s = strainStep(s, null);
  assert.equal(strainShown(s), null, "not known draws nothing");
  s = strainStep(s, []);
  assert.equal(strainShown(s), "disk 96% full", "the missing one didn't count as fine");
  // Nor as strained: one strained reading on each side of a gap isn't two in a row.
  let t = strainStep(null, ["disk 96% full"]);
  t = strainStep(t, null);
  t = strainStep(t, ["disk 96% full"]);
  assert.equal(strainShown(t), null);
});

test("strainDue: one reading per machine every 30 seconds, never two at once", () => {
  assert.equal(STRAIN_POLL_MS, 30_000);
  assert.equal(strainDue(undefined, 1000), true);
  assert.equal(strainDue({ busy: false, last: 1000 }, 1000 + 29_999), false);
  assert.equal(strainDue({ busy: false, last: 1000 }, 1000 + 30_000), true);
  assert.equal(strainDue({ busy: true, last: 1000 }, 1000 + 29_999), false, "one at a time");
  // A reading that never settles is given up at the next one's time (the caller counts it not known).
  assert.equal(strainDue({ busy: true, last: 1000 }, 1000 + 30_000), true);
});

test("the sh is short, plain sh, and takes no arguments", () => {
  assert.ok(STRAIN_SH.split("\n").length <= 10, "short");
  assert.doesNotMatch(STRAIN_SH, /\$[1-9@*]/, "no arguments go in");
  assert.doesNotMatch(STRAIN_SH, /\bbash\b|\[\[/, "plain sh");
});
