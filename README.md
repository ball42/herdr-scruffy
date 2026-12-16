# herdr-scruffy

<table>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/tatooine-day.jpg"><img src="docs/shots/tatooine-night.jpg" alt="Tatooine"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/endor-day.jpg"><img src="docs/shots/endor-night.jpg" alt="Endor"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/hoth-day.jpg"><img src="docs/shots/hoth-night.jpg" alt="Hoth"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/dagobah-day.jpg"><img src="docs/shots/dagobah-night.jpg" alt="Dagobah"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/coruscant-day.jpg"><img src="docs/shots/coruscant-night.jpg" alt="Coruscant"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/bespin-day.jpg"><img src="docs/shots/bespin-night.jpg" alt="Bespin"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/naboo-day.jpg"><img src="docs/shots/naboo-night.jpg" alt="Naboo"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/scarif-day.jpg"><img src="docs/shots/scarif-night.jpg" alt="Scarif"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/kamino-day.jpg"><img src="docs/shots/kamino-night.jpg" alt="Kamino"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/small-moon-day.jpg"><img src="docs/shots/small-moon-night.jpg" alt="Small Moon"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/mustafar-day.jpg"><img src="docs/shots/mustafar-night.jpg" alt="Mustafar"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/asteroid-belt-day.jpg"><img src="docs/shots/asteroid-belt-night.jpg" alt="Asteroid Belt"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/lothal-day.jpg"><img src="docs/shots/lothal-night.jpg" alt="Lothal"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/crait-day.jpg"><img src="docs/shots/crait-night.jpg" alt="Crait"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/yavin-day.jpg"><img src="docs/shots/yavin-night.jpg" alt="Yavin 4"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/hyperspace-day.jpg"><img src="docs/shots/hyperspace-night.jpg" alt="Hyperspace"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/kessel-day.jpg"><img src="docs/shots/kessel-night.jpg" alt="Kessel"></picture></td>
<td><picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/utapau-day.jpg"><img src="docs/shots/utapau-night.jpg" alt="Utapau"></picture></td>
</tr>
</table>

A layout for [Herdr](https://herdr.dev) that makes "this agent needs you" hard to miss, dressed in eighteen Star Wars scenes that follow your Mac from night to day.

Unofficial fan project, not affiliated with Lucasfilm or Disney. The pictures are original art.

## Which agents

The rail, strip, grid and every key work for any agent Herdr tracks: its state, how long it has waited, its place in the counts, snooze, settle, jump, spotlight, focus mode and share mode. Some parts read more than Herdr's state, and work only for the agent named:

- **Claude Code**, with its hooks: the `/rename` name, the question or permission prompt on the card, answering permissions, menus and closing questions from the rail, the context meter and its `⟲ compact` button, Run cards, the cold, `⋯3` and `3/7` marks, and the activity line in the spaces list.
- **Codex CLI**: two of its permission prompts can be answered from the rail, "Would you like to run the following command?" and "Would you like to make the following edits?" (checked against Codex 0.177.4). The card shows the command or file and Codex's own choices: yes, yes and don't ask again (for commands that start the same, or for these files), and no. Pick one, then confirm. If the prompt changes or closes first, no key is sent and the card says so. Everything else, such as network access, extra permissions, input to a running terminal, or a prompt with other choices, shows `↗ open to answer in the terminal`. With its hook (Run cards in Codex CLI, below): Run cards, a preview of its last reply, and the model on its chip. Its context and usage meters need an add-on that publishes the telemetry feed (`docs/addons.md`).
- **Antigravity CLI**: a single multiple-choice question can be answered from the rail, and the footer shows its weekly limit while `usage_meter` is on.

Answering from the rail needs the agent to be on this Mac. Below, "agent" means any of them, and "sub-agent" one that a Claude started.

## What you get

- **A strip** along the bottom: how many agents need you, how many are done, and buttons for focus mode, the scene picker and the grid. When a newer version can be installed, an `↑ update v0.1.59` button joins them and opens the update dialog (see Updating). An agent that finished with its PR approved and every check passing counts as `✓✓ N READY` (blue, after DONE) instead of DONE, and its card says "ready" where it said "approved". A click on READY goes to the next such agent after the one you're in, and wraps. A draft, closed or merged PR, one with failing or pending checks, or one still waiting on review is not ready. When a Claude Code agent has run for over 2 minutes and none has a names file, a muted note, "no hooks: names, asks and context are off", says the Claude Code hooks aren't installed (its tooltip names `./install.sh --hooks`). It goes as soon as one has a names file, and never shows for other agents alone.
- **An urgency rail** on the right: every agent by name, grouped by space, in Herdr's own order so cards stay put, each space's heading and agents in one rounded tray whose edge, fill and heading take the scene's accent (the day theme's own accent by day), the current space's tray drawn stronger and marked ●; the one you're in is marked with a bar on its left edge and, unless it's waiting on you (it then keeps its needs-you outline), a thicker border in the scene's "you are here" colour. A card shows how long a blocked agent has waited (by Herdr's own clock on 0.1.19 and later, so a reload or a restart doesn't start the wait over). With the Claude Code hooks, a Claude's card also shows the question or permission prompt it is asking and how much context it has left. Click a card to answer from the rail (which prompts it can answer depends on the agent: see Which agents). Each answer the rail sends is written to a day's decisions log, `~/.config/herdr-kit/decisions/<date>.jsonl`: one JSON line with the time, the agent's name, the question and the answer. Local Codex command and file-edit prompts offer their choices on the expanded card. Select a choice, then confirm it on the rail. Herdr rereads the prompt before sending the choice.
- **One reply to several agents**: hover a done or idle card and tick its ☐; with two or more ticked, a bar at the top of the rail sends one reply (typed, or `continue` or `yes`) to each in turn. What happened stays there until you dismiss it with ✕, with the reply, a Copy button and every recipient by name: `✓ sent`, `✕ not sent` (it couldn't be reached and nothing was typed), `? check it` (the reply may have arrived, but the agent didn't move on) or `≠ changed` (it moved on or asked something else first, so nothing was typed). **Retry** sends the same reply to the `✕` ones only, and checks each one's prompt again first. A `?` or `≠` one has **Review** instead, which opens its card so you can look before you send anything; the kit never sends to it again by itself. The results outlive a reload of the rail.
- **Settle** (`cmd-shift-e`): a finished agent you have read stays a "✓ N DONE" count on the strip and pulses until you visit it. Settle says "I've seen this, put it away": the card dims where it is (the rail keeps Herdr's order), the agent leaves the DONE count and never pulses or flares. Hover a done or idle card and press `✓ settle` (`unsettle` puts it back), or press `cmd-shift-e` on the agent you're in (again to undo). An agent that is blocked is never settled or hidden, and the agent's next turn (working or blocked) unsettles it on its own. Settles are kept across a Herdr restart in the shared key `kit.settle`, and go when the agent's terminal does.
- **Jump to an agent by name** (`cmd-shift-k`): a picker listing every agent in every space with its space and state (a glyph and a word: ✋ waiting, ✓ done, ● working, · idle, ✓ settled, ■ stopped without finishing). Type to filter (a name's start, then a word's start, then any run of letters, then letters in order; a space name matches too, and several words must all match), up and down move, Enter goes to that agent (a spotlight in the grid, Herdr's focus otherwise) and Esc closes.
  - **Past sessions too**, once config `past_sessions_command` names a command that lists them (off until then). Closed Claude Code and Codex sessions show under the open agents with their project and age, filter as you type, and after a pause in the typing a full search (`past_search_command`) adds the ones that only talked about it. Enter on a `↻ resume` row opens a tab in that session's folder with it resumed; the row says how many turns it has first, since a long one reads a lot against your plan limit, and a first click only selects it. A `☰ saved` row is too old to resume, and Enter opens its saved page (`past_page_command`). Sessions a coordinator started stay out unless you type their name.
- **The key sheet** (`cmd-.`): a dialog that lists every key binding as macOS keycaps (⇧⌘K), read live from Herdr, so an add-on's or an overlay's keys show too. It runs from the kit's own keys (in plain words, as in the table under Keys), then the rail's keys while a card is open, then Herdr's own, grouped as in its help list (spaces, tabs, panes, agents, terminal, window). Type to filter by word, key or section; the arrows and page keys scroll; `cmd-.` again or `esc` closes it. Two keys for one action share a row.
- **Resume an agent that crashed** (config `resume_rows`, off until you turn it on): when a Claude or Codex goes without being closed (a crash, a kill, a Mac that restarted) and its terminal is left at a shell prompt, its space's tray keeps a dashed row, `↻ Resume <name>`, with when it ended and how long the session is (`ended 4 min ago · 86 turns`). One press types that agent's own resume command into the same terminal. A long session may re-read a lot against your plan limit, so look at the length first; a turn here is one reply or tool call, and Codex doesn't report it. The row waits two minutes after the agent went, `✕` drops it, and it goes by itself after a day. The kit looks at the terminal again at the press and types nothing unless it runs only its shell. A Claude you leave yourself (`/exit`, ctrl-d) leaves no row with the Claude Code hooks installed. Neither does a Codex you quit: the kit looks for the goodbye Codex prints in its terminal, once, when the two minutes are up. Agents on other machines, and other programs, get none.
- **Model chip on every rail row**: each agent's card, quiet line, open card and compact chip carries a pill with its model's word on the family's fill (`Opus 5.5`), after the name and before the context figure. A Claude or Codex with no model record shows a dashed `model ?` chip, and any other agent its program's name, never none. An Antigravity pane wears Herdr's Antigravity icon before its model name, or before `Antigravity` where no model is known (the icon alone at the narrowest width). The word shrinks with the room: the label on a wide rail, the family word (`Opus`) on a narrower one or beside a long name, one letter on the strip's 220-px cards when the name is long, and in the compact chip row. The name truncates before the chip does. A model reached through Bedrock, Vertex or Foundry says so (`Opus 5.5 · Bedrock`). Each model family has its own colour in every scene, kept clear of the needs-you, done and working colours with deuteranopia simulated, and the chip always carries its word. Claude Code's status line feeds it: the wrapper (or `claude/ctx-tap.mjs`) writes `~/.config/herdr-kit/model/<terminal>` beside the context figure, so a new session is labelled before its first prompt (the chip needs the Claude Code hooks: it matches a record to a Claude by the session in the names file, so without them every Claude shows `model ?`) and a `/model` switch shows within a few seconds; another agent's hook can write the same record (`claude/model.js` `writeModelRecord`), as the Codex hook does. Share mode keeps the chip. The pane header and each grid tile header carry the full-word chip too, on the right before the hover buttons; a header with no agent (a plain shell) has none.
- **Opening an agent from the rail types into it**: a click on a strip card or a chip, a double-click on a rail card, or a click on a rail card that jumps rather than opens (share mode), puts the cursor on that agent's terminal, in the focus view, the grid and the spotlight, so what you type next goes to it. A double-click on a rail card, or its `↗ open`, always shows that agent in the spotlight, from the focus view, the full grid or another space. The alert arrow still switches without taking the keyboard.
- **Share mode** (`cmd-shift-h`, or the strip's `◍ share` button): hides names for a screen share, a screenshot or a demo video. While it is on the strip button reads `◍ sharing` and the kit draws placeholders instead of anything that could name a client or a project:
  - Agents are `Agent 1`, `Agent 2` ... in rail order (so they stay put), spaces are `space A`, `space B` ... in the order they first appear, and tab pills are their agent's placeholder or `Tab N`.
  - Masked: card names, the hint line (ticket, PR state, add-on badge and its link), PR numbers and links, the question or permission a card asks, a done agent's closing question and reply peek, a working agent's tool line, Run cards (labels, commands and previews; ▶ Run and Copy still use the real command), each ask's text, plan file names and next-task tooltips, add-on rows, the pane header's name and folder path, the clone's path in the update dialog, the jump picker's rows, and the names in the away and focus toasts.
  - Kept: state colours and glyphs, counts, timers, context meters, the strip's counts and the number on a card's ask badge, so the window still demos.
  - Cards don't expand while sharing (an open card shows questions, commands and screen text), so a click jumps to the agent. The jump picker matches the placeholders (`agent 2`, `space b`), never a real name, so filtering can't leak one; `claude 2`, the older placeholder, still finds `Agent 2`. Past sessions are listed as `Past session 1` with no project, and the full search is off.
  - The sidebar's spaces list (`kit-spaces`), the tab names herdr-signals sets on one-agent tabs and Herdr's status bar are not masked; hide the sidebar (`cmd-b`) before you share.
  - It is off after a Herdr restart unless config `share_mode` is `true`. The Discord away card and the decisions log are not on screen and are unaffected.
- **Marks beside a card's name**, for Claude Code only: its hook (`claude/name-hook.mjs`) feeds them all, so they need `./install.sh --hooks` or the plugin, and a session restarted after the update:
  - **cold**: a done or idle Claude whose last turn ended more than `cache_cold_minutes` ago (default 5, Claude's prompt-cache lifetime). Its next prompt re-reads the whole context at full price. The tooltip says so, and suggests `/compact` when half the context or more is used. A working Claude is never cold, and `cache_cold_minutes: 0` turns the mark off.
  - **⋯3**: three sub-agents (Task or Agent runs) are working under it, counted from the hook's `SubagentStart` and `SubagentStop` events. It clears when they finish, when the turn ends, and for a Claude that is no longer working. Herdr already shows a Claude blocked on a permission prompt (a sub-agent's too) as blocked; the kit adds no separate sub-agent blocked state.
  - **3/7**: plan progress. When a Claude reads, edits or writes a `docs/superpowers/plans/*.md` file or a `PLAN.md`, that file becomes its plan (the latest wins). The kit counts its `- [ ]` and `- [x]` checkboxes (also `*` bullets and a capital `X`) and rereads the file every few seconds; the tooltip names the file and its next unchecked task. No plan, or a plan with no checkbox, shows nothing. The kit never writes the plan.
- **A spaces list that fits the narrow sidebar** (`kit-spaces`, Herdr's own spaces list adapted). Each space's avatar (its coloured letter, or the repo's own icon: `favicons` and `space_icons` in Config) carries the state of its most urgent agent (any agent Herdr tracks): a ring in the scene's needs-you colour with ✋ when one needs you, a blue ring with ✓ when one is done, a dashed ring while one works, and a dimmed tile when they're all idle. Under each name, a 24-bar line shows the space's Claude Code turns per hour over the last day (from config `activity_command`, read every 3 minutes, and off until it's set; hover a bar for its hour and count), the current hour bright; a space with no turns today dims and reads `quiet today`. The panel follows the scene: its glass is the scene's own colour with an edge in its accent, the letters lean toward the accent, and the current space gets an accent bar. As the sidebar narrows, a row gives up its activity line first, then its ahead/behind counts, then its repo and branch, and cuts the space's name only after all are gone. Below 160px it turns into a rail of each space's avatar and state, with the name on hover.
- **A grid view** (`cmd-shift-g`): the current space's agents tiled, with a spotlight for one at a time.
- **Eighteen scenes**: Tatooine, Endor, Hoth, Dagobah, Coruscant, Bespin, Naboo, Scarif, Kamino, Mustafar, the Asteroid Belt, Small Moon, Lothal, Crait, Yavin 4, Hyperspace, Kessel and Utapau. Each has a night and a day picture, a theme pair, glass panels, and its own needs-you colour and glyph. Pick one with `cmd-shift-s`, or step through them with `cmd-shift-.` and `cmd-shift-,`.
- **Light and dark**: every scene has a light look, so there are eighteen light themes too. The scene picker's **Appearance** row chooses `Follow Mac`, `Light` or `Dark`. It's Herdr's own setting (Settings > Look > Appearance, where Follow Mac is called System), so it covers every Herdr layout, and the kit changes it only when you click. The strip's scene button shows ◐ while following the Mac, and ☀ or ☾ otherwise.
- **Rotation**: off until you turn it on in the picker's **Rotate** row: hourly, every 4 hours, daily at 5:00, or an interval of your own (`rotate_minutes` in Config). It steps through the eighteen scenes in order, and picking one yourself restarts the interval. The needs-you colour changes with the scene. A change that's due waits while an agent needs you and you haven't looked at it yet, while a rail card or the picker is open, and while another layout is shown.
- **Colour-blind safe**: needs-you is orange (or the scene's own warm hue), done is blue, never red against green, and every state also carries a glyph or a word.

<table>
<tr>
<td><img src="docs/shots/grid.jpg" alt="The grid view: two agents tiled, the one waiting on a permission prompt outlined in the scene's needs-you colour"></td>
<td><img src="docs/shots/picker.jpg" alt="The scene picker: eighteen scenes, each with its picture and glyph"></td>
</tr>
<tr><td>The grid (<code>cmd-shift-g</code>)</td><td>The scene picker (<code>cmd-shift-s</code>)</td></tr>
</table>

## Requirements

- macOS, the only platform it's tested on.
- [Herdr](https://herdr.dev) 0.1.21 or newer, below 0.2.0, launched once so `~/.config/herdr-app/layouts/main.json` exists. A later 0.1 patch release counts as tested until one is known to break the kit. Outside that range install prints `warning: tested with Herdr 0.1.21 or newer, below 0.2.0; found <version>` and carries on: the kit may still work, but Herdr's mod API may have moved on, so a broken rail or strip after that line is the first thing to report.
- Node.js 20 or newer to run it; 22.15 or newer to run the tests.
- Claude Code, for the names, questions and context meters its hooks feed. Any other agent Herdr tracks works without them (see Which agents).

## Install

```sh
git clone https://github.com/ball42/herdr-scruffy.git
cd herdr-scruffy
./install.sh
```

Then quit and reopen Herdr: new mods, themes and glyph art load only at start. If the window doesn't open on scruffy, open it with `cmd-shift-s`, or Settings > Look > scruffy (install prints the same line when it couldn't switch the window itself).

Install links the files under `herdr/` into `~/.config/herdr-app/`, builds the `scruffy` layout from Herdr's own main layout, and adds its key bindings to Herdr's `keys.json`, touching only its own entries and backing the file up first.

**Claude Code hooks.** The rail learns each Claude's name, question and tool from a hook in `~/.claude/settings.json`. On a terminal, install asks once before adding it and wrapping your status line (below); Enter adds both. `./install.sh --hooks` adds it without asking and `./install.sh --no-hooks` skips it. With no terminal and no flag, install skips it and tells you how to add it later. Restart running Claude sessions to load the hook.

**Code Mode.** With Claude Code's Code Mode on, Claude runs its tool calls from a script, and each call still reaches the hook under its usual name. A script's shell command can start with `cd '<its folder>' && `: the rail's one-line tool and permission summaries leave that off (the full command still shows where you approve it), and a command that brings no description of its own shows the script's on the deck. Its `Poll` tool, which only waits for a script, changes nothing, so a question or a permission prompt the script put up keeps its buttons. The hook runs in the background on every event, and its `PreToolUse` and `PermissionRequest` entries carry a 5 s `timeout` with `onFailure: continue`, so a slow hook never refuses a call (`--check` calls an entry without them drift).

**The plugin (a gallery install).** Installed the layout from Herdr's gallery, without this repo's `./install.sh`? The name hook also ships as a Claude Code plugin. In Claude Code run:

```
/plugin marketplace add ball42/herdr-scruffy
/plugin install scruffyherdr@scruffyherdr
```

The plugin keeps the kit's first name, scruffyherdr, so copies already installed go on working. Then restart your Claude sessions. The plugin brings the name hook only: a plugin can't change the status line, so the context meters still need `./install.sh --hooks` (or your status line command piping its JSON to `claude/ctx-tap.mjs`). When the plugin is enabled, `./install.sh` adds no second copy of the name hook, takes out one it added before, and `--check` says the plugin has it.

**Context meters.** Claude Code tells only the status line how much context a session has used. With the hooks, install wraps your status line so the rail can read it: your old command still runs and its output still shows, and your old line is saved in `~/.config/herdr-kit/statusline-prev.json`. If your status line already feeds the meters (Herdr Chat's line too, when its chain runs the kit's wrapper), or isn't a command, install leaves it alone and says so. An old line that leads back to the wrapper runs once and stops there, never in a loop.

Check the install, or undo it:

```sh
./install.sh --check
./install.sh --uninstall
```

`--check` changes nothing. It prints each link or setting that drifted from what install would write, and warnings that don't count as drift (kit-jira listed without `acli`, or a checkout behind its upstream branch as last fetched: it never fetches, so run `git fetch` first for a fresh answer). It ends on one summary line, `✓ 97 ok · 0 drift` or `! 2 drift: mods/kit-rail, layouts/scruffy.json · 95 ok`, and exits 1 on any drift. A clean run prints only the skips, the checkout line and the summary; `--verbose` lists every ok line as well.

`--hooks` and `--no-hooks` go with either. Any other argument prints the usage and exits 2 without changing anything.

**Backups.** Before install, `--hooks` or `--uninstall` changes a file of yours, it copies it to `~/.config/herdr-kit/backup/<UTC time>/`, under where it came from: `claude/settings.json` for `~/.claude/settings.json`, and `herdr-app/<path>` for a file in Herdr's home (`keys.json`, or a real file or folder where install puts a link). Install keeps the last 10 copies of each file and says so on its last line. To put one back, list each file's newest copy with the command that restores it, then run the line you want:

```sh
node scripts/backups.mjs list
```

Uninstall removes the hooks and the kit's key bindings, and puts your old status line back exactly as it was if it's still the kit's wrapper. It leaves the links in `~/.config/herdr-app/` (`mods/`, `themes/`, `backgrounds/`, `glyphs/` and `layouts/scruffy.svg`) and your config in place: remove the links by hand, or delete them before you delete the clone, or Herdr is left with links to nothing.

## Updating

When a newer release is ready, the strip shows `↑ update v0.1.59` (`↑ update` when the strip is narrow). Click it, in the focus view or the grid, and a dialog shows the two versions and what changed, under the shown scene's picture: each version's release notes in full, newest first, or its commits when it has none. Scroll the list with the mouse, or with the arrow, page, home and end keys. **Update** (or Enter) installs exactly the version it shows, and **Not now** (or Esc) leaves things as they are. Nothing is installed without that press.

While it updates, the dialog follows three steps: downloaded, installed, ready. Your agents keep running, and you can hide the dialog: the update goes on without it. An update fast-forwards your clone and runs `./install.sh`, which leaves the Claude Code hooks as they are and doesn't ask about them. At the end it keeps the list of what changed, says you're up to date (or, when a newer version has come out meanwhile, offers to show that one), and offers **Restart Herdr** only when something new loads on a restart. If it didn't finish, it says why, with **Try again**. **Show the log** opens what git and install printed in a terminal tab.

The dialog says why it can't update, and changes nothing, when the clone isn't on `main`, has edits to tracked files, has history that has diverged from the remote, or is already past the version on offer. A clone checked out at a tag must switch to `main` first (`git switch main`). The button stays until the new version is installed.

To know about a release, the kit runs `git fetch` against your clone's remote when Herdr starts and every 3 hours. Offline, it answers from the last fetch. Set `update_check` to `false` (see Config) to stop the fetches and hide the button. The button needs an install from a git clone: a gallery install has none to update.

To look now, press `cmd-alt-u` (`herdr-signals.check-update`). It fetches at once, whatever the 3-hour clock says and with `update_check` off too, and always opens the dialog: `Checking…`, then the update on offer, `You're up to date` with the installed version and what the last update brought, or why it couldn't check (the remote didn't answer, so the answer is the last fetch's; no install record; a clone with nothing to compare with). After 90 s without an answer it says so, and shows the answer if one still comes. `herdr-signals.update` opens the dialog only while the button shows.

<picture><source media="(prefers-color-scheme: light)" srcset="docs/shots/update-day.jpg"><img src="docs/shots/update-night.jpg" width="541" alt="The update dialog: v0.1.79 to v0.1.82, with each version's release notes"></picture>

To hear about updates somewhere else (a chat message, a log), put an executable file of your own at `~/.config/herdr-kit/on-update`. It runs once each time an update from the dialog or `scripts/update.sh run` finishes or fails, with the outcome on its stdin: `step=done` or `step=failed`, the versions, what changed and, for a failure, the step and the reason (the top of `scripts/update.sh` lists every line). The kit never creates this file, the update never waits for it, and nothing it does can fail an update.

To update by hand, run this in the clone:

```sh
git pull --ff-only
./install.sh
```

## Keys

| Key | Where | What it does |
| --- | --- | --- |
| `cmd-shift-g` | scruffy | Switch between focus and grid |
| `cmd-alt-]` / `cmd-alt-[` | scruffy, in the grid | Spotlight the next or previous agent |
| `cmd-shift-a` | scruffy, in the grid | Show every space's agents |
| `cmd-shift-s` | scruffy | Open the scene picker; from another layout, switch to scruffy |
| `cmd-shift-.` / `cmd-shift-,` | scruffy | Next or previous scene |
| `cmd-shift-u` | scruffy, any pane | Go to the most urgent agent |
| `cmd-shift-f` | scruffy, any pane | Focus mode: hold back finished agents while you're heads-down |
| `cmd-shift-e` | scruffy, any pane | Settle the agent you're in (done or idle): dim it and drop it from the DONE count until its next turn; again to undo |
| `cmd-shift-k` | scruffy, any pane | Jump to an agent by typing its name |
| `cmd-shift-h` | scruffy, any pane | Share mode: hide names for a screen share or screenshot; again to show them |
| `cmd-.` | any pane | The key sheet: every key the kit and Herdr bind, as keycaps; type to filter; `cmd-.` or `esc` closes |
| `cmd-alt-u` | scruffy, any pane | Check for updates now and open the update dialog: `Checking…`, then the update on offer, `You're up to date (v0.1.74)`, or why it couldn't check |

A key you already bound stays yours, and install prints a notice for it. Once `keys.json` is edited, Herdr stops upgrading its default shortcuts in that file.

## Opt-in extras

Everything here is off by default. The ones marked "coming soon" aren't in this repo yet.

| Switch | What it does | |
| --- | --- | --- |
| `readme_tabs` | Keep a README tab first in every space whose repo has one | available |
| `auto_spotlight` | Spotlight an agent in the grid when it newly needs you | available |
| `addons: ["kit-jira"]` | Jira status on each agent named after a ticket (see Add-ons) | available |
| `dock_badge` | How many agents need you, on Herdr's Dock icon | available |
| `pr_status` | Show each agent's PR state on its rail card | coming soon |
| `usage_meter` | A 5-hour and weekly usage meter on the strip | coming soon |
| `run_cards` | Run buttons for commands Codex asks you to run | Codex CLI setup below |
| `deck` | Stream Deck keys | coming soon |
| `discord_webhook` | One Discord card per stretch away: who is waiting and what they asked, then each agent that finished, with its time, branch and, for Claude and Codex, the first line of its last reply. It is edited in place. When you're back it turns to done's colour and says `✓ Back at 14:31`, keeping who waited (on what, and for how long) and who finished, so it reads as a record rather than a call | coming soon |

### Run cards in Codex CLI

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

The same hook records which model each Codex pane runs, so the rail chip and pane header name it. It does this with `run_cards` off too: it writes the model to `~/.config/herdr-kit/model/<terminal>` (from the hook's `model`, else the rollout's latest turn) and the session's rollout path to `names/<terminal>.json`, which an integration can read for the telemetry feed (`docs/addons.md`, Codex telemetry). With `run_cards` off and no model or rollout in the event, it writes nothing.

In Codex, review and trust the hooks through `/hooks`, then start or resume a
session in a Herdr pane. Ask Codex for a Run card for `pwd`. The rail should
show Run and Copy. Click Run to execute the command in the pane's working
directory and see the result. Remove the three entries to disable the hook.

Numbered cards run in sequence. An action items section replaces the open
set and an unchanged card keeps its result. A completed card stays visible
until your next ordinary prompt. The rail holds a section's first 8 Run cards;
the hook tells Codex so at session start, and sends a longer section back once,
naming the cards past the eighth, so Codex can merge or trim them. A card whose
command block has no closing fence (a reply cut off mid-block) gets no Run or
Copy, for Claude and Codex alike, and a numbered set missing that step offers no
Run all.

A press on ▶ always answers. The card reads `starting…` and holds its button
until the run shows up; after 20 s without one (45 s for an agent on another
machine) it reads `? no sign of it`. When nothing could start (the agent's pane
closed, say), it reads `✗ didn't start` with the reason, a notification says the same, and Copy
still has the command.

When a run ends, its result is typed to the agent once. If that fails (the agent
is stopped at a prompt of its own, or gone), the card keeps the exit code and
log and adds `⚠ Result didn't reach the agent` with **Copy result**, to paste
yourself; a numbered set has one such line. When the agent left and took its
cards along, a notification says so, and a click on it copies the result.
Nothing is run again.

When you close a run's terminal before it finishes, the card reads `✗ stopped`
and offers ▶ Retry; the steps of a Run all that were still to come read
`– skipped`. The kit says so only once it knows the terminal is gone: while a
machine is asleep or out of reach, its runs stay as they were. A terminal you
sent back (no pane, still going) counts as running.

A press on **log** that can't open it (the agent's pane closed, say) raises a
notification with the reason and the log's path.

A Claude or Codex on another machine, in a remote space, shows its Run cards on
this rail too, with its model chip (and a Claude's context meter): the kit reads that
machine's files over Herdr's connection. ▶ Run opens under its pane, on that
machine, reports back to it there, and files its log by that machine's own
`run_log_pipe`. A card you dismiss here is saved there too
(`~/.config/herdr-kit/runs-dismissed-remote.json`).

### Antigravity CLI questions

When a local Antigravity pane asks a single multiple-choice question, open its
rail card, pick a listed answer, and submit. For write-in answers or a question
with multiple pages, open the pane and answer there.

## Config

`~/.config/herdr-kit/config.json` holds these keys. `install.sh` creates the file from `config.example.json` only when it's missing, so add a new key by hand if your file is older. Most keys apply within 10 s of a save. `poll_ms` and `run_cards` are read when Herdr starts, so restart Herdr after changing them; `addons` and the `jira_` keys need `./install.sh` rerun, as their rows say.

| Key | Default | What it does |
| --- | --- | --- |
| `discord_webhook` | `""` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). Discord webhook for the away card, which uses the name and picture you gave the webhook in Discord. Empty turns Discord off. |
| `alert_colors` | `{}` | Your own needs-you and done colours, over each scene's. `{"needs": {"dark": "#ffd84d", "light": "#8a6a00"}}` sets needs-you everywhere (night and day themes need different colours to stay readable; one `#rrggbb` sets both); `{"done": {"dark": "#58a6ff", "light": "#0969da"}}` sets done per mode; `{"scenes": {"hoth": {"needs": "#ffe5de"}}}` sets one scene, and beats the global entry. A colour is `#rrggbb`, or `{dark, light}` for night and day themes. Edits apply within 10 s; a bad value is skipped and named on the strip, and `./install.sh --check` warns when a colour is hard to tell from done with deuteranopia. The kit's own parts follow it (rail, tabs, pane headers, grid, strip and scene picker); Herdr's own needs-you label and dot keep the scene's colour, which the theme file sets. |
| `alert_arrow` | `"scroll-switch"` | When an agent needs you and you haven't looked, an arrow at the rail's top or bottom edge (◀ or ▶ in the chip row, and in the grid's row of cards under the tiles) points at it and flares with its card: top when the card is above the one you're in, bottom when it's below (in the grid's row, left or right of the spotlight's place). Clicking it: `"scroll-switch"` scrolls the rail to the card and switches to that agent, `"scroll"` only scrolls to it and flares it, `"switch"` only switches. Edits apply within 10 s; a bad value uses the default and is named on the strip. |
| `away_seconds` | `120` | No input for this long counts as away. |
| `grace_seconds` | `60` | A blocked agent waits this long before it reaches Discord. |
| `done_min_seconds` | `180` | Turns this long or longer join the card. |
| `poll_ms` | `2000` | How often the strip re-reads Herdr. Read when Herdr starts. |
| `deck_port` | `47651` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). Local port for the Stream Deck plugin. |
| `deck` | `false` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). Post to the Stream Deck plugin. |
| `auto_spotlight` | `false` | Spotlight an agent when it newly needs you. |
| `away_toast` | `true` | Show the "while you were away" toast on return. |
| `activity_command` | `[]` | The command behind the spaces list's 24-hour activity line, as a list: the program, then its arguments, with `{day}` replaced by a date (`YYYY-MM-DD`). It must print that day's Claude Code turns as JSON, `{"projects": [{"slug": "<the project's folder name under ~/.claude/projects>", "turn_times": [<epoch seconds>, ...]}]}`. It runs every 3 minutes for today, and once a day for yesterday, on this computer's spaces only. Empty, no line is drawn. Edits apply within 30 s. |
| `past_sessions_command` | `[]` | Lists closed sessions in the jump picker (`cmd-shift-k`), under the open agents. The command that prints your recent sessions as JSON, as a list: the program, then its arguments. The shape is in `docs/addons.md`, Past sessions. It runs once each time the picker opens, on this computer. Empty, the picker lists open agents only. These three keys apply within 30 s, and a first argument may start with `~/`. |
| `past_search_command` | `[]` | A full search of past sessions, with `{query}` where the typed words go, printing the same JSON. It runs once the typing pauses, from three letters on. Empty, only the recent titles are matched. |
| `past_page_command` | `[]` | Opens the saved page of a past session that can't be resumed any more, with `{id}` where its session id goes. Empty, those sessions aren't listed. |
| `favicons` | `true` | The sidebar's spaces list draws a repo's own icon as its space's avatar: the first of `favicon.svg`, `favicon.png`, `favicon.ico`, `icon.svg` and `apple-touch-icon.png` in `public/`, `static/`, `app/`, `src/app/`, `web/` or the repo's root, then the best match among the files git tracks anywhere else in the repo (those names, `icon.png`, `icon-192.png` and the like, then an Xcode `AppIcon`; never one under `node_modules/`, `vendor/`, `tests/`, `templates/`, `examples/`, `docs/`, `dist/` or `build/`). It's copied (as PNG, except SVG) into `~/.config/herdr-app/favicons/`. This computer's spaces only. `false` keeps the coloured letters. Edits apply within 30 s. |
| `space_icons` | `""` | A JSON file of your own that names icons for the spaces list, ahead of what `favicons` finds: `{"~/code/site": "site.svg"}`, a repo's folder to an icon file. Either may start with `~/`, and an icon file may be relative to the JSON file's folder. A worktree takes its main checkout's icon. A repo it doesn't list, or whose icon file is missing, uses its own. Needs `favicons` on. A changed path applies within 30 s, an edit to the file within about 5 minutes. |
| `gh` | `""` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). GitHub CLI for PR state (`pr_status`). Unset, it tries `/opt/homebrew/bin/gh` (Apple silicon), then `/usr/local/bin/gh` (Intel). |
| `focus_max_minutes` | `120` | Minutes after which focus mode turns itself off. |
| `share_mode` | `false` | `true` starts Herdr with share mode on (names hidden). Otherwise it is off after every restart. |
| `rotate_minutes` | `0` | A scene rotation interval of your own, in whole minutes from 5. The scene picker's Rotate row then offers it beside Hourly, Every 4 hours and Daily. Changing it turns it on; a later choice in the picker wins. `0` is none. |
| `update_check` | `true` | Look for a newer version when Herdr starts and every 3 hours, by fetching from the clone's git remote, and show the strip's update button when there is one (see Updating). `false` stops the fetches and hides the button. Edits apply within 10 s. |
| `cache_cold_minutes` | `5` | Minutes after a Claude's turn ends before its card shows the "cold" mark (its prompt cache has expired). `0` turns the mark off. |
| `resume_rows` | `false` | Offer to start a Claude or Codex that crashed or was killed again, with a `↻ Resume` row in its space's tray on the rail. Needs the Claude Code hooks (and the Codex hook for Codex). Edits apply within 10 s. |
| `readme_tabs` | `false` | Keep a README tab first in every space whose repo has a README. |
| `dock_badge` | `false` | Put the number of blocked agents (snoozed ones aside) on Herdr's Dock icon badge, cleared when none is blocked. Turning it off clears the badge. macOS only; edits apply within 10 s. |
| `usage_meter` | `false` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). Show the 5-hour and weekly usage meter on the strip and the deck. With it on, the kit's status line keeps the readings in `~/.cache/herdr-chat/claude-limits.json`, never lowering one within the same 5-hour or weekly window. The footer draws a meter per provider where it has room: Claude, Codex (from a live Codex session) and, while an Antigravity pane is open, Antigravity's weekly limit ("wk 38%", "Antigravity —" until the first reading). The Antigravity meter runs `agy usage --json` (found on PATH, then `~/.local/bin`, then Homebrew's; it costs no model quota but takes about 5 s of network) when the pane first appears and every 5 minutes after, one run at a time with a 20 s limit. A failed run keeps the last reading, and the tooltip says when it was read. On the narrowest strip (the icons level) the words "Claude", "Codex" and "Antigravity" give way to Herdr's own program icons (Codex's without its white tile), and each meter shows only its tighter reading: a window past its warning (⚠), else the higher % of 5h and wk (a tie goes to 5h), so the figure closest to running out is never hidden. The tooltip keeps both. If the meters still don't fit, the ◍ share (while off) and ▦ grid buttons go first (both have keys), then the meter with the lowest %, never one past its warning and never the last one, its reading moved into the tooltips of those that stay. |
| `pr_status` | `false` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). Look up each agent's PR with `gh` and show its state in the hint line. |
| `run_cards` | `false` | Show Codex Run cards on the rail after configuring the hooks below. Read when Herdr starts. |
| `run_log_pipe` | `""` | Coming soon: an opt-in extra, not in this repo yet (see Opt-in extras). A command a finished run's record is piped through, given the log's name; it prints the path it filed the log at. Empty writes `~/.config/herdr-kit/runlogs/`. A run on another machine uses that machine's. |
| `run_popout` | `true` | When another mod offers to open Run cards (`docs/addons.md`, Opening Run cards in another mod), show its button on the rail's `▶ RUNS` line. `false` hides it. Edits apply within 10 s. |
| `addons` | `[]` | Add-on mods to run (folder names under Herdr's `mods/`), each in a 0-px block beside the strip. Rerun `./install.sh` after changing it. See [docs/addons.md](docs/addons.md). |
| `jira_url` | `""` | kit-jira: your Jira site, such as `https://acme.atlassian.net`. Empty leaves the badges and rows without a link. |
| `acli` | `""` | kit-jira: the path to Atlassian's `acli`. Empty tries `/opt/homebrew/bin/acli`, `/usr/local/bin/acli`, then `acli` on Herdr's PATH. |
| `jira_projects` | `[]` | kit-jira: the project keys to look up, such as `["ACME"]`. Empty looks up any name that starts like a key, so `GPT-4 notes` is asked about too, which costs one search per key the first time, then one search alone every 15 minutes while the name stays. |
| `jira_mine` | `false` | kit-jira: list your own tickets no agent is on, under the rail's agents. |
| `jira_mine_jql` | `assignee = currentUser() AND statusCategory = "In Progress" ORDER BY updated DESC` | kit-jira: which tickets count as yours for `jira_mine` (at most 20 are shown). |
| `jira_publish` | `true` | kit-jira: write the badge and row keys. `false` leaves them to another add-on that reads kit-jira's `kit.jira` key instead (see [docs/addons.md](docs/addons.md)). |
| `look.glass` | `0.6` | How solid the glass tint over the sidebar, tab bar and status bar is (0..1). `false` keeps them solid. Edits apply within 10 s. |

## Add-ons

A mod listed in `addons` can put a badge on an agent's rail card, add rows for work no agent is on, pin a row of its own to the top of the rail, add buttons to the strip, and show several agents as one group, all through shared keys. The kit itself holds no add-on logic. See [docs/addons.md](docs/addons.md).

### Jira tickets (kit-jira)

`kit-jira` ships with the kit and does nothing until `addons` lists it. With it on, an agent whose name starts with a Jira key (in Claude Code, `/rename ACME-12 fix the upload`) gets the ticket's status and summary in place of its hint line, as `In Progress · fix the upload`. With `jira_url` set, a click on the line opens the ticket, and the grid places agents on the same ticket side by side. With `jira_mine` on, your tickets that no agent is on are listed under the rail's agents.

To turn it on:

1. Install Atlassian's CLI, `acli` ([install guide](https://developer.atlassian.com/cloud/acli/guides/install-acli/)), and log in to your Jira site with it.
2. Add `"kit-jira"` to `addons` and set `jira_url` in `~/.config/herdr-kit/config.json`:

   ```json
   { "addons": ["kit-jira"], "jira_url": "https://acme.atlassian.net", "jira_projects": ["ACME"] }
   ```

3. Rerun `./install.sh`, so the layout gets the add-on's block.
4. Restart Herdr. A new mod folder loads only on a restart.

Herdr is a desktop app, so the programs it runs may not see your shell's PATH. Set `acli` to the full path (`which acli`) if yours isn't in `/opt/homebrew/bin` or `/usr/local/bin`. Without `acli`, kit-jira logs one line and shows nothing until Herdr restarts; `./install.sh --check` warns about it while `addons` lists kit-jira, naming the places it tried. Other failures, such as an expired login, are logged and retried a minute later, and the badges and rows keep the last status read. Once Jira has gone 10 minutes without answering, they end with `⟳ stale · Jira as of 14:02`, and a stale badge is dimmed. A name that only looks like a key (`UTF-8 notes`) makes Jira reject the batched search, so kit-jira then asks about each key alone. A key Jira rejects by name is left out of the batch from then on and asked about alone every 15 minutes, so a ticket made later still shows; it gets a fresh look when an agent is named after it again. An outage or a timeout names no key, so it marks none. Set `jira_projects` to skip such names. kit-jira reads its config when it starts: after changing a `jira_` key or `addons`, rerun `./install.sh`, which reloads the mods.

The badge also carries the agent's PR state (`In Progress · #12 ● · fix the upload`) when `pr_status` is on, which is coming soon (see Opt-in extras). Without it, badges show the status and summary only. kit-jira reads Jira and never changes a ticket.

## Launching agent tabs from scripts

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

## Contributing

Issues welcome; please open an issue before a PR.

```sh
npm test
bash tests/install.test.sh
```

### The gallery picture

`herdr/preview.png` is drawn, not a shot, so it reads at the gallery card's 400 px: Tatooine full size, the headline, the strip's count, one large needs-you card, and Endor, Hoth, Coruscant and Bespin framed. To draw it again (a Mac with node and Pillow):

```sh
python3 -I scripts/demo/preview.py
```

The scenes' pictures, names, colours and number come from the kit itself, and `scripts/demo/preview.json` records them. Adding a scene, or changing one that's shown, fails `tests/preview.test.js` until the picture is drawn again. The agent on the card is made up.

## License

MIT. See [LICENSE](LICENSE). `herdr/mods/kit-spaces` is adapted from Herdr's own `spaces` mod and stays under its Apache License 2.0 (`herdr/mods/kit-spaces/LICENSE`); its `main.js` header says what changed. `herdr/mods/herdr-signals/codex.svg` is the Codex glyph from [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT, LobeHub), as shipped in Herdr's `icons/codex.svg` minus its white tile (the MIT text is in `herdr/mods/herdr-signals/LICENSE-lobe-icons`); the Claude and Antigravity icons are Herdr's own and are not copied here.
