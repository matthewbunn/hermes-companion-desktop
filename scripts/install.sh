#!/usr/bin/env bash
# Hermes Companion — terminal installer.
#   curl -fsSL https://raw.githubusercontent.com/matthewbunn/hermes-companion-desktop/main/scripts/install.sh | bash
# Downloads the latest AppImage from GitHub Releases, installs a launcher + menu entry.
set -euo pipefail
REPO="matthewbunn/hermes-companion-desktop"
APPDIR="$HOME/.local/share/hermes-companion"
BIN="$HOME/.local/bin"
DESKTOP="$HOME/.local/share/applications/hermes-companion.desktop"

mkdir -p "$APPDIR" "$BIN" "$(dirname "$DESKTOP")"

echo "==> Finding latest Hermes Companion release…"
URL=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" \
  | grep -oE '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]*\.AppImage"' | head -1 | cut -d'"' -f4)
[ -n "${URL:-}" ] || { echo "No AppImage found in the latest release of $REPO"; exit 1; }

echo "==> Downloading $(basename "$URL")"
curl -fSL "$URL" -o "$APPDIR/HermesCompanion.AppImage"
chmod +x "$APPDIR/HermesCompanion.AppImage"
curl -fsSL "https://raw.githubusercontent.com/$REPO/main/build/icon.png" -o "$APPDIR/icon.png" 2>/dev/null || true

# launcher wrapper (falls back to extract-and-run if FUSE is unavailable)
cat > "$BIN/hermes-companion" <<'WRAP'
#!/usr/bin/env bash
APP="$HOME/.local/share/hermes-companion/HermesCompanion.AppImage"
if "$APP" "$@" 2>/tmp/.hc-fuse-err; then exit 0; fi
if grep -qi 'fuse' /tmp/.hc-fuse-err 2>/dev/null; then exec "$APP" --appimage-extract-and-run "$@"; fi
cat /tmp/.hc-fuse-err >&2; exit 1
WRAP
chmod +x "$BIN/hermes-companion"

cat > "$DESKTOP" <<EOF
[Desktop Entry]
Name=Hermes Companion
Exec=$BIN/hermes-companion
Icon=$APPDIR/icon.png
Type=Application
Categories=Network;Utility;
Comment=Chat with your Hermes agent and let it control this computer
Terminal=false
EOF
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

echo "==> Installed."
echo "    Launch from your application menu, or run:  hermes-companion"
case ":$PATH:" in *":$BIN:"*) : ;; *) echo "    NOTE: add ~/.local/bin to PATH to use the 'hermes-companion' command." ;; esac
