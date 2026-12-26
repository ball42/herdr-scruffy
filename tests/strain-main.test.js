// herdr-signals' strain reading under a stubbed Herdr: one sh per machine every 30 s,
// published as kit.strain only after two strained readings, and never for a machine
// whose reading failed.
import { host, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { STRAIN_SH } = await import("../herdr/mods/herdr-signals/strain.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const FULL = "cpus 10\nload { 1.0 1.0 1.0 }\nswap total = 1.00G  used = 0.00M  free = 1.00G\nmem 17179869184\npressure 1\ndisk /dev/disk3s1 100 96 4 96% /System/Volumes/Data\n";
const FINE = FULL.replace("96%", "40%");

function view(cfg) {
  resetHost();
  const v = new Signals();
  v.cfg = { machine_strain: true, ...cfg };
  v.strain ??= {}; // init sets it
  return v;
}

test("off: no sh runs and kit.strain is cleared", async () => {
  const v = view({ machine_strain: false });
  host.shared["kit.strain"] = [{ machine: null, text: "old" }];
  await v.readStrain([]);
  assert.equal(host.execs.length, 0);
  assert.equal(host.shared["kit.strain"], null);
});

test("this machine: one sh every 30 s, shown after two strained readings, gone after two fine", async () => {
  const v = view();
  let out = FULL;
  host.exec = async () => ({ code: 0, stdout: out, stderr: "" });
  await v.readStrain([]);
  assert.deepEqual(host.execs, [["sh", ["-c", STRAIN_SH]]]);
  assert.equal(host.shared["kit.strain"] ?? null, null, "one reading isn't enough");
  host.now += 10_000;
  await v.readStrain([]);
  assert.equal(host.execs.length, 1, "not again within 30 s");
  host.now += 20_000;
  await v.readStrain([]);
  assert.deepEqual(host.shared["kit.strain"], [{ machine: null, text: "disk 96% full" }]);
  out = FINE;
  host.now += 30_000; await v.readStrain([]);
  assert.deepEqual(host.shared["kit.strain"], [{ machine: null, text: "disk 96% full" }]);
  host.now += 30_000; await v.readStrain([]);
  assert.equal(host.shared["kit.strain"], null);
});

test("another machine with an agent is read there; a failed reading there is not known", async () => {
  const v = view();
  const ons = [];
  let fail = false;
  host.exec = async (_c, _a, o) => { ons.push(o?.on ?? null); if (fail && o?.on) throw new Error("unreachable"); return { code: 0, stdout: FULL, stderr: "" }; };
  const raw = [{ address: "mini/t4" }, { address: "t2" }];
  await v.readStrain(raw);
  host.now += 30_000; await v.readStrain(raw);
  assert.deepEqual(ons.sort(), [null, null, "mini", "mini"].sort());
  assert.deepEqual(host.shared["kit.strain"], [{ machine: null, text: "disk 96% full" }, { machine: "mini", text: "disk 96% full" }]);
  fail = true;
  host.now += 30_000; await v.readStrain(raw);
  assert.deepEqual(host.shared["kit.strain"], [{ machine: null, text: "disk 96% full" }], "not known: no line for mini");
  // A machine with no agent left isn't read.
  ons.length = 0;
  host.now += 30_000; await v.readStrain([{ address: "t2" }]);
  assert.deepEqual(ons, [null]);
});

test("a reading that never settles is given up and counts as not known", async () => {
  const v = view();
  host.exec = async () => ({ code: 0, stdout: FULL, stderr: "" });
  await v.readStrain([]);
  host.now += 30_000; await v.readStrain([]);
  assert.ok(host.shared["kit.strain"]);
  host.exec = () => new Promise(() => {});
  host.now += 30_000; v.readStrain([]); // hangs
  await new Promise((r) => setImmediate(r));
  host.exec = async () => ({ code: 0, stdout: FULL, stderr: "" });
  host.now += 30_000;
  // The hung one is given up (not known), then this reading is strained again: shown, as it was on.
  await v.readStrain([]);
  assert.deepEqual(host.shared["kit.strain"], [{ machine: null, text: "disk 96% full" }]);
});
