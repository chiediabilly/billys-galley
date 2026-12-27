#!/bin/bash
# Starts Billy on his Sprite. The way to his brain and his voice is looked up, never written down, and no key is ever here.
set -eu
cd "$(dirname "$0")/.."
export BILLY_DB="${BILLY_DB:-$HOME/data/billy.db}" PORT="${PORT:-8080}"
mkdir -p "$(dirname "$BILLY_DB")"
# Two lines: Claude's connector, then the Custom API one that points at ElevenLabs.
# Fly's own ElevenLabs connector refuses speech both ways, so it is never picked.
found=$(curl -sS -m 10 "http://sprite.internal/v1/gateway/list" | bun -e '
  const { connections = [] } = await Bun.stdin.json();
  const claude = connections.find((c) => c.provider === "claude") ?? connections.find((c) => c.provider === "anthropic"); // linked billing, else a Claude API key
  const eleven = connections.find((c) => String(c.provider).startsWith("custom") && /eleven/i.test(JSON.stringify(c)));
  console.log(claude?.gateway_base_url ?? "");
  console.log(eleven?.gateway_base_url ?? "");') || found=""
claude=$(printf '%s\n' "$found" | sed -n 1p)
eleven=$(printf '%s\n' "$found" | sed -n 2p)
if [ -n "$claude" ]; then export BILLY_CLAUDE="$claude"; else echo "no Claude connector for this Sprite: Billy thinks with his ready lines" >&2; fi
if [ -n "$eleven" ]; then export BILLY_ELEVEN="$eleven"; else echo "no ElevenLabs connector for this Sprite: Billy is typing only, no voice" >&2; fi
if [ -z "$claude$eleven" ]; then
  echo "neither connector: Billy is on practice lines" >&2
  export BILLY_FAKE=1
fi
exec bun server.ts
