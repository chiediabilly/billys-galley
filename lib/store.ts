import { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import type { How } from "./foods";

export type Line = {
  id: number; at: string; who: string; what: string;
  kcal: number | null; was: null | number; // null: he would not put a number on it
  protein: number; carbs: number; fat: number;
  fiber?: number;
  wasWhat?: string; // the words before the last correction, struck on the check
  rev?: number; // how many times it was corrected
  base?: string; share?: number; // «half a bagel» is half of «a bagel»
  table?: string; // where they ate it, when they said
  copyOf?: string; // the line of an earlier day it was copied from
  tapped?: boolean; // put there by the button, so saying it afterwards is the same plate
  plate?: boolean; // one cold plate from the fridge: its things can be taken off one by one
  how?: How; // what was looked up in the food table, and how much
  counted?: string; // said small on the line's sheet: «3 slices, about 30 g»
};
export type Dinner = {
  plate: string; for: number; pull: string; because: string; crossed: null | string;
  big?: true; // a meal was missed: the bigger plate, and it stays that
  lean?: boolean; // picked while slowing somebody down
  recipe?: string; // its name in data/recipes.json
  rough?: { kcal: number | null; protein: number; carbs: number; fat: number; fiber?: number; how?: How; counted?: string }; // one portion, asked for once
};
export type Nah = { day: string; kinds: string[]; refused: string; wanted: string; seeded?: boolean };
// What a grown-up wants him for. Nothing chosen on a table of theirs is the same as «feed».
export type Goal = "feed" | "slow" | "both" | "write";
export type Person = { name: string; kind: "me" | "adult" | "kid"; nevers: string[]; goal?: Goal };
export type Profile = {
  name: string; table: Person[]; plates: string[]; allergies: string[]; nevers: string[];
  loud: "easy" | "loud" | "newyork"; checkAfterHours: number; dinnerAt: string; tz: string;
};
export type Mood = "opening" | "taking" | "suspicious" | "fired" | "worried" | "soft";
export type Day = { date: string; lines: Line[] };
// Today's answers to his calls (lib/nudge.ts). A day that is not today's counts for nothing.
export type Nudge = {
  day: string;
  off?: boolean; // 86'd until midnight
  lunch?: boolean; // ate already, on their word
  // The call still to be answered: `mark` is the next line's id when he made it.
  open?: { kind: "missed" | "dinner"; say: string; mark: number; back?: number; last?: boolean;
    line?: string; led?: boolean }; // the line before it was filled in, so it can be said again as things stand
};
export type Visit = {
  // The guided path's own seat: the beat it is on, and whose daily limits its lines count in.
  judge?: { beat: number; by: string };
  nudge?: Nudge;
  bites?: string[]; // the last things he told them to eat
  picked?: { day: string; names: string[] }; // all of today's
  offer?: { day: string; name: string; at?: number; turn: number; refused: string[]; says?: string }; // the one on the check now, and with how much of it
  told?: { day: string; minutes: number; ms: number; n: number }; // his last answer, and how many since he said the hour
  profile: Profile | null;
  day: string;
  jump: null | { minutes: number; ms: number; kept?: { rang: Visit["rang"]; missed?: boolean; dinner: Dinner | null; had: Visit["had"] } }; // `kept` is the real day: what was called, and its ticket
  mood: Mood;
  lines: Line[];
  nextId: number;
  dinner: Dinner | null;
  had: { day: string; plate: string }[]; // the latest dinners, one a day, oldest first
  nahs: Nah[]; // kept across days
  rang: { missed?: boolean; dinner?: boolean }; // calls already made today
  past: Day[]; // finished days, oldest first
  first: string; // the day of the first visit
  visited: string; // the latest day they came in
  days: number; // days visited
  chestOpened: boolean;
  turns: number; // things said, ever
  said: string[]; // his last lines
  low: string; // the day they sounded tired, low or in trouble
  tampa: number; // the next sentence of the story
  tampaDay: string;
  zone: string; // the browser's time zone, until a profile gives its own
  fridge: boolean; // he asked what's in there
  off: number; // lines in a row that were not about food
  undo: Line[] | null; // the check as it was before the last tap
  goal?: Goal; // said before there was a table to put it on
  // Today only: what he has already tried, and what takes slowing down off the menu.
  moves: { half?: boolean; seconds?: boolean; hungry?: boolean; asked?: boolean; missed?: boolean; trouble?: boolean };
};

export const KEEP_DAYS = 7; // voice files and counters
const KEEP_MS = KEEP_DAYS * 86400_000;
export const VISITOR_DAYS = 30; // a visitor's row, counted from the last visit
export const TIMINGS_KEPT = 300; // of everybody's turns: how long each took
// A check has an end: past these nothing is added to a day.
export const CHECK_LINES = 150;
export const CHECK_CHARS = 12_000; // of line text
export const LINE_CHARS = 1000;
export const NEW_ROWS_AN_HOUR = 3000; // new counters, for everybody
export const PURGE_BATCH = 500;
export const BACKUP_DAYS = 3; // a safety copy is gone this long after it was made

// As many of `more` as a check that holds `have` still takes.
export function fitting(have: Line[], more: Line[]): Line[] {
  let n = have.length, chars = have.reduce((sum, l) => sum + l.what.length, 0);
  return more.filter((l) => {
    if (n >= CHECK_LINES || l.what.length > LINE_CHARS || chars + l.what.length > CHECK_CHARS) return false;
    n++;
    chars += l.what.length;
    return true;
  });
}

// One copy a day beside the live file, and its own old ones go. `fresh` makes today's again.
export function backup(path: string, now: number, fresh = false): string | null {
  if (path === ":memory:" || !existsSync(path)) return null;
  const dir = join(dirname(path), "backups");
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // First, so that a copy that fails still forgets.
  const last = day(now - BACKUP_DAYS * 86400_000);
  for (const name of readdirSync(dir)) {
    const made = name.match(/^billy-(\d{4}-\d{2}-\d{2})\.db$/)?.[1];
    if (made && made <= last) unlinkSync(join(dir, name));
  }
  const copy = join(dir, `billy-${day(now)}.db`);
  if (!fresh && existsSync(copy)) return copy;
  const part = `${copy}.part`;
  if (existsSync(part)) unlinkSync(part);
  const db = new Database(path);
  try {
    db.run("PRAGMA busy_timeout = 5000");
    db.run("VACUUM INTO ?", [part]);
  } finally {
    db.close();
  }
  chmodSync(part, 0o600);
  renameSync(part, copy);
  return copy;
}

export const blankVisit = (): Visit => ({
  profile: null, day: "", jump: null, mood: "opening", lines: [], nextId: 1, dinner: null, had: [], nahs: [], rang: {},
  past: [], first: "", visited: "", days: 0, chestOpened: false, turns: 0, said: [], low: "", tampa: 0, tampaDay: "", zone: "", fridge: false, off: 0, undo: null, moves: {},
});

export function openStore(path: string) {
  const db = new Database(path, { create: true });
  db.run("PRAGMA busy_timeout = 5000"); // the clock's process writes here too
  db.run("PRAGMA secure_delete = ON"); // erased means overwritten, not only unlisted
  // Voice lines saved before they had an owner cannot be told apart: dropped, once.
  const columns = db.query("PRAGMA table_info(voice)").all() as { name: string }[];
  if (columns.length && !columns.some((c) => c.name === "visitor")) db.run("DROP TABLE voice");
  db.run("CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, created INTEGER, data TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS turns (day TEXT, visitor TEXT, n INTEGER, PRIMARY KEY (day, visitor))");
  // ElevenLabs credits used, by calendar month.
  db.run("CREATE TABLE IF NOT EXISTS credits (month TEXT PRIMARY KEY, used REAL)");
  db.run("CREATE TABLE IF NOT EXISTS visitor_credits (day TEXT, visitor TEXT, used REAL, PRIMARY KEY (day, visitor))");
  // visitor '' marks a fixed line from the code, the only kind anybody else may hear from the file.
  db.run("CREATE TABLE IF NOT EXISTS voice (visitor TEXT, key TEXT, created INTEGER, mp3 TEXT, PRIMARY KEY (visitor, key))");
  db.run("CREATE TABLE IF NOT EXISTS firsts (visitor TEXT PRIMARY KEY, hour TEXT)");
  // Times the ears heard much more than the file seemed to hold.
  db.run("CREATE TABLE IF NOT EXISTS lies (visitor TEXT, at INTEGER)");
  // Readings were once everybody's: that table cannot say whose they were, so it is dropped, once.
  const old = db.query("PRAGMA table_info(readings)").all() as { name: string }[];
  if (old.length && !old.some((c) => c.name === "visitor")) db.run("DROP TABLE readings");
  // How a phrase was read, for that visitor: a hash of the words, and table names, units and numbers.
  db.run("CREATE TABLE IF NOT EXISTS readings (visitor TEXT, key TEXT, how TEXT, at INTEGER, PRIMARY KEY (visitor, key))");
  // ElevenLabs credits used by everybody, by day.
  db.run("CREATE TABLE IF NOT EXISTS day_credits (day TEXT PRIMARY KEY, used REAL)");
  // Times the brain was asked, spoken or written.
  db.run("CREATE TABLE IF NOT EXISTS thoughts (day TEXT, visitor TEXT, n INTEGER, PRIMARY KEY (day, visitor))");
  // Its own table, so rows from before it need no change: without an entry, the day they were made counts.
  db.run("CREATE TABLE IF NOT EXISTS seen (visitor TEXT PRIMARY KEY, at INTEGER)");

  // Where to message them: their phones, quiet hours and what was already sent. Only the push code writes it.
  db.run("CREATE TABLE IF NOT EXISTS push (visitor TEXT PRIMARY KEY, data TEXT)");

  // How long a turn took, on the phone and here: only the newest few. No words, no food.
  db.run("CREATE TABLE IF NOT EXISTS timings (at INTEGER, visitor TEXT, kind TEXT, words_ms INTEGER, sound_ms INTEGER, server_ms INTEGER)");

  // Whose seat on the guided path each seat row is. Filled once, from the rows already there.
  if (!db.query("SELECT 1 FROM sqlite_master WHERE name = 'seats'").get()) {
    db.transaction(() => {
      db.run("CREATE TABLE IF NOT EXISTS seats (seat TEXT PRIMARY KEY, owner TEXT)");
      db.run("INSERT OR IGNORE INTO seats SELECT id, json_extract(data, '$.judge.by') FROM visitors WHERE json_extract(data, '$.judge.by') IS NOT NULL");
    }).immediate();
  }
  // New counters made, by hour.
  db.run("CREATE TABLE IF NOT EXISTS newrows (hour TEXT PRIMARY KEY, n INTEGER)");
  // Nothing an ordinary request asks may walk a table that grows with strangers.
  for (const [name, on] of [["seats_owner", "seats(owner)"], ["seen_at", "seen(at)"], ["turns_visitor", "turns(visitor)"], ["thoughts_visitor", "thoughts(visitor)"],
    ["credits_visitor", "visitor_credits(visitor)"], ["lies_at", "lies(at)"], ["lies_visitor", "lies(visitor)"], ["firsts_hour", "firsts(hour)"], ["voice_created", "voice(created)"]])
    db.run(`CREATE INDEX IF NOT EXISTS ${name} ON ${on}`);
  // A row from before `seen` counts from the day it was made; the purge finds them all there.
  db.run("INSERT INTO seen SELECT id, created FROM visitors WHERE id NOT IN (SELECT visitor FROM seen)");

  // Everything kept under one id, and under every seat of theirs.
  function drop(id: string) {
    for (const { seat } of db.query("SELECT seat FROM seats WHERE owner = ?").all(id) as { seat: string }[]) if (seat !== id) drop(seat);
    db.run("DELETE FROM visitors WHERE id = ?", [id]);
    for (const table of ["seen", "voice", "readings", "push", "timings"]) db.run(`DELETE FROM ${table} WHERE visitor = ?`, [id]);
    db.run("DELETE FROM seats WHERE seat = ?", [id]);
    db.run("DELETE FROM seats WHERE owner = ?", [id]);
  }
  const hourOf = (now: number) => new Date(now).toISOString().slice(0, 13);

  return {
    db,
    drop: db.transaction(drop),
    // Thirty days without a visit: gone, whether or not the purge has got to it.
    stale(id: string, now: number): boolean {
      const seen = db.query("SELECT at FROM seen WHERE visitor = ?").get(id) as { at: number } | null;
      return !!seen && seen.at <= now - VISITOR_DAYS * 86400_000;
    },
    // A stool for one more counter this hour, if there is one.
    admit(now: number, most: number): boolean {
      const made = db.query("SELECT n FROM newrows WHERE hour = ?").get(hourOf(now)) as { n: number } | null;
      if ((made?.n ?? 0) >= most) return false;
      db.run("INSERT INTO newrows VALUES (?, 1) ON CONFLICT (hour) DO UPDATE SET n = n + 1", [hourOf(now)]);
      return true;
    },
    unadmit(now: number) {
      db.run("UPDATE newrows SET n = n - 1 WHERE hour = ? AND n > 0", [hourOf(now)]);
    },
    seat(seat: string, owner: string) {
      db.run("INSERT OR REPLACE INTO seats VALUES (?, ?)", [seat, owner]);
    },
    seatOf(owner: string): string | null {
      return (db.query("SELECT seat FROM seats WHERE owner = ? LIMIT 1").get(owner) as { seat: string } | null)?.seat ?? null;
    },
    keepTiming(at: number, visitor: string, kind: string, words: number | null, sound: number | null, server: number | null) {
      db.run("INSERT INTO timings SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM visitors WHERE id = ?2)", [at, visitor, kind, words, sound, server]);
      db.run("DELETE FROM timings WHERE rowid NOT IN (SELECT rowid FROM timings ORDER BY rowid DESC LIMIT ?)", [TIMINGS_KEPT]);
    },
    phone(id: string): string | null {
      return (db.query("SELECT data FROM push WHERE visitor = ?").get(id) as { data: string } | null)?.data ?? null;
    },
    // Nothing is saved for a visitor who is no longer there.
    keepPhone(id: string, data: string) {
      db.run("INSERT OR REPLACE INTO push SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM visitors WHERE id = ?1)", [id, data]);
    },
    phones(): string[] {
      return (db.query("SELECT visitor FROM push").all() as { visitor: string }[]).map((r) => r.visitor);
    },
    // Read and written as one step, against any other process on the same file.
    locked<T>(run: () => T): T {
      return db.transaction(run).immediate();
    },
    // At most one batch of expired visitors, by id; the rest is by date, on an index. Says how many went.
    purge(now: number): number {
      return db.transaction(() => {
        const old = db.query("SELECT visitor FROM seen WHERE at <= ? ORDER BY at LIMIT ?").all(now - VISITOR_DAYS * 86400_000, PURGE_BATCH) as { visitor: string }[];
        for (const { visitor } of old) drop(visitor);
        const day = new Date(now - KEEP_MS).toISOString().slice(0, 10);
        db.run("DELETE FROM voice WHERE created <= ?", [now - KEEP_MS]);
        db.run("DELETE FROM turns WHERE day < ?", [day]);
        db.run("DELETE FROM visitor_credits WHERE day < ?", [day]);
        db.run("DELETE FROM lies WHERE at <= ?", [now - 2 * 86400_000]);
        db.run("DELETE FROM thoughts WHERE day < ?", [day]);
        db.run("DELETE FROM day_credits WHERE day < ?", [day]);
        db.run("DELETE FROM firsts WHERE hour < ?", [hourOf(now - KEEP_MS)]);
        db.run("DELETE FROM newrows WHERE hour < ?", [hourOf(now - KEEP_MS)]);
        return old.length;
      }).immediate();
    },
    ids(): string[] {
      return (db.query("SELECT id FROM visitors").all() as { id: string }[]).map((r) => r.id);
    },
    create(now: number, id: string = crypto.randomUUID()): string {
      db.run("INSERT INTO visitors VALUES (?, ?, ?)", [id, now, JSON.stringify(blankVisit())]);
      db.run("INSERT OR REPLACE INTO seen VALUES (?, ?)", [id, now]);
      return id;
    },
    touch(id: string, now: number) {
      db.run("INSERT OR REPLACE INTO seen VALUES (?, ?)", [id, now]);
    },
    load(id: string): Visit | null {
      const row = db.query("SELECT data FROM visitors WHERE id = ?").get(id) as { data: string } | null;
      return row ? { ...blankVisit(), ...(JSON.parse(row.data) as Visit) } : null;
    },
    save(id: string, visit: Visit) {
      db.run("UPDATE visitors SET data = ? WHERE id = ?", [JSON.stringify(visit), id]);
    },
    voice(visitor: string, key: string): string | null {
      return (db.query("SELECT mp3 FROM voice WHERE visitor = ? AND key = ?").get(visitor, key) as { mp3: string } | null)?.mp3 ?? null;
    },
    // Nothing is saved for a visitor who is no longer there.
    keepVoice(visitor: string, key: string, now: number, mp3: string) {
      if (visitor && !db.query("SELECT 1 FROM visitors WHERE id = ?").get(visitor)) return;
      db.run("INSERT OR REPLACE INTO voice VALUES (?, ?, ?, ?)", [visitor, key, now, mp3]);
    },
    reading(visitor: string, key: string): string | null {
      return (db.query("SELECT how FROM readings WHERE visitor = ? AND key = ?").get(visitor, key) as { how: string } | null)?.how ?? null;
    },
    // The first reading stands. Nothing for a visitor who is no longer there, and only so many each.
    keepReading(visitor: string, key: string, how: string, now: number) {
      db.run("INSERT OR IGNORE INTO readings SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM visitors WHERE id = ?1) AND (SELECT COUNT(*) FROM readings WHERE visitor = ?1) < 200", [visitor, key, how, now]);
    },
    counted(id: string): boolean {
      return db.query("SELECT 1 FROM turns WHERE visitor = ?1 UNION SELECT 1 FROM thoughts WHERE visitor = ?1").get(id) !== null;
    },
    // Everything of theirs goes. Only the bare turn counts stay, moved to a new random id so the
    // spending cap holds; anything still being cooked for the old id finds nobody to write to.
    wipe: db.transaction((id: string): string => {
      const next = crypto.randomUUID();
      db.run("UPDATE turns SET visitor = ? WHERE visitor = ?", [next, id]);
      db.run("UPDATE thoughts SET visitor = ? WHERE visitor = ?", [next, id]);
      db.run("UPDATE visitor_credits SET visitor = ? WHERE visitor = ?", [next, id]);
      db.run("UPDATE lies SET visitor = ? WHERE visitor = ?", [next, id]);
      db.run("UPDATE firsts SET visitor = ? WHERE visitor = ?", [`wiped ${crypto.randomUUID()}`, id]); // still counts as one newcomer that hour
      drop(id);
      return next;
    }),
  };
}
export type Store = ReturnType<typeof openStore>;
