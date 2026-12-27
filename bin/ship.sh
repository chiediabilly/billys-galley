#!/bin/bash
# Puts the committed code on the Sprite: bin/ship.sh [sprite] [org]
# Each version gets its own folder and ~/live points at the live one. What people told Billy lives in ~/data and is never touched.
set -eu
cd "$(dirname "$0")/.."
sprite="${1:-billy-galley}" org="${2:-personal}" version="$(git rev-parse --short HEAD)"
bun test
pack="$(mktemp)"
git archive HEAD | gzip > "$pack"
chmod 644 "$pack" # the Sprite keeps the file mode
fly sprites file push -o "$org" "$pack" "$sprite:/tmp/app-$version.tgz"
fly sprites exec -o "$org" -s "$sprite" -- bash -c "
  set -eu
  mkdir -p ~/data ~/versions/$version
  tar xzf /tmp/app-$version.tgz -C ~/versions/$version
  ln -sfn ~/versions/$version ~/live"
fly sprites services register -o "$org" "$sprite" http --port 8080 --protocol http --restart always -- bash /home/sprite/live/bin/start.sh
fly sprites services restart -o "$org" "$sprite" http
echo "$version is on $sprite"
