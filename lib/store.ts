import { Database } from "bun:sqlite";

export type Line = {
  id: number; at: string; who: string; what: string;
  kcal: number | null; was: null | number; // null: he would not put a number on it
  protein: number; carbs: number; fat: number;
};
export type Dinner = { plate: string; for: number; pull: string; because: string; crossed: null | string };
export type Nah = { day: string; kinds: string[]; refused: string; wanted: string; seeded?: boolean };
export type Person = { name: string; kind: "me" | "adult" | "kid"; nevers: string[] };
export type Profile = {
  name: string; table: Person[]; plates: string[]; allergies: string[]; nevers: string[];
  loud: "easy" | "loud" | "newyork"; checkAfterHours: number; dinnerAt: string; tz: string;
};
export type Mood = "opening" | "taking" | "suspicious" | "fired" | "worried" | "soft";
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
};

const KEEP_MS = 7 * 86400_000;
export const blankVisit = (): Visit => ({ profile: null, day: "", jump: null, mood: "opening", lines: [], nextId: 1, dinner: null, nahs: [], rang: {} });

export function openStore(path: string) {
  const db = new Database(path, { create: true });
  db.run("CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, created INTEGER, data TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS turns (day TEXT, visitor TEXT, n INTEGER, PRIMARY KEY (day, visitor))");
  db.run("CREATE TABLE IF NOT EXISTS spend (id INTEGER PRIMARY KEY CHECK (id = 1), usd REAL)");
  db.run("CREATE TABLE IF NOT EXISTS voice (key TEXT PRIMARY KEY, created INTEGER, mp3 TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS firsts (visitor TEXT PRIMARY KEY, hour TEXT)");
  db.run("INSERT OR IGNORE INTO spend VALUES (1, 0)");

  return {
    db,
    purge(now: number) {
      db.run("DELETE FROM visitors WHERE created <= ?", [now - KEEP_MS]);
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
