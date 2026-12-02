# BUABot

BUABot is a desktop multi-bot environment built directly on top of T3 Code's Electron + React + Effect server architecture, replacing threads with autonomous bots that each have their own interactive avatar and isolated Linux mini-desktop.

## Key Features

- **BUABot Desktop Workspace**: Built on top of T3 Code with all T3 Code branding replaced by **BUABot** and an isolated `~/.buabot` state directory.
- **Glisse Liquid Glass Translucent Sidebar**: Uses [Glisse](https://github.com/0kzh/glisse) Liquid Glass styling paired with Electron Windows Acrylic (`backgroundMaterial: "acrylic"`) and macOS vibrancy (`vibrancy: "under-window"`), letting your real desktop shine through blurry and greyish behind the bots sidebar while keeping the main workspace crisp.
- **Bots-Only Sidebar & Open Bot Avatar Creator**: Powered by [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar) (`flat`, `fluffy`, and `glass` 3D materials, 14+ community gallery silhouettes + built-ins, live gaze & state animations, color/depth customization, and live-validated custom SVG JSON import).
- **Personalized Mini-Desktop per Bot + Live Preview**: Vendors and connects directly to [agent-gui-terminal](https://github.com/AliSharjeell/agent-gui-terminal) (`services/agent-gui-terminal`, `agui` daemon on `127.0.0.1:7800`) so every bot gets its own isolated Linux mini-OS desktop (Xvfb, Openbox, Chrome, Papirus dock, noVNC) with an embedded live VNC/snapshot preview, URL bar, app launcher, window tiling, human-in-the-loop takeover, and shell `exec` bar right inside each bot.

## Running BUABot

1. Ensure the `agent-gui-terminal` (`agui`) daemon is running (`agui health`).
2. Install workspace dependencies (already installed if working from this checkout):

```bash
pnpm install
```

3. Launch the BUABot Electron desktop app in development mode:

```bash
pnpm run dev:desktop
```

Or build and start the packaged desktop bundle:

```bash
pnpm run build:desktop
pnpm run start:desktop
```

## Bot Chat Commands

Inside any bot's workspace composer, you can run live mini-desktop commands directly:

- `/start` — Boot the bot's isolated Linux mini-desktop
- `/stop` — Stop the bot's mini-desktop
- `/open <url>` — Open a URL in the bot's Chrome browser
- `/app <chrome|terminal|files|notes|calculator>` — Launch a desktop app
- `/exec <command>` — Execute a shell command inside the bot's X11 environment
- `/type <text>` / `/key <combo>` / `/click <x> <y>` — Drive input directly
- `/tile <left|right|maximize|tile-2>` — Tile windows Hyprland-style
- `/shot` — Capture a fresh PNG screenshot into chat
