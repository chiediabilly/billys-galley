#!/bin/bash
# Starts Billy on his Sprite. The way to his voice is looked up, never written down, and no key is ever here.
set -eu
cd "$(dirname "$0")/.."
export BILLY_DB="${BILLY_DB:-$HOME/data/billy.db}" PORT="${PORT:-8080}"
mkdir -p "$(dirname "$BILLY_DB")"
# A connector with its owner's own key wins over the managed one.
gateway=$(curl -sS -m 10 "http://sprite.internal/v1/gateway/list?provider=openrouter" | bun -e '
  const { connections = [] } = await Bun.stdin.json();
  const mine = connections.filter((c) => c.provider === "openrouter");
  const pick = mine.find((c) => c.connection_type !== "provisioned") ?? mine[0];
  if (pick) console.log(pick.gateway_base_url + "/v1");') || gateway=""
if [ -n "$gateway" ]; then
  export BILLY_GATEWAY="$gateway"
else
  echo "no OpenRouter connector for this Sprite: Billy is on practice lines" >&2
  export BILLY_FAKE=1
fi
exec bun server.ts
