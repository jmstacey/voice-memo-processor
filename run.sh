#!/bin/bash
# Locate the repo from the script location when run in-place.
# If the launcher copy lives in ~/Library/Application Support, fall back
# to the checked-out repo path.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$SCRIPT_DIR/watch.js" ]; then
  REPO_DIR="$SCRIPT_DIR"
else
  REPO_DIR="/Users/jon/Documents/Code/voice-memo-processor"
fi

# Locate node across Homebrew install locations (Apple Silicon vs Intel)
if [ -x /opt/homebrew/bin/node ]; then
  NODE=/opt/homebrew/bin/node
elif [ -x /usr/local/bin/node ]; then
  NODE=/usr/local/bin/node
else
  echo "voice-memo-processor: node not found" >&2
  exit 1
fi

exec "$NODE" "$REPO_DIR/watch.js"
