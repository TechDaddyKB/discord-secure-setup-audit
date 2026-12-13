#!/usr/bin/env bash
set -euo pipefail
# Give the test a throwaway keyring without opening the login keyring.
unset WAYLAND_DISPLAY; export XDG_SESSION_TYPE=x11
export HOME="$(mktemp -d)"
export XDG_DATA_HOME="$HOME/data" XDG_CONFIG_HOME="$HOME/config" XDG_RUNTIME_DIR="$HOME/runtime"
mkdir -m700 -p "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_RUNTIME_DIR"
trap 'rm -rf -- "$HOME"' EXIT
dbus-run-session -- bash -ec '
  printf "%s" "fictional temporary password" | gnome-keyring-daemon --unlock --components=secrets
  node tests/packaged.mjs "$@"
' -- "$@"
