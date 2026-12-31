// Wipe erases everything tied to the visitor, saved voice lines included.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINES } from "../lib/billy";
import { PER_VISITOR } from "../lib/caps";
import { openStore } from "../lib/store";
import { NOON, eat, gateway, kitchen, visitor } from "./helpers";

const DAY = 86400_000;
const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
const voices = (db: string) => new Database(db).query("SELECT visitor, key FROM voice").all() as { visitor: string; key: string }[];
const columns = (db: Database, table: string) => (db.query(`PRAGMA table_info(${table})`).all() as { name: string; type: string }[]);
const tables = (db: Database) =>
  (db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
// Every row in every table that carries this visitor's id, the turn count aside.
function rowsOf(path: string, id: string) {
  const db = new Database(path);
  return tables(db).filter((t) => t !== "turns").flatMap((t) => columns(db, t)
    .filter((c) => c.name === "visitor" || (t === "visitors" && c.name === "id"))
    .filter((c) => db.query(`SELECT 1 FROM ${t} WHERE ${c.name} = ?`).get(id))
    .map(() => t));
}
const idOf = (set: string | null) => set!.match(/billy=([0-9a-f-]{36})/)![1]!;
const speaking = (over: Parameters<typeof gateway>[0] = {}) => {
  const g = gateway({ chat: [eat()], ...over });
  const db = file();
  const k = kitchen({ env: g.env, fetch: g.fake, db });
  return { ...k, g, db, v: visitor(k.app), spoken: () => g.calls.filter((c) => c.path.includes("/text-to-speech/")).length };
};
const reset = { method: "POST" };

describe("saved voice lines", () => {
  test("a line the brain wrote is saved for that visitor only", async () => {
    const s = speaking();
    const a = await s.v.say("a bagel");
    await visitor(s.app).say("a bagel");
    expect(s.spoken()).toBe(2);
    const kept = voices(s.db);
    expect(kept.map((r) => r.visitor)).not.toContain("");
    expect(kept.map((r) => r.visitor)).toContain(idOf(a.set));
  });

  test("a line with a name filled in is personal", async () => {
    const s = speaking();
    const r = await s.v.post("/api/bell", { at: "13:30" });
    expect(voices(s.db).map((x) => x.visitor)).toEqual([idOf(r.set)]);
  });

  test("a fixed line from the code is shared, and bought once", async () => {
    const s = speaking();
    expect((await s.v.say("I've been purging")).body.say).toBe(LINES.starving);
    await visitor(s.app).say("I've been purging");
    expect(s.spoken()).toBe(1);
    expect(voices(s.db).map((r) => r.visitor)).toEqual([""]);
  });

  test("an old database has its voice lines dropped, once", () => {
    const path = file();
    const old = new Database(path, { create: true });
    old.run("CREATE TABLE voice (key TEXT PRIMARY KEY, created INTEGER, mp3 TEXT)");
    old.run("INSERT INTO voice VALUES ('bill\nZebedee, eat.', 1, 'AAAA')");
    old.close();
    const store = openStore(path);
    expect(voices(path)).toEqual([]);
    expect(readFileSync(path).includes("Zebedee")).toBe(false);
    store.keepVoice("", "k", 1, "BBBB");
    openStore(path);
    expect(voices(path)).toHaveLength(1);
  });
});

describe("Wipe", () => {
  test("no row of theirs is left in any table, and nothing they said is in the file", async () => {
    const s = speaking({ chat: [eat({ lines: [{ who: "Zebedee", what: "quince", kcal: 100, protein: 0, carbs: 25, fat: 0 }], say: "Quince, Zebedee." })] });
    const other = visitor(s.app);
    await other.say("a bagel");
    const set = (await s.v.post("/api/profile", { profile: { name: "Zebedee" } })).set;
    await s.v.say("a quince");
    const id = idOf(set);
    expect(rowsOf(s.db, id).sort()).toEqual(["firsts", "seen", "thoughts", "visitor_credits", "visitors", "voice"]);
    const after = await s.v.send("/api/reset", reset);
    expect(after.body).toMatchObject({ profile: null, check: { lines: [] } });
    expect(rowsOf(s.db, id)).toEqual([]);
    expect(idOf(after.set)).not.toBe(id);
    expect((await other.state()).check.lines).toHaveLength(1);
    // The other visitor's lines stay: theirs carry the same made-up name, so only the food and profile are looked for.
    const text = readFileSync(s.db).toString("latin1");
    expect(text).not.toContain('"name":"Zebedee"');
    expect(text).not.toContain("a quince");
  });

  test("every table with a visitor in it is covered", () => {
    const path = file();
    const store = openStore(path);
    const db = new Database(path);
    const mine = tables(db).filter((t) => t === "visitors" || columns(db, t).some((c) => c.name === "visitor"));
    for (const t of mine) {
      const cols = columns(db, t);
      const values = cols.map((c) => (c.name === "visitor" || (t === "visitors" && c.name === "id") ? "me" : c.type === "INTEGER" ? 1 : "x"));
      db.run(`INSERT INTO ${t} VALUES (${cols.map(() => "?").join(",")})`, values);
    }
    store.wipe("me");
    expect(rowsOf(path, "me")).toEqual([]);
  });

  test("it does not reset the day's turns", async () => {
    const { app } = kitchen();
    const v = visitor(app);
    for (let i = 0; i < PER_VISITOR; i++) await v.say("a bagel");
    expect((await v.send("/api/reset", reset)).body.canTalk).toBe(false);
    expect((await v.state()).canTalk).toBe(false);
    await v.send("/api/reset", reset);
    expect((await v.state()).canTalk).toBe(false);
  });

  test("the turn count is gone within days", async () => {
    const db = file();
    const { app, clock } = kitchen({ db });
    const v = visitor(app);
    await v.say("a bagel");
    await v.send("/api/reset", reset);
    clock.ms = NOON + 9 * DAY;
    await visitor(app).state();
    expect(new Database(db).query("SELECT * FROM turns").all()).toEqual([]);
  });

  test("saved voice lines go with the 30 days too", async () => {
    const s = speaking();
    const id = idOf((await s.v.say("a bagel")).set);
    s.clock.ms = NOON + 31 * DAY;
    await visitor(s.app).state();
    expect(rowsOf(s.db, id)).toEqual([]);
  });
});

describe("a reply still on its way when Wipe is pressed", () => {
  // Holds the gateway on one path until the test lets go.
  function held(path: string) {
    const g = gateway({ chat: [eat()] });
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const waiting = new Promise<void>((r) => (reached = r));
    const fake = (async (url: any, init: any) => {
      if (String(url).includes(path)) { reached(); await gate; }
      return g.fake(url, init);
    }) as typeof fetch;
    const db = file();
    const k = kitchen({ env: g.env, fetch: fake, db });
    return { db, v: visitor(k.app), release, waiting, g };
  }

  for (const [name, path, send] of [
    ["while the brain thinks", "/v1/messages", (v: ReturnType<typeof visitor>) => v.say("a bagel")],
    ["while he is being recorded", "/text-to-speech/", (v: ReturnType<typeof visitor>) => v.say("a bagel")],
    ["while his call is being recorded", "/text-to-speech/", (v: ReturnType<typeof visitor>) => v.post("/api/bell", { at: "13:30" })],
  ] as const) {
    test(name, async () => {
      const h = held(path);
      const id = idOf((await h.v.post("/api/undo", {})).set);
      const late = send(h.v);
      await h.waiting;
      await h.v.send("/api/reset", reset);
      h.release();
      const r = await late;
      expect(r.status).toBe(409);
      expect(r.set).toBeNull(); // the old ticket is not handed back
      expect(rowsOf(h.db, id)).toEqual([]);
      expect(voices(h.db)).toEqual([]);
      expect((await h.v.state()).check.lines).toEqual([]);
    });
  }

  test("a profile still being read", async () => {
    const db = file();
    const { app } = kitchen({ db });
    const set = (await visitor(app).post("/api/undo", {})).set!.split(";")[0]!;
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start: (c) => { body = c; } });
    const headers = { cookie: set, "content-type": "application/json" };
    const late = app.handle(new Request("http://billy.test/api/profile", { method: "POST", headers, body: stream }));
    await app.handle(new Request("http://billy.test/api/reset", { method: "POST", headers: { cookie: set } }));
    body.enqueue(new TextEncoder().encode('{"profile":{"name":"Zebedee"}}'));
    body.close();
    expect((await late).status).toBe(409);
    expect(rowsOf(db, idOf(set))).toEqual([]);
  });
});
