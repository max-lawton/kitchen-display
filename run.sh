#!/usr/bin/env bash
# Runs the kitchen display.
#   On your own computer: starts the server and opens the display. Press Control-C to stop.
#   On an installed Pi:   restarts the server, for example after changing .env.
#   ./run.sh --no-open    starts the server without opening a browser
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
[ -d .node/bin ] && PATH="$PWD/.node/bin:$PATH"

case "${1:-}" in
  ''|--no-open) ;;
  *) echo "Unknown option: $1" >&2; exit 1 ;;
esac

if [ -e /etc/systemd/system/kitchen-display.service ]; then
  sudo systemctl restart kitchen-display.service
  echo "Restarted. The display reloads by itself in a few seconds."
  echo "To watch the server's messages: journalctl -u kitchen-display -f"
  exit 0
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "This needs Node 22 or newer. Get it from https://nodejs.org" >&2
  exit 1
fi

# Install packages the first time, and again whenever the list of them changes.
if [ ! -e node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-audit --no-fund
  touch node_modules/.package-lock.json
fi
if [ ! -e .env ]; then
  (umask 077 && cp .env.example .env)
  echo "Made a .env file for your Google links."
fi

if [ "${1:-}" != --no-open ]; then
  port="$(node -p 'JSON.parse(fs.readFileSync("config.json", "utf8")).port ?? 3000' 2>/dev/null || echo 3000)"
  server=$$ # "exec" below keeps this number for the server
  (
    sleep 1
    for _ in $(seq 20); do
      kill -0 "$server" 2>/dev/null || exit 0
      if curl -fs -o /dev/null "http://localhost:$port/api/displays"; then
        if command -v open >/dev/null; then open "http://localhost:$port/display"
        elif command -v xdg-open >/dev/null; then xdg-open "http://localhost:$port/display"; fi
        exit 0
      fi
      sleep 0.5
    done
  ) &
fi
exec node server/index.js
