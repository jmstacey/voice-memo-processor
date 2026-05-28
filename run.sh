#!/bin/bash
# Locate node across Homebrew install locations (Apple Silicon vs Intel)
if [ -x /opt/homebrew/bin/node ]; then
  NODE=/opt/homebrew/bin/node
elif [ -x /usr/local/bin/node ]; then
  NODE=/usr/local/bin/node
else
  echo "pi-voice-memo-processor: node not found" >&2
  exit 1
fi
exec "$NODE" "$(dirname "$0")/watch.js"
