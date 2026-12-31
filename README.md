![scruffy, the nerf Herdr for your agents: a rail card outlined because its agent is waiting on you, over a city in the clouds](docs/shots/banner.jpg)

A layout for [Herdr](https://herdr.dev) that makes "this agent needs you" hard to miss.

<table>
<tr>
<td width="33%" valign="top"><b>1. An agent gets stuck</b><br>It has a question, or wants to run something.</td>
<td width="33%" valign="top"><b>2. The rail lights up</b><br>Its card is outlined, with how long it has waited.</td>
<td width="33%" valign="top"><b>3. You answer there</b><br>Claude Code's questions, and <a href="docs/features.md#which-agents">some from Codex and Antigravity</a>.</td>
</tr>
</table>

```sh
git clone https://github.com/ball42/herdr-scruffy.git
cd herdr-scruffy
./install.sh
```

Then quit and reopen Herdr. It needs macOS, [Herdr](https://herdr.dev) 0.1.21 or newer, below 0.2.0, and Node.js 20 or newer. Install asks before it adds the Claude Code hook that answering from the rail depends on. Installed from Herdr's gallery instead? [Add the Claude Code plugin](docs/install.md#install).

## See it in 30 seconds

[![Scruffy's end card over a city in the clouds: the name, "The nerf Herdr for your agents", and a rail card outlined because its agent is waiting](docs/shots/video.jpg)](https://github.com/ball42/herdr-scruffy/releases/download/v0.1.107/scruffy-launch.mp4)

Click the picture for the video, with sound (24 MB).

## Pick your planet

Eighteen scenes, each with a night and a day that follow your Mac. Click one to see the whole window.

<table>
<tr>
<td align="center"><a href="docs/shots/tatooine-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/twin-suns-day.jpg"><img src="herdr/backgrounds/thumbs/twin-suns.jpg" width="130" alt="Tatooine"></picture></a><br>Tatooine</td>
<td align="center"><a href="docs/shots/endor-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/forest-moon-day.jpg"><img src="herdr/backgrounds/thumbs/forest-moon.jpg" width="130" alt="Endor"></picture></a><br>Endor</td>
<td align="center"><a href="docs/shots/hoth-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/hoth-day.jpg"><img src="herdr/backgrounds/thumbs/hoth.jpg" width="130" alt="Hoth"></picture></a><br>Hoth</td>
<td align="center"><a href="docs/shots/dagobah-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/dagobah-day.jpg"><img src="herdr/backgrounds/thumbs/dagobah.jpg" width="130" alt="Dagobah"></picture></a><br>Dagobah</td>
<td align="center"><a href="docs/shots/coruscant-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/coruscant-day.jpg"><img src="herdr/backgrounds/thumbs/coruscant.jpg" width="130" alt="Coruscant"></picture></a><br>Coruscant</td>
<td align="center"><a href="docs/shots/bespin-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/bespin-day.jpg"><img src="herdr/backgrounds/thumbs/bespin.jpg" width="130" alt="Bespin"></picture></a><br>Bespin</td>
</tr>
<tr>
<td align="center"><a href="docs/shots/naboo-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/naboo-day.jpg"><img src="herdr/backgrounds/thumbs/naboo.jpg" width="130" alt="Naboo"></picture></a><br>Naboo</td>
<td align="center"><a href="docs/shots/scarif-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/scarif-day.jpg"><img src="herdr/backgrounds/thumbs/scarif.jpg" width="130" alt="Scarif"></picture></a><br>Scarif</td>
<td align="center"><a href="docs/shots/kamino-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/kamino-day.jpg"><img src="herdr/backgrounds/thumbs/kamino.jpg" width="130" alt="Kamino"></picture></a><br>Kamino</td>
<td align="center"><a href="docs/shots/mustafar-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/mustafar-day.jpg"><img src="herdr/backgrounds/thumbs/mustafar.jpg" width="130" alt="Mustafar"></picture></a><br>Mustafar</td>
<td align="center"><a href="docs/shots/asteroid-belt-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/asteroid-belt-day.jpg"><img src="herdr/backgrounds/thumbs/asteroid-belt.jpg" width="130" alt="Asteroid Belt"></picture></a><br>Asteroid Belt</td>
<td align="center"><a href="docs/shots/small-moon-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/small-moon-day.jpg"><img src="herdr/backgrounds/thumbs/small-moon.jpg" width="130" alt="Small Moon"></picture></a><br>Small Moon</td>
</tr>
<tr>
<td align="center"><a href="docs/shots/lothal-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/lothal-day.jpg"><img src="herdr/backgrounds/thumbs/lothal.jpg" width="130" alt="Lothal"></picture></a><br>Lothal</td>
<td align="center"><a href="docs/shots/crait-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/crait-day.jpg"><img src="herdr/backgrounds/thumbs/crait.jpg" width="130" alt="Crait"></picture></a><br>Crait</td>
<td align="center"><a href="docs/shots/yavin-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/yavin-day.jpg"><img src="herdr/backgrounds/thumbs/yavin.jpg" width="130" alt="Yavin 4"></picture></a><br>Yavin 4</td>
<td align="center"><a href="docs/shots/hyperspace-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/hyperspace-day.jpg"><img src="herdr/backgrounds/thumbs/hyperspace.jpg" width="130" alt="Hyperspace"></picture></a><br>Hyperspace</td>
<td align="center"><a href="docs/shots/kessel-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/kessel-day.jpg"><img src="herdr/backgrounds/thumbs/kessel.jpg" width="130" alt="Kessel"></picture></a><br>Kessel</td>
<td align="center"><a href="docs/shots/utapau-night.jpg"><picture><source media="(prefers-color-scheme: light)" srcset="herdr/backgrounds/thumbs/utapau-day.jpg"><img src="herdr/backgrounds/thumbs/utapau.jpg" width="130" alt="Utapau"></picture></a><br>Utapau</td>
</tr>
</table>

## The whole window

<img src="docs/shots/hoth-day.jpg" alt="Scruffy on Hoth by day: spaces on the left, an agent's terminal in the middle, and the rail on the right with two agents outlined because they need you">

It also has [a grid, a name search, focus mode and share mode](docs/features.md). Needs-you is a warm colour and done is blue, never red against green, and every state has a glyph or a word too.

## More

- [What scruffy does](docs/features.md), and which agents it works with
- [Installing and updating](docs/install.md)
- [Keys](docs/keys.md)
- [Settings](docs/settings.md), and the extras that are off by default
- [Codex and Antigravity](docs/codex-antigravity.md)
- [Add-ons and Jira](docs/jira.md), and [writing an add-on](docs/addons.md)
- [Launching agent tabs from scripts](docs/scripts.md)
- [Contributing](CONTRIBUTING.md)

Unofficial fan project, not affiliated with Lucasfilm or Disney. The pictures are original art.

## Credits

The cold countdown was inspired by `cache-gauge` in Petr Vanek's [claude-code-mods](https://github.com/petrvnk/claude-code-mods), and by a fork of it that adds Herdr support. No code is copied from either. Its `cache-keepalive` keeps an idle session's cache warm; the kit doesn't see those pings, so a card can read cold while that cache is still warm.

The update dialog's jump to hyperspace is built the way [herdr-kessel](https://github.com/blakesteve/herdr-kessel) builds its own, with streaks adapted from its code.

## License

MIT. See [LICENSE](LICENSE). `herdr/mods/kit-spaces` is adapted from Herdr's own `spaces` mod and stays under its Apache License 2.0 (`herdr/mods/kit-spaces/LICENSE`); its `main.js` header says what changed. `herdr/mods/kit-toast` and `herdr/mods/kit-tabs`, adapted from Herdr's `toast`, `tabs` and `workspace-status`, are under that licence too, each with its `LICENSE`. `herdr/mods/herdr-signals/codex.svg` is the Codex glyph from [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT, LobeHub), as shipped in Herdr's `icons/codex.svg` minus its white tile (the MIT text is in `herdr/mods/herdr-signals/LICENSE-lobe-icons`); the Claude and Antigravity icons are Herdr's own and are not copied here. The update dialog's jump (`herdr/mods/kit-update/motion.js`, `scripts/make-jump-art.mjs`) is adapted in part from herdr-kessel (MIT, `herdr/mods/kit-update/LICENSE-kessel`).
