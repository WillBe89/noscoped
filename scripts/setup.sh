#!/usr/bin/env bash
# NoScoped tool installer — creates isolated Python venvs for each wrapped OSINT
# tool under ./tools/. Re-runnable (idempotent-ish). Requires python3 and git.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Where to install. Default: ./tools inside the repo (for a cloned checkout).
# Use --home (or set NOSCOPED_TOOLS) to install to ~/.noscoped/tools, which is
# where a packaged/installed NoScoped app looks by default.
TOOLS="${NOSCOPED_TOOLS:-$ROOT/tools}"
if [ "${1:-}" = "--home" ]; then TOOLS="$HOME/.noscoped/tools"; fi

mkdir -p "$TOOLS"
cd "$TOOLS"

echo "==> Installing NoScoped tools into $TOOLS"

have() { command -v "$1" >/dev/null 2>&1; }
have python3 || { echo "python3 is required"; exit 1; }
have git || { echo "git is required"; exit 1; }

# pip-installable tools (each in its own venv)
install_pip() {
  local name="$1" pkg="$2"
  if [ ! -x "$TOOLS/$name/bin/$name" ] && [ ! -x "$TOOLS/${name}-venv/bin/$name" ]; then
    echo "--> $name"
    python3 -m venv "$TOOLS/${name}-venv"
    "$TOOLS/${name}-venv/bin/pip" install -q --upgrade pip
    "$TOOLS/${name}-venv/bin/pip" install -q "$pkg"
  else
    echo "--> $name (already present)"
  fi
}

install_pip maigret maigret
install_pip holehe holehe
install_pip ignorant ignorant

# Sherlock (git; installed into its own venv)
if [ ! -d "$TOOLS/sherlock" ]; then
  echo "--> sherlock"
  git clone --depth 1 https://github.com/sherlock-project/sherlock.git "$TOOLS/sherlock"
  python3 -m venv "$TOOLS/sherlock/.venv"
  "$TOOLS/sherlock/.venv/bin/pip" install -q --upgrade pip
  "$TOOLS/sherlock/.venv/bin/pip" install -q "$TOOLS/sherlock"
else
  echo "--> sherlock (already present)"
fi

# theHarvester (git; PyPI package is a placeholder)
if [ ! -d "$TOOLS/theHarvester" ]; then
  echo "--> theHarvester"
  git clone --depth 1 https://github.com/laramies/theHarvester.git "$TOOLS/theHarvester"
  python3 -m venv "$TOOLS/theHarvester/.venv"
  "$TOOLS/theHarvester/.venv/bin/pip" install -q --upgrade pip
  # modern lxml wheel for Python 3.12/3.13
  "$TOOLS/theHarvester/.venv/bin/pip" install -q 'lxml>=5.2' || true
  "$TOOLS/theHarvester/.venv/bin/pip" install -q "$TOOLS/theHarvester"
else
  echo "--> theHarvester (already present)"
fi

# SpiderFoot (git; PyPI package is a placeholder)
if [ ! -d "$TOOLS/spiderfoot" ]; then
  echo "--> spiderfoot"
  git clone --depth 1 https://github.com/smicallef/spiderfoot.git "$TOOLS/spiderfoot"
  python3 -m venv "$TOOLS/spiderfoot-venv"
  "$TOOLS/spiderfoot-venv/bin/pip" install -q --upgrade pip
  "$TOOLS/spiderfoot-venv/bin/pip" install -q 'lxml>=5.2' || true
  grep -ivE '^lxml' "$TOOLS/spiderfoot/requirements.txt" > /tmp/sf-reqs.txt
  "$TOOLS/spiderfoot-venv/bin/pip" install -q -r /tmp/sf-reqs.txt
else
  echo "--> spiderfoot (already present)"
fi

echo ""
echo "==> Done. Tools installed under ./tools/"
echo "    NoScoped will auto-detect these paths on next launch."
echo "    (Override any path under Settings if you installed elsewhere.)"
