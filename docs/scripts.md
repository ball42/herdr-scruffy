# Launching agent tabs from scripts

`herdr-app do tab.new` gives up on a busy window after about 35 seconds. It exits 2 with `the window hung up` on stderr and no JSON, but the window still opens the tab when it catches up. A script that reads only `.terminal` then reports a failed launch for a tab that opens, and may start the agent twice. `scripts/launch-tab.js` takes tab.new's arguments as JSON (with a `space` and a `name`) and settles it. It prints one JSON line and exits with one of these codes:

| Exit | Prints | Means |
| --- | --- | --- |
| 0 | `{space, tab, terminal}` | The tab is open. `recovered: true` means tab.new didn't answer and the tab was found by name in `herdr-app ls` afterwards |
| 1 | `{error}` | The window refused; no tab will open |
| 3 | `{error, pending, space, name}` | No answer and no new tab by `--wait` (120 s); it may still open, so look for that name later |

`--timeout` (45 s) bounds the tab.new call, and `--poll` (2 s) sets how often it looks. `scripts/launch-probe.js` launches five `claude --model haiku` tabs through it in one space, prints each terminal and closes them again. It exits 0 only when every launch got its terminal:

```sh
# launch 5 claude tabs in the shown space, then close them
node scripts/launch-probe.js --space "$(herdr-app ls | jq -r '[.spaces[]|select(.active)][0].id')"
```
