import { Database } from "bun:sqlite";

export type Line = {
  id: number; at: string; who: string; what: string;
  kcal: number | null; was: null | number; // null: he would not put a number on it
  protein: number; carbs: number; fat: number;
  table?: string; // where they ate it, when they said
  copyOf?: string; // the line of an earlier day it was copied from
};
export type Dinner = { plate: string; for: number; pull: string; because: string; crossed: null | string };
export type Nah = { day: string; kinds: string[]; refused: string; wanted: string; seeded?: boolean };
export type Person = { name: string; kind: "me" | "adult" | "kid"; nevers: string[] };
export type Profile = {
  name: string; table: Person[]; plates: string[]; allergies: string[]; nevers: string[];
  loud: "easy" | "loud" | "newyork"; checkAfterHours: number; dinnerAt: string; tz: string;
};
export type Mood = "opening" | "taking" | "suspicious" | "fired" | "worried" | "soft";
export type Day = { date: string; lines: Line[] };
export type Visit = {
  profile: Profile | null;
  day: string;
  jump: null | { minutes: number; ms: number };
  mood: Mood;
  lines: Line[];
  nextId: number;
  dinner: Dinner | null;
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
  undo: Line[] | null; // the check as it was before the last tap
};

const KEEP_MS = 7 * 86400_000; // voice files and counters
export const VISITOR_DAYS = 30; // a visitor's row, counted from the last visit
export const blankVisit = (): Visit => ({
  profile: null, day: "", jump: null, mood: "opening", lines: [], nextId: 1, dinner: null, nahs: [], rang: {},
  past: [], first: "", visited: "", days: 0, chestOpened: false, turns: 0, said: [], low: "", tampa: 0, tampaDay: "", zone: "", fridge: false, undo: null,
});

export function openStore(path: string) {
  const db = new Database(path, { create: true });
  db.run("CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, created INTEGER, data TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS turns (day TEXT, visitor TEXT, n INTEGER, PRIMARY KEY (day, visitor))");
  db.run("CREATE TABLE IF NOT EXISTS spend (id INTEGER PRIMARY KEY CHECK (id = 1), usd REAL)");
  db.run("CREATE TABLE IF NOT EXISTS voice (key TEXT PRIMARY KEY, created INTEGER, mp3 TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS firsts (visitor TEXT PRIMARY KEY, hour TEXT)");
  // Its own table, so rows from before it need no change: without an entry, the day they were made counts.
  db.run("CREATE TABLE IF NOT EXISTS seen (visitor TEXT PRIMARY KEY, at INTEGER)");
  db.run("INSERT OR IGNORE INTO spend VALUES (1, 0)");

  return {
    db,
    purge(now: number) {
      db.run("DELETE FROM visitors WHERE COALESCE((SELECT at FROM seen WHERE visitor = id), created) <= ?", [now - VISITOR_DAYS * 86400_000]);
      db.run("DELETE FROM seen WHERE visitor NOT IN (SELECT id FROM visitors)");
      db.run("DELETE FROM voice WHERE created <= ?", [now - KEEP_MS]);
      db.run("DELETE FROM turns WHERE day < ?", [new Date(now - KEEP_MS).toISOString().slice(0, 10)]);
      db.run("DELETE FROM firsts WHERE hour < ?", [new Date(now - KEEP_MS).toISOString().slice(0, 13)]);
    },
    ids(): string[] {
      return (db.query("SELECT id FROM visitors").all() as { id: string }[]).map((r) => r.id);
    },
    create(now: number): string {
      const id = crypto.randomUUID();
      db.run("INSERT INTO visitors VALUES (?, ?, ?)", [id, now, JSON.stringify(blankVisit())]);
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
    voice(key: string): string | null {
      return (db.query("SELECT mp3 FROM voice WHERE key = ?").get(key) as { mp3: string } | null)?.mp3 ?? null;
    },
    keepVoice(key: string, now: number, mp3: string) {
      db.run("INSERT OR REPLACE INTO voice VALUES (?, ?, ?)", [key, now, mp3]);
    },
  };
}
export type Store = ReturnType<typeof openStore>;
