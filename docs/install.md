# Installing and updating

## Requirements

- macOS, the only platform it's tested on.
- [Herdr](https://herdr.dev) 0.1.21 or newer, below 0.2.0, launched once so `~/.config/herdr-app/layouts/main.json` exists. A later 0.1 patch release counts as tested until one is known to break the kit. Outside that range install prints `warning: tested with Herdr 0.1.21 or newer, below 0.2.0; found <version>` and carries on: the kit may still work, but Herdr's mod API may have moved on, so a broken rail or strip after that line is the first thing to report.
- Node.js 20 or newer to run it; 22.15 or newer to run the tests.
- Claude Code, for the names, questions and context meters its hooks feed. Any other agent Herdr tracks works without them (see [Which agents](features.md#which-agents)).

## Install

```sh
git clone https://github.com/ball42/herdr-scruffy.git
cd herdr-scruffy
./install.sh
```

Then quit and reopen Herdr: new mods, themes and glyph art load only at start. A later install asks for it again when a scene picture was redrawn, since Herdr promises a live update only for pictures inside a mod. If the window doesn't open on scruffy, open it with `cmd-shift-s`, or Settings > Look > scruffy (install's next steps say so when it couldn't switch the window itself).

Install links the files under `herdr/` into `~/.config/herdr-app/`, builds the `scruffy` layout from Herdr's own main layout, and adds its key bindings to Herdr's `keys.json`, touching only its own entries and backing the file up first.

**Claude Code hooks.** The rail learns each Claude's name, question and tool from a hook in `~/.claude/settings.json`. On a terminal, install asks once before adding it and wrapping your status line (below); Enter adds both. `./install.sh --hooks` adds it without asking and `./install.sh --no-hooks` skips it. With no terminal and no flag, install skips it and tells you how to add it later. Restart running Claude sessions to load the hook.

**Run cards.** While `run_cards` is on in `~/.config/herdr-kit/config.json`, the hooks step also adds the card hook (`claude/card-hook.mjs`). It gives each Claude session the card rules, hands it the rail's open Run cards at each prompt, and sends back once a last message whose asks aren't cards. Claude waits for it, 10 s at most. On a Mac with Codex it adds Codex's hook too, which you then trust in Codex ([Run cards in Codex CLI](codex-antigravity.md#run-cards-in-codex-cli)). Turned `run_cards` on after installing? Run `./install.sh --hooks` again; `--check` says when a hook is missing or lacks its timeout.

**Code Mode.** With Claude Code's Code Mode on, Claude runs its tool calls from a script, and each call still reaches the hook under its usual name. A script's shell command can start with `cd '<its folder>' && `: the rail's one-line tool and permission summaries leave that off (the full command still shows where you approve it), and a command that brings no description of its own shows none on the deck. A question keeps its buttons until you answer or dismiss it, whatever other scripts run beside it; a second question, or a permission prompt, that waits behind it shows once it's answered. (Claude Code says a question was dismissed from 2.1.335 on; before that, your next prompt clears it.) A permission prompt keeps its buttons the same way until you allow, deny or dismiss it, and a second one waits its turn behind it. At every tool's end Claude Code runs a few lines of shell (`claude/tool-end.sh`), which start the hook only while a permission prompt is waiting. The hook runs in the background on every event but `Interrupt` and `SessionEnd`, and its `PreToolUse` and `PermissionRequest` entries carry a 5 s `timeout` with `onFailure: continue`, so a slow hook never refuses a call (`--check` calls an entry without them drift).

**The plugin (a gallery install).** Installed the layout from Herdr's gallery, without this repo's `./install.sh`? The name hook also ships as a Claude Code plugin. In Claude Code run:

```
/plugin marketplace add ball42/herdr-scruffy
/plugin install scruffyherdr@scruffyherdr
```

The plugin keeps the kit's first name, scruffyherdr, so copies already installed go on working. Then restart your Claude sessions. The plugin brings the name hook and the prompt tap (below): a plugin can't change the status line, so the context meters still need `./install.sh --hooks` (or your status line command piping its JSON to `claude/ctx-tap.mjs`). When the plugin is enabled, `./install.sh` adds no second copy of the name hook, takes out one it added before, and `--check` says the plugin has it.

**Prompt tap** (install calls it the typing record). With the hooks, install also links `claude/prompt-tap` to `~/.claude/skills/herdr-prompt-tap`, where Claude Code loads it as a plugin: it records whether you've typed in a session's prompt or it shows Claude Code's dim suggestion, so Sleep can tell the two apart. A folder of your own at that path is left alone. The gallery plugin brings it too, so while the plugin is enabled install links none, takes out its own link, and `--check` says the plugin has it.

**Context meters.** Claude Code tells only the status line how much context a session has used. With the hooks, install wraps your status line so the rail can read it: your old command still runs and its output still shows, and your old line is saved in `~/.config/herdr-kit/statusline-prev.json`. If your status line already feeds the meters (Herdr Chat's line too, when its chain runs the kit's wrapper), or isn't a command, install leaves it alone and says so. An old line that leads back to the wrapper runs once and stops there, never in a loop.

Install prints one line a step: `✓` is done, and `!` is something you should know, such as a file of yours it moved or a part it skipped. The last thing it prints is a short numbered list of what to do next, or `✓ Done: nothing to restart`. When something new loads only as Herdr starts (a new mod, glyph art, a redrawn picture), each install lists `Quit and reopen Herdr` until you have done it. `./install.sh --verbose` also lists every link it makes.

Check the install, or undo it:

```sh
./install.sh --check
./install.sh --uninstall
```

`--check` changes nothing. It prints each link or setting that drifted from what install would write, and warnings that don't count as drift (kit-jira listed without `acli`, or a checkout behind its upstream branch as last fetched: it never fetches, so run `git fetch` first for a fresh answer). It ends on one summary line, `✓ 97 ok · 0 drift` or `! 2 drift: mods/kit-rail, layouts/scruffy.json · 95 ok`, and exits 1 on any drift. A clean run prints only the skips, the feature report, the copies line, the checkout line and the summary; `--verbose` lists every ok line as well.

**How many copies are running.** An install reloads the kit while Herdr runs, and only one copy of it should go on reading Herdr. Each copy that does leaves a mark in `~/.config/herdr-kit/polling/` every 15 seconds, and `--check` counts them:

| Line | Means |
| --- | --- |
| `ok    1 copy of the kit is polling Herdr` | As it should be |
| `warn  2 copies of the kit are polling Herdr` | Names, Discord cards and the deck can be sent twice. Quit and reopen Herdr |
| `?     can't tell how many copies of the kit poll Herdr` | The line says why: Herdr is closed, a copy has only just started, or Herdr hasn't been reopened since the first install that counts them |

After an update, wait a minute before you check.

**What each feature needs.** Above the summary, `--check` says where each feature stands that needs something outside Herdr: a hook, a command line tool, a sign-in, the Stream Deck app. Each has a mark, a state and, when there is something to do, one next step:

| State | Means |
| --- | --- |
| `✓ working` | It was seen working in the last day, and the line says when |
| `– off` | You haven't turned it on. These share one line; `--verbose` says how to turn each on |
| `! missing` | It is on, and something it needs isn't there |
| `⟳ stale` | It worked, but not in the last day, which may only mean you haven't used it |
| `? can't tell` | This check can't see whether it works: a sign-in, for one, or whether Codex trusts a hook. The next step says how to find out |

The report reads files, looks for programs and tries the deck's port on this Mac. It runs none of your commands, sends nothing, and never counts as drift.

`--hooks` and `--no-hooks` go with either. Any other argument prints the usage and exits 2 without changing anything.

**Backups.** Before install, `--hooks` or `--uninstall` changes a file of yours, it copies it to `~/.config/herdr-kit/backup/<UTC time>/`, under where it came from: `claude/settings.json` for `~/.claude/settings.json`, `codex/hooks.json` for Codex's, and `herdr-app/<path>` for a file in Herdr's home (`keys.json`, or a real file or folder where install puts a link). Install keeps the last 10 copies of each file and says so just before its next steps. To put one back, list each file's newest copy with the command that restores it, then run the line you want:

```sh
node scripts/backups.mjs list
```

**Uninstall** removes the hooks (Codex's too), the kit's key bindings, the scruffy layout and every link install made in `~/.config/herdr-app/` (`mods/`, `themes/`, `backgrounds/`, `glyphs/` and `layouts/scruffy.svg`), and puts your old status line back exactly as it was if it's still the kit's wrapper. It removes a link only when install made it: a file or folder of your own, a link of yours to anywhere else, your backups and `~/.config/herdr-kit/config.json` stay. It ends on what to do next, and a second run says there is nothing left to remove. `--verbose` lists each link. Run it before you delete the clone, or Herdr is left with links to nothing. With an [overlay](addons.md#overlays), the overlay's own links are its script's to remove; uninstall says how many it left.

## Updating

When a newer release is ready, the strip shows `↑ update v0.1.59` (`↑ update` when the strip is narrow). Click it, in the focus view or the grid, and a dialog shows the two versions and what changed, under the shown scene's picture: each version's release notes in full, newest first, or its commits when it has none. Scroll the list with the mouse, or with the arrow, page, home and end keys. **Update** (or Enter) installs exactly the version it shows, and **Not now** (or Esc) leaves things as they are. Nothing is installed without that press.

While it updates, the dialog follows three steps: downloaded, installed, ready. Your agents keep running, and you can hide the dialog: the update goes on without it. While it runs, the picture at the top jumps to hyperspace: your scene rushes past, a tunnel runs until the update is done, and you drop out over the same scene with a small bounce. A quick update still shows the whole trip, so its end can take a second or two to appear. An update that fails fades back to the scene. Nothing moves when your Mac has **Reduce motion** on. An update fast-forwards your clone and runs `./install.sh`, which leaves the Claude Code hooks as they are and doesn't ask about them. At the end it keeps the list of what changed, says you're up to date (or, when a newer version has come out meanwhile, offers to show that one), and offers **Restart Herdr** only while something new, from this update or an earlier one, waits for Herdr to start again. Once Herdr has restarted, however you did it, the button is **Done**. If it didn't finish, it says why, with **Try again**. **Show the log** opens what git and install printed in a terminal tab.

Herdr's own restart sometimes quits and never opens Herdr again. So **Restart Herdr** runs the kit's own command for it, `herdr-signals.restart`, which first starts a small helper (`scripts/reopen.sh`): it waits up to 30 s for Herdr to quit, gives the new one 6 s to show up, and opens the same app once if none did. It does nothing when the restart worked, when you opened Herdr yourself or when Herdr didn't quit, and then it ends. What it did is in `~/.config/herdr-kit/logs/reopen.log`. Quitting and opening Herdr by hand doesn't use it, and neither does **Restart** in Herdr's own command palette.

When a part of the kit can't open until Herdr restarts, the notice about it says so and is a button: a click opens **Restart Herdr?**, which restarts Herdr only when you press the button there. Your agents keep running. The same from a terminal, asking first, then without asking:

```sh
herdr-app do herdr-signals.ask-restart
```

```sh
herdr-app do herdr-signals.restart
```

The dialog says why it can't update, and changes nothing, when the clone isn't on `main`, has edits to tracked files, has history that has diverged from the remote, or is already past the version on offer. A clone checked out at a tag must switch to `main` first (`git switch main`). The button stays until the new version is installed.

To know about a release, the kit runs `git fetch` against your clone's remote when Herdr starts and every 3 hours. Offline, it answers from the last fetch. Set `update_check` to `false` (see [Config](settings.md#config)) to stop the fetches and hide the button. The button needs an install from a git clone: a gallery install has none to update.

To see the jump without an update, play a rehearsal. It opens the same dialog with made-up versions and installs nothing:

```sh
herdr-app do herdr-signals.rehearse-update
```

To look now, press `cmd-alt-u` (`herdr-signals.check-update`). It fetches at once, whatever the 3-hour clock says and with `update_check` off too, and always opens the dialog: `Checking…`, then the update on offer, `You're up to date` with the installed version and what the last update brought, or why it couldn't check (the remote didn't answer, so the answer is the last fetch's; no install record; a clone with nothing to compare with). After 90 s without an answer it says so, and shows the answer if one still comes. `herdr-signals.update` opens the dialog only while the button shows.

<picture><source media="(prefers-color-scheme: light)" srcset="shots/update-day.jpg"><img src="shots/update-night.jpg" width="541" alt="The update dialog: v0.1.79 to v0.1.82, with each version's release notes"></picture>

To hear about updates somewhere else (a chat message, a log), put an executable file of your own at `~/.config/herdr-kit/on-update`. It runs once each time an update from the dialog or `scripts/update.sh run` finishes or fails, with the outcome on its stdin: `step=done` or `step=failed`, the versions, what changed and, for a failure, the step and the reason (the top of `scripts/update.sh` lists every line). The kit never creates this file, the update never waits for it, and nothing it does can fail an update.

To update by hand, run this in the clone:

```sh
git pull --ff-only
./install.sh
```