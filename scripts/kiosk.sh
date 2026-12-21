#!/usr/bin/env bash
# Keeps the display open full screen on the Pi. The desktop starts this at login.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
PATH="$PWD/.node/bin:$PATH"

# Only one copy at a time.
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/kitchen-display.lock"
flock -n 9 || exit 0

profile="${XDG_CACHE_HOME:-$HOME/.cache}/kitchen-display"
mkdir -p "$profile"

while true; do
  port="$(node -p 'JSON.parse(fs.readFileSync("config.json", "utf8")).port ?? 3000' 2>/dev/null || echo 3000)"
  site="http://localhost:$port"
  until curl -fs -m 5 -o /dev/null "$site/api/displays"; do sleep 1; done

  # A power cut can leave locks behind that would stop the browser from opening.
  rm -f "$profile"/Singleton*
  chromium --kiosk "$site/display" \
    --user-data-dir="$profile" --password-store=basic --no-first-run --noerrdialogs \
    --disable-infobars --disable-session-crashed-bubble --disable-features=Translate \
    >/dev/null 2>&1 9>&- &
  browser=$!

  # The page stays connected to the server. If it's gone for a minute while the server is fine,
  # the page has crashed or frozen, so open it again.
  missing=0
  while kill -0 "$browser" 2>/dev/null; do
    sleep 10
    if [ "$(curl -fs -m 5 "$site/api/displays")" = '{"open":0}' ]; then missing=$((missing + 1)); else missing=0; fi
    if [ "$missing" -ge 6 ]; then
      kill "$browser" 2>/dev/null
      sleep 3
      kill -9 "$browser" 2>/dev/null
    fi
  done
  wait "$browser" 2>/dev/null
  sleep 3
done
