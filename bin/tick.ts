// For the Sprite's clock, every ten minutes: `bun bin/tick.ts` picks the dinners that are due and sends the
// messages that are due. It never thinks and never buys voice.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../server";

// The same file bin/start.sh serves from: the clock does not come through there.
const served = join(process.env.HOME ?? "", "data", "billy.db");
const env = { BILLY_DB: existsSync(served) ? served : undefined, ...process.env, BILLY_FAKE: "1" };
const app = createApp({ env });
const { dinner } = app.tick();
const { sent } = await app.send();
console.log(`${dinner} dinner${dinner === 1 ? "" : "s"} ready, ${sent} message${sent === 1 ? "" : "s"} sent`);
