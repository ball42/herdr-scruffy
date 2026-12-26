// kit-preview's pure logic: what the dialog says about the steps it was opened with, and whether they can run
// now. The text is the one it was opened with; the model only says how those same cards stand.
import { PANE_GONE, awayText, gapText, launchStatus, placeFolder, planRuns, ranClean, runKey, runPlace, runStatus, runText } from "./look.js";

/**
 * @param o {address, steps (as opened), model (herdr-kit), dismissed, launches, panes, home, now}
 * @returns {{live: (card|undefined)[], heading, where: [text, strong?][], marks: (status|null)[], why: string|null, canRun, going, clean}}
 *   `marks` is each step's last run, `why` what stops a run, or how the last press went
 */
export function previewView({ address, steps, model, dismissed = null, launches = null, panes = [], home = null, now = Date.now() }) {
  const a = (model?.agents ?? []).find((x) => x.address === address);
  // A card's key covers its command, so a card found by it has the text shown.
  const live = steps.map((s) => (a?.runs ?? []).find((r) => runKey(address, r) === runKey(address, s) && runText(r) === runText(s)));
  const known = live.every(Boolean);
  const alone = steps.length === 1 && !steps[0].step;
  const group = known && !alone ? planRuns(a, dismissed).find((g) => g.seq?.includes(live[0])) : null;
  const whole = known && (alone || (group?.wait == null && group?.seq.length === steps.length));
  const place = runPlace(address, panes);
  const launch = known ? launchStatus(launches, address, live[0], now) : null;
  const running = live.map((r) => r?.state).find((s) => s?.state === "running");
  const why = !a ? "⚠ The agent is gone, so nothing here can run."
    : !known ? "⚠ The agent has posted other steps since. Close this and read those."
      : !place ? `⚠ ${PANE_GONE.replace("so nothing ran", "so nothing here can run")}`
        : running ? `◌ ${runStatus(running, now).text}`
          : launch ? [launch.text, launch.tip].filter(Boolean).join(": ")
            : a?.away ? `${awayText(a.away)}.`
            : !whole ? `⚠ ${group?.gaps.length ? gapText(group.gaps) : "Part of the set is hidden"}, so they can't run together.` : null;
  const going = Boolean(running) || Boolean(launch?.held);
  const n = steps.length;
  return {
    live,
    heading: alone ? "Before you run it" : n > 1 ? `Before you run these ${n} steps` : "Before you run this step",
    where: [
      [n > 1 ? `${n} steps, in order, in one new terminal under` : "Runs in a new terminal under"], [a?.name ?? "the agent", true],
      ...(place?.machine ? [[`on ${place.machine}`, true]] : []),
      ...(place ? [["· folder"], [placeFolder(place, home), true]] : []),
      ["· stops at the first failure"],
    ],
    marks: live.map((r) => runStatus(r?.state, now)),
    why, going, canRun: Boolean(a && place) && !a.away && whole && !going, clean: known && ranClean(live),
  };
}

/** The scrolling part as flat rows, since the scroll handle only knows its direct children: each step's label, then its command's lines. */
export function previewRows(steps) {
  return steps.flatMap((s, i) => {
    const lines = runText(s).split("\n");
    return [{ kind: "step", s, i }, ...lines.map((line, k) => ({ kind: "line", line, i, k, first: k === 0, last: k === lines.length - 1 }))];
  });
}

const LINE_CHARS = 72; // about what fits on one line of a command

/** A guess at each row's height: scroll-row.js scales them to the real one. */
export const rowHeights = (rows) => rows.map((r) => (r.kind === "step" ? 34 : 21 * Math.max(1, Math.ceil(r.line.length / LINE_CHARS)) + (r.first ? 8 : 0) + (r.last ? 8 : 0)));
