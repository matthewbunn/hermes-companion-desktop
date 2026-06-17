# Hermes Companion ☤

A native desktop client for your self-hosted **Hermes agent**. Chat with your
one server brain (same memory and sessions as every other surface) **and** let
it control this computer — screenshots, shell, files, mouse & keyboard — gated
by a Claude-Code-style permission model.

It's a thin, secure native window over your existing **Hermes Companion server**
(the FastAPI service that already fronts your agent), plus on-device controls
for the laptop-agent runner.

![dark, chat-first UI styled after the official Hermes desktop app]

## Features
- **Chat** with your agent — streaming replies, same context/memory everywhere.
- **This Computer** tab — set the agent's permission mode on this machine:
  - **Read-only** — look only (screenshots, read files); no input/shell/writes.
  - **Ask** *(default)* — input flows; destructive actions (shell, writes) prompt you on screen.
  - **Auto** — full control, no prompts.
  - …plus the agent-runner status and a live activity log.
- **Settings** — point it at your Companion server and sign in once.
- System tray, single-instance, dark theme.

## Install

### Terminal (recommended)
```bash
curl -fsSL https://raw.githubusercontent.com/matthewbunn/hermes-companion-desktop/main/scripts/install.sh | bash
```
Downloads the latest AppImage, adds a `hermes-companion` command and an app-menu entry.

### Snap (local bundle)
Grab `Hermes-Companion-*.snap` from the [latest release](https://github.com/matthewbunn/hermes-companion-desktop/releases/latest):
```bash
sudo snap install --dangerous --classic ./Hermes-Companion-*.snap
```
*(`--dangerous` is for the locally-downloaded bundle; once it's on the Snap Store, `sudo snap install hermes-companion`.)*

### Flatpak (local bundle)
```bash
flatpak install --user ./Hermes-Companion-*.flatpak
flatpak run com.matthewbunn.hermescompanion
```

### AppImage (manual)
Download `Hermes-Companion-*.AppImage` from releases, then:
```bash
chmod +x Hermes-Companion-*.AppImage
./Hermes-Companion-*.AppImage           # or --appimage-extract-and-run if FUSE is missing
```

### From source
```bash
npm ci
npm start            # run
npm run dist         # build AppImage + deb into release/
```

## First run
Enter your **Companion URL** (e.g. `http://your-companion-host:8410`) and the
companion password. The app signs in, stores a session cookie locally
(`~/.config/hermes-companion/config.json`, mode 600), and you're chatting with
your agent.

## How it relates to laptop control
The **server brain** holds the `laptop` skill; this app's *This Computer* tab
just sets the on-device permission mode (`~/.local/share/laptop-agent/mode`) and
shows the laptop-agent runner. So: ask the agent in chat to *"take a screenshot
of my laptop"* and it acts through the laptop-agent runner, honoring the mode you
set here. See the companion `laptop-agent` for the runner itself.

## Security
- The app talks only to **your** Companion server; the gateway key stays on the
  server (never in this app). The app holds a signed session cookie.
- Laptop actions are gated by the permission mode and (in *ask*) an on-screen
  confirm dialog. No inbound ports are opened on this computer.

## License
MIT © 2026 matthewbunn
