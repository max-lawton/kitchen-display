#!/usr/bin/env bash
# Gets the latest version from GitHub. On the Pi, it also restarts the display.
#   ./update.sh              keeps the settings changed on this computer or from the phone
#   ./update.sh --settings   uses the settings from GitHub instead
set -euo pipefail

stop() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }

# Everything is in a function, so the shell has read it all before this file is itself updated.
main() {
  cd "$(dirname "${BASH_SOURCE[0]}")"
  local use_github_settings=no
  case "${1:-}" in
    '') ;;
    --settings) use_github_settings=yes ;;
    *) stop "unknown option: $1" ;;
  esac
  [ -d .node/bin ] && PATH="$PWD/.node/bin:$PATH"
  local service=/etc/systemd/system/kitchen-display.service

  command -v git >/dev/null || stop "git isn't installed. On the Pi: sudo apt-get install git"
  git rev-parse --git-dir >/dev/null 2>&1 || stop "this folder didn't come from GitHub, so there is nothing to update from"
  git rev-parse '@{upstream}' >/dev/null 2>&1 || stop "this branch isn't connected to GitHub. Try: git branch --set-upstream-to=origin/main"

  echo "Checking GitHub..."
  get_latest || access_help

  # Never overwrite code that was changed here. Settings are handled below.
  local changed
  changed="$(git diff HEAD --name-only -- . ':(exclude)config.json')"
  [ -z "$changed" ] || stop "these files were changed on this computer. Commit them, or undo the changes with \"git restore\":
$changed"
  git merge-base --is-ancestor HEAD '@{upstream}' || {
    git merge-base --is-ancestor '@{upstream}' HEAD &&
      stop "this computer is ahead of GitHub. There is nothing to get, but you can send your changes with: git push"
    stop "this computer and GitHub both have new commits. Combine them with: git pull --rebase"
  }

  local before after
  before="$(git rev-parse HEAD)"
  after="$(git rev-parse '@{upstream}')"

  # Set aside settings that differ from the version last downloaded, and put them back afterwards.
  mine=""
  if ! git diff --quiet HEAD -- config.json; then
    if [ "$use_github_settings" = yes ]; then
      cp config.json config.backup.json
      echo "Using the settings from GitHub. Yours are saved in config.backup.json"
    else
      mine="$(mktemp)"
      cp config.json "$mine"
      trap put_back EXIT
    fi
    if [ "$use_github_settings" = yes ] || [ "$before" != "$after" ]; then git restore --staged --worktree config.json; fi
  fi

  if [ "$before" = "$after" ]; then
    echo "Already the latest version."
  else
    git merge --quiet --ff-only '@{upstream}'
    echo "Updated:"
    git --no-pager log --format='  - %s' "$before..$after"
  fi
  if [ -n "$mine" ]; then
    put_back
    [ "$before" = "$after" ] || echo "Kept the settings from this computer."
  fi

  if [ ! -e "$service" ]; then
    [ "$before" = "$after" ] || echo "If the display is running, stop it with Control-C. Then start it with ./run.sh"
    return
  fi

  # On the Pi. A changed installer sets up more than this script can, so let it do the work.
  if ! git diff --quiet "$before" "$after" -- install.sh scripts; then
    ./install.sh
    return
  fi
  local packages=no
  if [ ! -e node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    packages=yes
    npm ci --omit=dev --no-audit --no-fund || stop "the packages didn't install. Check the internet connection, then run ./update.sh again"
    touch node_modules/.package-lock.json
  fi
  if [ "$before" != "$after" ] || [ "$packages" = yes ]; then ./run.sh; fi
}

# A public project can be read by anyone, without a key. Otherwise use this computer's own access.
get_latest() {
  local address
  address="$(git remote get-url origin | sed -E 's#^git@github.com:#https://github.com/#')"
  case "$address" in
    https://github.com/*)
      GIT_TERMINAL_PROMPT=0 git fetch --quiet "$address" '+refs/heads/*:refs/remotes/origin/*' 2>/dev/null && return ;;
  esac
  git fetch --quiet
}

put_back() {
  [ -n "$mine" ] && [ -e "$mine" ] || return 0
  cp "$mine" config.json.new
  mv config.json.new config.json
  rm -f "$mine"
}

access_help() {
  local address page key
  address="$(git remote get-url origin)"
  page="$(printf '%s' "$address" | sed -E 's#^git@github.com:#https://github.com/#; s#\.git$##')/settings/keys"
  key="$(cat "$HOME"/.ssh/id_ed25519.pub 2>/dev/null || true)"
  {
    printf '\nCould not reach the project on GitHub. If the internet is working, this computer needs permission:\n'
    if [ -z "$key" ]; then
      printf '  1. Make a key for this computer: ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519\n'
      printf '  2. Run ./update.sh again. It will show you the key and where to add it.\n'
    else
      printf '  1. Open %s and choose "Add deploy key".\n' "$page"
      printf '  2. Paste this key, and leave "Allow write access" off:\n\n%s\n\n' "$key"
      printf '  3. Run ./update.sh again.\n'
    fi
  } >&2
  exit 1
}

main "$@"
exit
