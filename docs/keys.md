# Keys

| Key | Where | What it does |
| --- | --- | --- |
| `cmd-shift-g` | scruffy | Show the grid, or leave the grid (the strip's `▦ grid` and `▣ leave grid`) |
| `cmd-alt-]` / `cmd-alt-[` | scruffy, in the grid | Spotlight the next or previous agent |
| `cmd-shift-a` | scruffy, in the grid | Show every space's agents |
| `cmd-shift-s` | scruffy | Open the scene picker, where typing a name finds a scene; from another layout, switch to scruffy |
| `cmd-shift-.` / `cmd-shift-,` | scruffy | Next or previous scene |
| `cmd-shift-u` | scruffy, any pane | Go to the most urgent agent |
| `cmd-shift-f` | scruffy, any pane | Focus mode: hold back finished agents while you're heads-down |
| `cmd-shift-e` | scruffy, any pane | Settle the agent you're in (done or idle): dim it and drop it from the DONE count until its next turn; again to undo |
| `cmd-shift-k` | scruffy, any pane | Jump to an agent by typing its name |
| `cmd-shift-h` | scruffy, any pane | Share mode: hide names for a screen share or screenshot; again to show them |
| `cmd-.` | any pane | The key sheet: every key the kit and Herdr bind, as keycaps; type to filter; `cmd-.` or `esc` closes |
| `cmd-shift-r` | scruffy, any pane | Put the keyboard on the rail, on the row of the agent you're in; again to go back to its terminal. While the rail is hidden, it shows the rail first |
| `cmd-alt-r` | scruffy, any pane | Show or hide the agent rail (Settings, Look, Agent rail does the same) |
| `cmd-alt-u` | scruffy, any pane | Check for updates now and open the update dialog: `Checking…`, then the update on offer, `You're up to date (v0.1.74)`, or why it couldn't check |

Herdr's own next-agent and previous-agent keys (`cmd-]` and `cmd-[`) step down the rail in the order it shows. In Active first (one of the two order buttons at the top of the rail, `Order: ✓ Spaces  ↑ Active first`; the ✓ marks the one in use) that is the working and needs-you agents, then the rest, and a card you have open keeps its place until you close it. With Spaces in use it is the spaces list's order.

## On the rail

These work while the rail has the keyboard: after `cmd-shift-r`, or Herdr's own `cmd-alt-right`.

| Key | What it does |
| --- | --- |
| `up` / `down` | Move between agents (`left` / `right` in the grid's row of cards or chips) |
| `tab` / `shift-tab` | Go through the agent's buttons: ▶ Run, Copy, ▸ (the whole command), Snooze and the rest, then on to the next agent |
| `enter` or `space` | On an agent's row, open its card or close it; on a button, press it |
| `esc` | On a button of a Run card shown whole, fold it; else close the open card (or clear the ticked cards); with neither, go back to the terminal |

In the dialog that shows a numbered set's steps, `tab` and `shift-tab` go round its buttons (it opens on Close), `up`, `down`, `pageup`, `pagedown`, `home` and `end` scroll the steps, `enter` or `space` presses the button you're on, and `esc` closes it. Nothing runs until you press ▶ Run.

Moving never runs, approves or snoozes anything: only `enter` or `space` on a button presses it. The row with the keyboard has a thick border in the text colour and shows the buttons that otherwise wait for the pointer. The keyboard stays on its agent when the rail reorders, and a card you opened with the keys closes onto its agent's row.

In an open card, before you Tab to a button (`tab` used to deny a permission with a reason; it now only moves, and No's number opens that box):

| Key | What it does |
| --- | --- |
| `1` to `9` | Pick that option of a permission or menu; a permission's No and a menu's Other open a box to type in, scrolled into view |
| `enter` | Send the answer or reply |
| `up` / `down` | Move between a menu's questions |
| `]` | Open the next agent that needs you |

A key you already bound stays yours, and install prints a notice for it. Once `keys.json` is edited, Herdr stops upgrading its default shortcuts in that file.
