// When a machine is strained: out of disk, memory or CPU. One short sh per machine
// every 30 seconds reads its figures (STRAIN_SH), and a reason in words ("disk 96%
// full") shows under the machine's name in the spaces list (kit-spaces) only after
// two strained readings in a row, and goes after two fine ones. A reading that is
// late or missing is not known: it draws nothing and counts for neither side.
// Pure: no herdr globals, no I/O. What the sh prints is data, never a command.

export const STRAIN_POLL_MS = 30_000; // between readings of one machine
export const STRAIN_TIMEOUT_MS = 10_000; // one reading's deadline; past it the reading is not known
const RUN = 2; // readings in a row to appear, and to go

/**
 * Prints one labelled line per figure, macOS first, then Linux's: the core count, the
 * load averages, swap, memory and its pressure level, then df's line for the home folder.
 */
export const STRAIN_SH = [
  'echo "cpus $(sysctl -n hw.ncpu 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null)"',
  'echo "load $(sysctl -n vm.loadavg 2>/dev/null || cat /proc/loadavg 2>/dev/null)"',
  'echo "swap $(sysctl -n vm.swapusage 2>/dev/null)"',
  'echo "mem $(sysctl -n hw.memsize 2>/dev/null)"',
  'echo "pressure $(sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null)"',
  "[ -r /proc/meminfo ] && grep -E '^(MemTotal|SwapTotal|SwapFree):' /proc/meminfo",
  'echo "disk $(df -Pk "$HOME" 2>/dev/null | tail -n 1)"',
].join("\n");

const UNIT = { K: 2 ** 10, M: 2 ** 20, G: 2 ** 30, T: 2 ** 40 };

/**
 * STRAIN_SH's output as `{cpus, load, swapUsed, mem, pressure, disk}` (load the 5-minute
 * average, swap and memory in bytes, pressure macOS's level, disk the home volume's % used),
 * a figure null when missing or odd. Null when none is known.
 */
export function parseVitals(stdout) {
  if (typeof stdout !== "string") return null;
  const line = {};
  const kb = {};
  for (const raw of stdout.split("\n")) {
    const m = raw.match(/^(cpus|load|swap|mem|pressure|disk) ?(.*)$/);
    if (m) { line[m[1]] = m[2].trim(); continue; }
    const k = raw.match(/^(MemTotal|SwapTotal|SwapFree):\s+(\d+) kB$/);
    if (k) kb[k[1]] = Number(k[2]) * 1024;
  }
  const num = (s) => (/^\d+(\.\d+)?$/.test(s ?? "") ? Number(s) : null);
  const cpus = num(line.cpus);
  const loads = (line.load ?? "").replace(/[{}]/g, " ").trim().split(/\s+/).filter(Boolean);
  const load = loads.length >= 3 ? num(loads[1]) : null;
  let swapUsed = null;
  const su = (line.swap ?? "").match(/used = (\d+(?:\.\d+)?)([KMGT])/);
  if (su) swapUsed = Number(su[1]) * UNIT[su[2]];
  else if (Number.isFinite(kb.SwapTotal) && Number.isFinite(kb.SwapFree) && kb.SwapTotal >= kb.SwapFree) swapUsed = kb.SwapTotal - kb.SwapFree;
  const mem = num(line.mem) ?? (Number.isFinite(kb.MemTotal) ? kb.MemTotal : null);
  const pressure = num(line.pressure);
  const dm = (line.disk ?? "").match(/\s(\d{1,3})%\s/);
  const disk = dm && Number(dm[1]) <= 100 ? Number(dm[1]) : null;
  const v = {
    cpus: Number.isInteger(cpus) && cpus > 0 ? cpus : null,
    load,
    swapUsed,
    mem: mem > 0 ? mem : null,
    pressure: Number.isInteger(pressure) ? pressure : null,
    disk,
  };
  return Object.values(v).some((x) => x !== null) ? v : null;
}

/** The thresholds: config keys over the defaults, a missing or odd value keeping its default. */
export function strainLimits(cfg) {
  const pick = (v, def, max = Infinity) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : def);
  return {
    load: pick(cfg?.strain_load_per_core, 4), // the 5-minute load average per core
    swap: pick(cfg?.strain_swap_percent, 85), // swap in use, as a % of the memory
    disk: pick(cfg?.strain_disk_percent, 95, 100), // the home volume's % used
  };
}

const gb = (bytes) => Math.round(bytes / 2 ** 30);

/**
 * Why a reading is strained, in words, most lasting first: [] when it isn't, null when
 * it isn't known. A figure that's missing is never a reason. macOS's own critical memory
 * pressure (level 4) is one with no threshold of its own.
 */
export function strainReasons(v, lim) {
  if (!v) return null;
  const out = [];
  if (v.disk !== null && v.disk >= lim.disk) out.push(`disk ${v.disk}% full`);
  if (v.pressure !== null && v.pressure >= 4) out.push("memory pressure critical");
  if (v.swapUsed !== null && v.mem !== null && (v.swapUsed / v.mem) * 100 >= lim.swap) out.push(`${gb(v.swapUsed)} GB swapped on ${gb(v.mem)} GB memory`);
  if (v.load !== null && v.cpus !== null && v.load / v.cpus >= lim.load) out.push(`load ${Math.round(v.load)} on ${v.cpus} cores`);
  return out;
}

/**
 * One machine's state after a reading's reasons (strainReasons; null: not known).
 * `{on, run, reasons, known}`: `run` counts readings in a row against `on`.
 */
export function strainStep(prev, reasons) {
  const p = prev ?? { on: false, run: 0, reasons: [], known: false };
  if (!Array.isArray(reasons)) return { ...p, run: 0, known: false };
  const strained = reasons.length > 0;
  if (strained === p.on) return { on: p.on, run: 0, reasons: strained ? reasons : [], known: true };
  const run = p.run + 1;
  if (run >= RUN) return { on: strained, run: 0, reasons: strained ? reasons : [], known: true };
  return { on: p.on, run, reasons: p.reasons, known: true };
}

/** What a machine's line says ("disk 96% full, load 41 on 10 cores"), or null: nothing to draw. */
export function strainShown(s) {
  return s?.on && s.known && s.reasons.length ? s.reasons.join(", ") : null;
}

/**
 * Whether to read a machine now: `st` {busy, last (ms)} or undefined for never read. One
 * still running is given up once the next is due, since a host call can stay pending.
 */
export function strainDue(st, now) {
  return !st || now - st.last >= STRAIN_POLL_MS;
}
