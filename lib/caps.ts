// The money guard. Turns are counted per UTC day; spend is counted for the life of the database.
import type { Store } from "./store";

export const PER_VISITOR = 25;
export const PER_DAY = 120;
export const MAX_SECONDS = 15;
export const MAX_BYTES = 2 * 1024 * 1024;
const USD_PER_CHAR = 0.04 / 1000;
const LONGEST_LINE = 160;

export function openCaps(store: Store, budget: number) {
  const { db } = store;
  const day = (now: number) => new Date(now).toISOString().slice(0, 10);
  const spent = () => (db.query("SELECT usd FROM spend").get() as { usd: number }).usd;
  const affords = (chars: number) => spent() + chars * USD_PER_CHAR <= budget;

  function open(visitor: string, now: number) {
    const mine = db.query("SELECT n FROM turns WHERE day = ? AND visitor = ?").get(day(now), visitor) as { n: number } | null;
    const all = db.query("SELECT COALESCE(SUM(n), 0) AS n FROM turns WHERE day = ?").get(day(now)) as { n: number };
    return (mine?.n ?? 0) < PER_VISITOR && all.n < PER_DAY && affords(LONGEST_LINE);
  }

  return {
    open,
    // Counted before any call goes out, so requests in flight cannot overrun the cap.
    take(visitor: string, now: number): boolean {
      if (!open(visitor, now)) return false;
      db.run("INSERT INTO turns VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET n = n + 1", [day(now), visitor]);
      return true;
    },
    buyVoice(chars: number): boolean {
      if (!affords(chars)) return false;
      db.run("UPDATE spend SET usd = usd + ?", [chars * USD_PER_CHAR]);
      return true;
    },
  };
}
