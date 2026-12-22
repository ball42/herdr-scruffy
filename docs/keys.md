# Keys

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

Herdr's own next-agent and previous-agent keys (`cmd-]` and `cmd-[`) step down the rail in the order it shows. In Active first (the button at the top of the rail) that is the working and needs-you agents, then the rest, and a card you have open keeps its place until you close it. In Spaces order it is the spaces list's order.

A key you already bound stays yours, and install prints a notice for it. Once `keys.json` is edited, Herdr stops upgrading its default shortcuts in that file.
