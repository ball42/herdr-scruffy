# scruffy

The nerf Herdr for your agents: Herdr's own window, built so you never miss the agent that needs you. A rail on the right lists every agent in Herdr's order, so cards stay put. A blocked one shows how long it has waited. For Claude Code, with its hooks, a card also shows the question or permission prompt, context left, running sub-agents, plan progress and a gone-cold prompt cache. You answer Claude's prompts from the rail, and Codex's command and file-edit prompts and Antigravity's single questions too. You can snooze any card, or settle a finished one until its next turn. A strip along the bottom counts who needs you, what's done and which PRs are ready to land. One key jumps to the most urgent agent, one finds any agent by name, one tiles a space's agents in a grid, and one hides every name for a screen share. The window is dressed as a scene behind glass panels, night and day, in eighteen pictures: twin suns over a desert, a forest moon, an ice plain and more. Unofficial fan project, not affiliated with Lucasfilm or Disney; the pictures are original art.

![scruffy](preview.png)

**What you see:**

- **Sidebar** on the left, 200px (min 44, max 480; not resizable): Herdr's brand bar (46px), the spaces list (`kit-spaces`), and the footer (69px). Herdr's agents list is there but hidden.
- **Spaces** (`kit-spaces`, Herdr's `spaces` adapted): each row is the space's coloured letter, its name, then what's unusual about its repo ("herdr-kit · pics ↑2"). As the sidebar narrows, a row drops the ↑N/↓N counts first, then the repo and branch, and cuts the name only after both are gone; at 200px a 14-character name stays whole. Below 160px it's a rail of coloured letters, each with the space's status glyph, and the name on hover.
- **Tabs** across the top, 42px (`kit-tabs`): one pill per tab, named after the agent in it, with the needs-you glyph on a tab that waits on you.
- **The terminal** in the middle: panes as cards, 8px apart with 10px corners, each with a 30px header (`kit-pane`). The header shows the agent's name and folder, and on the right its state ("Needs you · 26s").
- **The rail** on the right, 260px (drag 200 to 420) (`kit-rail`): every agent grouped by space, in Herdr's order (or Active first, with working and needs-you agents on top: two buttons at its top name both orders, and a ✓ marks the one in use); the one in the focused terminal has a bar on its left edge and a stronger fill, and the rail scrolls to it when focus moves. An agent waiting on you is a card with an outline in the needs-you colour, its glyph, and how long it has waited. One that's working has a spinner; done and idle ones are plain rows.
- **The strip** at the bottom right, 300px beside Herdr's status bar (`herdr-signals`): "✋ 2 NEEDS YOU", a count of open questions ("☀☀ 1 ask"), and buttons for focus mode, the scene picker (◐) and the grid.
- **The picture**: the whole window behind the terminals, which are 45% opaque. The sidebar, tabs, rail and bars are clear glass tinted with the scene's panel colour. Night and day pictures follow macOS light and dark, unless Herdr's Appearance setting is Light or Dark.
- **The grid** (`cmd-shift-g`): the current space's agents as tiles: two across for up to four, three across for up to nine, and any more as chips below. Each tile has its own header, and a tile waiting on you is outlined in the needs-you colour.

**How it behaves:**

- **Working:** a spinner on the rail row, the tab and the pane header.
- **Blocked** (a permission prompt or a question): the scene's needs-you colour and a glyph, on the rail card, tab, pane header, strip and grid tile. The card counts the wait in seconds, then minutes. Each scene picks its own warm hue and glyph (night colours; `herdr-signals/scenes.js` has the day ones): Tatooine ☀☀ `#fd9f01`, Endor fireflies `#c9c510`, Hoth ❄ `#ffe5de`, Dagobah ≈ `#b4cc1d`, Coruscant ▥ `#f775ad`, Bespin ☁ `#fd8a8f`, Naboo ⌂ `#cc930d`, Scarif ⌒ `#aba700`, Kamino ☂ `#d1bc8a`, Mustafar ▲ `#ffd84d`, Asteroid Belt ☄ `#fd9f01`, Small Moon ◉ `#c8be9a`. Config `alert_colors` sets your own needs-you and done colours over these (`docs/settings.md`, Config).
- **Done** (finished while you weren't looking): blue `#58a6ff` (light `#0969da`) and a ✓. It turns idle once you look.
- **Idle:** a plain row.
- Red is never set against green, and every state also carries a glyph or a word.
- **Keys:** `cmd-shift-g` switches focus and grid. In the grid, `cmd-alt-]` and `cmd-alt-[` spotlight the next or previous agent, and `cmd-shift-a` shows every space's agents. `cmd-shift-s` opens the scene picker, or switches to this layout from another one, and `cmd-shift-.` and `cmd-shift-,` step to the next and previous scene. `cmd-shift-u` goes to the most urgent agent, `cmd-shift-f` toggles focus mode, `cmd-shift-h` hides names for a screen share, `cmd-alt-r` shows or hides the rail, and `cmd-.` shows the key sheet.
- **Clicks:** a click opens a rail card so you can answer from it, and a double-click spotlights that agent. The strip's buttons do what their keys do.
- **Scene picker:** a list of the eighteen scenes with a search box (just type) and starred favorites first, beside a large preview of the selected one by night and by day. Up and down move, enter or Use this scene applies, esc or Cancel leaves the scene as it is, and Night and Day (a click, or Tab and enter) put the list's pictures in that look. Its Appearance row (Follow Mac, Light, Dark) is Herdr's own setting, for every layout. Its Rotate row changes the scene hourly, every 4 hours, daily at 5:00, or at config `rotate_minutes`; it starts off.

**Built from:**

- The node tree is Herdr's main layout plus four changes. `tabs` becomes `kit-tabs`, and `spaces` becomes `kit-spaces`. `main` gets `pane.header` set to `kit-pane`. The work row gains `rail` (`kit-rail`) after the hidden Files and Changes panel, and the `status` block becomes a row of Herdr's `workspace-status` and `signals` (`herdr-signals`). The rest is Herdr's own `workspace-chrome`, `agents`, `files` and `changes`.
- `kit-spaces` is Herdr's `spaces` mod (Herdr 0.1.18) with its row fitting and rail cells replaced; `fit.js` holds that logic, pure. It keeps Herdr's licence (Apache 2.0, `mods/kit-spaces/LICENSE`) and runs `git` and `hc machine ls` as Herdr's does.
- **`herdr-signals` is the brain**; the `kit-*` mods only draw. Each poll it reads `agents()`, `spaces()` and `panes()` and publishes a view model with `setShared("herdr-kit")`. It rewrites this layout in place with `layout.set` to change scene, picture, glass and view (focus or grid). Shared keys: `kit.scene`, `kit.view`, `kit.scenes`, `kit.sceneWant`, `kit.scenePin`, `kit.sceneFavorites`, `kit.appearance`, `kit.appearanceWant`, `kit.rotate`, `kit.rotateWant`, `kit.scenesOpen`, `kit.railOpen`, `kit.viewWant`, `kit.grid`, `kit.gridAll`, `kit.spotlight`, `kit.gridFocus`, `kit.pins`, `kit.snooze`.
- **Layout options:** pane gaps, pane corners, the rail and the strip, in Herdr's Settings, Look. The strip's choice makes its block small, never `hidden`: a hidden block doesn't start its mod, and `herdr-signals` runs the rest.
- `kit-scenes` is the picker, a dialog overlay. A grid tile's header is a `kit-pane` block whose props is the terminal's address.
- **Programs it runs:** `ioreg` (how long the Mac has been idle), `git` (a folder's repo root and remote), `ls`, `find` and `mkdir` on its own files. `kit-rail` runs `hc` to answer an agent's question from the rail.
- **Files outside its folder:** it creates `~/.config/herdr-kit/names/` on start (even with no hooks installed), and reads and writes `~/.config/herdr-kit/`: `config.json`, `names/` and `ctx/` (written by its Claude Code hooks), `sizes.json`, `rotate.json`, `scene-favorites.json` and `layout-focus-<layout>.json`. It reads Herdr's `settings.json`, and changes only its `appearance`, when you choose one in the picker, and this layout's own choices (`layouts.scruffy`), when you press the rail's key or a strip button that brings the rail or the strip back. It reads `~/.cache/herdr-chat/claude-limits.json` only with `usage_meter` on in `config.json`; the kit's status line writes that file, also only with `usage_meter` on.
- **Network:** none by default. An opt-in Discord webhook (`discord_webhook`) and Stream Deck feed (`deck`, on `127.0.0.1`) are off unless set in `config.json`.
- **Art:** `backgrounds/` (36 pictures, a night and a day for each scene, and `backgrounds/thumbs/` for the picker), `themes/` (38 theme files: a night and a day for each scene, and the two colour-blind GitHub themes), `glyphs/small-moon-*.svg` (Small Moon's layered glyph), and `layouts/scruffy.svg` (the picture Herdr's settings show). `preview.png` is drawn from the scene pictures by `scripts/demo/preview.py` (`CONTRIBUTING.md`, The gallery picture): the needs-you card and the strip's count as the kit shows them, enlarged, over Tatooine, with four more scenes framed.

**Watch out:**

- **Copy the art too.** Besides `layouts/scruffy.json` and the six mods the layout uses (`mods/herdr-signals`, `mods/kit-rail`, `mods/kit-tabs`, `mods/kit-pane`, `mods/kit-spaces` and `mods/kit-scenes`; `kit-readme` is opt-in and not in the layout), copy `themes/`, `backgrounds/`, `glyphs/` and `layouts/scruffy.svg`. Without `themes/`, Herdr refuses the layout outright ("theme "tatooine-night" is not one of graphite, ink, moss, paper"). Without `backgrounds/`, it opens with plain theme colours and no picture, and herdr-signals drops the glass.
- **Restart Herdr after adding `mods/kit-spaces`.** Herdr loads a new mod folder only on a restart, and the layout's sidebar names it; until then the spaces list may not draw. `./install.sh` ends on `Quit and reopen Herdr, so it loads the new mods: kit-spaces.` when it links it.
- Merge `keys.json`. Its global `cmd-shift-s` switches to `scruffy`.
- **Without the hooks you get Herdr's names.** The rail shows Herdr's own names ("Claude Code"), with no questions, permission details or context meters. The name hook and the prompt tap come as a Claude Code plugin: run `/plugin marketplace add ball42/herdr-scruffy`, then `/plugin install scruffyherdr@scruffyherdr`, in Claude Code and restart your sessions. A plugin can't feed the status line, so the context meters still need the repo's `./install.sh --hooks`, which wraps it (and adds no second name hook beside the plugin's).
- **Herdr updates.** This copy is one build from Herdr 0.1.15's main layout. When Herdr's main layout changes, the copy doesn't follow; `./install.sh` from the repo rebuilds it.
- macOS only; tested with Herdr 0.1.21 or newer, below 0.2.0.
- Herdr refuses a mod's command argument nested more than 16 levels deep, so the grid's tree stays shallow: the grid node takes `main`'s place.

**Done when:**

- `herdr-app check` passes for `herdr-signals`, `kit-rail`, `kit-tabs`, `kit-pane`, `kit-spaces` and `kit-scenes`.
- At 200px a space named `5-3-1-workout` far behind its upstream shows its whole name and no `↓` count; dragged below 160px, the list is coloured letters with status glyphs, no numbers.
- `layout.switch {name: "scruffy"}` opens it, with the Tatooine picture behind glass.
- An agent waiting on a permission prompt shows orange with ☀☀ on its rail card, tab and pane header, and the strip says "✋ 1 NEEDS YOU".
- `cmd-shift-s` opens the picker, and Endor with Use this scene swaps the picture and turns needs-you gold.
- `cmd-shift-g` tiles the space's agents, and pressing it again goes back.
