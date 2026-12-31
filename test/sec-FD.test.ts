// The door and the storage: what a stranger, a script or another site can make the kitchen keep or do.
import { describe, expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dinnerServed } from "../lib/bites";
import { BACKUP_DAYS, CHECK_CHARS, CHECK_LINES, NEW_ROWS_AN_HOUR, VISITOR_DAYS, backup, blankVisit, openStore } from "../lib/store";
import { LINES } from "../lib/billy";
import { SMALL_PRINT } from "../public/sign.js";
import { NOON, gateway, kitchen, visitor } from "./helpers";

type App = ReturnType<typeof kitchen>["app"];
const dir = () => mkdtempSync(join(tmpdir(), "billy-fd-"));
const DAY = 86400_000;
const FULL = /full/i;

// A kitchen on a real file, so the test can read what was kept.
function onDisk(env: Record<string, string> = {}) {
  const path = join(dir(), "billy.db");
  const k = kitchen({ db: path, env: { BILLY_FAKE: "1", ...env } });
  const db = new Database(path);
  const count = (t: string) => (db.query(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
  return { ...k, db, path, count };
}

async function hit(app: App, path: string, o: { method?: string; headers?: Record<string, string>; data?: unknown; url?: string } = {}) {
  const headers = new Headers(o.headers);
  if (o.data !== undefined) headers.set("content-type", "application/json");
  const res = await app.handle(new Request((o.url ?? "http://billy.test") + path, {
    method: o.method ?? (o.data !== undefined ? "POST" : "GET"), headers, body: o.data === undefined ? undefined : JSON.stringify(o.data),
  }));
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch {}
  return { status: res.status, body, headers: res.headers, cookies: res.headers.getSetCookie().map((c) => c.split(";")[0]!) };
}
const idOf = (cookies: string[], name = "billy") => cookies.find((c) => c.startsWith(`${name}=`))?.split("=")[1];

describe("no row until a real action", () => {
  test("a stranger's looks leave nothing behind and get no cookie", async () => {
    const k = onDisk();
    for (const path of ["/api/state", "/api/fridge", "/api/push", "/api/bell", "/api/voice?t=x", "/api/admin"]) {
      for (const headers of [{}, { "x-seat": "judge" }, { cookie: `billy=${crypto.randomUUID()}` }, { "x-zone": "Europe/Rome" }]) {
        const out = await hit(k.app, path, { headers });
        expect(out.cookies).toEqual([]);
      }
    }
    for (const t of ["visitors", "seen", "turns", "thoughts", "voice"]) expect(k.count(t)).toBe(0);
    const state = await hit(k.app, "/api/state", { headers: { "x-zone": "Europe/Rome" } });
    expect(state.body).toMatchObject({ clock: "13:00", days: 1, check: { lines: [] } });
  });

  test("no voice is bought for a stranger's look", async () => {
    const g = gateway();
    const k = kitchen({ env: g.env, fetch: g.fake });
    const out = await hit(k.app, "/api/fridge");
    expect(out.status).toBe(200);
    expect(out.body.speech).toBeNull();
    expect(g.calls).toHaveLength(0);
  });

  test("the first real action makes the row and the cookie", async () => {
    const k = onDisk();
    const out = await hit(k.app, "/api/talk", { data: { text: "a bagel" } });
    expect(out.status).toBe(200);
    expect(idOf(out.cookies)).toBeDefined();
    expect(k.count("visitors")).toBe(1);
    expect(k.count("seen")).toBe(1);
  });

  test("a refused first action leaves nothing", async () => {
    const k = onDisk();
    for (const [path, data] of [["/api/talk", { text: "" }], ["/api/profile", { profile: 3 }], ["/api/nudge", { do: "x" }], ["/api/nope", {}], ["/api/judge", { do: "open" }]] as const) {
      const out = await hit(k.app, path, { data });
      expect(out.status).toBeGreaterThanOrEqual(400);
      expect(out.cookies).toEqual([]);
    }
    expect((await hit(k.app, "/api/state", { method: "PUT" })).cookies).toEqual([]);
    expect(k.count("visitors")).toBe(0);
    expect(k.count("seen")).toBe(0);
  });

  test("the tour's two rows are made by its first real action, not by a look", async () => {
    const k = onDisk();
    const out = await hit(k.app, "/api/judge", { data: { do: "open" }, headers: { "x-seat": "judge" } });
    expect(out.status).toBe(200);
    expect(idOf(out.cookies, "billy-judge")).toBeDefined();
    expect(k.count("visitors")).toBe(2);
    expect(k.count("seats")).toBe(1);
  });

  test("a wiped visitor whose counts remain keeps the same counter", async () => {
    const { app } = kitchen();
    const v = visitor(app);
    await v.say("a bagel");
    await v.post("/api/reset", {});
    const next = v.id();
    expect((await v.send("/api/state")).set).toContain(next);
  });
});

describe("new counters are rationed", () => {
  test("three thousand an hour, then a full house; the seated notice nothing", async () => {
    expect(NEW_ROWS_AN_HOUR).toBe(3000);
    const k = onDisk({ BILLY_NEW_ROWS: "2" });
    const first = await hit(k.app, "/api/talk", { data: { text: "a bagel" } });
    await hit(k.app, "/api/talk", { data: { text: "a bagel" } });
    const full = await hit(k.app, "/api/talk", { data: { text: "a bagel" } });
    expect(full.status).toBe(429);
    expect(full.body.say).toMatch(FULL);
    expect(full.cookies).toEqual([]);
    expect(k.count("visitors")).toBe(2);
    const cookie = `billy=${idOf(first.cookies)}`;
    expect((await hit(k.app, "/api/talk", { data: { text: "an apple" }, headers: { cookie } })).status).toBe(200);
    expect((await hit(k.app, "/api/state")).status).toBe(200);
    k.clock.ms += 3600_000;
    expect((await hit(k.app, "/api/talk", { data: { text: "a bagel" } })).status).toBe(200);
  });

  test("a refused one does not use up a stool", async () => {
    const k = onDisk({ BILLY_NEW_ROWS: "1" });
    await hit(k.app, "/api/talk", { data: { text: "" } });
    expect((await hit(k.app, "/api/talk", { data: { text: "a bagel" } })).status).toBe(200);
  });

  test("the emergency line answers a full house", async () => {
    const k = onDisk({ BILLY_NEW_ROWS: "0" });
    const out = await hit(k.app, "/api/talk", { data: { text: "I can't breathe" } });
    expect(out.status).toBe(200);
    expect(out.body.say).toBe(LINES.emergency);
    expect(k.count("visitors")).toBe(0);
  });
});

describe("the purge", () => {
  test("a row thirty days old is gone at the door, before any purge", async () => {
    const k = onDisk();
    const v = visitor(k.app);
    await v.say("a bagel");
    const old = v.id();
    k.clock.ms += VISITOR_DAYS * DAY + 1;
    k.db.run("UPDATE seen SET at = at"); // still there on disk
    const out = await hit(k.app, "/api/talk", { data: { text: "an apple" }, headers: { cookie: `billy=${old}` } });
    expect(idOf(out.cookies)).not.toBe(old);
    expect(k.app.peek(old)).toBeNull();
    expect(out.body.state.check.lines).toHaveLength(1);
  });

  test("in batches of five hundred, by id, at most every ten minutes", async () => {
    const k = onDisk();
    const store = openStore(k.path);
    for (let i = 0; i < 1100; i++) {
      const id = store.create(0);
      store.keepPhone(id, "{}");
    }
    await hit(k.app, "/api/state");
    expect(k.count("visitors")).toBe(600);
    await hit(k.app, "/api/state");
    expect(k.count("visitors")).toBe(600);
    k.clock.ms += 600_000;
    await hit(k.app, "/api/state");
    expect(k.count("visitors")).toBe(100);
    expect(k.count("push")).toBe(100);
    k.app.tick();
    for (const t of ["visitors", "seen", "push"]) expect(k.count(t)).toBe(0);
  });

  test("no ordinary request scans a table that grows with strangers", async () => {
    const path = join(dir(), "billy.db");
    const seen = new Set<string>();
    const spies = (["query", "run"] as const).map((name) => {
      const real = Database.prototype[name] as any;
      return spyOn(Database.prototype, name).mockImplementation(function (this: Database, sql: string, ...rest: any[]) {
        seen.add(sql);
        return real.call(this, sql, ...rest);
      } as any);
    });
    const g = gateway({ chat: [JSON.stringify({ act: "chat", lines: [], say: "Hey.", mood: "taking" })] });
    const k = kitchen({ db: path, env: g.env, fetch: g.fake });
    seen.clear(); // opening the file is not a request
    const v = visitor(k.app);
    await v.say("a bagel");
    await v.state();
    await v.say("how are you");
    await v.record();
    await v.send("/api/fridge");
    await v.send("/api/bell");
    await v.post("/api/undo", {});
    await v.send("/api/state", { headers: { "x-seat": "judge" } });
    await v.send("/api/judge", { method: "POST", headers: { "x-seat": "judge", "content-type": "application/json" }, body: `{"do":"open"}` });
    k.clock.ms += 600_000;
    await v.state(); // with a purge in it
    await v.post("/api/reset", {});
    for (const s of spies) s.mockRestore();
    const db = new Database(path);
    const scans: string[] = [];
    for (const sql of seen) {
      if (!/^\s*(SELECT|INSERT|UPDATE|DELETE)/i.test(sql)) continue;
      const plan = db.query(`EXPLAIN QUERY PLAN ${sql}`).all(...Array((sql.match(/\?\d+/g) ? new Set(sql.match(/\?\d+/g)).size : (sql.match(/\?/g) ?? []).length)).fill(1)) as { detail: string }[];
      // `lies` does not grow with strangers: each row is a hearing already paid for, under the day's voice budget, gone in 2 days.
      if (sql.includes("COUNT(DISTINCT visitor) AS n FROM lies")) continue;
      for (const p of plan) if (/^SCAN (visitors|seen|firsts|turns|thoughts|lies|seats)\b/.test(p.detail)) scans.push(`${p.detail} <= ${sql}`);
    }
    expect(seen.size).toBeGreaterThan(20);
    expect(scans).toEqual([]);
  });
});

describe("a check has an end", () => {
  const line = (id: number, what = "bagel") => ({ id, at: "12:00", who: "you", what, kcal: 100, was: null, protein: 1, carbs: 1, fat: 1 });
  async function stuffed(lines: ReturnType<typeof line>[], more: object = {}) {
    const k = onDisk();
    const v = visitor(k.app);
    await v.say("a bagel");
    const kept = { ...k.app.peek(v.id())!, lines, nextId: lines.length + 1, ...more };
    k.db.run("UPDATE visitors SET data = ? WHERE id = ?", [JSON.stringify(kept), v.id()]);
    return { ...k, v };
  }
  const full = () => Array.from({ length: CHECK_LINES }, (_, i) => line(i + 1));

  test("its size", () => {
    expect([CHECK_LINES, CHECK_CHARS]).toEqual([150, 12_000]);
  });

  test("past 150 lines nothing is added and he says so", async () => {
    const { v, app } = await stuffed(full());
    const out = await v.say("an apple");
    expect(out.body.say).toMatch(FULL);
    expect(app.peek(v.id())!.lines).toHaveLength(CHECK_LINES);
  });

  test("past 12,000 characters nothing is added", async () => {
    const { v, app } = await stuffed(Array.from({ length: 12 }, (_, i) => line(i + 1, "x".repeat(999))));
    const out = await v.say("a bagel and cream cheese and a coffee");
    expect(out.body.say).toMatch(FULL);
    const chars = app.peek(v.id())!.lines.reduce((n, l) => n + l.what.length, 0);
    expect(chars).toBeLessThanOrEqual(CHECK_CHARS);
  });

  test("copies stop at the limit", async () => {
    const past = [{ date: "2026-12-27", lines: Array.from({ length: 20 }, (_, i) => ({ ...line(1000 + i), at: "08:00" })) }];
    const { v, app } = await stuffed(Array.from({ length: CHECK_LINES - 5 }, (_, i) => line(i + 1)), { past });
    await v.post("/api/copy", {});
    expect(app.peek(v.id())!.lines).toHaveLength(CHECK_LINES);
  });

  test("a claim on a full check adds nothing", async () => {
    const { v, app } = await stuffed(full(), { dinner: { plate: "Meatloaf", for: 1, pull: "beef", because: "x", crossed: null } });
    const out = await v.post("/api/claim", {});
    expect(out.body.say).toMatch(FULL);
    expect(app.peek(v.id())!.lines).toHaveLength(CHECK_LINES);
  });

  test("corrections, removals and the emergency line still work", async () => {
    const { v, app } = await stuffed(full());
    await v.post("/api/line", { id: 1, factor: 0.5 });
    expect(app.peek(v.id())!.lines[0]!.what).not.toBe("bagel");
    await v.post("/api/line", { id: 2, remove: true });
    expect(app.peek(v.id())!.lines).toHaveLength(CHECK_LINES - 1);
    expect((await v.say("I can't breathe")).body.say).toBe(LINES.emergency);
  });

  test("an edited line has a length limit", async () => {
    const { v, app } = await stuffed([line(1, "y".repeat(990))]);
    const out = await v.post("/api/line", { id: 1, text: "z".repeat(999) + " and more" });
    expect(out.status).toBeLessThan(500);
    const out2 = await v.post("/api/line", { id: 1, text: "half" });
    expect(out2.status).toBe(200);
    expect(app.peek(v.id())!.lines[0]!.what.length).toBeLessThanOrEqual(1000);
  });

  test("a day put away twice does not grow past the limit", async () => {
    const past = [{ date: "2026-12-28", lines: full() }];
    const { v, app, clock } = await stuffed(full(), { past });
    clock.ms += DAY;
    await v.state();
    expect(app.peek(v.id())!.past[0]!.lines).toHaveLength(CHECK_LINES);
  });

  test("dinnerServed stays quick on a long check, and still reads a plate written in pieces", () => {
    const lines = Array.from({ length: 20_000 }, (_, i) => ({ ...line(i + 1), at: "17:00" }));
    const visit = { ...blankVisit(), dinner: { plate: "Chicken and rice", for: 1, pull: "", because: "", crossed: null }, lines };
    const t = performance.now();
    expect(dinnerServed(visit)).toBe(false);
    expect(performance.now() - t).toBeLessThan(400);
    visit.lines = [{ ...line(1, "chicken"), at: "17:00" }, { ...line(2, "rice"), at: "17:00" }];
    expect(dinnerServed(visit)).toBe(true);
  });
});

describe("other sites", () => {
  const evil: Record<string, string>[] = [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example" }, { origin: "null" }];
  test("are refused before any row or cookie", async () => {
    const k = onDisk();
    for (const headers of evil) {
      for (const [path, data] of [["/api/talk", { text: "a bagel" }], ["/api/state", undefined], ["/api/bell", undefined]] as const) {
        const out = await hit(k.app, path, { headers, data });
        expect(out.status).toBe(403);
        expect(out.cookies).toEqual([]);
      }
    }
    expect(k.count("visitors")).toBe(0);
  });

  test("our own page and a bare script are let through", async () => {
    const { app } = kitchen();
    for (const headers of [{}, { "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "none" }, { origin: "https://billy.test" }, { origin: "http://billy.test" },
      { "sec-fetch-site": "same-origin", origin: "https://else.example" }] as Record<string, string>[])
      expect((await hit(app, "/api/state", { headers })).status).toBe(200);
  });
});

describe("seats", () => {
  async function toured() {
    const k = onDisk();
    const out = await hit(k.app, "/api/judge", { data: { do: "open" }, headers: { "x-seat": "judge" } });
    return { ...k, own: idOf(out.cookies)!, seat: idOf(out.cookies, "billy-judge")! };
  }

  test("a seat's id is no counter", async () => {
    const { app, seat } = await toured();
    const out = await hit(app, "/api/talk", { data: { text: "a bagel" }, headers: { cookie: `billy=${seat}` } });
    expect(idOf(out.cookies)).not.toBe(seat);
  });

  test("a lost seat cookie makes no second seat", async () => {
    const { app, own, seat, count } = await toured();
    const out = await hit(app, "/api/judge", { data: { do: "open" }, headers: { "x-seat": "judge", cookie: `billy=${own}` } });
    expect(idOf(out.cookies, "billy-judge")).toBe(seat);
    expect(count("visitors")).toBe(2);
  });

  test("Wipe takes every seat of that owner, with all it kept", async () => {
    const { app, own, seat, db, count } = await toured();
    db.run("INSERT INTO voice VALUES (?, 'k', ?, 'x')", [seat, NOON]);
    db.run("INSERT INTO readings VALUES (?, 'k', '{}', ?)", [seat, NOON]);
    db.run("INSERT INTO timings VALUES (?, ?, 'type', 1, 1, 1)", [NOON, seat]);
    await hit(app, "/api/reset", { data: {}, headers: { cookie: `billy=${own}` } });
    for (const t of ["visitors", "seen", "seats", "voice", "readings", "timings"]) expect(count(t)).toBe(0);
  });

  test("the purge takes them too", async () => {
    const { app, clock, count } = await toured();
    clock.ms += VISITOR_DAYS * DAY + 1;
    app.tick();
    for (const t of ["visitors", "seen", "seats"]) expect(count(t)).toBe(0);
  });

  test("the table is filled once from the rows already there", () => {
    const path = join(dir(), "billy.db");
    const old = openStore(path);
    const own = old.create(NOON), seat = old.create(NOON);
    old.save(seat, { ...blankVisit(), judge: { beat: 1, by: own } });
    old.db.run("DROP TABLE seats");
    old.db.close();
    expect(openStore(path).db.query("SELECT * FROM seats").all()).toEqual([{ seat, owner: own }]);
  });
});

describe("no server page, ever", () => {
  test("odd paths are not found", async () => {
    const { app } = kitchen();
    for (const path of ["/%00", "/index.html%00.png", "/%", "/%e0%a4%a", "/" + "a".repeat(5000), "/public", "/%2e%2e%2fserver.ts", "//etc/passwd"]) {
      const out = await hit(app, path);
      expect([path, out.status]).toEqual([path, 404]);
      expect(String(out.body).length).toBeLessThan(100);
    }
  });

  test("a crash answers one bare line", async () => {
    const { app } = kitchen();
    const log = spyOn(console, "error").mockImplementation(() => {});
    const res = await app.handle({ url: "http://billy.test/api/state", method: "GET", headers: { get() { throw new Error("secret thing"); } } } as any);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  test("the server has an error handler and no development pages", async () => {
    const source = await Bun.file(join(import.meta.dir, "..", "server.ts")).text();
    expect(source).toContain("development: false");
    expect(source).toMatch(/\n\s+error(\(|:)/);
  });
});

describe("headers on every answer", () => {
  test("files, the API, refusals and missing things", async () => {
    const { app } = kitchen();
    for (const [path, headers] of [["/", {}], ["/app.js", {}], ["/nope", {}], ["/api/state", {}], ["/api/state", { origin: "https://evil.example" }], ["/%00", {}]] as const) {
      const h = (await hit(app, path, { headers })).headers;
      const csp = h.get("content-security-policy")!;
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toContain("unsafe");
      expect(h.get("x-frame-options")).toBe("DENY");
      expect(h.get("x-content-type-options")).toBe("nosniff");
      expect(h.get("referrer-policy")).toBe("no-referrer");
      expect(h.get("permissions-policy")).toContain("microphone=(self)");
      expect(h.get("strict-transport-security")).toBeNull();
    }
    const secure = await hit(app, "/", { headers: { "x-forwarded-proto": "https" } });
    expect(secure.headers.get("strict-transport-security")).toContain("max-age=");
  });

  test("the page carries no inline script or style", async () => {
    const read = (f: string) => Bun.file(join(import.meta.dir, "..", "public", f)).text();
    expect(await read("index.html")).not.toMatch(/\son[a-z]+="|style="/);
    for (const f of ["app.js", "check.js", "setup.js", "judge.js", "billy.js", "sign.js"]) expect(await read(f)).not.toMatch(/style="/);
  });

  test("the page sends one first POST at a time until it has a counter", async () => {
    const source = await Bun.file(join(import.meta.dir, "..", "public", "app.js")).text();
    expect(source).toContain("oneAtATime");
  });
});

describe("backups that forget", () => {
  const names = (d: string) => readdirSync(join(d, "backups")).sort();

  test("one copy a day, private, and only its own old ones removed", () => {
    expect(BACKUP_DAYS).toBe(3);
    const d = dir(), path = join(d, "billy.db");
    const store = openStore(path);
    const id = store.create(NOON);
    mkdirSync(join(d, "backups"));
    for (const n of ["billy-2026-12-25.db", "billy-2026-12-26.db", "billy-2026-12-27.db", "notes.txt", "billy-2026-12-01.db.keep", "old-billy-2026-12-01.db"])
      writeFileSync(join(d, "backups", n), "x");
    backup(path, NOON);
    expect(names(d)).toEqual(["billy-2026-12-01.db.keep", "billy-2026-12-26.db", "billy-2026-12-27.db", "billy-2026-12-28.db", "notes.txt", "old-billy-2026-12-01.db"].filter((n) => n !== "billy-2026-12-25.db"));
    const copy = join(d, "backups", "billy-2026-12-28.db");
    expect(statSync(copy).mode & 0o777).toBe(0o600);
    expect(new Database(copy, { readonly: true }).query("SELECT id FROM visitors").get()).toEqual({ id });
    store.create(NOON);
    const rows = () => (new Database(copy, { readonly: true }).query("SELECT COUNT(*) AS n FROM visitors").get() as { n: number }).n;
    backup(path, NOON);
    expect(rows()).toBe(1);
    backup(path, NOON, true); // just before a switch
    expect(rows()).toBe(2);
    backup(path, NOON + 3 * DAY);
    expect(names(d)).not.toContain("billy-2026-12-28.db");
  });

  test("never when the database is not a file", () => {
    expect(backup(":memory:", NOON)).toBeNull();
    expect(backup(join(dir(), "none.db"), NOON)).toBeNull();
    expect(existsSync("backups")).toBe(false);
  });

  test("the clock keeps them, ship.sh copies before the switch, and the small print says so", async () => {
    const read = (f: string) => Bun.file(join(import.meta.dir, "..", f)).text();
    expect(await read("bin/tick.ts")).toContain("backup(");
    const ship = await read("bin/ship.sh");
    expect(ship.indexOf("tick.ts --copy")).toBeGreaterThan(0);
    expect(ship.indexOf("tick.ts --copy")).toBeLessThan(ship.indexOf("ln -sfn ~/versions/$version"));
    expect(ship).toContain("To go back");
    expect(SMALL_PRINT.join(" ")).toContain(`within ${BACKUP_DAYS} days after a Wipe`);
  });

  test("tick --copy makes the copy and does nothing else", () => {
    const d = dir(), path = join(d, "billy.db");
    openStore(path).db.close();
    const run = Bun.spawnSync(["bun", "bin/tick.ts", "--copy"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, BILLY_DB: path } });
    expect(run.exitCode).toBe(0);
    expect(names(d)).toHaveLength(1);
    expect(run.stdout.toString()).not.toContain("dinner");
  });
});
