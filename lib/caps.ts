// The money guard. Turns are counted per UTC day; spend is counted for the life of the database.
import type { Store } from "./store";

export const PER_VISITOR = 25;
export const PER_DAY = 120;
export const MAX_SECONDS = 15;
export const MAX_BYTES = 400 * 1024; // room for 15 seconds off a browser
// Dropping the cookie makes a new visitor, so new visitors are rationed. No address is kept.
export const NEW_PER_HOUR = 20;
// Voice: Eleven v4 Turbo per character, https://elevenlabs.io/pricing/api
const USD_PER_CHAR = 0.04 / 1000;
const LONGEST_LINE = 160;
// Hearing: Scribe v2 per hour of audio, same page.
export const USD_PER_SECOND = 0.20 / 3600;
// Thinking: Haiku 5.5 up to 100K tokens in, https://platform.claude.com/docs/en/about-claude/pricing
export const USD_PER_TOKEN_IN = 0.1e-6;
export const USD_PER_TOKEN_OUT = 0.5e-6;
export const voiceCost = (chars: number) => chars * USD_PER_CHAR;
// What one spoken turn can cost at worst.
const WORST_TURN = voiceCost(LONGEST_LINE) + MAX_SECONDS * USD_PER_SECOND + 0.0005;

export function openCaps(store: Store, budget: number) {
  const { db } = store;
  const day = (now: number) => new Date(now).toISOString().slice(0, 10);
  const hour = (now: number) => new Date(now).toISOString().slice(0, 13);
  const spent = () => (db.query("SELECT usd FROM spend").get() as { usd: number }).usd;
  const affords = (usd: number) => spent() + usd <= budget;
  const add = (usd: number) => db.run("UPDATE spend SET usd = usd + ?", [usd]);

  // A turn counted this week, or a first turn on record: not a newcomer.
  const isKnown = (visitor: string) =>
    db.query("SELECT 1 FROM firsts WHERE visitor = ? UNION SELECT 1 FROM turns WHERE visitor = ?").get(visitor, visitor) !== null;

  function open(visitor: string, now: number) {
    const mine = db.query("SELECT n FROM turns WHERE day = ? AND visitor = ?").get(day(now), visitor) as { n: number } | null;
    const all = db.query("SELECT COALESCE(SUM(n), 0) AS n FROM turns WHERE day = ?").get(day(now)) as { n: number };
    const fresh = isKnown(visitor) ? 0 : (db.query("SELECT COUNT(*) AS n FROM firsts WHERE hour = ?").get(hour(now)) as { n: number }).n;
    return (mine?.n ?? 0) < PER_VISITOR && all.n < PER_DAY && fresh < NEW_PER_HOUR && affords(WORST_TURN);
  }

  return {
    open,
    // Counted before any call goes out, so requests in flight cannot overrun the cap.
    take(visitor: string, now: number): boolean {
      if (!open(visitor, now)) return false;
      const known = isKnown(visitor);
      db.run("INSERT INTO turns VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET n = n + 1", [day(now), visitor]);
      if (!known) db.run("INSERT OR IGNORE INTO firsts VALUES (?, ?)", [visitor, hour(now)]);
      return true;
    },
    // Held before every paid call, so a call that dies without reporting is still counted.
    reserve(usd: number): boolean {
      if (!affords(usd)) return false;
      add(usd);
      return true;
    },
    // Swaps the reservation for what the call reported.
    settle(reserved: number, actual: number) {
      add(actual - reserved);
    },
  };
}
