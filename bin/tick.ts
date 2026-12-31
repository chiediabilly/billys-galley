// For the Sprite's clock, every ten minutes: `bun bin/tick.ts` picks the dinners that are due and sends the
// messages that are due. It never thinks and never buys voice.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../server";
import { backup } from "../lib/store";

// The same file bin/start.sh serves from: the clock does not come through there.
const served = join(process.env.HOME ?? "", "data", "billy.db");
const env = { BILLY_DB: existsSync(served) ? served : undefined, ...process.env, BILLY_FAKE: "1" };
const path = env.BILLY_DB ?? join(import.meta.dir, "..", "billy.db");
// `--copy`: today's safety copy, made again, and nothing else. bin/ship.sh asks for it before the switch.
if (process.argv.includes("--copy")) {
  console.log(backup(path, Date.now(), true) ? "safety copy made" : "nothing to copy yet");
  process.exit(0);
}
const app = createApp({ env });
const { dinner } = app.tick();
const { sent } = await app.send();
backup(path, Date.now());
console.log(`${dinner} dinner${dinner === 1 ? "" : "s"} ready, ${sent} message${sent === 1 ? "" : "s"} sent`);
