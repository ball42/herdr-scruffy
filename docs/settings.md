# Settings

## Opt-in extras

Everything here is off by default. Turn them on in `~/.config/herdr-kit/config.json` (see [Config](settings.md#config)).

| Switch | What it does | |
| --- | --- | --- |
| `readme_tabs` | Keep a README tab first in every space whose repo has one | available |
| `auto_spotlight` | Spotlight an agent in the grid when it newly needs you | available |
| `addons: ["kit-jira"]` | Jira status on each agent named after a ticket (see [Jira tickets](jira.md)) | available |
| `dock_badge` | How many agents need you, on Herdr's Dock icon | available |
| `pr_status` | Look up each agent's PR with `gh` and show its state on its rail card (and ready PRs on the strip); set `pr_status` to `true` in `config.json` | available |
| `usage_meter` | Show the 5-hour and weekly usage meter on the strip; set `usage_meter` to `true` in `config.json` | available |
| `run_cards` | Run buttons for commands Codex asks you to run | [Codex CLI setup](codex-antigravity.md#run-cards-in-codex-cli) |
| `deck` | Publish agent counts, asks, approve prompts and usage to `http://127.0.0.1:<deck_port>/state` when `deck` is `true` — the core publishes the state, but the Stream Deck plugin that reads it is not in this repo | plugin not in this repo |
| `discord_webhook` | One Discord card per stretch away: who is waiting and what they asked, then each agent that finished, with its time, branch and, for Claude and Codex, the first line of its last reply. It is edited in place. When you're back it turns to done's colour and says `✓ Back at 14:31`, keeping who waited (on what, and for how long) and who finished, so it reads as a record rather than a call. Set `discord_webhook` to your webhook URL in `config.json` | available |

## Config

`~/.config/herdr-kit/config.json` holds these keys. `install.sh` creates the file from `config.example.json` only when it's missing, so add a new key by hand if your file is older. Most keys apply within 10 s of a save. `poll_ms` and `run_cards` are read when Herdr starts, so restart Herdr after changing them; `addons` and the `jira_` keys need `./install.sh` rerun, as their rows say.

| Key | Default | What it does |
| --- | --- | --- |
| `discord_webhook` | `""` | Discord webhook URL for the away card, which uses the name and picture you gave the webhook in Discord; set it to your webhook URL to turn Discord on, or leave it empty to turn it off. |
| `alert_colors` | `{}` | Your own needs-you and done colours, over each scene's. `{"needs": {"dark": "#ffd84d", "light": "#8a6a00"}}` sets needs-you everywhere (night and day themes need different colours to stay readable; one `#rrggbb` sets both); `{"done": {"dark": "#58a6ff", "light": "#0969da"}}` sets done per mode; `{"scenes": {"hoth": {"needs": "#ffe5de"}}}` sets one scene, and beats the global entry. A colour is `#rrggbb`, or `{dark, light}` for night and day themes. Edits apply within 10 s; a bad value is skipped and named on the strip, and `./install.sh --check` warns when a colour is hard to tell from done with deuteranopia. The kit's own parts follow it (rail, tabs, pane headers, grid, strip and scene picker); Herdr's own needs-you label and dot keep the scene's colour, which the theme file sets. |
| `alert_arrow` | `"scroll-switch"` | When an agent needs you and you haven't looked, an arrow at the rail's top or bottom edge (◀ or ▶ in the chip row, and in the grid's row of cards under the tiles) points at it and flares with its card: top when the card is above the one you're in, bottom when it's below (in the grid's row, left or right of the spotlight's place). Clicking it: `"scroll-switch"` scrolls the rail to the card and switches to that agent, `"scroll"` only scrolls to it and flares it, `"switch"` only switches. Edits apply within 10 s; a bad value uses the default and is named on the strip. |
| `away_seconds` | `120` | No input for this long counts as away. |
| `grace_seconds` | `60` | A blocked agent waits this long before it reaches Discord. |
| `done_min_seconds` | `180` | Turns this long or longer join the card. |
| `poll_ms` | `2000` | How often the strip re-reads Herdr. Read when Herdr starts. |
| `deck_port` | `47651` | Local port on `127.0.0.1` where `deck` posts state for the Stream Deck plugin (the plugin is not in this repo). |
| `deck` | `false` | Set to `true` to post agent counts, asks, approve prompts and usage to `http://127.0.0.1:<deck_port>/state`; the core publishes the state, but the Stream Deck plugin that reads it is not in this repo. |
| `auto_spotlight` | `false` | Spotlight an agent when it newly needs you. |
| `away_toast` | `true` | Show the "while you were away" toast on return. |
| `activity_command` | `[]` | The command behind the spaces list's 24-hour activity line, as a list: the program, then its arguments, with `{day}` replaced by a date (`YYYY-MM-DD`). It must print that day's Claude Code turns as JSON, `{"projects": [{"slug": "<the project's folder name under ~/.claude/projects>", "turn_times": [<epoch seconds>, ...]}]}`. It runs every 3 minutes for today, and once a day for yesterday, on this computer's spaces only. Empty, no line is drawn. Edits apply within 30 s. |
| `past_sessions_command` | `[]` | Lists closed sessions in the jump picker (`cmd-shift-k`), under the open agents. The command that prints your recent sessions as JSON, as a list: the program, then its arguments. The shape is in [Past sessions](addons.md#past-sessions). It runs once each time the picker opens, on this computer. Empty, the picker lists open agents only. These three keys apply within 30 s, and a first argument may start with `~/`. |
| `past_search_command` | `[]` | A full search of past sessions, with `{query}` where the typed words go, printing the same JSON. It runs once the typing pauses, from three letters on. Empty, only the recent titles are matched. |
| `past_page_command` | `[]` | Opens the saved page of a past session that can't be resumed any more, with `{id}` where its session id goes. Empty, those sessions aren't listed. |
| `favicons` | `true` | The sidebar's spaces list draws a repo's own icon as its space's avatar: the first of `favicon.svg`, `favicon.png`, `favicon.ico`, `icon.svg` and `apple-touch-icon.png` in `public/`, `static/`, `app/`, `src/app/`, `web/` or the repo's root, then the best match among the files git tracks anywhere else in the repo (those names, `icon.png`, `icon-192.png` and the like, then an Xcode `AppIcon`; never one under `node_modules/`, `vendor/`, `tests/`, `templates/`, `examples/`, `docs/`, `dist/` or `build/`). It's copied (as PNG, except SVG) into `~/.config/herdr-app/favicons/`. This computer's spaces only. `false` keeps the coloured letters. Edits apply within 30 s. |
| `space_icons` | `""` | A JSON file of your own that names icons for the spaces list, ahead of what `favicons` finds: `{"~/code/site": "site.svg"}`, a repo's folder to an icon file. Either may start with `~/`, and an icon file may be relative to the JSON file's folder. A worktree takes its main checkout's icon. A repo it doesn't list, or whose icon file is missing, uses its own. Needs `favicons` on. A changed path applies within 30 s, an edit to the file within about 5 minutes. |
| `gh` | `""` | GitHub CLI for PR state (`pr_status`). Unset, it tries `/opt/homebrew/bin/gh` (Apple silicon), then `/usr/local/bin/gh` (Intel). |
| `focus_max_minutes` | `120` | Minutes after which focus mode turns itself off. |
| `share_mode` | `false` | `true` starts Herdr with share mode on (names hidden). Otherwise it is off after every restart. |
| `rotate_minutes` | `0` | A scene rotation interval of your own, in whole minutes from 5. The scene picker's Rotate row then offers it beside Hourly, Every 4 hours and Daily. Changing it turns it on; a later choice in the picker wins. `0` is none. |
| `update_check` | `true` | Look for a newer version when Herdr starts and every 3 hours, by fetching from the clone's git remote, and show the strip's update button when there is one (see [Updating](install.md#updating)). `false` stops the fetches and hides the button. Edits apply within 10 s. |
| `cache_cold_minutes` | `5` | Minutes after a Claude's turn ends before its card shows the "cold" mark (its prompt cache has expired). `0` turns the mark off. |
| `resume_rows` | `false` | Offer to start a Claude or Codex that crashed or was killed again, with a `↻ Resume` row in its space's tray on the rail. Needs the Claude Code hooks (and the Codex hook for Codex). Edits apply within 10 s. |
| `readme_tabs` | `false` | Keep a README tab first in every space whose repo has a README. |
| `dock_badge` | `false` | Put the number of blocked agents (snoozed ones aside) on Herdr's Dock icon badge, cleared when none is blocked. Turning it off clears the badge. macOS only; edits apply within 10 s. |
| `usage_meter` | `false` | Set to `true` to show the 5-hour and weekly usage meter on the strip (and publish it when `deck` is on). With it on, the kit's status line keeps the readings in `~/.cache/herdr-chat/claude-limits.json`, never lowering one within the same 5-hour or weekly window. The footer draws a meter per provider where it has room: Claude, Codex (from a live Codex session) and, while an Antigravity pane is open, Antigravity's weekly limit ("wk 38%", "Antigravity —" until the first reading). The Antigravity meter runs `agy usage --json` (found on PATH, then `~/.local/bin`, then Homebrew's; it costs no model quota but takes about 5 s of network) when the pane first appears and every 5 minutes after, one run at a time with a 20 s limit. A failed run keeps the last reading, and the tooltip says when it was read. On the narrowest strip (the icons level) the words "Claude", "Codex" and "Antigravity" give way to Herdr's own program icons (Codex's without its white tile), and each meter shows only its tighter reading: a window past its warning (⚠), else the higher % of 5h and wk (a tie goes to 5h), so the figure closest to running out is never hidden. The tooltip keeps both. If the meters still don't fit, the ◍ share (while off) and ▦ grid buttons go first (both have keys), then the meter with the lowest %, never one past its warning and never the last one, its reading moved into the tooltips of those that stay. |
| `pr_status` | `false` | Set to `true` to look up each agent's PR with `gh` and show its state in the hint line, a link on open PR cards, and a `READY` count on the strip. |
| `run_cards` | `false` | Show Codex Run cards on the rail after configuring [the hooks](codex-antigravity.md#run-cards-in-codex-cli). Read when Herdr starts. |
| `run_log_pipe` | `""` | A command a finished run's record is piped through, given the log's name; set it to a command that prints the path it filed the log at, or leave it empty to write `~/.config/herdr-kit/runlogs/`. A run on another machine uses that machine's. |
| `run_popout` | `true` | When another mod offers to open Run cards ([addons.md](addons.md), Opening Run cards in another mod), show its button on the rail's `▶ RUNS` line. `false` hides it. Edits apply within 10 s. |
| `addons` | `[]` | Add-on mods to run (folder names under Herdr's `mods/`), each in a 0-px block beside the strip. Rerun `./install.sh` after changing it. See [docs/addons.md](addons.md). |
| `jira_url` | `""` | kit-jira: your Jira site, such as `https://acme.atlassian.net`. Empty leaves the badges and rows without a link. |
| `acli` | `""` | kit-jira: the path to Atlassian's `acli`. Empty tries `/opt/homebrew/bin/acli`, `/usr/local/bin/acli`, then `acli` on Herdr's PATH. |
| `jira_projects` | `[]` | kit-jira: the project keys to look up, such as `["ACME"]`. Empty looks up any name that starts like a key, so `GPT-4 notes` is asked about too, which costs one search per key the first time, then one search alone every 15 minutes while the name stays. |
| `jira_mine` | `false` | kit-jira: list your own tickets no agent is on, under the rail's agents. |
| `jira_mine_jql` | `assignee = currentUser() AND statusCategory = "In Progress" ORDER BY updated DESC` | kit-jira: which tickets count as yours for `jira_mine` (at most 20 are shown). |
| `jira_publish` | `true` | kit-jira: write the badge and row keys. `false` leaves them to another add-on that reads kit-jira's `kit.jira` key instead (see [docs/addons.md](addons.md)). |
| `look.glass` | `0.6` | How solid the glass tint over the sidebar, tab bar and status bar is (0..1). `false` keeps them solid. Edits apply within 10 s. |
