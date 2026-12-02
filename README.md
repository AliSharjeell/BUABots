<p align="center">
  <img src=".github/readme/logo.png" alt="BUABot Logo" width="96" />
</p>

<h1 align="center">BUABot</h1>

<p align="center">
  BUABot is a desktop multi-bot environment cloned from <a href="https://github.com/pingdotgg/t3code">T3 Code</a>, where threads are replaced with autonomous bots that each get their own customizable interactive avatar, real provider-backed chat workspace, and isolated Linux mini-desktop.
</p>

![BUABot Preview](.github/readme/preview.png)

![BUABot Demo](.github/readme/demo.gif)

## Features

- **T3 Code Foundation**: Cloned from [T3 Code](https://github.com/pingdotgg/t3code) with an Electron + React + Effect server architecture, rebranded to BUABot with isolated `~/.buabot` state.
- **Glisse Liquid Glass Sidebar**: Translucent monochrome-tinted Liquid Glass sidebar using [Glisse](https://github.com/0kzh/glisse), Windows Acrylic, and macOS vibrancy.
- **Interactive Bot Avatars**: Powered by [Open Bot Avatar](https://github.com/DominikScholz/open-bot-avatar) with `flat`, `fluffy`, and `glass` materials, preset silhouettes, custom SVG JSON support, and live state animations.
- **Per-Bot Mini-Desktop**: Powered by [agent-gui-terminal](https://github.com/AliSharjeell/agent-gui-terminal) (`services/agent-gui-terminal`, `agui` daemon on `127.0.0.1:7800`) providing each bot with an isolated Linux mini-OS (Xvfb, Openbox, Chrome, noVNC) and a resizable live split preview with human-in-the-loop takeover.

## Running BUABot

1. Install workspace dependencies:

```bash
pnpm install
```

2. Set up the vendored `agent-gui-terminal` (`agui`) mini-desktop runtime (uses WSL2 on Windows, or native Linux/macOS):

```bash
pnpm run setup:agui
pnpm run agui:health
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

## License

MIT — see [LICENSE](LICENSE).
