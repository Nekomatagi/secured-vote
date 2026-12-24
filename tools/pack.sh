#!/usr/bin/env bash
# Makes vote-watch.zip for the PC: one folder "vote-watch", ready to unzip on D:\
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-vote-watch.zip}"; case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
app="$tmp/vote-watch"; mkdir -p "$app/tools"
cp -R src windows votes "$app/"
cp tools/connect-gmail.js "$app/tools/"
cp ./*.cmd ./*.url README.md CHANGELOG.md LICENSE package.json rules.json "$app/"
# Old Windows programs need Windows line endings
find "$app" -maxdepth 1 -type f \( -name '*.cmd' -o -name '*.url' -o -name '*.md' -o -name LICENSE \) -exec sed -i 's/\r$//; s/$/\r/' {} +
rm -f "$out"; (cd "$tmp" && zip -qr -X "$out" vote-watch)
echo "Made $out ($(node -p "require('./package.json').version"))"
