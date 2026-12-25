import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freshLimits, mergeLimits, writeLimits } from "../claude/limits.js";

const CLAUDE = join(dirname(fileURLToPath(import.meta.url)), "..", "claude");
const RESETS = 1795118400;
const reading = (five, week = 29, resets = RESETS) => ({
  rate_limits: {
    five_hour: { used_percentage: five, resets_at: resets },
    seven_day: { used_percentage: week, resets_at: resets + 500000 },
  },
});
const limitsFile = (home) => join(home, ".cache", "herdr-chat", "claude-limits.json");
const stored = (home) => JSON.parse(readFileSync(limitsFile(home), "utf8"));
const used = (home, minutes) => stored(home).limits.find((l) => l.minutes === minutes)?.used;
function homeWith(cfg = { usage_meter: true }) {
  const home = mkdtempSync(join(tmpdir(), "limits-"));
  mkdirSync(join(home, ".config", "herdr-kit"), { recursive: true });
  writeFileSync(join(home, ".config", "herdr-kit", "config.json"), JSON.stringify(cfg));
  return home;
}

test("freshLimits: the 5-hour and weekly windows from the status line, or none", () => {
  assert.deepEqual(freshLimits(reading(84.5)), [
    { minutes: 300, used: 84.5, resets: RESETS },
    { minutes: 10080, used: 29, resets: RESETS + 500000 },
  ]);
  assert.deepEqual(freshLimits({ rate_limits: { five_hour: { used_percentage: "x" } } }), []);
  assert.deepEqual(freshLimits({}), []);
  assert.deepEqual(freshLimits(null), []);
});

// A reading as the file keeps it: [used, resets] of each window, `window` the 5-hour window the week was read in.
const kept = (five, week, window = five?.[1]) => [
  ...(five ? [{ minutes: 300, used: five[0], resets: five[1] }] : []),
  ...(week ? [{ minutes: 10080, used: week[0], resets: week[1], ...(Number.isFinite(window) ? { window } : {}) }] : []),
];
const fresh = (five, week) => freshLimits({ rate_limits: {
  ...(five ? { five_hour: { used_percentage: five[0], resets_at: five[1] } } : {}),
  ...(week ? { seven_day: { used_percentage: week[0], resets_at: week[1] } } : {}),
} });
const H = 3600;
const WEEK = RESETS + 40 * H;

test("mergeLimits: within one 5-hour window the higher figure stays, and a later window starts low", () => {
  const high = kept([86, RESETS], [29, WEEK]);
  // An idle session's older, lower reading: both windows keep the stored figure.
  assert.deepEqual(mergeLimits(high, fresh([71, RESETS], [27, WEEK])), high);
  // A higher reading wins, each window by itself.
  assert.deepEqual(mergeLimits(high, fresh([90, RESETS], [30, WEEK])), kept([90, RESETS], [30, WEEK]));
  assert.deepEqual(mergeLimits(high, fresh([3, RESETS + 5 * H], [29, WEEK])), kept([3, RESETS + 5 * H], [29, WEEK]));
  // A week that rolled over in the middle of a 5-hour window.
  assert.deepEqual(mergeLimits(high, fresh([87, RESETS], [0, WEEK + 168 * H])), kept([87, RESETS], [0, WEEK + 168 * H]));
  assert.deepEqual(mergeLimits(kept([87, RESETS], [0, WEEK + 168 * H]), fresh([86, RESETS], [29, WEEK])), kept([87, RESETS], [0, WEEK + 168 * H]));
});

test("mergeLimits: a usage limit reset lowers the week, and no older reading brings the old figure back or lowers the new one", () => {
  // The times of a real one: the week at 71% in the window ending 5:00a, the reset at about
  // 12:50a, which began a window ending 5:50a and left the week's own reset time as it was.
  const before = RESETS;
  const after = RESETS + 50 * 60;
  let limits = mergeLimits(null, fresh([7, before], [71, WEEK]));
  limits = mergeLimits(limits, fresh([1, after], [0, WEEK]));
  assert.deepEqual(limits, kept([1, after], [0, WEEK]), "the first turn after the reset shows it");
  const now = kept([57, after + 5 * H], [19, WEEK]);
  limits = mergeLimits(limits, fresh([57, after + 5 * H], [19, WEEK]));
  assert.deepEqual(limits, now);
  // Idle Claudes: just before the reset, days before it, and earlier in the window now.
  assert.deepEqual(mergeLimits(limits, fresh([7, before], [71, WEEK])), now);
  assert.deepEqual(mergeLimits(limits, fresh([40, RESETS - 60 * H], [35, WEEK])), now, "a higher reading from earlier in the week");
  assert.deepEqual(mergeLimits(limits, fresh([40, after], [9, WEEK])), now, "a lower one from after the reset");
  assert.deepEqual(mergeLimits(limits, fresh([50, after + 5 * H], [18, WEEK])), now, "a lower one from this window");
  // Last week's never comes back either.
  assert.deepEqual(mergeLimits(limits, fresh([99, RESETS - 100 * H], [98, WEEK - 168 * H])), now);
});

test("mergeLimits: a file from before the week said which window it was read in is put right by the next reading of the window now", () => {
  const old = [{ minutes: 300, used: 31, resets: RESETS }, { minutes: 10080, used: 71, resets: WEEK }];
  assert.deepEqual(mergeLimits(old, fresh([40, RESETS - 5 * H], [35, WEEK])), old, "an older reading says nothing");
  assert.deepEqual(mergeLimits(old, fresh([32, RESETS], [23, WEEK])), kept([32, RESETS], [23, WEEK]));
});

test("mergeLimits: a reading that lacks a window or a reset time", () => {
  const high = kept([86, RESETS], [29, WEEK]);
  // A window the fresh reading lacks is kept, and the week still knows its own 5-hour window.
  const five = mergeLimits(high, fresh([1, RESETS + 5 * H], null));
  assert.deepEqual(five, [...kept([1, RESETS + 5 * H], null), kept(null, [29, WEEK], RESETS)[0]]);
  assert.deepEqual(mergeLimits(five, fresh([2, RESETS + 5 * H], [4, WEEK])), kept([2, RESETS + 5 * H], [4, WEEK]));
  // A week with no 5-hour window beside it can't be placed: only a later week replaces the one stored.
  assert.deepEqual(mergeLimits(high, fresh(null, [71, WEEK])).find((l) => l.minutes === 10080), high[1]);
  assert.equal(mergeLimits(high, fresh(null, [2, WEEK + 168 * H])).find((l) => l.minutes === 10080).used, 2);
  // With no 5-hour window anywhere the higher figure stays.
  const alone = kept(null, [29, WEEK]);
  assert.deepEqual(mergeLimits(alone, fresh(null, [27, WEEK])), alone);
  assert.equal(mergeLimits(alone, fresh(null, [30, WEEK]))[0].used, 30);
  // No reset time to compare: the fresh reading stands, but never over one that has it.
  assert.equal(mergeLimits([{ minutes: 300, used: 86, resets: null }], [{ minutes: 300, used: 71, resets: null }])[0].used, 71);
  assert.equal(mergeLimits(high, [{ minutes: 300, used: 71, resets: null }])[0].used, 86);
  // Nothing stored, or junk stored.
  assert.deepEqual(mergeLimits(null, fresh([86, RESETS], [29, WEEK])), high);
  assert.deepEqual(mergeLimits([null, { minutes: 300 }], fresh([86, RESETS], [29, WEEK])), high);
});

test("writeLimits keeps the higher reading when an older, lower one arrives", () => {
  const home = homeWith();
  writeLimits(reading(86), home, 1000);
  writeLimits(reading(71, 27), home, 1001);
  assert.equal(used(home, 300), 86);
  assert.equal(used(home, 10080), 29);
  assert.equal(stored(home).at, 1001);
  writeLimits(reading(88), home, 1002);
  assert.equal(used(home, 300), 88);
  writeLimits(reading(2, 30, RESETS + 18000), home, 1003);
  assert.equal(used(home, 300), 2);
});

test("a usage limit reset shows on the next reading, and an idle Claude's old one doesn't undo it", () => {
  const home = homeWith();
  const at = (five, week, resets) => ({ rate_limits: { five_hour: { used_percentage: five, resets_at: resets }, seven_day: { used_percentage: week, resets_at: WEEK } } });
  writeLimits(at(7, 71, RESETS), home, 1000);
  writeLimits(at(2, 1, RESETS + 3000), home, 1001);
  assert.equal(used(home, 10080), 1);
  writeLimits(at(7, 71, RESETS), home, 1002);
  writeLimits(at(40, 35, RESETS - 60 * H), home, 1003);
  assert.equal(used(home, 10080), 1);
  assert.equal(used(home, 300), 2);
  assert.equal(stored(home).at, 1003);
});

test("writeLimits writes nothing without usage_meter, or without a reading", () => {
  for (const cfg of [{}, { usage_meter: false }]) {
    const home = homeWith(cfg);
    writeLimits(reading(50), home, 1);
    assert.equal(existsSync(limitsFile(home)), false);
  }
  const bare = mkdtempSync(join(tmpdir(), "limits-"));
  writeLimits(reading(50), bare, 1); // no config at all
  assert.equal(existsSync(limitsFile(bare)), false);
  const home = homeWith();
  writeLimits({ context_window: { used_percentage: 5 } }, home, 1);
  assert.equal(existsSync(limitsFile(home)), false);
});

test("writeLimits over a malformed file starts fresh", () => {
  const home = homeWith();
  mkdirSync(dirname(limitsFile(home)), { recursive: true });
  writeFileSync(limitsFile(home), "{nope");
  writeLimits(reading(40), home, 5);
  assert.equal(used(home, 300), 40);
});

// Both status-line entry points do the write, inside Herdr or not (the limits are the account's).
for (const script of ["ctx-tap.mjs", "statusline.mjs"]) {
  test(`${script} keeps the peak in claude-limits.json and still prints nothing extra`, () => {
    const home = homeWith();
    const run = (input) => spawnSync(process.execPath, [join(CLAUDE, script)], {
      input: JSON.stringify(input),
      env: { ...process.env, HOME: home, HC_TERMINAL_ID: "" },
      encoding: "utf8",
    });
    for (const r of [run(reading(86)), run(reading(71))]) {
      assert.equal(r.status, 0);
      assert.equal(r.stdout, "");
    }
    assert.equal(used(home, 300), 86);
  });
}

test("a failed limits rename removes the partial file and preserves the destination", () => {
  const home = homeWith();
  const file = limitsFile(home);
  mkdirSync(file, { recursive: true });
  assert.throws(() => writeLimits(reading(42), home));
  assert.ok(existsSync(file));
  assert.equal(existsSync(`${file}.${process.pid}.tmp`), false);
});

test("a later reading removes only limits temp files older than an hour", () => {
  const home = homeWith();
  const file = limitsFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const now = Math.floor(Date.now() / 1000);
  for (const [suffix, age] of [[".100001.tmp", 3601], [".100002.tmp", 3600], [".other.tmp", 7200]]) {
    writeFileSync(file + suffix, "");
    utimesSync(file + suffix, now - age, now - age);
  }
  writeLimits(reading(42), home, now);
  assert.equal(existsSync(file + ".100001.tmp"), false);
  assert.ok(existsSync(file + ".100002.tmp"));
  assert.ok(existsSync(file + ".other.tmp"));
  assert.equal(used(home, 300), 42);
});
