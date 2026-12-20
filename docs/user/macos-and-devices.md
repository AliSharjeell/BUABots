# macOS, Android, and iOS Device Workspaces

Each bot can run on its own chosen computer OS and optionally bind to an Android emulator, physical Android phone, Xcode iOS Simulator, or USB-connected iPhone.

## Choosing a Bot's Computer OS

Open **New Bot** (or edit an existing bot) and select **Mini-Desktop → Computer OS / Runtime**:

- **Linux (WSL2 / X11)** — Fastest default isolated desktop with OpenBUA Chrome and `trycua/cua`.
- **macOS (WSM)** — Runs real macOS Tahoe/27 on Windows via [mxhm11cr/WSM](https://github.com/mxhm11cr/WSM/releases) with Xcode, iOS Simulator, native Mac apps, and OpenBUA inside macOS. Defaults to WSM's SSH bridge on `127.0.0.1:2222` (`wsm`).
- **Native macOS** — Runs directly on a local Mac (via `scripts/macos_setup.sh --native`) or connects to a remote Mac over LAN/Tailscale SSH using multiplexed ControlMaster sockets for low latency.
- **Windows + WacOS** — Native Windows 11 with the [renzyxreal/WacOS](https://github.com/renzyxreal/WacOS/releases) Rust Liquid Glass macOS shell (~1% CPU) and paired Chrome/OpenBUA. Note that WacOS is a Windows shell; Xcode and iOS Simulator require **macOS (WSM)** or **Native macOS**.

### Installing OpenBUA inside macOS or WSM

Inside your Mac or WSM guest, build OpenBUA and run:

```bash
bash scripts/install-macos.sh
```

This installs Chrome for Testing (`mac-arm64` on Apple Silicon or `mac-x64` in WSM/Intel Macs) and the OpenBUA relay bundle into `~/.agent-gui-terminal/openbua`.

## Android Emulators, iOS Simulators, and USB iPhones

Open **Devices** in any bot's computer panel to scan, boot, preview, and bind a mobile target:

- **Android Emulators & USB Phones**: Auto-detects existing AVDs and USB devices from your Android SDK. Click **Download Lightweight Android** to install an x86_64 Android image and create a minimal-RAM `buabot_lite_android` AVD (`1536 MiB` RAM, `720x1280`, `-no-boot-anim -no-audio -no-metrics`).
- **iOS Simulators (WSM or Native macOS)**: Lists and boots Xcode simulators via `xcrun simctl` and streams compact 480p previews.
- **Physical USB iPhone on Windows**: Install Apple Devices (Microsoft Store) and `pip install pymobiledevice3`, enable Developer Mode on your iPhone, and plug it in via USB. It appears automatically in **Devices** with live 480p frames and app launching.

### Mobile Agent Controllers (Harnesses)

BUABot supports accessibility-first mobile control for fast, token-efficient automation:

1. **Callstack `agent-device`** (built into T3/BUABot's device runtime)
2. **Mobile MCP (`@mobilenext/mobile-mcp`)**
3. **Built-in fast ADB + UIAutomator** (`[a1]`, `[a2]` grounded refs) and **Xcode `simctl` / `idb` / `pymobiledevice3`**
