#!/usr/bin/env bash
# Setup for Claude Code cloud sessions (claude.ai/code).
#
# Paste this as the cloud environment's "Setup script", or keep that box to:
#   bash scripts/cloud-setup.sh
# It runs as root after the repository is cloned, before Claude starts, and is
# cached when it finishes in about five minutes. Keep it to tools, never
# secrets: environment values are readable by every command Claude runs.
set -euo pipefail

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

# npm version the repo declares (repo-guard enforces it in CI too).
want="$(node -p "require('./package.json').packageManager.split('@')[1]")"
[ "$(npm -v)" = "$want" ] || npm install --global "npm@$want" --no-audit --no-fund

# Dependencies. --ignore-scripts keeps postinstall hooks out of the cached image.
npm ci --ignore-scripts --no-audit --no-fund

# EAS CLI for reading builds/workflows; agents start them through the Expo
# connector, which needs no token in the session.
npm install --global eas-cli --no-audit --no-fund

# Headless Chromium for scripts/screenshot-web.mjs (web preview at phone size).
if ! command -v chromium >/dev/null && ! command -v chromium-browser >/dev/null && ! command -v google-chrome >/dev/null; then
  (apt-get update -qq && apt-get install -y -qq chromium >/dev/null) \
    || (apt-get install -y -qq chromium-browser >/dev/null) \
    || echo "cloud-setup: no Chromium package available; web screenshots will be skipped"
fi

echo "cloud-setup: node $(node -v), npm $(npm -v), eas $(eas --version 2>/dev/null | head -1)"
