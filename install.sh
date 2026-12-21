#!/usr/bin/env bash
# Sets up the kitchen display on a Raspberry Pi. Safe to run again, for example to update.
#   ./install.sh            install or update
#   ./install.sh --remove   stop starting the display automatically
set -euo pipefail

folder="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$folder"
service=/etc/systemd/system/kitchen-display.service
autostart="$HOME/.config/autostart/kitchen-display.desktop"
# The Pi's desktop won't start with no keyboard or mouse plugged in, unless this is set.
no_keyboard=WLR_LIBINPUT_NO_DEVICES=1
# With no mouse, the desktop draws its own pointer over the page, so give it an invisible one.
pointer="$HOME/.local/share/icons/kitchen-display"
pointer_setting="$HOME/.config/labwc/environment.d/kitchen-display.env"

step() { printf '\n==> %s\n' "$1"; }
stop() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }
trap 'printf "\nThe install did not finish. Fix the problem above, then run ./install.sh again.\n" >&2' ERR

[ "$(uname -s)" = Linux ] || stop "this script is for the Raspberry Pi. On this computer, use ./run.sh"
[ "$(id -u)" -ne 0 ] || stop "run it as your normal user, without sudo. It asks for your password if it needs it"

if [ "${1:-}" = --remove ]; then
  step "Removing automatic start"
  sudo systemctl disable --now kitchen-display.service || true
  sudo rm -f "$service"
  sudo systemctl daemon-reload
  rm -f "$autostart" "$pointer_setting"
  rm -rf "$pointer"
  sudo sed -i "/^$no_keyboard\$/d" /etc/environment
  echo "Done. Your settings and this folder are still here. Restart the Pi to close the display."
  exit 0
fi
[ $# -eq 0 ] || stop "unknown option: $1"

if ! command -v raspi-config >/dev/null || ! command -v labwc >/dev/null; then
  stop "this needs an up-to-date Raspberry Pi OS with desktop (not Lite)"
fi

step "Installing the browser and network tools"
sudo apt-get update
sudo apt-get install -y git chromium curl xz-utils avahi-daemon libnss-mdns wlopm

step "Installing Node, which runs the server"
# Raspberry Pi OS's own version is too old, so keep the official one in this folder.
case "$(dpkg --print-architecture)" in
  arm64) build=linux-arm64 release=latest-v24.x ;;
  amd64) build=linux-x64 release=latest-v24.x ;;
  armhf) build=linux-armv7l release=latest-v22.x ;; # the last version for 32-bit systems
  *) stop "this type of computer isn't supported" ;;
esac
line="$(curl -fsSL "https://nodejs.org/dist/$release/SHASUMS256.txt" | grep -- "-$build.tar.xz\$")"
archive="${line##* }"
if [ "$(cat .node/version 2>/dev/null || true)" = "$archive" ]; then
  echo "Already up to date."
else
  download="$(mktemp -d)"
  curl -fL --progress-bar -o "$download/$archive" "https://nodejs.org/dist/$release/$archive"
  (cd "$download" && echo "$line" | sha256sum -c -)
  rm -rf .node.new
  mkdir .node.new
  tar -xJf "$download/$archive" -C .node.new --strip-components=1
  echo "$archive" > .node.new/version
  rm -rf .node "$download"
  mv .node.new .node
fi
export PATH="$folder/.node/bin:$PATH"

step "Installing the server's packages"
npm ci --omit=dev --no-audit --no-fund
[ -e .env ] || (umask 077 && cp .env.example .env)
mkdir -p photos

step "Starting the server now and at every boot"
sudo tee "$service" >/dev/null <<UNIT
[Unit]
Description=Kitchen display server
After=network.target
# Keep trying however often it fails: nobody is there to restart it.
StartLimitIntervalSec=0

[Service]
User=$(id -un)
WorkingDirectory=${folder//%/%%}
# Lets the server turn the screen off and on.
Environment=KITCHEN_KIOSK=1
ExecStart="${folder//%/%%}/.node/bin/node" server/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable kitchen-display.service
sudo systemctl restart kitchen-display.service

step "Opening the display when the desktop starts"
mkdir -p "$(dirname "$autostart")"
cat > "$autostart" <<ENTRY
[Desktop Entry]
Type=Application
Name=Kitchen display
Exec="$folder/scripts/kiosk.sh"
ENTRY
if ! grep -qxF "$no_keyboard" /etc/environment 2>/dev/null; then
  printf '\n%s\n' "$no_keyboard" | sudo tee -a /etc/environment >/dev/null
fi
mkdir -p "$pointer/cursors" "$(dirname "$pointer_setting")"
{
  # A pointer file holding one image: 24 by 24 dots, all transparent.
  printf 'Xcur\20\0\0\0\0\0\1\0\1\0\0\0'
  printf '\2\0\375\377\30\0\0\0\34\0\0\0'
  printf '\44\0\0\0\2\0\375\377\30\0\0\0\1\0\0\0\30\0\0\0\30\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0'
  head -c 2304 /dev/zero
} > "$pointer/cursors/default"
cp "$pointer/cursors/default" "$pointer/cursors/left_ptr" # the older name for the same pointer
echo "XCURSOR_THEME=kitchen-display" > "$pointer_setting"
sudo raspi-config nonint do_boot_behaviour B4 # go straight to the desktop, without a login
sudo raspi-config nonint do_blanking 1        # don't blank the screen when nobody touches it

step "Checking that the server answers"
port="$(node -p 'JSON.parse(fs.readFileSync("config.json", "utf8")).port ?? 3000' 2>/dev/null || echo 3000)"
for _ in $(seq 30); do
  if curl -fs -o /dev/null "http://localhost:$port/api/displays"; then ready=yes; break; fi
  sleep 1
done
[ "${ready:-}" = yes ] || stop "the server isn't answering. See why with: journalctl -u kitchen-display -n 30"

cat <<DONE

The kitchen display is installed.
  This Pi's clock says $(date '+%H:%M, %A %B %-d (%Z)'). If that's wrong, set the time zone with: sudo raspi-config
  Settings are in config.json, and your Google links go in .env. After changing .env, run ./run.sh
DONE
if [ -t 0 ]; then
  read -r -p "Restart the Pi now to open the display? [y/N] " answer
  case "$answer" in [Yy]*) sudo reboot ;; esac
fi
echo "Restart the Pi when you're ready: sudo reboot"
