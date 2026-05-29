#!/bin/bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_SUPPORT_DIR="$HOME/Library/Application Support/voice-memo-processor"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
PLIST_NAME="com.voice-memo-processor.watcher.plist"
PLIST_PATH="$LAUNCH_AGENTS_DIR/$PLIST_NAME"
RUN_SH_PATH="$APP_SUPPORT_DIR/run.sh"
REPO_PATH_FILE="$APP_SUPPORT_DIR/repo-path.txt"

install() {
  mkdir -p "$APP_SUPPORT_DIR" "$LAUNCH_AGENTS_DIR"

  cp "$REPO_DIR/run.sh" "$RUN_SH_PATH"
  chmod 755 "$RUN_SH_PATH"
  printf '%s\n' "$REPO_DIR" > "$REPO_PATH_FILE"

  cp "$REPO_DIR/$PLIST_NAME" "$PLIST_PATH"
  python3 - <<'PY' "$PLIST_PATH" "$HOME"
import pathlib, sys
path = pathlib.Path(sys.argv[1])
home = sys.argv[2]
path.write_text(path.read_text().replace('/Users/jon', home))
PY

  launchctl unload "$PLIST_PATH" >/dev/null 2>&1 || true
  launchctl load "$PLIST_PATH" >/dev/null 2>&1 || true

  echo "Installed:"
  echo "  $RUN_SH_PATH"
  echo "  $REPO_PATH_FILE"
  echo "  $PLIST_PATH"
  echo
  echo "Full Disk Access note: if macOS blocks the watcher from reading Voice Memos or writing state,"
  echo "add /bin/bash and your Node binary (/opt/homebrew/bin/node or /usr/local/bin/node) to"
  echo "Privacy & Security → Full Disk Access."
  echo
  echo "Launch agent reloaded."
}

uninstall() {
  launchctl unload "$PLIST_PATH" >/dev/null 2>&1 || true
  rm -f "$PLIST_PATH" "$RUN_SH_PATH" "$REPO_PATH_FILE"
  echo "Removed:"
  echo "  $RUN_SH_PATH"
  echo "  $REPO_PATH_FILE"
  echo "  $PLIST_PATH"
  echo
  echo "If you want to remove access prompts too, revoke Automation / Full Disk Access entries manually."
}

case "${1:-}" in
  ""|--install)
    install
    ;;
  --uninstall)
    uninstall
    ;;
  -h|--help)
    echo "Usage: $(basename "$0") [--install|--uninstall]"
    ;;
  *)
    echo "Usage: $(basename "$0") [--install|--uninstall]" >&2
    exit 1
    ;;
esac
