# Add-ons and Jira

A mod listed in `addons` can put a badge on an agent's rail card, add rows for work no agent is on, pin a row of its own to the top of the rail, add buttons to the strip, and show several agents as one group, all through shared keys. The kit itself holds no add-on logic. See [docs/addons.md](addons.md).

## Jira tickets (kit-jira)

`kit-jira` ships with the kit and does nothing until `addons` lists it. With it on, an agent whose name starts with a Jira key (in Claude Code, `/rename ACME-12 fix the upload`) gets the ticket's status and summary in place of its hint line, as `In Progress · fix the upload`. With `jira_url` set, a click on the line opens the ticket, and the grid places agents on the same ticket side by side. With `jira_mine` on, your tickets that no agent is on are listed under the rail's agents.

To turn it on:

1. Install Atlassian's CLI, `acli` ([install guide](https://developer.atlassian.com/cloud/acli/guides/install-acli/)), and log in to your Jira site with it.
2. Add `"kit-jira"` to `addons` and set `jira_url` in `~/.config/herdr-kit/config.json`:

   ```json
   { "addons": ["kit-jira"], "jira_url": "https://acme.atlassian.net", "jira_projects": ["ACME"] }
   ```

3. Rerun `./install.sh`, so the layout gets the add-on's block.
4. Restart Herdr (`herdr-app do herdr-signals.ask-restart`). A new mod folder loads only on a restart.

Herdr is a desktop app, so the programs it runs may not see your shell's PATH. Set `acli` to the full path (`which acli`) if yours isn't in `/opt/homebrew/bin` or `/usr/local/bin`. Without `acli`, kit-jira logs one line and shows nothing until Herdr restarts; `./install.sh --check` warns about it while `addons` lists kit-jira, naming the places it tried. Other failures, such as an expired login, are logged and retried a minute later, and the badges and rows keep the last status read. Once Jira has gone 10 minutes without answering, they end with `⟳ stale · Jira as of 14:02`, and a stale badge is dimmed. A name that only looks like a key (`UTF-8 notes`) makes Jira reject the batched search, so kit-jira then asks about each key alone. A key Jira rejects by name is left out of the batch from then on and asked about alone every 15 minutes, so a ticket made later still shows; it gets a fresh look when an agent is named after it again. An outage or a timeout names no key, so it marks none. Set `jira_projects` to skip such names. kit-jira reads its config when it starts: after changing a `jira_` key or `addons`, rerun `./install.sh`, which reloads the mods.

The badge also carries the agent's PR state (`In Progress · #12 ● · fix the upload`) when `pr_status` is on (see [Opt-in extras](settings.md#opt-in-extras)). Without it, badges show the status and summary only. kit-jira reads Jira and never changes a ticket.
