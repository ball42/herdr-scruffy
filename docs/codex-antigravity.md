# Codex and Antigravity

## Run cards in Codex CLI

Codex in a Herdr terminal can publish Run cards. Set `run_cards` to `true` in `~/.config/herdr-kit/config.json`. Merge these entries into `~/.codex/hooks.json` (or `$CODEX_HOME/hooks.json` when set), appending to existing event lists. Substitute the absolute path to this checkout, and use an absolute path to Node if it is unavailable on the hook's PATH.

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "node \"/path/to/herdr-scruffy/codex/run-card-hook.mjs\"" }] }
    ],
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "node \"/path/to/herdr-scruffy/codex/run-card-hook.mjs\"" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "node \"/path/to/herdr-scruffy/codex/run-card-hook.mjs\"" }] }
    ]
  }
}
```

The same hook records which model each Codex pane runs, so the rail chip and pane header name it. It does this with `run_cards` off too: it writes the model to `~/.config/herdr-kit/model/<terminal>` (from the hook's `model`, else the rollout's latest turn) and the session's rollout path to `names/<terminal>.json`, which an integration can read for the telemetry feed ([addons.md](addons.md), Codex telemetry). With `run_cards` off and no model or rollout in the event, it writes nothing.

In Codex, review and trust the hooks through `/hooks`, then start or resume a
session in a Herdr pane. Ask Codex for a Run card for `pwd`. The rail should
show Run and Copy. Click Run to execute the command in the pane's working
directory and see the result. Remove the three entries to disable the hook.

Numbered cards run in sequence. An action items section replaces the open
set and an unchanged card keeps its result. A completed card stays visible
until your next ordinary prompt. The rail holds a section's first 8 Run cards;
the hook tells Codex so at session start, and sends a longer section back once,
naming the cards past the eighth, so Codex can merge or trim them. On a busy Mac
the session-start hook can miss its time; the session's next prompt then hands
Codex the format, once, and the hook records it for an add-on to show on the
agent's rail card ([addons.md](addons.md), Card rules marks). A card whose
command block has no closing fence (a reply cut off mid-block) gets no Run or
Copy, for Claude and Codex alike, and a numbered set missing that step offers no
Run all.

A press on ▶ always answers. The card reads `starting…` and holds its button
until the run shows up; after 20 s without one (45 s for an agent on another
machine) it reads `? no sign of it`. When nothing could start (the agent's pane
closed, say), it reads `✗ didn't start` with the reason, a notification says the same, and Copy
still has the command.

In the grid, ▶ Run, a log and Open wait for the focus view, and the button you
pressed says `◌ Opening in Focus…` until it shows (`◌ Focus…` on a narrow tile).
A second press lines up behind the first and says `2nd: Run` or `2nd: Open log`
(`2nd: log` on the rail); each one happens once, in the order you pressed.

When a run ends, its result is typed to the agent once. If that fails (the agent
is stopped at a prompt of its own, or gone), the card keeps the exit code and
log and adds `⚠ Result didn't reach the agent` with **Copy result**, to paste
yourself; a numbered set has one such line. When the agent left and took its
cards along, a notification says so, and a click on it copies the result.
Nothing is run again.

When you close a run's terminal before it finishes, the card reads `✗ stopped`
and offers ▶ Retry; the steps of a Run all that were still to come read
`– skipped`. The run's own file says it too, on the machine it ran on, so a hook that
reads it doesn't take the run for one still going. The kit says so only once it knows the terminal is gone: while a
machine is out of reach, a run that was going there reads `? can't tell`, and is itself again once the machine answers. A terminal you
sent back (no pane, still going) counts as running.

A press on **log** that can't open it (the agent's pane closed, say) raises a
notification with the reason and the log's path.

A Claude or Codex on another machine, in a remote space, shows its Run cards on
this rail too, with its model chip (and a Claude's context meter): the kit reads that
machine's files over Herdr's connection. ▶ Run opens under its pane, on that
machine, reports back to it there, and files its log by that machine's own
`run_log_pipe`. A card you dismiss here is saved there too
(`~/.config/herdr-kit/runs-dismissed-remote.json`).

## Antigravity CLI questions

When a local Antigravity pane asks a single multiple-choice question, open its
rail card, pick a listed answer, and submit. For write-in answers or a question
with multiple pages, open the pane and answer there.
