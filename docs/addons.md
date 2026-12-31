# Add-ons

An add-on is a Herdr mod that adds to the kit without the core knowing what it is. It publishes data through a few shared keys. `herdr-signals` and `kit-rail` draw that data when it is there, and draw nothing for it when it isn't. The core holds no add-on's logic, words or tools.

The pure helpers are in `herdr/mods/herdr-signals/addons.js`. A mod can't import another mod's folder, so an add-on uses the key names as literal strings.

## Running an add-on

1. Put the mod in Herdr's `mods/` folder (`~/.config/herdr-app/mods/<name>/`).
2. List its folder name in `~/.config/herdr-kit/config.json`:

   ```json
   { "addons": ["kit-example"] }
   ```

3. Rerun `./install.sh`. `scripts/make-layout.js` gives each add-on that is both listed and present under `mods/` one block in the `scruffy` layout:

   ```json
   { "id": "addon-kit-example", "type": "block", "size": { "px": 0 }, "content": { "mod": "kit-example" } }
   ```

The block is a sibling placed right after the strip's `herdr-signals` block, inside the strip's own row. A listed add-on that is missing from `mods/` is skipped, and the layout still builds.

herdr-signals reads add-on data only while `addons` lists at least one add-on, and only data stamped since herdr-signals started (see Freshness).

### Config keys

An add-on that reads its own keys from `~/.config/herdr-kit/config.json` lists them in `config-keys.json` in its folder, a JSON list of names:

```json
["example_folder", "example_minutes"]
```

The strip names any key that neither the core nor such a list knows. herdr-signals reads the list of every mod under Herdr's `mods/`, listed in `addons` or not, and only when the config has a key the core doesn't know. An overlay lists every key it adds to the config, also the ones only its scripts read, in one of its mods. A list that isn't a JSON list of strings turns the check off for every key outside the core's.

### Runtime facts (spiked 2026-11-12, Herdr 0.1.15)

- **The block is not `hidden`.** A block with `hidden: true` never starts its mod: no `init`, no timers and no `setShared`. A visible `px: 0` block starts its mod normally. It goes beside the strip, not under the root, so the 0-px block doesn't add a divider to the root row.
- **Mod commands carry no value.** A mod receives a command only as a string (`nextCommand(): Promise<string>`), so a keys.json action can't pass an argument. A button's id therefore rides in the command's name: `herdr-signals.press-<id>`.

## The shared keys

| Key | Written by | Shape |
| --- | --- | --- |
| `kit.addon.badges` | the add-on | `{ at: number, items: { [address]: Badge } }` |
| `kit.addon.rows` | the add-on | `{ at: number, items: Row[] }` (at most 20 kept) |
| `kit.addon.buttons` | the add-on | `{ at: number, items: Button[] }` (at most 4 kept) |
| `kit.addon.guestButtons` | a running mod `addons` doesn't list | `{ at: number, items: Button[] }` (see Strip buttons from an unlisted mod) |
| `kit.addon.grouped` | the add-on | `{ at: number, items: { [address]: string } }` |
| `kit.addon.stopped` | the add-on | `{ at: number, items: { [address]: { since: number } } }` |
| `kit.addon.press` | herdr-signals and kit-rail | `{ id: string, at: number }` |
| `kit.addon.since` | herdr-signals | `number`: when it started (see Freshness) |

Every `at` is epoch ms (`Date.now()`).

```ts
type Badge = {
  text: string;                       // replaces the agent's hint line
  short?: string;                     // 1 to 40 characters, such as "PROJ-12 In Progress": the Discord card
                                      // names the agent "name (short)", and the deck key shows it on top
  url?: string;                       // http(s); a click on the hint line opens it
  tone?: "bright" | "dim";            // bright for work in flight; dim (the default) otherwise
  action?: { id: string; tip: string }; // a right-click on the hint line presses `id`; `tip` is its tooltip
};
type Row = {                          // work no agent is on, or a summary of the add-on's own
  id: string; text: string; sub?: string;
  url?: string;                       // a click opens it
  press?: string;                     // a click presses this id instead
  side?: string;                      // 1 to 40 characters on the right of a `top` row, such as "1h 5m"
  top?: boolean;                      // true: a card above the rail's agents
  needs?: string;                     // a mark of 1 to 4 characters, such as "✕": a `top` row asks for the needs-you look
  lines?: Line[];                     // under a `top` row, one slim line per agent (at most 20 kept)
};
type Line = {                         // an agent the row stands for
  address: string;                    // its terminal; a click opens that tab
  text: string;                       // its name
  sub?: string;                       // where it works, such as a repo
  since?: number;                     // epoch ms it started; the rail keeps the time running
};
type Button = {                       // a strip button
  id: string; glyph: string; label: string; tip: string;
  short?: string;                     // 1 to 40 characters: what a short strip shows instead of the glyph
  alert?: string;                     // 1 to 40 characters after the words, in the needs-you colour, such as "✋ 2"
};
```

`address` is the agent's terminal address, as in the model (`shared("herdr-kit").agents[].address`).

herdr-signals checks each value with `readAddon` every poll. A malformed entry is dropped whole, and the rest still show. Malformed means:

- the wrong type, or a missing or empty `text`, `id` or `glyph`;
- a `tone` other than `bright` or `dim`;
- a `url` that isn't `http(s)://`;
- an `action` without both `id` and `tip`;
- a badge's or button's `short`, a button's `alert` or a row's `side` that is empty, not a string, or over 40 characters;
- a `press` that is empty or not a string, a `top` that isn't a boolean, `lines` that isn't a list, or a `needs` that is blank, not a string, or over 4 characters.

A malformed line is dropped alone and its row stays: one without an `address` or `text`, with a `sub` that isn't a string, or a `since` that isn't a number above 0. A second line for the same `address` is dropped too, and so are the lines of a row without `top`.

A url must start `http://` or `https://` and hold no whitespace or control characters. The Stream Deck server applies the same rule, and both are tested against `tests/support/addon-urls.json`.

A badge for an address with no agent is ignored, and so is an address key `__proto__`. Rows and buttons with the same `id` keep the first. Past 20 good rows or 4 good buttons, the rest are dropped. Fields outside the shapes above are not copied.

## Freshness

Shared state is saved across restarts, and terminal addresses are reused, so a past session's badge could land on a different agent. To stop that, herdr-signals records when it started. It treats a key as empty when its `at` is missing, isn't a number, or is older than that start. Each key is judged on its own `at`. The start is in `kit.addon.since` (epoch ms), so an add-on can see that its last copy no longer counts.

An add-on must therefore:

- publish empty values (`{ at: Date.now(), items: {} }` or `items: []`) at init;
- publish each key at least every 60 s while it has data, with a fresh `at`, even when nothing changed. That also covers a restart where the add-on published before herdr-signals started;
- publish empty values when it gives up, for example when a tool it needs is missing.

A reload of herdr-signals (a save of one of its files) resets its start stamp too, so everything published before it is ignored from then on. Compare `kit.addon.since` with each key's last `at` every couple of seconds, and publish a key again when the start is later (and not in the future, which only a clock set back can make it): then nothing is missing from the rail for longer than that. An older core has no such key, so also republish well inside the 60 s: every 15 s is a good cadence.

## What the core draws

- **Badge:** the Discord away card names the agent `name (short)` when the badge has a `short`. The agent's hint line shows `badge.text`, in the foreground colour when `tone` is `"bright"` and dim otherwise. With a `url`, a click on the line opens it. With an `action`, a right-click presses `action.id`, and the tooltip reads `Right-click: <tip>`. The grid places a new tile next to a placed tile whose badge has the same `url`. The Stream Deck's badge key shows the focused agent's badge and opens its `url` on a press. The deck gets at most 200 code points of `text`; a longer one is cut to 199 and ends in `…`. A `url` over 2,048 bytes (UTF-8) goes to the deck as none, so the key shows the badge but opens nothing. If the whole report would still be over the deck's 4,096 bytes, herdr-signals drops the badge's `url`, then the badge, before it clips agent names or the approve key's text; the counts always land. The key shows `short` on top and the text's first ` · ` part below it, or, without a `short`, the text's first two parts.
- **Rows:** under the rail's agents, under the heading `No agent on these`: `text`, then `sub` dimmed. A click presses `press`, or opens `url` when there is no `press`; such a row is a Tab stop named by its `text` and `sub`, and Enter does what a click does. A row with `top` is a card above the rail's agents instead, with `side` on its right. Put `top` rows first in `items`, so the limit of 20 never drops them. Rows are in the model as `rows`.
- **A `top` row with the needs-you look:** for something that is wrong and waits on the user, such as a service that is down. `needs` is its mark: the card gets the 2 px needs-you border a blocked agent's card has, and the mark is drawn before `text` in the same colour, so leave it out of `text`. Say what is wrong in `text` too (`Tide Table down`), since colour alone says nothing. It is a look and no more: the row doesn't flare, gets no alert arrow, and counts as no agent that needs you on the strip, the Stream Deck, the Dock or Discord. A row without `top` is drawn as usual, its `needs` ignored.
- **Lines under a `top` row:** `lines` names the agents the row stands for, usually the ones it groups (below), in the add-on's order. Each is one slim line: the agent's mark (the spinner while it works; `·` and the word `quiet` when it doesn't), `text`, `sub` and the time since `since`. A click, or Enter on the focused line, opens that agent's tab; in the grid it does what a chip does. The core leaves out a line whose agent isn't up, and one whose agent has a card on the rail (it needs the user, stopped without finishing, its card is open, or it isn't grouped), so list every live agent and let the core choose. Lines are no rows: they take no place in the limit of 20 and count toward nothing. Send `since`, not a time in words, so a line changes only when the agent does. Share mode shows `Agent 2` in place of `text` and no `sub`.
- **Buttons:** on the strip, after `◎ focus` and before the scene button. They show `<glyph> <label>`, or when the strip is short `short`, or the glyph alone without one, with `tip` as the tooltip. `alert` follows at every width, in the needs-you colour; give it a glyph, since colour alone says nothing. A click presses `id`. Share mode leaves out `tip`, but not `label`, `short` or `alert`: keep names out of those three, or change them while `shared("kit.share")` is `true`.
- **Grouped agents:** `kit.addon.grouped` names the terminals an add-on already summarises, each with the id of its group (1 to 40 characters). The rail leaves them out, except one that waits on the user, which keeps its card so it can be answered there. The strip's and the Stream Deck's counts leave them all out, so **the add-on must show how many of them need the user**, in a button's `alert` for instance. "Most urgent" goes to one only when nobody else waits. The Dock badge, the Discord card, the grid, the tab glyphs and Herdr's own notifications still include them. In the model, such an agent's row has `group`. An empty `items` puts every agent back.

- **Stopped agents:** `kit.addon.stopped` names the agents that ended their turn without finishing what the add-on expected of them, each with `since`, when the turn ended. Herdr calls such an agent done, so nobody is asked. The core then treats it as one that needs the user, from `since`, wherever it shows that: the rail (a grouped agent's card comes back), the tab glyphs, the grid, the Dock badge, "most urgent" and the Discord card. The rail's card has its own mark and words: `■`, `stopped without finishing, 6 min ago`, its last words, a reply box, **Open** and **Leave it**. Leave it settles the agent (`kit.settle`): it is put away until its next turn. In the model its row has `stopped: { since, words }`, null once it works again or was left alone, so an add-on counts what it shows from that. Only an agent Herdr calls done or idle can be stopped; the core ignores the rest. **The add-on decides, so it must be sure:** wait a few minutes after the turn ended, and leave out an agent whose row has `background` above 0, since what it left running will wake it.

## Presses

A press sets `kit.addon.press = { id, at: Date.now() }`. It comes from four places:

- a strip button click;
- a click on a row that has `press`;
- a right-click on a badge's hint line;
- the mod command `herdr-signals.press-<id>`. Bind it in Herdr's `keys.json`, for example `"cmd-shift-j": "herdr-signals.press-day"` for an add-on button with id `day`.

The add-on watches the key in `render` (every `setShared` re-renders every mod) and acts on a press whose `at` it hasn't handled yet. Shared state survives a restart, so an add-on should ignore a press from before it started. The ids are the add-on's own: the core only passes them along.

## Strip buttons from an unlisted mod

A mod that runs in a window of its own can put buttons on the strip with no entry in `addons`, no block in the layout and no `./install.sh` rerun. It publishes `kit.addon.guestButtons`, in the shape of `kit.addon.buttons`, every 15 s with a fresh `at`, and empty `items` when it has none or stops. A value from before herdr-signals started, or stamped more than 60 s from now, counts as empty, so a mod that quits loses its buttons within about a minute.

They are drawn after the listed add-on's buttons, up to 4 in all, and one whose `id` is already taken is dropped. Presses arrive in `kit.addon.press` as for any button. The key is separate because a listed add-on owns `kit.addon.buttons`, and each key has one writer: an unlisted mod never writes that one, and a listed one never writes this one. One unlisted mod can use it at a time.

## Past sessions

Not an add-on: three config commands let the jump picker (`cmd-shift-k`) list closed sessions from any tool that keeps them. `past_sessions_command` prints the recent ones, newest first, and `past_search_command`, whose `{query}` becomes the typed words as one argument, prints what a full search found, best first. Both print

```json
{ "sessions": [{ "title": "Fix the login page", "project": "site", "project_path": "/home/you/code/site",
  "session_id": "0f8e2b1c-0000-4000-8000-000000000001", "resume": "cd /home/you/code/site && claude --resume 0f8e2b1c-0000-4000-8000-000000000001",
  "turns": 41, "last_at": "2026-12-01T15:00:01Z", "fleet": false, "transcript": true }] }
```

- `resume` is never run. It has to end in `claude --resume <id>` or `codex resume <id>` with a UUID that is `session_id` (a `codex:` before it is fine); the picker then starts that program itself, in a new tab in `project_path`.
- `transcript`: the session's file is still there. `false` means it can only be read: Enter runs `past_page_command`, whose `{id}` becomes `session_id` and which opens the page itself. Without that command such a session isn't listed.
- `fleet`: another agent started it. It is left out until the typed words, three letters or more, are in its title.
- A session whose id an open agent has is left out. A command that fails, takes over 15 s (30 s for a search), or prints anything else is said in the list's heading; the open agents still work.

## Opening Run cards in another mod

A mod that shows commands its own way can offer to open an agent's Run cards. The rail then draws a button, `⤢ <label>`, on that agent's `▶ RUNS` line, and a click asks the mod to open them. The mod needs no block in the layout and no entry in `addons`, only to be running.

| Key | Written by | Shape |
| --- | --- | --- |
| `kit.addon.runOpen` | the other mod | `{ at: number, label: string }`, the label 1 to 40 characters; the button cuts a long one, so keep it to a word |
| `kit.run.open` | kit-rail | `{ at: number, address: string, ids: string[] }` |

- **The offer.** Publish `kit.addon.runOpen` every 15 s with a fresh `at`, and set it to `null` when the mod stops. An offer from before herdr-signals started, or stamped more than 60 s from now, is none, so a mod that quits loses its button within a minute.
- **When the button shows.** While an offer stands, config `run_popout` isn't `false`, share mode is off (the other mod would show the real commands), and the agent has two or more Run cards that aren't dismissed. Run cards need config `run_cards` on.
- **The request.** `ids` are the shown cards' ids, in the rail's order: open cards and numbered sets first, the ones that ran clean last. It carries no label or command. Read the cards from the model by `address` and `id` (`runs`, below), since a card can go between the click and the read. A card without an id is left out, so `ids` can hold fewer than the rail shows. Act once on each `at`, and ignore a request from before the mod started, since shared state survives a restart.
- **Share mode.** The rail can hide its button but can't close your view. Close it, or hide the commands, when `shared("kit.share")` turns `true` while it's open.

One mod can offer at a time (One writer per key).

## Running a command from an add-on

An add-on that runs a command of its own (a step it lists, a button of its own) can use the same script as `▶ Run`, from its copy of `look.js`, and read how it went from the same files. Nothing is sent to an agent, and nothing shows on the rail.

```js
import { runArgv } from "./look.js";
const argv = runArgv([{ id: "a1b2c3d4e5", label: "Install the notes check", command: "bash install.sh" }], folder, { record: "notes-r12", pipe: shared("kit.runLogPipe") });
run("tab.new", { name: "Install the notes check", argv, focus: false });
```

- `record` names the run's files: `~/.config/herdr-kit/runstate/<record>-<id>.json`, one per step with an `id` (1 to 16 of `a-z0-9`). It must start with a letter and hold a dash (`RECORD_NAME` in `look.js`), so it is never an agent's terminal id: a name that isn't one writes no files. Pick one per thing you run, such as your mod's word and the item's.
- Each file is `{state, exit, terminal, at, label, rest?, log?}`: `running` (its `at` is when it began, in seconds), then `done` with its exit code or `skipped`, with the step's whole `label`. `terminal` is the Herdr terminal the run is in, so a file that still says `running` once that terminal is gone is a run that was stopped: the add-on decides that, since the core never does for a record name. `log` names the kept output once it ends. Read a file with `readRunState`'s rules: a torn or odd one is "not known".
- Steps run in order in one shell and stop at the first failure, as a numbered set of Run cards does. `pipe` is config `run_log_pipe` (`kit.runLogPipe`); without one the output goes to `~/.config/herdr-kit/runlogs/`.
- Where it runs is the add-on's choice: a tab of its own (`tab.new` with `argv`), or a split under a pane. To run under an agent and tell it how it went, use `runCard` instead.
- These records never show as Run cards, never raise the toast for a result that reached no agent, and are never marked stopped by the core (`tests/run-cards.test.js`).

## What an add-on reads

The model, `shared("herdr-kit")`, gives each agent in `agents[]`:

- `address` and `name`;
- `rawHint`: the names file's hint, before PR state or a badge replaced it;
- `pr`: `{ number, url, state, draft, review, checks }` or null, so a badge can fold PR state into its text;
- `session`: the Claude Code or Codex session id from the names file, or null (any other agent);
- `background`: how many background tasks and timers a Claude's ended turn left running, which will wake it again (0 while it works, for other agents, and for a Claude Code too old to say);
- `stopped`: `{ since, words }` while the agent is shown as stopped without finishing (What the core draws), else null;
- `badge`: what the core drew from this add-on last poll;
- `runs`: its Run cards, `{ id, label, command, step?, of?, state }`, the dismissed ones included. `step` and `of` are a numbered card's place in its set. `state` is its last run, `{ state: "running" | "done" | "skipped" | "stopped", exit }` and other fields that may change, or null before one; `exit` is the exit code once it's done. `stopped` is a run whose terminal was closed before it ended. Read-only, and it holds the real commands in share mode too, so check `shared("kit.share")` before drawing them.

Any mod may read `shared("space.icons")`, which kit-spaces writes beside `space.colors`: `{ [repo folder]: file }`, each local repo's icon as the spaces list draws it, a path under Herdr's home (`favicons/<hash>-<mtime>.svg` or `.png`) that `image()` takes as is. A worktree has its own entry. A repo with no icon isn't listed, and the value is empty while config `favicons` is `false`. It can be missing or a few minutes old, so keep a fallback. Read-only. Once a day kit-spaces removes the copies in `favicons/` that are named this way, are over a day old and belong to no repo in the spaces list, so a mod that puts its own copies there makes them again when they are gone.

**Notifications while sharing.** scruffy names `kit-toast` as the layout's root `toast`, which draws notifications as Herdr does. In share mode it can't tell whether an add-on's words hold a name, so it shows `A warning came in` (or the like, by `level`) and that the words are hidden; the click still works. To use another mod for notifications, set the root `toast` of `layouts/scruffy.json` to its name, or to `toast` for Herdr's own, which hides nothing; a rebuild keeps your choice.

An add-on may also read `shared("kit.here")`, which herdr-signals writes for the current theme: `{ here, hereFill }`, the bar colour and card fill the rail gives the agent in the focused terminal. Read it; never write it. `shared("kit.tones")` is the shown scene's alert colours, `{ scene, dark, light }`: `scene` is the scene key they were resolved for (a reader that pairs them with `kit.scene` ignores them while the two differ, as they can for one render after a switch), and each mode is `{ orange, blue, count, badge, ink }`: the needs-you colour (whatever its hue; the key keeps its old name), done, and the tones drawn with them, after config `alert_colors` ([Config](settings.md#config)) is applied. For a scene from an overlay's scene file (Overlays, Extra scenes), `kit.tones` also carries `full: { glyph: "layered", dark, light }`, that scene's whole tone set, so a drawing mod uses it instead of falling back to a core scene's. Read-only too. `shared("kit.railOrder")` is the rail's order, `"spaces"` or `"active"` (config `rail_order`, then the rail's button), and `shared("kit.railList")` the addresses the rail lists, in that order. Read-only. `shared("kit.alertArrow")` is config `alert_arrow` after checking (`"scroll-switch"`, `"scroll"` or `"switch"`): what clicking the rail's alert arrow does. Read-only.

Compute badges from the model you read now. A saved agent list can name a terminal address that now belongs to a different agent.

## One writer per key

Each key holds one value, so two add-ons writing the same key overwrite each other. Every key has one writer. Two add-ons can run side by side only when they write different keys: one writes `badges` and `rows`, say, and the other writes `buttons`. Neither may write the other's keys, not even the empty values at init. Anything else needs one add-on to own the shared key and merge the other's entries into it.

### kit-jira

`herdr/mods/kit-jira` is the add-on the kit ships ([Jira tickets](jira.md)). It writes `kit.addon.badges` and `kit.addon.rows`, never `buttons`, and it reads no presses. It writes nothing at all unless `addons` lists it.

It also writes its own key, `kit.jira`, on the same cadence:

```ts
type JiraFeed = {
  at: number;                                    // epoch ms, as above
  good_at: number | null;                        // epoch ms of the last search turn Jira answered in full; null before one
  mine_good_at: number | null;                   // epoch ms of the last "my tickets" search Jira answered (the rows); null before one
  tickets: { [key: string]: { status: string; category: string | null; summary: string } };
  keys: { [address: string]: string };           // each agent's ticket key, from the model kit-jira read
  badges: { [address: string]: Badge };          // what it would publish as kit.addon.badges
  rows: Row[];                                   // and as kit.addon.rows
};
```

With config `jira_publish` set to `false`, kit-jira writes only `kit.jira`. Another add-on can then own the badge and row keys, take Jira's entries from `kit.jira`, and merge in its own, so each key still has one writer. That add-on judges `kit.jira` by its `at`, as herdr-signals does. `at` moves on every publish, even while acli is failing (an expired login, an outage), and the tickets then keep their last statuses; `good_at` says how old those statuses are, and `mine_good_at` how old the rows are. The feed's `badges` and `rows` are plain. The ones kit-jira publishes itself end with `⟳ stale · Jira as of 14:02` once their search is over 10 minutes old, and a stale badge is dimmed.

## Overlays

An overlay is a folder outside the core that adds its own mods, Herdr settings, key bindings, config keys and picture or glyph overrides to an install, without forking. `install.sh` runs the overlay's script, and the overlay calls a few of the core's scripts directly. This section is the contract it relies on: a change to anything named here is a breaking change for overlays.

### The script

- **`HERDR_KIT_PRIVATE`** is the path to the overlay's script. Without it, install uses `private/install.sh` inside the clone. An overlay that holds the core as a submodule sets it to its own script and runs the core's `install.sh` with the user's arguments.
- **Modes.** Install runs the script with `bash`, given one argument:
  - `install`: last, after the core's links, config, layout, key bindings and Claude Code hooks, and before the numbered next steps. The script gets no `--verbose`, and its output prints as it is. Every core step that can fail has run by then, so a core that stops early never leaves the overlay's changes behind. When the script turns `run_cards` on, the core adds the card hooks right after it, on the same install. A non-zero exit stops install: it prints `overlay install failed` to stderr and exits 1, with the core's hooks already in.
  - `--check`: after the core's own checks, before the checkout line and the summary. The core reads the script's stdout once it exits and counts its lines with its own: a line starting `ok ` is an ok (printed only with `--verbose`, and dropped when it names exactly a path the core already reported as that overlay's override), a line starting `DRIFT ` is drift, named in the summary by the path after it (printed but not counted again when the core already reported that path as drift), a line starting `warn ` is a warning (always printed, and counted in the summary's warnings), a line starting `feature` and a tab joins the feature report (below), and any other line prints as it is. A non-zero exit counts as drift, so `--check` exits 1, even with no `DRIFT` line. The script still gets the one argument, `--check`, never `--verbose`.
  - `--uninstall`: after the core removes its hooks and key bindings, and before it removes the layout files and its own links in Herdr's home. The exit code is ignored. The core removes only links into its own `herdr/`. A link into the overlay's folder is the script's to remove: one it leaves stays, and the core prints how many did.
- **Feature lines.** `--check` ends on a report of the features that need something outside Herdr (`scripts/readiness.mjs`), and an overlay adds its own: `feature<TAB><state><TAB><name><TAB><what is known><TAB><next step>`, the last one left empty when there is nothing to do. The state is `working` (seen working in the last day), `off`, `missing` (something it needs isn't there), `stale` (last seen working longer ago) or `unknown` (this check can't tell); any other reads as `unknown`. Write them with `featureLine(feature(state, name, words, next))` from that file. They count in nothing and never change the exit code.
- **Hooks.** While the script exists, install behaves as `--hooks` unless `--no-hooks` is given, and it never asks. The update button sets `HERDR_KIT_UPDATE=1` for the `install.sh` it runs (the overlay's, when the overlay recorded its checkout), and an overlay passes it on by leaving it in the environment. With it set and no hook flag, install never asks: without an overlay script it keeps the hooks when the name hook or the scruffyherdr plugin is already in, and skips them otherwise. It comes as a variable, not a flag, so an overlay's `install.sh` that refuses unknown arguments still runs. Both card hooks are the core's: while config `run_cards` is on it adds `claude/card-hook.mjs` to Claude Code's settings and `codex/run-card-hook.mjs` to Codex's `hooks.json`, each with a 10 s `timeout`. An overlay that used to add its own takes its old entries out after the core returns, or each event runs two; in Codex's `hooks.json` the core does that itself (below).
- **The update record.** A core that is a submodule of the overlay's repo writes no install record. The overlay's script writes its own after its last step, with `bash core/scripts/update.sh record "$ROOT" main` (`$ROOT` is the overlay's checkout; `release` follows tags instead). Following `main`, the button names the new core pin's version, `↑ update v0.1.72`, or reads `↑ update your kit` when only the overlay's own parts changed. The dialog lists each core version between the two pins with its release notes, then the overlay's own commits (all but those that touch only the pin, `docs/` or Markdown) as `Your kit's own changes`; their subjects are shown whole, so write them for people. `bash core/scripts/update.sh changes <root> <from> <to>` prints the same list for any two commits of the overlay's checkout. A pin on a commit with no tag goes by the newest version under it; a move to such a pin falls back to the commit count, `↑ update (2)`. The record, `~/.config/herdr-kit/update-source`, means "this commit is installed": write it only on a run that is about to exit 0. An overlay that doesn't record should remove a record naming another checkout, or the button keeps offering that one: a submodule core leaves the file alone. A core that isn't a submodule replaces the record at the end of its install, or removes it when it has no git checkout to record. `--uninstall` removes the record, and `update.lock`, `update-state` and `logs/update.log` beside it.
- **The on-update hook.** `~/.config/herdr-kit/on-update`, an executable file or a link to one, runs once when an update started by the button or by `update.sh run` finishes or fails. Its stdin holds `key=value` lines: `step=done|failed`, `from=`, `to=`, `target=`, `total=`, `at=` (the step a failed one had reached: `start`, `download` or `install`), `reason=` or `restart=`, `seconds=` and `log=` when known, then what changed as `group=` and `change=` lines. The core never creates or removes it: an overlay links its own in `install` and takes it out in `--uninstall`. A link into the overlay's checkout runs as the update left it. It runs in its own session after the result is written, without the update lock, so it can be slow or fail and the update is as it was. The update that first installs a core with this hook runs on the older updater, so it is the next one that calls it.
- **Backups.** The core copies a file to `~/.config/herdr-kit/backup/<UTC stamp>/<source>/<path>` before it changes it, `<source>` being `claude` (`~/.claude`), `codex` (`~/.codex`, or `$CODEX_HOME`), `herdr-app` (Herdr's home) or `herdr-kit` (`~/.config/herdr-kit`). While the script exists the core doesn't prune them: the overlay backs up files of its own after the core returns, so it runs `node scripts/backups.mjs tidy` (it keeps the newest 10 copies of each file and prints the line that says so) as its last step of an install and an `--uninstall`. An overlay writes its own copies the same way, with `backUp(file, source, dir, stamp, rel)` from `scripts/backups.mjs`, or at the top of the stamp folder, which `tidy` files under a source.
- **Environment.** The script inherits the core's environment: `HOME`, and `HERDR_APP_HOME` when it is set (Herdr's home, default `~/.config/herdr-app`). The user config is `~/.config/herdr-kit/config.json`; the keys an overlay adds to it go in a `config-keys.json` (Config keys, above).

- **Restarts.** Herdr loads a new mod folder only when it starts, so the script says when it brought one: with `APP_HOME` (Herdr's home) and `KIT_HOME` (`~/.config/herdr-kit`) set, source the core's `scripts/restart.sh` and call `restart_ask mod <name>` for a mod folder put where none was, and `restart_ask scenes` or `restart_ask scenes-gone` when `make-layout.js` prints one of its `restart Herdr` lines (below). A relink of a mod Herdr had needs none. The core adds its own reasons, makes them all one next step, naming the mods, and under `HERDR_KIT_UPDATE` prints the `restart Herdr ...` lines the update dialog reads, so the script prints nothing for them itself. A mod of the overlay's that can't open until then posts its notice with `action: { name: "herdr-signals.ask-restart" }`, which asks before it restarts Herdr, and never runs `app.restart` itself: Herdr's own restart can quit without coming back. A reason is asked for on every install until Herdr has started since; it is kept in `~/.config/herdr-kit/restart-asks`, which `--uninstall` removes.
- **Links.** A script that looks at many links in Herdr's home reads them in one go, as the core's install does: with `APP_HOME` set, source the core's `scripts/links.sh` and call `links_to <path>...` (or `app_links_to <relative path>...` for paths under Herdr's home). `LINK_TO[0]`, `LINK_TO[1]` and on are then what each path links to, empty for one that isn't a link. A `readlink` for each of some 300 links was most of an install's time.

### Overrides

A file under `herdr/` beside the script (`$(dirname "$HERDR_KIT_PRIVATE")/herdr/<path>`) can replace the core's picture or glyph layer at the same path: `backgrounds/*`, `backgrounds/thumbs/*` and `glyphs/*`. The overlay links it into Herdr's home itself, during `install`. The core's install then leaves that link alone, and `--check` reports it as `ok ... (private override)`. A link there to the core's own file is drift, reported by the core, so the overlay's `--check` needn't look for one. On `--uninstall` the overlay takes its own link out. It needn't put the core's file back: the core removes its links after the script has run, one the script put back too.

### The core's scripts an overlay calls

Paths are relative to the core's folder. Each one keeps `merge-config.js`'s contract: it touches only its own entries, backs up first, and leaves malformed JSON alone (exit 1).

- `node scripts/merge-config.js addkeys <keys.json> <bindings.json>`: merges a bindings table (`{ "global": { key: action }, "layout:<name>": { ... } }`) into Herdr's `keys.json`. A key the user bound differently is left alone and printed.
- `node scripts/merge-config.js rmkeys <keys.json> <bindings.json>`: removes exactly those bindings, where they still hold the table's action.
- `node scripts/merge-config.js hooks <settings.json> <command> <events> [-- <command> <events>]...`: adds Claude Code hook commands to `~/.claude/settings.json`. `<events>` is a comma list, each event optionally `:async`, then `:timeout=<seconds>` and `:onFailure=continue|block` (`SessionStart,Stop:async:timeout=5`). A field the token doesn't name is left as the entry has it, so an overlay can set its own hook's `timeout` after the call.
- `node scripts/merge-config.js unhooks <settings.json> <command> [-- <command>]...`: removes those commands from every event.
- `node scripts/merge-config.js hooks-check <settings.json> <command> <events> [-- ...]`: writes nothing, and exits 0 when `hooks` would change nothing, else 1.
- `node scripts/codex-hooks.mjs tidy <hooks.json> <hook>`: in Codex's `hooks.json`, makes each event that runs a `codex/run-card-hook.mjs` run the one at `<hook>`, once and with a timeout, whichever copy of the kit put it there. It adds no event. Install does this itself; an overlay needs it only for an install with `--no-hooks`.
- `node scripts/make-layout.js --list`: prints the core layout's name (`scruffy`).
- `node scripts/make-layout.js <main.json> <layouts dir> <config.json>`: rebuilds that layout from Herdr's `main.json` (Herdr's newer one, from 0.1.19 on, unless config `look.base` is `"classic"`; a file of a shape the kit doesn't know gives the classic one), keeping its scene, panel sizes and the root fields you set by hand: `link_handlers` (when it is an array of strings), `terminal_menu` and `toast` (each when it is a non-empty string; a malformed one drops). A switch between focus and grid keeps them too. It has a block for each add-on listed in `addons` and present under `mods/`. Run it after linking add-on mods.

- `node scripts/make-layout.js <main.json> <layouts dir> <config.json> --scenes <scene file>`: the plain build, plus the overlay's scene file (below). `--scenes` takes the file's path, resolved to an absolute path for the strip block's props (`{ layout: "scruffy", scenes: <path> }`). The scenes are added to scruffy's own, so the layout dresses a core scene or one of the file's; `--scene <key>` may name either. The config's `look` wallpaper keys apply to every scene alike (a picture of your own replaces the scene's, as for a core scene). A scene that fails a check is dropped with a warning on stderr, and a file with no good scene still builds scruffy with the core scenes (a warning says so, and the props stay, so the strip names the problem). Run it after the plain build, whenever the file lists a scene. herdr-signals reads the scene file's path from its props only at start (edits to the file load live), so when the path differs from the one the last `--scenes` build wrote (kept in `scenes-seen` beside the config) it prints `restart Herdr to load the new scenes ...`; an overlay answers that line with `restart_ask scenes` (Restarts, above). A plain rebuild (no `--scenes`) keeps the scene the layout is dressed as by reading the file its existing strip block names, but drops the props: without `--scenes` the layout names no scene file.
- `node scripts/make-layout.js <main.json> <layouts dir> <config.json> --no-scenes`: the plain build, for when the overlay's scene file lists no scene. A running strip keeps the props it started with, so when `scenes-seen` still names a file it prints `restart Herdr to drop the old scenes ...` and clears `scenes-seen` (listing that file again later then says to restart too); an overlay answers that line with `restart_ask scenes-gone`. Core's own install runs the quiet plain build, since an overlay's `--scenes` build follows it.

### Extra scenes

An overlay can add scenes of its own to scruffy: the scene picker lists them under `More scenes`, after the core scenes. The core ships none of them, only the loader. The scene file is one JSON object, scene key to entry. A key can't be empty, contain `:` or clash with a core scene. The entry is a core `SCENES` entry (`label`, `theme`, `walls`, `panel`, `needs`, `asks`, each of `theme`, `walls`, `panel` and `needs` a `{dark, light}` pair) plus two fields. `asks` is the strip's typed glyph. Two values are reserved for glyphs the strip draws: `"suns"` (Tatooine's) and `"fireflies"` (Endor's). An overlay scene that uses either gets that drawing in place of text, so give an overlay scene its own character. The two fields:

- `status`: `"trial"` or `"declined"`. In the picker's `More scenes` trial scenes come first and declined ones last, each with a `declined` tag in its row where it applies.
- `tones`: `{ glyph?, dark, light }`, where each mode has `orange`, `blue`, `ink`, `body` and `sun` as `#rrggbb`; an entry missing one is dropped, and the strip names it. `orange` is the needs-you colour, whatever its hue, and must equal `needs` for that mode. `blue` and `ink` are checked as colours but drawn from the resolved alert colours (`kit.tones`: done, and the ink derived from needs-you, after config `alert_colors`), so they only record the scene's intent. `body` colours the glyph's body and `sun` the part that crosses it while unseen: pick neither near `orange` or done's blue, which are states. `glyph` may be left out; when set it must be `"layered"`: an extra scene draws its glyph from layer files only, `glyphs/<scene>-body.svg`, `-edge.svg`, `-light.svg` and `-mover.svg`.

```json
{
  "example-dusk": {
    "label": "Example Dusk",
    "theme": { "dark": "example-dusk-night", "light": "example-dusk-day" },
    "walls": { "dark": "backgrounds/example-dusk.jpg", "light": "backgrounds/example-dusk-day.jpg" },
    "panel": { "dark": "#10161f", "light": "#f4f7fb" },
    "needs": { "dark": "#ffb86b", "light": "#a24b00" },
    "asks": "*",
    "status": "trial",
    "tones": {
      "glyph": "layered",
      "dark": { "orange": "#ffb86b", "blue": "#58a6ff", "ink": "#0d1117", "body": "#9aa8bc", "sun": "#d8e2f0" },
      "light": { "orange": "#a24b00", "blue": "#0969da", "ink": "#ffffff", "body": "#4a5870", "sun": "#7d8a9c" }
    }
  }
}
```

`herdr-signals/extra-scenes.js` checks each entry and drops a bad one with a named problem (shown on the strip and logged); the rest still load. Each named theme must exist, its `blocked` colour must equal `needs` and its `done` colour core's done blue, and `needs` must pass the same deuteranopia check as a core scene. A theme name must be a plain file name (letters, digits, `_`, `.` and `-`); any other drops its scene, and nothing outside `themes/` is read.

**A bad file never takes the core scenes with it.** A file that is missing, isn't JSON or has no good scene leaves the core scenes working: the strip names the problem (the first one, and how many more), the picker has no `More scenes`, and a scene request for one of the file's keys is dropped and named on the strip. A file that lists no scene is no problem. `herdr-signals` rereads the file and its themes every config tick, so a fixed file brings its scenes back without a restart, and one that breaks drops it again.

**Where the scenes go.** `herdr-signals` publishes `kit.scenes` with the core scenes first, in core order, then the file's: trial before declined. An entry of the file carries its `status`; a core entry has none. The scene picker (`kit-scenes`) is one list: the starred scenes, then the entries without a `status`, then the others under `More scenes`. With no extra scene that heading isn't drawn. The search covers them all, any of them can be starred, and the picker opens on the shown scene. Its preview takes a scene's colours from the themes the entry names, as Herdr lists them. `kit.tones` carries the whole tone set (`full`) for a scene outside core's, so the drawing mods never fall back to Tatooine. A scene request the layout lacks is dropped and named on the strip (a request for a scene it has with a bad suffix, such as `<scene>:dusk`, is named whole).

**One layout.** There is only scruffy: a second kit layout is not built or recognised any more (`--name`, `kit.cross`, `kit.layoutWant`, the picker's `c` key and the per-layout strip id are gone). The scene file's path rides in scruffy's strip block props, and Herdr keeps a mod copy with the props it started with, so a first install that adds the file takes effect when Herdr restarts. A window left on a layout an overlay used to build (its strip block's props name a layout other than scruffy) runs a retired copy of `herdr-signals`: it writes no shared key, its strip says the layout is retired and has an `open scruffy` button, and while its layout is shown it asks Herdr to switch to scruffy once. Install moves such a window to scruffy too. The overlay removes the old layout's files.

**Config is shared.** A key under `alert_colors.scenes` may name a core scene or a scene of the file; only a key in neither is named on the strip.

An overlay that imports or copies a core file (`claude/ctx-tap.mjs`, `claude/cards.js`, the mods' `look.js`, `herdr-signals/addons.js`) should guard the copy with a test, since those files aren't part of this contract.

## Card rules marks

With `run_cards` on, the card hooks record whether each session got the card rules, in `~/.config/herdr-kit/card-rules/`. Codex's (`codex/run-card-hook.mjs`) writes `codex-<session>.json`; Claude Code's (`claude/card-hook.mjs`) writes `<terminal>.json`, or `bg-<session>.json` for a background session. Each holds `{session_id, state, at, agent}`, `at` in epoch milliseconds and `agent` the session's process (`{pid, started}`), left out when it can't be told. `state` is

- `given`: the session-start hook landed;
- `late`: it didn't, and a prompt gave the format instead;
- `missed`: a turn ended before either, so its asks may not come as cards. The next prompt gives the format and makes it `late`.

The core draws nothing from it. An add-on finds an agent's file by `session` in the model and can badge a `late` or `missed` one, with a glyph and a word. A session that began before the hook was last installed counts as `given`. A mark goes a week after its session's last prompt, once that process has ended: a session left open keeps it. Read-only; the folder can hold other files.

## Codex telemetry

A local integration can publish `kit.codexTelemetry` as
`{at, sessions: {[terminal]: {session, id, provider, effort, ctxLeft}}}`.
`at` is the epoch time in milliseconds. Herdr checks that the terminal is
running Codex, the session matches its names file, and the feed is at most
15 seconds old. `effort` and `ctxLeft` can be null. With no matching feed,
Herdr uses the hook’s model record and leaves the Codex context meter empty.

The Codex hook (`codex/run-card-hook.mjs`) gives an integration what it needs to build the feed: `names/<terminal>.json` carries `codex_rollout` (the session's rollout file) and `codex_model` (`{id, provider, at}`, when the hook's own event named the model). `codex/rollout.mjs` reads a rollout in bounded chunks and checks that it belongs to the session: `readRollout(path, session, previous)` resumes from the last complete record and returns the model, effort, context left and rate-limit windows. The model is the latest of a `turn_context` and a `thread_settings_applied` record, so a switch between turns (a usage-limit prompt, `/model`) shows before the next turn.

`readRollout` also returns `hit`, `{at, until}` in epoch seconds, after a turn that Codex's usage limit ended: `until` is the time its message gives, else the reset of a full window, else null. One model's own limit is left out, since the others still have room. An integration that hands its `readRollout` results to `codex/limits.mjs`'s `writeCodexLimits(states)` keeps `~/.cache/herdr-chat/codex-limits.json`, so a script can tell whether Codex has room: `{"limits": [{minutes, used, resets}], "at": <epoch>}` as in `claude-limits.json` beside it, plus `"hit_until": <epoch>` while the limit is reached. `limits` is empty when only the hit is known. The newest reading wins, an empty one never replaces numbers, and a hit ends at its reset or with a later reading that has room. It writes only while config `usage_meter` is on.
