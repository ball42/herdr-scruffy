# What scruffy does

Five things you'll do every day, then everything else by part of the window. Below, "agent" means any program Herdr tracks, and "sub-agent" one that a Claude started.

## Everyday tasks

### Answer an agent

Click its card on the rail, pick an answer, and it goes to the agent's terminal. You never leave the one you're in. [Which agents](#which-agents) says whose prompts it can answer.

<img src="shots/answer.jpg" width="720" alt="An open card on the rail: an agent asks to run npm test, with Yes, Yes and don't ask again, and Deny to pick from">

### Find who needs you

A waiting agent's card is outlined, with how long it has waited. `cmd-shift-u`, or a click on `NEEDS YOU` in the strip, goes to the most urgent one.

<img src="shots/hoth-day.jpg" width="720" alt="The window on Hoth by day: two cards on the rail outlined because their agents need you, and the strip below says 2 NEEDS YOU">

### Run a command an agent left you

Press **▶ Run** on its card. It runs in a new terminal under the agent, which hears how it went. Its first line is on the card, and `▸` shows the whole command before you run it.

<img src="shots/run-card.jpg" width="720" alt="A Run card on the rail: its label, the first line of its command, and the Run and Copy buttons">

### See every agent at once

`cmd-shift-g` tiles the space's agents in a grid, and again leaves it. `cmd-alt-]` spotlights them one at a time.

<img src="shots/grid.jpg" width="720" alt="The grid view: two agents tiled, the one waiting on a permission prompt outlined in the scene's needs-you colour">

### Change the scene

`cmd-shift-s` opens the picker. Type a name, look at its night and day, and press Enter.

<img src="shots/picker.jpg" width="720" alt="The scene picker: a list of scenes to search and star, beside the chosen one by night and by day">

Every key is in [Keys](keys.md), and in the window on the key sheet (`cmd-.`).

## Which agents

The rail, strip, grid and every key work for any agent Herdr tracks: its state, how long it has waited, its place in the counts, snooze, settle, jump, spotlight, focus mode and share mode. Some parts read more than Herdr's state, and work only for the agent named:

- **Claude Code**, with its hooks: the `/rename` name, the question or permission prompt on the card, answering permissions, menus and closing questions from the rail, the context meter and its `⟲ compact` button, Run cards, the cold, `⋯3` and `3/7` marks, and the activity line in the spaces list.
- **Codex CLI**: two of its permission prompts can be answered from the rail, "Would you like to run the following command?" and "Would you like to make the following edits?" (checked against Codex 0.177.4).
  - The card shows the command or file and Codex's own choices: yes, yes and don't ask again (for commands that start the same, or for these files), and no. Pick one, then confirm. The prompt is read again before the key is sent: if it changed or closed first, no key goes and the card says so.
  - Everything else (network access, extra permissions, input to a running terminal, other choices) shows `↗ open to answer in the terminal`.
  - With its hook ([Run cards in Codex CLI](codex-antigravity.md#run-cards-in-codex-cli)): Run cards, a preview of its last reply, and the model on its chip. Its context and usage meters need an add-on that publishes the telemetry feed ([addons.md](addons.md)).
- **Antigravity CLI**: a single multiple-choice question can be answered from the rail, and the footer shows its weekly limit while `usage_meter` is on.

**On another machine** in Herdr, an agent's card answers all of these with the same controls and keys, and so does one reply to several agents. That machine needs the kit too, since the choices come from its hook.

- Just before anything is typed, the agent's status and its prompt are read again there, and must be the ones on your card. If not, nothing is typed and the card says the prompt changed.
- The controls come once the card has read the prompt there: `… reading <machine>`. The card stays read-only, and says why, when that machine's kit is too old or its data is missing or cut short (`⊘`), and while the card is behind what is asked there (`↻`).
- Every call has a limit, so a dead link can't hold the card on `sending…`. Your picks and your text stay.
- While Herdr can't reach the machine, the card has no answer buttons.
- `⟲ compact` is only for agents on this Mac, and so is the approve key an add-on such as a Stream Deck offers.

## The strip

- **A strip** along the bottom: how many agents need you, how many are done, and buttons for focus mode, the scene picker and the grid. Point at a count and its tooltip says what it counts, what a click does and the key that does the same. An ask is a command to run, a decision to make or a question to answer that an agent left for you.
  - `✓✓ N READY` (blue, after DONE) counts agents that finished with their PR approved and every check passing; their cards say "ready" where they said "approved". A click goes to the next one, and wraps. A PR that is a draft, closed, merged, still in review, or has failing or pending checks is not ready.
  - `↑ update v0.1.59` shows when a newer version can be installed: a chip filled in the scene's accent colour, which opens the update dialog (see [Updating](install.md#updating)).
  - `⚠ hooks off` says the Claude Code hooks aren't installed. It shows once a Claude Code agent has run for over 2 minutes and none has a names file. A card on top of the rail has the command that adds them, and **✕ Not now**, which puts both away for good (delete `~/.config/herdr-kit/hooks-away.json` to see them again).
  - `⚠ hooks not run yet` means they are installed but haven't run: a session opened before they were added needs a restart. Both notes go as soon as one agent has a names file, and never show for other agents alone or for another machine's.
  - `⚠ config: rail_ordr? Try rail_order` is a mistake in `config.json`, with the whole message in its tooltip (see [Config](settings.md#config)).
  - Each count and button gives Herdr a spoken name with its state ("2 agents need you, the longest waiting for 14m"), as the rail and the scene picker do. What VoiceOver reads of them hasn't been checked yet.
- **Choices in Herdr's Settings**, Look, while scruffy is in use: pane gaps, pane corners, and whether the agent rail and the whole strip show. `cmd-alt-r` hides the rail or brings it back, and the strip has a `◨ show rail` button while it is hidden. A strip cut to `Needs you only` keeps the needs-you and asks counts and a `⋯` that brings the rest back. See [Settings](settings.md#in-herdrs-settings).
- **Panes as cards or one sheet**, a choice there on Herdr's newer layout. Cards is the default. One sheet is square panes with a thin line between them, a veil on the panes without the keyboard, and the tab you are on joined to its pane. Over a picture the outer corners are square too, and the Files and Changes panel stays a card. See [Settings](settings.md#in-herdrs-settings).

## The rail

- **An urgency rail** on the right: every agent by name, grouped by space, in Herdr's own order so cards stay put. A card shows how long a blocked agent has waited; a reload or a restart doesn't start the wait over (Herdr 0.1.19 and later).
  - With the Claude Code hooks, a Claude's card also shows the question or permission prompt it is asking and how much context it has left. Click a card to answer from the rail.
  - Each space's heading and agents sit in one tray in the scene's accent (the day theme's own by day); the current space's is stronger and marked ●. Trays and cards are solid, so the picture is never behind words, and every word reads at 4.5:1 or better in every scene, night and day.
  - The agent you're in has a bar on its left edge and a thicker border in the scene's "you are here" colour. While it waits on you it keeps its needs-you outline instead.
  - Each answer the rail sends is written to a day's decisions log, `~/.config/herdr-kit/decisions/<date>.jsonl`: one JSON line with the time, the agent's name, the question and the answer.
  - With no agents yet, it says to start one in any terminal, and its buttons open the key sheet and the scene picker.
  - Two buttons at the top set the order, `Order: ✓ Spaces  ↑ Active first` (`↑ Active` on a narrow rail); the ✓ marks the one in use. `cmd-]` and `cmd-[` follow the order shown, and config `rail_order` sets the default.
  - Active first lifts the agents that are working or need you to the top, and each goes back once quiet. A card you have open stays put until you close it. When a press moves no card, a short line says why and goes by itself: `Architect is already on top`, `Nothing here is working or needs you`, or `Architect stays put while its card is open`.
- **The rail by keyboard** (`cmd-shift-r`): puts the keyboard on the row of the agent you're in, bringing a hidden rail back first, and again gives it back to the terminal. The arrows move between agents, `tab` goes through an agent's buttons, `enter` opens or presses, and `esc` closes the card. Every key: [Keys, On the rail](keys.md#on-the-rail).
  - Moving about never runs, approves or snoozes anything. The row with the keyboard shows the buttons that otherwise wait for the pointer. Each row and button has a spoken name with its agent's ("Copy the command of Build, alpha").
  - The keyboard stays on its agent when rows reorder or a button goes. A text box that opens for typing (a permission's No, a menu's Other, a reply), and each button `tab` reaches, scrolls into view, even in a card taller than the rail.
- **Opening an agent from the rail types into it**: a click on a strip card or a chip, a double-click on a rail card, or a click on a rail card that jumps rather than opens (share mode), puts the cursor on that agent's terminal, in every view. What you type next goes to it.
  - A double-click on a rail card, or its `↗ open`, always shows that agent in the spotlight, from any view or space. The alert arrow switches without taking the keyboard.
- **Settle** (`cmd-shift-e`): puts away a finished agent you have read. Until you visit it, one counts in `✓ N DONE` and pulses. Settled, its card dims where it is, it leaves the count, and it never pulses or flares.
  - Hover a done or idle card and press `✓ settle` (`unsettle` puts it back), or press `cmd-shift-e` on the agent you're in, and again to undo. These pills' tooltips, and the snoozes', say what each does and how to undo it.
  - An agent that is blocked is never settled or hidden, and the agent's next turn (working or blocked) unsettles it. Settles are kept across a Herdr restart in the shared key `kit.settle`, and go when the agent's terminal does.
- **One reply to several agents**: hover a done or idle card and tick its ☐. With two or more ticked, a bar at the top of the rail sends one reply (typed, or `continue` or `yes`) to each in turn.
  - The reply, a Copy button and each recipient's result stay there until you press ✕, and outlive a reload of the rail.
  - Each reads `✓ sent`, `✕ not sent` (it couldn't be reached and nothing was typed), `? check it` (the reply may have arrived, but the agent didn't move on) or `≠ changed` (it moved on or asked something else first, so nothing was typed).
  - **Retry** sends the same reply to the `✕` ones only, and checks each one's prompt again first. A `?` or `≠` one has **Review** instead, which opens its card so you can look first; the kit never sends to it again by itself.
- **An answer that didn't go through says so**: when what you send from an open card, or `⟲ compact`, doesn't get there, the card says which of three things happened, and offers only what is safe.
  - `✕ Not sent. Nothing was typed into <name>.` has **Try again**, which reads the prompt again first and stops if it is another one, and **↗ Open**.
  - `? Sent “1”, but it is still asking. Look before you send again.` has only **↗ Open to check**, because the key may have arrived. The card's last lines then say so too, instead of `reading…`.
  - `✕ Can't read this agent's terminal right now.` has **↗ Open** and **Try again**, and goes by itself once the terminal can be read.
  - For an agent on another machine that didn't answer, they name it: `✕ Not sent: no answer from <machine>.` when nothing was typed, and `? <machine> stopped answering. “1” may have arrived.` when the link went once a key was out. The second is never sent again by itself, nor offered again until the prompt changes or you have opened the terminal.
- **A machine that can't be reached**: when Herdr loses another machine, its agents stay on the rail with what they last said, under `⊘ can't reach <machine> since 3:40p`. They count neither as working nor as waiting on you. This clears when the machine answers again.
  - A Run that was going there reads `? can't tell`, and ▶ Run and the logs are off until it is back. The spaces list says it under the machine's name too, and hovering either gives the reason Herdr reports.

### Names and marks on a card

- **Model chip on every rail row**: a pill with the agent's model (`Opus 5.5`), after the name and before the context figure. Every card, line and compact chip on the rail has it, and so do pane and tile headers, on the right and in full; a plain shell's has none. Share mode keeps it.
  - Each model family has its own colour in every scene, kept clear of the needs-you, done and working colours with deuteranopia simulated, and the chip always carries its word. A model reached through Bedrock, Vertex or Foundry says so (`Opus 5.5 · Bedrock`).
  - A Claude or Codex with no model record shows a dashed `model ?` chip, and any other agent its program's name. An Antigravity pane wears Herdr's Antigravity icon before its model name, or before `Antigravity` where no model is known (the icon alone at the narrowest width).
  - The word shrinks with the room: the label, then the family (`Opus`), then one letter in the compact chip row and beside a long name on the strip's 220-px cards. The name is cut before the chip is.
  - On a narrow rail an open card shortens the chip and `↗ open`, or puts the chip and the context figure on a line of their own, so you can still read whose card it is.
  - Claude Code's status line feeds it, through `~/.config/herdr-kit/model/<terminal>`: a new session is labelled before its first prompt, and a `/model` switch shows within a few seconds. It needs the Claude Code hooks; without them every Claude shows `model ?`. Another agent's hook can write the same record (`claude/model.js` `writeModelRecord`), as the Codex hook does.
- **Marks beside a card's name**, for Claude Code only: its hook (`claude/name-hook.mjs`) feeds them all, so they need `./install.sh --hooks` or the plugin, and a session restarted after the update.
  - **cold**: a done or idle Claude whose prompt cache has expired, so its next prompt re-reads the whole context at full price. Its tooltip suggests `/compact` when half the context or more is used. A working Claude never shows it.
  - **cold in 8m**: the countdown before that, over the last 10 minutes of a 1-hour cache or the last minute of a 5-minute one. The hook reads which it is from the session's transcript; `cache_cold_minutes` (default 5) covers a session that doesn't say, and `0` turns both marks off.
  - **⋯3**: three sub-agents (Task or Agent runs) are working under it, counted from the hook's `SubagentStart` and `SubagentStop` events. It clears when they finish, when the turn ends, and for a Claude that is no longer working. A sub-agent waiting on a permission prompt shows its Claude as blocked, as Herdr has it.
  - **3/7**: plan progress. When a Claude reads, edits or writes a `docs/superpowers/plans/*.md` file or a `PLAN.md`, that file becomes its plan (the latest wins). The tooltip names the file and its next unchecked task. No plan, or one with no checkbox, shows nothing.
  - The plan's `- [ ]` and `- [x]` checkboxes (also `*` bullets and a capital `X`) are counted again every few seconds. The kit never writes the plan.

### Run cards

With `run_cards` on, a command an agent leaves you is a card with a Run button. `./install.sh --hooks` adds the hooks that make Claude and Codex write them ([Run cards](install.md#install)).

- **Read a Run before it runs**: a Run card's row shows the first working line of its command. Where there is no room for it (the rail at its usual width, or a card under the grid's spotlight), the command and a finished Run's time are in the label's tooltip, and the buttons take their own line.
  - `▸ All 4 lines` (`▸ 4` on a narrow rail) unfolds the card in place: every line as it is, the agent whose terminal it opens under, the folder, and the machine when that is another one. `▾ Hide`, or `esc`, folds it.
  - Commands are in your terminal's font. When this Mac hasn't got the font Herdr's settings name, they are in JetBrains Mono, as the terminal is.
  - A numbered set has `⤢ Read all 3` beside ▶ Run all: a dialog over the window with every step in order and how each last went, plus Copy all and ▶ Run all. In the grid's short row of cards a single card opens the dialog too.
  - Opening or closing either runs nothing, the keyboard starts on Hide or Close, and Copy and ▶ Run use the text you read. A card or set that already ran clean still asks before it runs again.
  - If the agent posts other steps while the dialog is up, it says so and offers no Run. Share mode hides both.

### Resume and sleep

- **Resume an agent that crashed** (config `resume_rows`, off until you turn it on): when a Claude or Codex goes without being closed (a crash, a kill, a restarted Mac) and leaves its terminal at a shell prompt, its space's tray keeps a dashed row, `↻ Resume <name>`. One press types that agent's own resume command into the same terminal.
  - The row says when it ended and how long the session is (`ended 4 min ago · 86 turns`). Look at the length first, since a long session may re-read a lot against your plan limit. A turn here is one reply or tool call; Codex doesn't report it.
  - It waits two minutes after the agent went, `✕` drops it, and it goes by itself after a day. The kit looks at the terminal again at the press and types nothing unless it runs only its shell.
  - A Claude you leave yourself (`/exit`, ctrl-d) leaves no row with the Claude Code hooks installed. Neither does a Codex you quit: the kit looks for the goodbye Codex prints in its terminal, once, when the two minutes are up. Agents on other machines, and other programs, get none.
- **Put a finished Claude to sleep** (config `sleep_wake`, off until you turn it on): hover a finished Claude Code agent's card and press `☾ Sleep`. The kit types `/exit` into its terminal, which ends the session and gives its memory back; its tab stays. Claude Code on this computer only, and nothing sleeps by itself.
  - Its space's tray keeps a `☾ Wake <name>` row, with when it went to sleep and how long the session is. One press types `claude --resume` into the same terminal, and the same conversation comes back. Wake types nothing unless the terminal runs only its shell.
  - The row stays until you wake the agent or press its `✕`, and a Herdr restart keeps it (`~/.config/herdr-kit/sleeping.json`). A Claude idle for an hour has lost its prompt cache anyway, so waking it costs about what answering it cold would.
  - A press is refused, with the reason in a notice, while the agent is working, is waiting on you, has background work running, has open Run or Ask cards, has text typed in its prompt, or belongs to a group an add-on is running.
  - Claude Code's dim suggestion in an empty prompt isn't typed text, but the screen shows both alike. The prompt tap (next) tells them apart; without it, a prompt showing a suggestion is refused as typed text.
- **Prompt tap** (with the hooks): a small Claude Code hooks module, `claude/prompt-tap`, that records for each session in a Herdr terminal whether a person has text in its prompt box and which dim suggestion the box shows, in `~/.cache/herdr-chat/prompt/<terminal>.json`. It writes only when that changes.
  - Install links it into `~/.claude/skills/herdr-prompt-tap`, where Claude Code loads it, and the gallery plugin brings it too; restart Claude sessions to load it.

## The grid and title bars

- **A grid view** (`cmd-shift-g`): the current space's agents tiled, with a spotlight for one at a time. The strip's way out always reads `▣ leave grid`, never the glyph alone (`◎ focus` beside it is focus mode), with the key in its tooltip.
  - The grid shows agents only. A tile whose agent has other terminals in its tab (a Run card's, a log, any split) says so on its header, `▶ 2 terminals · Open`, and that button, a Tab stop that Enter presses too, opens the focus view on the agent with them showing. `· 1 running` means a Run is going in one of them; a Run in another tab doesn't count.
  - The button's tooltip names those terminals (only the count in share mode) and the view key.
  - In a narrow tile the header gives up its other words first, and no more than it must, so the button stays whole: the count of cards on the rail, the hint, the question, the extra Run buttons, then shorter names. At about 300 px wide the button reads `▶ 2 · Open`, and the program's icon goes too.
  - The folder shows as much of its end as fits, `…/code/kit`, then `…/kit`, and goes when that has no room.
  - Narrower still, down to 190 px, the button reads `▶ 2`, how the last Run went moves to the tooltip of `▶ Retry`, the pin's mark to the tooltip of `⋯`, and last of all the agent's name to the tooltip of `Needs you`. The state always keeps its glyph and its word.
  - For 0.3 seconds after the grid or the focus view comes up, a click in the window does nothing, so a quick second click never presses a button that has just appeared. An earlier click still counts, and keys are never held back.
  - Under a spotlight the space's other agents are a row of cards. One with Run cards shows the first that hasn't run clean (a numbered set with its ▶ Run all) and counts the rest, `+2 more on the rail`. An arrow at the row's left or right end points at a waiting agent only while its card is scrolled out of view.
  - The row is as tall as its tallest card needs, 104 to 329 px, and the pointer never changes that. A card without a Run card leaves out words (how long, its last words, a badge that isn't a link) where the buttons the pointer adds need the room, so no card is cut off at the bottom.
- **A full-screen program's title bar takes its colour**: with Panes on `One sheet` or Pane corners on `Square` (Settings, Look), the header over a program such as btop or vim is filled with that program's own background, so the two read as one surface.
  - Its words are recoloured to read at 4.5:1 or better on it, and a needs-you or done pane keeps its glyph, word and line.
  - Herdr gives a header that colour only on square panes, and only while one solid colour covers the program's screen. Otherwise the header keeps the theme's fill.
- **A `⋯` menu on every title bar**: a pane's header in the focus view and a tile's in the grid end in `⋯`, always there. Pointing at a title bar changes nothing on it, so no button moves under the pointer. With little room, a split pane's gives up its other words first, so its Run button stays whole.
  - A click on `⋯`, or `enter` on it, opens a small menu below it. It starts with snooze for 15 minutes, for an hour or until done (or end the snooze, or unsettle).
  - A pane's goes on with split right, split down, zoom and, set apart at the end, close. A tile's has pin, spotlight and open in the focus view.
  - The arrows and `tab` move through it, `enter` picks, and `esc` or a click elsewhere closes it.

## The spaces list

- **A spaces list that fits the narrow sidebar** (`kit-spaces`, Herdr's own spaces list adapted). Each space's avatar is its coloured letter, or the repo's own icon (`favicons` and `space_icons` in [Config](settings.md#config)), and carries the state of its most urgent agent, any agent Herdr tracks.
  - A ring in the scene's needs-you colour with ✋ means one needs you, a blue ring with ✓ that one is done, a dashed ring that one is working, and a dimmed tile that they're all idle.
  - Under each name, a 24-bar line shows the space's Claude Code turns per hour over the last day, the current hour bright. It comes from config `activity_command`, read every 3 minutes, and is off until that is set. Hover a bar for its hour and count. A space with no turns today dims and reads `quiet today`.
  - Its glass, edge and letters take the scene's colours, and the current space has an accent bar.
  - As the sidebar narrows, a row gives up its activity line first, then its ahead/behind counts, then its repo and branch, and cuts the space's name only after all are gone. Below 160px it turns into a rail of each space's avatar and state, with the name on hover.
  - On Herdr's newer layout (`look.base` in [Config](settings.md#config)) it draws the sidebar's top and foot too: a button that folds the sidebar to the rail and opens it again, or hides it (Sidebar button in [Settings](settings.md#in-herdrs-settings), Look; the tab bar then has a button that brings it back), Search or run, the machine you're on with Herdr's machine menu behind it, and Settings, with a dot when a Herdr update is ready or available. Hovering the button says which.
  - A row you drag wears a dashed outline, and a line shows where it will land.
  - Every space, machine and button in it has a spoken name with its state ("garden-log, needs you, current space"). So has the tab bar: each tab ("docs, done, snoozed"), its ✕ ("Close docs") and each button ("Files panel, open"). In share mode a spoken name is the placeholder on screen.
- **A tab you drag shows where it will land** (`kit-tabs`, the tab bar). It wears a dashed outline, and a line at the side of another tab marks the place. Let go off the tabs and nothing moves.
- **Tabs that don't fit are counted** (`kit-tabs`, the tab bar). `‹ 2` at the left and `3 ›` at the right say how many tabs are out of view on each side.
  - When one of them needs you, the count says so, with the needs-you glyph, its outline and the words `1 needs you`. A snoozed one doesn't count, as on its tab. In a narrow window the words move to the count's tooltip and the glyph stays.
  - A click on a count lists those tabs with their states in words. The arrows and `tab` move through the list, `enter` or a click goes to a tab, and `esc` closes it.
  - The tab you're on comes into view whenever it changes. Scroll the bar yourself and it stays where you put it.
  - In share mode the list shows the same placeholders as the tabs.

## Jump, the key sheet and share mode

- **Jump to an agent by name** (`cmd-shift-k`): a picker listing every agent in every space with its space and state, a glyph and a word: ✋ waiting, ✓ done, ● working, · idle, ✓ settled, ■ stopped without finishing. Up and down move, Enter goes to that agent (a spotlight in the grid, Herdr's focus otherwise) and Esc closes.
  - Type to filter: a name's start, then a word's start, then any run of letters, then letters in order. A space name matches too, and several words must all match.
  - Each row has a spoken name with its state and space ("docs, done, garden-log"), and the selected one is marked for a screen reader. So have the words you typed ("Typed: doc") and "no agent matches".
  - **Past sessions too**, once `past_sessions_command` in [Config](settings.md#config) names a command that lists them (off until then). Closed Claude Code and Codex sessions show under the open agents with their project and age, and filter as you type. After a pause in the typing a full search (`past_search_command`) adds the ones that only talked about it.
  - Enter on a past session's `↻ resume` row opens a tab in its folder with it resumed. The row says how many turns it has first, since a long one reads a lot against your plan limit, and a first click only selects it.
  - A `☰ saved` row is too old to resume, and Enter opens its saved page (`past_page_command`). Sessions a coordinator started stay out unless you type their name.
- **The key sheet** (`cmd-.`): a dialog that lists every key binding as macOS keycaps (⇧⌘K), read live from Herdr, so an add-on's or an overlay's keys show too. Type to filter by word, key or section; each arrow press scrolls a row or more, page keys most of a window; `cmd-.` again or `esc` closes it.
  - It runs from the kit's own keys (in plain words, as in the table in [Keys](keys.md)), then the rail's keys while it has the keyboard (from the list the rail itself reads), then Herdr's own, also in plain words, grouped as in its help list (spaces, tabs, panes, agents, terminal, window). Two keys for one action share a row.
- **Share mode** (`cmd-shift-h`, or the strip's `◍ share` button): hides names for a screen share, a screenshot or a demo video. While it is on the strip button reads `◍ sharing` and placeholders stand in for anything that could name a client or a project.
  - **Herdr's status bar and notifications are masked too.** The bar at the bottom left says `Another computer` and `branch hidden`. Herdr's note about an agent says `Agent 2 needs you` and its space's placeholder. Any other note says only what kind it is (`A warning came in`) and that its words are hidden, and a click on it still does what it did.
  - **Notifications need a restart first**: a new mod, `kit-toast`, draws them, so they are masked once Herdr has restarted after the update that brought it. A layout that names another mod for them keeps that one, unmasked.
  - **Closed or off while sharing**, each with a note or a row that says why: the Files and Changes panels (what was open comes back when you stop), renaming a tab by a double click, and Rename and the worktree rows in the menu a right-click opens on a tab or a space.
  - **Not masked**: what a terminal or a README tab itself shows, and the parts of Herdr that a layout can't replace or that hold a name only now and then:
    - the command palette (names you gave a layout or a theme) and Herdr's Settings (your machines);
    - the box Rename opens from a key, the palette or a terminal's right-click menu, and that menu's `Send back to …` row;
    - the worktree dialogs in the `+` menu, `Add machine`, the `Go to…` picker behind the sidebar's search button, a sub-agent's peek window, and what Herdr asks before it closes something;
    - on Herdr's newer layout (`look.base`), the machine menu at the sidebar's foot, which is Herdr's own and lists your machines by name. Its button says `Another computer`, and that the menu shows names.
    - An overlay's or add-on's own dialogs are up to it. The `◍ sharing` button's tooltip says that Herdr's own menus and boxes may still show names.
  - Agents are `Agent 1`, `Agent 2` ... in rail order (so they stay put), spaces are `space A`, `space B` ... in the order they first appear (one with no agent takes a letter after them), and tab pills are their agent's placeholder or `Tab N`.
  - Masked on a card: its name, the hint line (ticket, PR state, add-on badge and its link), PR numbers and links, the question or permission it asks, a done agent's closing question and reply peek, a working agent's tool line, and each ask's text. Run cards hide their labels, commands and previews; ▶ Run and Copy still use the real command.
  - The sidebar's spaces list shows the same placeholders, each avatar with its space's letter in its own colour. The repo, branch, ahead and behind counts and repo icons go, other machines are `machine 1`, `machine 2` ..., and Copy still copies the real login command. The state rings and glyphs, the activity line and the machine warnings stay.
  - Masked elsewhere: plan file names and next-task tooltips, add-on rows, the pane header's name and folder path, the clone's path in the update dialog, the folder over a README tab, the jump picker's rows, an add-on button's tooltip, text of your own that a key types and a name you gave a layout, an add-on or a theme (on the key sheet), and the names, Run labels and paths in the kit's toasts.
  - Kept: state colours and glyphs, counts, timers, context meters, the strip's counts and the number on a card's ask badge, so the window still demos.
  - Cards don't expand while sharing (an open card shows questions, commands and screen text), so a click jumps to the agent.
  - The jump picker matches the placeholders (`agent 2`, `space b`), never a real name, so filtering can't leak one; `claude 2`, the older placeholder, still finds `Agent 2`. Past sessions are listed as `Past session 1` with no project, and the full search is off.
  - It is off after a Herdr restart unless config `share_mode` is `true`. The Discord away card and the decisions log are not on screen and are unaffected.

## Scenes

- **Eighteen scenes**: Tatooine, Endor, Hoth, Dagobah, Coruscant, Bespin, Naboo, Scarif, Kamino, Mustafar, the Asteroid Belt, Small Moon, Lothal, Crait, Yavin 4, Hyperspace, Kessel and Utapau. Each has a night and a day picture, a theme pair, glass panels, and its own needs-you colour and glyph.
  - The picture shows through the tab bar, sidebar and status bar, and every word on them reads at 4.5:1 or better over any picture (`look.glass` in [Config](settings.md#config)). `cmd-shift-.` and `cmd-shift-,` step through the scenes.
- **Picking a scene** (`cmd-shift-s`): the picker lists every scene beside a large preview of the selected one, by night and by day, with a sample terminal, a waiting agent and a done one in that scene's own colours. Your scene changes only when you press Enter or **Use this scene**; Esc or **Cancel** leaves it as it was.
  - Type to find a scene by name: every letter goes to the search box, and none changes a setting. Up and down move through the list, and Tab (or a click) reaches the star, **Night** and **Day** (which look the list's pictures show) and the settings rows below.
  - The star makes a favorite: favorites list first, in the order you starred them, and stay between restarts (`~/.config/herdr-kit/scene-favorites.json`).
- **Light and dark**: every scene has a light look, so there are eighteen light themes too. The scene picker's **Appearance** row chooses `Follow Mac`, `Light` or `Dark`. The strip's scene button shows ◐ while following the Mac, and ☀ or ☾ otherwise.
  - It's Herdr's own setting (Settings > Look > Appearance, where Follow Mac is called System), so it covers every Herdr layout, and the kit changes it only when you click.
- **Rotation**: off until you turn it on in the picker's **Rotate** row: hourly, every 4 hours, daily at 5:00, or an interval of your own (`rotate_minutes` in [Config](settings.md#config)). It steps through the eighteen scenes in order, and picking one yourself restarts the interval.
  - The needs-you colour changes with the scene. A change that's due waits while an agent needs you and you haven't looked at it yet, while a rail card or the picker is open, and while another layout is shown.
- **Colour-blind safe**: needs-you is orange (or the scene's own warm hue), done is blue, never red against green, and every state also carries a glyph or a word. By day a terminal's red and green words (green is a blue here) differ in lightness as well as in hue, and every terminal colour reads over the scene's picture.
