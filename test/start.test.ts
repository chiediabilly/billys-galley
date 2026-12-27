// bin/start.sh: finds both connectors in the Sprite's list. Run here with a stand-in for curl and for the server.
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dir, "../bin/start.sh");
const at = (provider: string, id: string, more: object = {}) =>
  ({ id, provider, gateway_base_url: `http://sprite.internal/v1/gateway/${provider}/${id}`, ...more });

function start(list: string | null) {
  const dir = mkdtempSync(join(tmpdir(), "billy-start-"));
  const stub = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  writeFileSync(join(dir, "list.json"), list ?? "");
  stub("curl", list === null ? "exit 7" : `echo "$@" > "${dir}/asked"; cat "${dir}/list.json"`);
  // The inline script runs on the real Bun; "bun server.ts" only reports what it was given.
  stub("bun", `if [ "$1" = -e ]; then exec "${process.execPath}" "$@"; fi
echo "claude=\${BILLY_CLAUDE-} eleven=\${BILLY_ELEVEN-} fake=\${BILLY_FAKE-} run=$*"`);
  const run = Bun.spawnSync(["bash", script], { env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir } });
  return { out: run.stdout.toString().trim(), err: run.stderr.toString(), code: run.exitCode, asked: () => Bun.file(join(dir, "asked")).text() };
}
const list = (...connections: object[]) => JSON.stringify({ connections });
const claude = at("claude", "c1");
const eleven = at("custom_api", "e1", { provider_info: { base_api_url: "https://api.elevenlabs.io" } });
const C = "http://sprite.internal/v1/gateway/claude/c1", E = "http://sprite.internal/v1/gateway/custom_api/e1";

describe("start.sh", () => {
  test("both connectors", async () => {
    const r = start(list(at("custom_api", "other", { provider_info: { base_api_url: "https://api.telegram.org" } }), eleven, claude));
    expect(r.out).toBe(`claude=${C} eleven=${E} fake= run=server.ts`);
    expect(await r.asked()).toContain("http://sprite.internal/v1/gateway/list");
  });
  test("a Custom API connector known only by its name", () => {
    expect(start(list(at("custom_api", "e1", { provider_account_name: "ElevenLabs" }))).out).toBe(`claude= eleven=${E} fake= run=server.ts`);
  });
  test("Claude alone", () => expect(start(list(claude)).out).toBe(`claude=${C} eleven= fake= run=server.ts`));
  test("a Claude API key connector works, linked billing wins", () => {
    const key = at("anthropic", "k1");
    expect(start(list(key)).out).toBe("claude=http://sprite.internal/v1/gateway/anthropic/k1 eleven= fake= run=server.ts");
    expect(start(list(key, claude)).out).toBe(`claude=${C} eleven= fake= run=server.ts`);
  });
  test("Fly's own ElevenLabs and OpenRouter connectors are not used", () => {
    const r = start(list(at("elevenlabs", "f1"), at("openrouter", "o1")));
    expect(r.out).toBe("claude= eleven= fake=1 run=server.ts");
    expect(r.err).toContain("practice lines");
  });
  for (const [name, answer] of [["no answer", null], ["not JSON", "<html>"]] as const) {
    test(`${name}: practice lines, never a crash`, () => {
      const r = start(answer);
      expect(r.code).toBe(0);
      expect(r.out).toBe("claude= eleven= fake=1 run=server.ts");
    });
  }
});
