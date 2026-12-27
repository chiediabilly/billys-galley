// For the Sprite's clock: `bun bin/tick.ts` picks the dinners that are due. It never buys anything.
import { createApp } from "../server";

const { dinner } = createApp({ env: { ...process.env, BILLY_FAKE: "1" } }).tick();
console.log(`${dinner} dinner${dinner === 1 ? "" : "s"} ready`);
