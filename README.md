<p align="center">
  <img src="docs/brand/wordmark-on-dark.png#gh-dark-mode-only" alt="GamePanel" height="64" />
  <img src="docs/brand/wordmark-on-light.png#gh-light-mode-only" alt="GamePanel" height="64" />
</p>

<p align="center">
  <b>Run game servers from your browser, on Linux or Windows.</b><br />
  One install command. 61 games. Mods that only list what fits your server.
</p>

<p align="center">
  <a href="https://jebster33.github.io/gamepanel/"><b>Try the demo</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#games">Games</a> ·
  <a href="#one-click-mods">Mods</a> ·
  <a href="docs/guide/README.md">User guide</a> ·
  <a href="docs/troubleshooting.md">Help</a>
</p>

<p align="center">
  <a href="https://jebster33.github.io/gamepanel/"><img src="docs/screenshots/dashboard.png" alt="The GamePanel dashboard" width="900" /></a><br />
  <sub><a href="https://jebster33.github.io/gamepanel/">Click around the demo</a> in your browser first: made-up servers, working Start and Stop, a live console. Nothing to install.</sub>
</p>

---

## Install

**Ubuntu or Debian**

```bash
curl -fsSL https://raw.githubusercontent.com/jebster33/gamepanel/main/install.sh | sudo bash
```

**Windows 10, 11 or Server 2016 and newer** — pick one:

- Download **GamePanel-Setup.exe** from [Releases](https://github.com/jebster33/gamepanel/releases) and run it, or
- paste this into PowerShell opened as Administrator:

  ```powershell
  irm https://raw.githubusercontent.com/jebster33/gamepanel/main/windows/install.ps1 | iex
  ```

Then open **http://localhost:8420** (or `http://<server-ip>:8420`) and create your admin account.
The installers set up everything else: Node.js, the background service, the firewall rule and, on Linux, Docker.
Step by step: [Linux](docs/guide/install-linux.md) · [Windows](docs/guide/install-windows.md) · [First setup](docs/guide/first-setup.md)
Also: [Docker](docs/guide/install-docker.md) · [Unraid](docs/guide/install-unraid.md) · [TrueNAS SCALE](docs/guide/install-truenas.md) · [Proxmox](docs/guide/install-proxmox.md)
No port forwarding? [playit.gg, Tailscale and ZeroTier](docs/guide/hosting-without-port-forwarding.md) · [Config sync and servers as a file](docs/guide/config-as-code.md)

<details>
<summary>Install options</summary>

| | Linux | Windows |
|---|---|---|
| Different port | `curl … \| sudo GP_PORT=9000 bash` | `$env:GP_PORT=9000; irm … \| iex` |
| No Docker | `curl … \| sudo GP_SKIP_DOCKER=1 bash` | not used on Windows |
| Portable, no service | `git clone` then `node server/index.js` | unzip `GamePanel-…-windows-x64.zip`, run `start.cmd` |
| Update | Settings → Panel updates, or run the installer again | same |
| Uninstall (removes everything) | `sudo /opt/gamepanel/uninstall.sh` | Apps → GamePanel, or `windows\uninstall.ps1` |
| Uninstall, keep servers | `sudo /opt/gamepanel/uninstall.sh --keep-data` | `windows\uninstall.ps1 -KeepData` |

Your servers, backups and settings stay through updates:
`/var/lib/gamepanel` on Linux, `C:\ProgramData\GamePanel` on Windows. Uninstalling removes them
too (after asking), along with users, bridge connections and the containers GamePanel built.
</details>

## What you get

**Servers**

| | |
|---|---|
| **Create a server in a minute** | Pick a game; the panel downloads it, gives it free ports and starts it. Or [import one you already run](docs/guide/create-server.md#import-a-server-you-already-have): servers left by Pterodactyl, AMP or LinuxGSM are found and brought over in a few clicks. |
| **Live console** | Colour-coded, with command history, Tab completion and RCON. When a server crashes, the **Crash doctor** says why in plain words and offers the fix. |
| **Mods and modpacks** | Modrinth, CurseForge, Hangar, SpigotMC, uMod, Steam Workshop and the Factorio portal, filtered to your loader and version. Modrinth and CurseForge packs in one click. A **mod check** looks inside the jars for wrong loaders, missing dependencies and clashes. [Guide](docs/guide/mods-and-modpacks.md) |
| **Plugin and mod configs as forms** | The Configs tab shows plugin and mod config files (YAML, TOML, JSON, .cfg, .properties) as toggles, numbers and lists; comments stay as they were. |
| **Minecraft networks** | A Velocity proxy in front of your Paper and Purpur servers, with forwarding set up on both ends. |
| **ARK clusters** | Link ARK servers on one machine so players can transfer characters, items and dinos between maps, with per-type upload and download limits. |
| **Minecraft extras** | Switch version or loader, manage worlds, edit game rules, MOTD and icon, Bedrock crossplay, BlueMap, Chunky pre-generation. **Datapacks** from Modrinth or a zip, checked against the server's version. Optional **wake on join**: a stopped server shows as asleep in the server list and starts when someone joins. |
| **Schedules** | Restarts with in-game warnings, backups, commands, game and mod updates; skip while people are playing. Rust map and full wipes on force-wipe day (or any cycle) with a chat countdown and new seed, plus official, hosted or uploaded custom maps. |
| **Backups** | One click or scheduled, restore whole or single files, copied to Backblaze B2, Cloudflare R2, S3, MinIO, Google Drive, Dropbox or an SFTP server, or to another of your machines. Optional incremental backups (only changes are stored) with AES-256 encryption, and checks that test-restore each backup. A **restore preview** shows what would change before anything is overwritten. [Guide](docs/guide/backups.md) |
| **Files** | Browse, edit, search, drag-and-drop upload, unzip in place. Or use FileZilla and WinSCP over the built-in **SFTP**, signed in with panel accounts. |
| **Many servers at once** | Select servers and start, stop, restart, update or back them up together. |
| **Graphs with history** | CPU, memory, players and ping for the last hour up to 30 days, with **advice** on memory, Java flags and settings, applied in one click. |
| **Staging copies** | Try plugin updates and config changes on a copy, then push them to the live server; its world and players stay. |
| **Automatic updates** | Steam games update themselves when a new build is out and nobody is playing. |

**Players and community**

| | |
|---|---|
| **Players** | Who is on, history and play time, profiles with stats and **inventories** (put one player's inventory back from a backup), kick and ban, whitelist, ops, maintenance mode. [Guide](docs/guide/players.md) |
| **Chat moderation** | Word list (it sees through leetspeak), links, shouting and spam, with a warn → mute → kick → temporary ban ladder. |
| **Shared bans** | One ban list for every server, with a public page where banned players can appeal. |
| **Whitelist from Discord roles** | Members with the roles you pick are whitelisted, and taken off when they lose them. |
| **Discord** | Alerts by webhook, a bot with `/status`, `/players`, `/start`…, and two-way chat per server. **Status bots** show "25/200 players" in the member list. Slack and ntfy too. [Guide](docs/guide/alerts-and-discord.md) |
| **Status page** | A public page with who is on, uptime and leaderboards. |
| **Phone app** | Home-screen app with console, players and push notifications. |

**Running the panel**

| | |
|---|---|
| **Sharing** | Give friends one server (console only, start/stop, files only or custom) from its Access tab. [Guide](docs/guide/users-and-2fa.md) |
| **Two-factor sign-in and passkeys** | Codes from any authenticator app, passkeys (fingerprint, face or security key), and an option to require two-factor for admins. |
| **Built-in HTTPS** | A free Let's Encrypt certificate for your domain, renewed by itself. No reverse proxy needed. |
| **Multiple machines** | Add other GamePanel installs as [nodes](docs/guide/nodes.md) and run their servers from one panel; move a server from one machine to another. |
| **Command line** | `gamepanel` lists servers, starts/stops them, sends console commands, makes backups and runs updates, on this machine or a remote panel. [Guide](docs/guide/cli.md) |
| **Limits** | Caps on total memory, CPU per server and storage. [Guide](docs/guide/panel-settings.md#limits) |
| **Audit log** | Every change anyone makes, with who, what, which server and from where. |
| **Reachability** | Opens ports in the firewall and on your router (UPnP), or tells you exactly what to forward. |
| **Bridge** | Or skip port forwarding: friends run a personal client and your servers appear on their computer, encrypted end to end. [How it works](docs/bridge.md) |
| **Isolation on Linux** | Every server in its own Docker container with hard memory and CPU limits. |
| **API** | Keys for scripts and bots, read-only or full. [Reference](docs/api.md) |
| **Ready-made setups** | A Survival SMP with LuckPerms and EssentialsX, a fast Fabric server, a Rust community server… in one click. Save any server as a setup of your own. |
| **Template builder** | Add a game the panel does not ship from a form: download, install steps, ports, start and stop. [Templates](docs/templates.md#the-template-builder) |
| **Quotas** | Let friends create their own servers, up to a number, memory and disk you set. |
| **Config history** | Every config save is kept: see what changed and put an older version back. |
| **Scheduled events** | Optional: a double XP weekend that turns itself on and off. |
| **Server list page** | A public page with who is on, the MOTD, Join buttons and your Discord and vote links, with your own logo and colour. |
| **Update channels** | Stable (tagged releases) or beta for the panel itself. |
| **World maps** | Rust (RustMaps), Valheim (valheim-map.world) and Terraria (TerraMap), next to Minecraft's live BlueMap. |
| **Sign in with Google, Discord or GitHub** | Link one on your Account page and skip the password. |
| **Operations** | Calendar of every schedule and Rust's forced wipe, costs per server, dynamic DNS, Prometheus/Grafana export, phone widgets, host benchmark, memory pressure alerts, status page history. |
| **Server tools** | Trash with restore, search across files, crash reports with a cause guess, log explainer, disk quotas, CPU core pinning, Docker per server, live progress when moving a server. |
| **Players** | Warnings and notes shared by staff, alt account and VPN detection, peak-time heatmap, map of player countries. |
| **Minecraft extras** | Plugin update check, world border editor, mod compatibility check before switching type, flame graph profiler. |
| **Game extras** | FiveM resources, DayZ loot table, Valheim world modifiers, Factorio saves, Unturned frameworks, Reforger mods, ARK ASA mod search, Rust map check. |
| **Languages** | English, Nederlands, Deutsch, Español, Français, Português. |
| **Notifications** | A bell for crashes, installs and backups, with pop-ups and desktop alerts. |

<table>
  <tr>
    <td><img src="docs/screenshots/console.png" alt="Console" /></td>
    <td><img src="docs/screenshots/players.png" alt="Players" /></td>
  </tr>
  <tr>
    <td align="center">Console</td>
    <td align="center">Players</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/metrics.png" alt="Graphs" /></td>
    <td><img src="docs/screenshots/access.png" alt="Sharing a server" /></td>
  </tr>
  <tr>
    <td align="center">Graphs with history</td>
    <td align="center">Sharing a server</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/games.png" alt="Games" /></td>
    <td><img src="docs/screenshots/nodes.png" alt="Nodes" /></td>
  </tr>
  <tr>
    <td align="center">Pick a game</td>
    <td align="center">Several machines</td>
  </tr>
</table>

## Games

✓ = installs and boots in CI on every change. Games marked † need your own key or token to boot, so CI checks the install only.
Games marked ‡ are too big for the CI machines on that system, so CI skips them there.

| Game | Linux | Windows | Mods |
|---|:-:|:-:|---|
| **Minecraft** Paper · Purpur | ✓ | ✓ | Modrinth, CurseForge (plugins) |
| **Minecraft** Fabric · Quilt · Forge · NeoForge | ✓ | ✓ | Modrinth, CurseForge |
| **Minecraft** any Modrinth modpack | ✓ | ✓ | the pack, plus extra mods |
| **Minecraft** Vanilla · Bedrock | ✓ | ✓ | |
| Counter-Strike 2 ‡ (Windows) · Team Fortress 2 · Left 4 Dead 2 | ✓ | ✓ | |
| Counter-Strike: Source · Day of Defeat: Source · Half-Life 2: Deathmatch | ✓ | ✓ | |
| Left 4 Dead · No More Room in Hell · Sven Co-op | ✓ | ✓ | |
| Insurgency (2014) · Day of Infamy · MORDHAU | ✓ | ✓ | |
| Killing Floor 2 | ✓ | ✓ | Steam Workshop |
| Squad · Squad 44 · Insurgency: Sandstorm · Arma Reforger | ✓ | ✓ | |
| SCP: Secret Laboratory | ✓ | ✓ | |
| Arma 3 · DayZ (need a Steam login) | ✓ | ✓ | Steam Workshop |
| Rust | ✓ | ✓ | uMod / Oxide |
| ARK: Survival Evolved | ✓ | ✓ | Steam Workshop |
| ARK: Survival Ascended | | ✓ | |
| Valheim · Palworld · Enshrouded · V Rising · Soulmask | ✓ | ✓ | |
| 7 Days to Die · Core Keeper · Barotrauma | ✓ | ✓ | |
| Project Zomboid · Unturned | ✓ | ✓ | Steam Workshop |
| Garry's Mod | ✓ | ✓ | Steam Workshop |
| Terraria · Satisfactory · Necesse · Eco · Mindustry | ✓ | ✓ | |
| Avorion | ✓ | ✓ | Steam Workshop |
| Terraria with tModLoader | ✓ | ✓ | Steam Workshop |
| ICARUS · Empyrion (Wine on Linux) | ✓ | ✓ | |
| Factorio | ✓ | | Factorio mod portal |
| Conan Exiles · Space Engineers | | ✓ | Steam Workshop |
| Sons of the Forest · Abiotic Factor | | ✓ | |
| FiveM (GTA V roleplay) † | ✓ | ✓ | |
| Don't Starve Together † | ✓ | ✓ | Steam Workshop |
| Any Steam game by App ID · any custom command | ✓ | ✓ | |

Missing one? A template is a short JSON file: see [docs/templates.md](docs/templates.md).

## One-click mods

<img src="docs/screenshots/mods.png" alt="Mods tab" width="900" />

- **Only compatible mods are listed.** A Fabric 1.21.1 server sees Fabric builds for 1.21.1; a Forge
  server never sees Fabric mods. Paper and Purpur get plugins, and NeoForge 1.20.1 also gets Forge builds, since that version loads them.
- **You see the plan first.** Installing shows the mod and every dependency it pulls in, then downloads them together.
- **Client-only mods are refused**, because one of them stops a Forge server from booting. Mods that players need too are labelled.
- **Updates stay compatible.** "Updates" only offers newer releases for the same loader and version.
- **Removing cleans up.** Dependencies nothing else needs are removed with the mod; disabling is a switch.
- **Steam Workshop works per game**: Garry's Mod addons are unpacked, Unturned and ARK get the item added to their own mod lists, Project Zomboid gets `WorkshopItems` and `Mods` written for you.
  Arma 3 and DayZ mods become `@` folders on `-mod=` with their keys copied, Conan Exiles `.pak` files land in `modlist.txt`,
  tModLoader mods are switched on in `enabled.json`, and Space Engineers and Don't Starve Together get the item added to their configs and download it themselves.

<img src="docs/screenshots/mod-install.png" alt="Install plan with dependencies" width="700" />

**Modpacks:** create a *Minecraft: Modpack* server, pick a Modrinth or CurseForge pack and a version, and the
panel installs the loader, every mod and the pack's configs. Changing the pack later keeps your world.
More in the [mods guide](docs/guide/mods-and-modpacks.md).

## Compared with other panels

| | GamePanel | Pterodactyl / Pelican | AMP | WindowsGSM | LinuxGSM |
|---|---|---|---|---|---|
| Price | free | free | paid licence | free | free |
| Runs on | Linux, Windows | Linux | Linux, Windows | Windows | Linux |
| Setup | one command | web server, PHP, database, Redis, daemon | installer | desktop app | per game, CLI |
| Web UI | ✓ | ✓ | ✓ | | |
| Mods filtered by loader | ✓ | via add-ons | some games | | |
| Built-in HTTPS | ✓ | via web server | ✓ | | |
| SFTP | ✓ | ✓ | ✓ | | |
| Passkeys | ✓ | | | | |

GamePanel is one Node.js process with no dependencies and no database. It talks to Docker directly on
Linux and runs games as normal processes on Windows.

## Everyday commands

| | Linux | Windows (PowerShell) |
|---|---|---|
| Status | `systemctl status gamepanel` | `Get-Service GamePanel` |
| Restart | `sudo systemctl restart gamepanel` | `Restart-Service GamePanel` |
| Logs | `journalctl -u gamepanel -f` | `C:\ProgramData\GamePanel\logs` |
| Update | `sudo /opt/gamepanel/update.sh` | run the installer again |

## Settings from the environment

`GP_PORT`, `GP_HOST`, `GP_DATA_DIR`, `GP_BEHIND_PROXY`, `GP_DOCKER_SOCKET` and `GP_LOG_LEVEL`: see
[Panel settings](docs/guide/panel-settings.md#environment-variables).

**HTTPS:** put it behind Caddy (`panel.example.com { reverse_proxy 127.0.0.1:8420 }`) and set `GP_BEHIND_PROXY=1`.

## Documentation

**[User guide](docs/guide/README.md)**, start to finish:
[Install on Linux](docs/guide/install-linux.md) ·
[Install on Windows](docs/guide/install-windows.md) ·
[First setup](docs/guide/first-setup.md) ·
[Create a server](docs/guide/create-server.md) ·
[Running a server](docs/guide/running-a-server.md) ·
[Mods and modpacks](docs/guide/mods-and-modpacks.md) ·
[Players](docs/guide/players.md) ·
[Backups](docs/guide/backups.md) ·
[Alerts and Discord](docs/guide/alerts-and-discord.md) ·
[Bridge](docs/bridge.md) ·
[Nodes](docs/guide/nodes.md) ·
[Users and 2FA](docs/guide/users-and-2fa.md) ·
[Panel settings and limits](docs/guide/panel-settings.md) ·
[Updating and uninstalling](docs/guide/uninstall.md)

Reference: [Add a game (templates)](docs/templates.md) · [Security](docs/security.md), please read before
exposing the panel to the internet · [Troubleshooting](docs/troubleshooting.md) · [HTTP API](docs/api.md)

**Developing:** `node server/index.js` runs the panel from a checkout. `npm test` checks every template and
the UI modules; `node test/smoke.js --template=valheim` installs and boots a real server. The UI is plain
ES modules in `public/js` (`core/`, `ui/`, `pages/`), with no build step. `node demo/build.js` builds the browser demo
into `dist/demo` (the dashboard with a pretend server in `demo/mock.js`); `node demo/capture.js` re-records the
answers it starts from after the API changes.

## Screenshots

Every page of the panel.

<table>
  <tr>
    <td align="center"><a href="docs/screenshots/library/00-sign-in.jpg"><img src="docs/screenshots/library/00-sign-in.jpg" alt="Sign in" /></a><br /><sub>Sign in</sub></td>
    <td align="center"><a href="docs/screenshots/library/01-dashboard.jpg"><img src="docs/screenshots/library/01-dashboard.jpg" alt="Dashboard" /></a><br /><sub>Dashboard</sub></td>
    <td align="center"><a href="docs/screenshots/library/02-servers.jpg"><img src="docs/screenshots/library/02-servers.jpg" alt="Servers" /></a><br /><sub>Servers</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/03-games.jpg"><img src="docs/screenshots/library/03-games.jpg" alt="Games" /></a><br /><sub>Games</sub></td>
    <td align="center"><a href="docs/screenshots/library/04-console.jpg"><img src="docs/screenshots/library/04-console.jpg" alt="Console" /></a><br /><sub>Console</sub></td>
    <td align="center"><a href="docs/screenshots/library/05-players.jpg"><img src="docs/screenshots/library/05-players.jpg" alt="Players" /></a><br /><sub>Players</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/06-metrics.jpg"><img src="docs/screenshots/library/06-metrics.jpg" alt="Graphs" /></a><br /><sub>Graphs</sub></td>
    <td align="center"><a href="docs/screenshots/library/07-files.jpg"><img src="docs/screenshots/library/07-files.jpg" alt="Files" /></a><br /><sub>Files</sub></td>
    <td align="center"><a href="docs/screenshots/library/08-storage.jpg"><img src="docs/screenshots/library/08-storage.jpg" alt="Storage" /></a><br /><sub>Storage</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/09-backups.jpg"><img src="docs/screenshots/library/09-backups.jpg" alt="Backups" /></a><br /><sub>Backups</sub></td>
    <td align="center"><a href="docs/screenshots/library/10-schedules.jpg"><img src="docs/screenshots/library/10-schedules.jpg" alt="Schedules" /></a><br /><sub>Schedules</sub></td>
    <td align="center"><a href="docs/screenshots/library/11-notes.jpg"><img src="docs/screenshots/library/11-notes.jpg" alt="Notes" /></a><br /><sub>Notes</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/12-game-settings.jpg"><img src="docs/screenshots/library/12-game-settings.jpg" alt="Game settings" /></a><br /><sub>Game settings</sub></td>
    <td align="center"><a href="docs/screenshots/library/13-tools.jpg"><img src="docs/screenshots/library/13-tools.jpg" alt="Tools" /></a><br /><sub>Tools</sub></td>
    <td align="center"><a href="docs/screenshots/library/14-server-settings.jpg"><img src="docs/screenshots/library/14-server-settings.jpg" alt="Server settings" /></a><br /><sub>Server settings</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/15-access.jpg"><img src="docs/screenshots/library/15-access.jpg" alt="Sharing a server" /></a><br /><sub>Sharing a server</sub></td>
    <td align="center"><a href="docs/screenshots/library/16-mods.jpg"><img src="docs/screenshots/library/16-mods.jpg" alt="Mods" /></a><br /><sub>Mods</sub></td>
    <td align="center"><a href="docs/screenshots/library/17-rust-live-map.jpg"><img src="docs/screenshots/library/17-rust-live-map.jpg" alt="Rust live map" /></a><br /><sub>Rust live map</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/18-rust-tools.jpg"><img src="docs/screenshots/library/18-rust-tools.jpg" alt="Rust tools" /></a><br /><sub>Rust tools</sub></td>
    <td align="center"><a href="docs/screenshots/library/19-rust-game-settings.jpg"><img src="docs/screenshots/library/19-rust-game-settings.jpg" alt="Rust game settings" /></a><br /><sub>Rust game settings</sub></td>
    <td align="center"><a href="docs/screenshots/library/20-activity.jpg"><img src="docs/screenshots/library/20-activity.jpg" alt="Activity" /></a><br /><sub>Activity</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/21-audit.jpg"><img src="docs/screenshots/library/21-audit.jpg" alt="Audit log" /></a><br /><sub>Audit log</sub></td>
    <td align="center"><a href="docs/screenshots/library/22-staff.jpg"><img src="docs/screenshots/library/22-staff.jpg" alt="Staff" /></a><br /><sub>Staff</sub></td>
    <td align="center"><a href="docs/screenshots/library/23-bans.jpg"><img src="docs/screenshots/library/23-bans.jpg" alt="Bans" /></a><br /><sub>Bans</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/24-networks.jpg"><img src="docs/screenshots/library/24-networks.jpg" alt="Minecraft networks" /></a><br /><sub>Minecraft networks</sub></td>
    <td align="center"><a href="docs/screenshots/library/25-clusters.jpg"><img src="docs/screenshots/library/25-clusters.jpg" alt="ARK clusters" /></a><br /><sub>ARK clusters</sub></td>
    <td align="center"><a href="docs/screenshots/library/26-community.jpg"><img src="docs/screenshots/library/26-community.jpg" alt="Community" /></a><br /><sub>Community</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/27-calendar.jpg"><img src="docs/screenshots/library/27-calendar.jpg" alt="Calendar" /></a><br /><sub>Calendar</sub></td>
    <td align="center"><a href="docs/screenshots/library/28-costs.jpg"><img src="docs/screenshots/library/28-costs.jpg" alt="Costs" /></a><br /><sub>Costs</sub></td>
    <td align="center"><a href="docs/screenshots/library/29-hosting.jpg"><img src="docs/screenshots/library/29-hosting.jpg" alt="Hosting" /></a><br /><sub>Hosting</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/30-player-records.jpg"><img src="docs/screenshots/library/30-player-records.jpg" alt="Warnings and notes" /></a><br /><sub>Warnings and notes</sub></td>
    <td align="center"><a href="docs/screenshots/library/31-player-insights.jpg"><img src="docs/screenshots/library/31-player-insights.jpg" alt="When and where players join" /></a><br /><sub>When and where players join</sub></td>
    <td align="center"><a href="docs/screenshots/library/32-nodes.jpg"><img src="docs/screenshots/library/32-nodes.jpg" alt="Nodes" /></a><br /><sub>Nodes</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/33-users.jpg"><img src="docs/screenshots/library/33-users.jpg" alt="Users" /></a><br /><sub>Users</sub></td>
    <td align="center"><a href="docs/screenshots/library/34-connections.jpg"><img src="docs/screenshots/library/34-connections.jpg" alt="Connections" /></a><br /><sub>Connections</sub></td>
    <td align="center"><a href="docs/screenshots/library/35-account.jpg"><img src="docs/screenshots/library/35-account.jpg" alt="Account" /></a><br /><sub>Account</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/36-settings.jpg"><img src="docs/screenshots/library/36-settings.jpg" alt="Panel settings" /></a><br /><sub>Panel settings</sub></td>
    <td align="center"><a href="docs/screenshots/library/37-dashboard-light.jpg"><img src="docs/screenshots/library/37-dashboard-light.jpg" alt="Light theme" /></a><br /><sub>Light theme</sub></td>
    <td align="center"><a href="docs/screenshots/library/38-phone-dashboard.jpg"><img src="docs/screenshots/library/38-phone-dashboard.jpg" alt="On a phone" /></a><br /><sub>On a phone</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/library/39-phone-console.jpg"><img src="docs/screenshots/library/39-phone-console.jpg" alt="Console on a phone" /></a><br /><sub>Console on a phone</sub></td>
  </tr>
</table>

## Licence

Apache License 2.0. You can use and change GamePanel, but you must keep the [NOTICE](NOTICE) file and credit the original author, jebster33. See [LICENSE](LICENSE).
