#!/bin/sh
# brain installer (macOS, Linux, WSL): curl -fsSL https://raw.githubusercontent.com/lxtzfr/brain/main/install.sh | sh
# Installs the `brain` CLI with npm (the latest release), then creates a brain in $BRAIN_HOME (default ~/brain).
set -eu

REPO="${BRAIN_REPO:-https://github.com/lxtzfr/brain/releases/latest/download/brain.tgz}"
HOME_DIR="${BRAIN_HOME:-$HOME/brain}"

if ! command -v node >/dev/null 2>&1; then
  echo "[brain] Node.js 20+ is needed: https://nodejs.org" >&2
  exit 1
fi
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "[brain] Node.js 20+ is needed (found $(node -v)): https://nodejs.org" >&2
  exit 1
fi

npm install -g "$REPO"
if [ -f "$HOME_DIR/.brain/manifest.json" ]; then
  (cd "$HOME_DIR" && brain sync)
else
  brain init "$HOME_DIR"
fi
