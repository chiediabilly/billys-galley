// The guard. Turns are counted per UTC day; ElevenLabs credits per calendar month.
// Thinking costs next to nothing; the voice is what runs out, so only the voice has a budget.
import type { Meter } from "./ai";
import type { Store } from "./store";

export const PER_VISITOR = 60;
export const PER_DAY = 1000;
export const MAX_SECONDS = 15;
// Heard this much more than the file seemed to hold, and the file lied.
export const LIE_SECONDS = 2;
// This many different visitors sending lying files within the hour, and nobody is heard.
export const LIES_AN_HOUR = 5;
export const MAX_BYTES = 400 * 1024; // room for 15 seconds off a browser
// Dropping the cookie makes a new visitor, so new visitors are rationed. No address is kept.
export const NEW_PER_HOUR = 60;
// One busy day cannot eat the month: what everybody together may hear and speak in a day.
export const DAY_CREDITS = 3000;
// The brain answers past every other limit. This only stops a script from draining it.
export const THOUGHTS_EACH = 200;
export const THOUGHTS_A_DAY = 5000;
// The voice stops here each month, under the key's own 20,000.
export const MONTH_CREDITS = 18_000;
// What one visitor's hearing and speaking may use in a day: plenty for one real person.
export const VISITOR_CREDITS = 1500;
// Eleven v4 Turbo: the «character-cost» header read 0.2 a character, 27/12.
export const CREDITS_PER_CHAR = 0.2;
// Speech to text is 330 credits a minute, https://elevenlabs.io/pricing
export const CREDITS_PER_SECOND = 330 / 60;
// Our count ran under ElevenLabs' own: 6,484 against 7,177 in December. Every figure carries this on top.
export const SAFETY = 1.12;
// The longest recording let in, in whole seconds: what hearing is held at.
export const HOLD_SECONDS = MAX_SECONDS + 1;
/** What ElevenLabs says it billed, as the meter counts it. */
export const billedCredits = (cost: number) => cost * SAFETY;
/** Held before a line is spoken. */
export const speechCredits = (chars: number) => billedCredits(voiceCredits(chars));
/** Held before hearing with no figure; charged after it by the seconds reported, rounded up. */
export const hearCredits = (seconds?: number) =>
  billedCredits((Number.isFinite(seconds) && seconds! > 0 ? Math.ceil(seconds!) : HOLD_SECONDS) * CREDITS_PER_SECOND);
// Haiku 5.5, dollars a million tokens: Anthropic's pricing page, read 31/12/2026.
const DOLLARS_IN = 0.1;
const DOLLARS_OUT = 0.5;
// The brain's day. The credit left has to last until 07/01.
export const BRAIN_DOLLARS_A_DAY = 10;
// One reservation: what, when and whose. It can be settled once.
export type Slip = { credits: number; month: string; day: string; payer: string | null; done?: boolean };
const LONGEST_LINE = 200; // with its tags
export const voiceCredits = (chars: number) => chars * CREDITS_PER_CHAR;
// What one spoken turn can use at worst.
const WORST_TURN = speechCredits(LONGEST_LINE) + hearCredits();

export function openCaps(store: Store, limit: number, each: number = VISITOR_CREDITS, daily: number = DAY_CREDITS, dollars: number = BRAIN_DOLLARS_A_DAY) {
  const { db } = store;
  // The brain's tokens, by day.
  db.run("CREATE TABLE IF NOT EXISTS brain (day TEXT PRIMARY KEY, input REAL, output REAL)");
  const budget = Number.isFinite(dollars) && dollars >= 0 ? dollars : BRAIN_DOLLARS_A_DAY;
  // A liar whose address is already counted: not heard either, and no part of everybody's limit.
  db.run("CREATE TABLE IF NOT EXISTS hushed (visitor TEXT, at INTEGER)");
  db.run("CREATE INDEX IF NOT EXISTS hushed_visitor ON hushed(visitor)");
  db.run("CREATE INDEX IF NOT EXISTS hushed_at ON hushed(at)");
  const cost = (input: number, output: number) => (input * DOLLARS_IN + output * DOLLARS_OUT) / 1e6;
  const day = (now: number) => new Date(now).toISOString().slice(0, 10);
  const hour = (now: number) => new Date(now).toISOString().slice(0, 13);
  const month = (now: number) => new Date(now).toISOString().slice(0, 7);
  const used = (now: number) => (db.query("SELECT used FROM credits WHERE month = ?").get(month(now)) as { used: number } | null)?.used ?? 0;
  const theirs = (visitor: string, now: number) =>
    (db.query("SELECT used FROM visitor_credits WHERE day = ? AND visitor = ?").get(day(now), visitor) as { used: number } | null)?.used ?? 0;
  const today = (now: number) => (db.query("SELECT used FROM day_credits WHERE day = ?").get(day(now)) as { used: number } | null)?.used ?? 0;
  // Room under the month's credits, the day's for everybody and, when we know who, under theirs.
  const affords = (credits: number, now: number, visitor?: string) =>
    used(now) + credits <= limit && today(now) + credits <= daily && (!visitor || theirs(visitor, now) + credits <= each);
  const add = (credits: number, now: number, visitor?: string) => {
    db.run("INSERT INTO credits VALUES (?, ?) ON CONFLICT (month) DO UPDATE SET used = used + excluded.used", [month(now), credits]);
    db.run("INSERT INTO day_credits VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET used = used + excluded.used", [day(now), credits]);
    if (visitor) db.run("INSERT INTO visitor_credits VALUES (?, ?, ?) ON CONFLICT (day, visitor) DO UPDATE SET used = used + excluded.used", [day(now), visitor, credits]);
  };

  // Updates only: a day since purged, or a payer since wiped, gets no row of its own back.
  function settleSlip(slip: Slip, actual: number) {
    if (slip.done || !(Number.isFinite(actual) && actual >= 0)) return;
    slip.done = true;
    const by = actual - slip.credits;
    db.run("UPDATE credits SET used = used + ? WHERE month = ?", [by, slip.month]);
    db.run("UPDATE day_credits SET used = used + ? WHERE day = ?", [by, slip.day]);
    if (slip.payer) db.run("UPDATE visitor_credits SET used = used + ? WHERE day = ? AND visitor = ?", [by, slip.day, slip.payer]);
  }

  // What the gateway asks before every call to the brain, and tells after it.
  function brainMeter(now: () => number): Meter {
    return {
      hold(input, output) {
        const when = day(now());
        const spent = db.query("SELECT input, output FROM brain WHERE day = ?").get(when) as { input: number; output: number } | null;
        if (cost((spent?.input ?? 0) + input, (spent?.output ?? 0) + output) > budget) return null;
        db.run("INSERT INTO brain VALUES (?, ?, ?) ON CONFLICT (day) DO UPDATE SET input = input + excluded.input, output = output + excluded.output", [when, input, output]);
        return { day: when, input, output };
      },
      settle(slip, usage) {
        const input = usage?.input_tokens, output = usage?.output_tokens;
        if (slip.done || !Number.isFinite(input) || !Number.isFinite(output)) return;
        slip.done = true;
        db.run("UPDATE brain SET input = input + ?, output = output + ? WHERE day = ?", [input! - slip.input, output! - slip.output, slip.day]);
      },
    };
  }

  // A turn counted this week, or a first turn on record: not a newcomer.
  const isKnown = (visitor: string) =>
    db.query("SELECT 1 FROM firsts WHERE visitor = ? UNION SELECT 1 FROM turns WHERE visitor = ?").get(visitor, visitor) !== null;

  function open(visitor: string, now: number) {
    const mine = db.query("SELECT n FROM turns WHERE day = ? AND visitor = ?").get(day(now), visitor) as { n: number } | null;
    const all = db.query("SELECT COALESCE(SUM(n), 0) AS n FROM turns WHERE day = ?").get(day(now)) as { n: number };
    const fresh = isKnown(visitor) ? 0 : (db.query("SELECT COUNT(*) AS n FROM firsts WHERE hour = ?").get(hour(now)) as { n: number }).n;
    return (mine?.n ?? 0) < PER_VISITOR && all.n < PER_DAY && fresh < NEW_PER_HOUR;
  }

  // No more hearing today for who sent a lying file; five of them in an hour and nobody is heard for the hour.
  function earsOpen(visitor: string, now: number) {
    const mine = db.query("SELECT at FROM lies WHERE visitor = ?1 UNION ALL SELECT at FROM hushed WHERE visitor = ?1").all(visitor) as { at: number }[];
    const all = db.query("SELECT COUNT(DISTINCT +visitor) AS n FROM lies WHERE at > ?").get(now - 3600_000) as { n: number };
    return !mine.some((l) => day(l.at) === day(now)) && all.n < LIES_AN_HOUR;
  }

  return {
    open,
    earsOpen,
    // `counts` false: this visitor is not heard, but their lie adds nothing to everybody's limit.
    lied(visitor: string, now: number, counts = true) {
      if (counts) db.run("INSERT INTO lies VALUES (?, ?)", [visitor, now]);
      else {
        db.run("DELETE FROM hushed WHERE at <= ?", [now - 2 * 86400_000]);
        db.run("INSERT INTO hushed VALUES (?, ?)", [visitor, now]);
      }
    },
    // A wipe gives the visitor a new name; what is held against the old one goes with it.
    moved(from: string, to: string) { db.run("UPDATE hushed SET visitor = ? WHERE visitor = ?", [to, from]); },
    // Room left for him to hear and speak, this month and for this visitor today. Past it he still reads and writes.
    voiceOpen: (visitor: string, now: number) => affords(WORST_TURN, now, visitor),
    // Whether the brain may be asked, and counted if so.
    think(visitor: string, now: number): boolean {
      const mine = db.query("SELECT n FROM thoughts WHERE day = ? AND visitor = ?").get(day(now), visitor) as { n: number } | null;
      const all = db.query("SELECT COALESCE(SUM(n), 0) AS n FROM thoughts WHERE day = ?").get(day(now)) as { n: number };
      if ((mine?.n ?? 0) >= THOUGHTS_EACH || all.n >= THOUGHTS_A_DAY) return false;
      db.run("INSERT INTO thoughts VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET n = n + 1", [day(now), visitor]);
      return true;
    },
    // Counted before any call goes out, so requests in flight cannot overrun the cap.
    take(visitor: string, now: number): boolean {
      if (!open(visitor, now)) return false;
      const known = isKnown(visitor);
      db.run("INSERT INTO turns VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET n = n + 1", [day(now), visitor]);
      if (!known) db.run("INSERT OR IGNORE INTO firsts VALUES (?, ?)", [visitor, hour(now)]);
      return true;
    },
    // Held before every paid call, so a call that dies without reporting is still counted.
    reserve(credits: number, now: number, visitor?: string): Slip | null {
      if (!affords(credits, now, visitor)) return null;
      add(credits, now, visitor);
      return { credits, month: month(now), day: day(now), payer: visitor ?? null };
    },
    // Swaps the reservation for what the call reported.
    settle: settleSlip,
    known: isKnown,
    brainMeter,
  };
}
