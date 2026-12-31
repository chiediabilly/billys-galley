// He answers sooner: the fridge from the phone, one fridge voice for everybody, words before voice, a timing kept.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINES } from "../lib/billy";
import { eat, gateway, kitchen, visitor, unled } from "./helpers";

const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
type Opts = Parameters<typeof gateway>[0];

function speaking(opts: Opts = {}, hold?: Promise<unknown>) {
  const g = gateway(opts);
  const fake = (async (url: any, init: any) => {
    const res = await g.fake(url, init);
    if (hold && String(url).includes("/text-to-speech/")) await hold;
    return res;
  }) as typeof fetch;
  const db = file();
  const k = kitchen({ env: g.env, fetch: fake, db });
  const spoken = () => g.calls.filter((c) => c.path.includes("/text-to-speech/")).length;
  const rows = (sql: string) => new Database(db).query(sql).all() as any[];
  return { ...k, g, db, spoken, rows, v: visitor(k.app) };
}

const json = (data: unknown, headers: Record<string, string> = {}) =>
  ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
const seat = (over: object = {}) => ({ profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], tz: "UTC", ...over } });

describe("the fridge line, fetched ahead", () => {
  test("the line, its mood and its voice; bought once for everybody, and no turn spent", async () => {
    const s = speaking();
    const other = visitor(s.app);
    await s.v.post("/api/undo", {});
    await other.post("/api/undo", {});
    const a = (await s.v.send("/api/fridge")).body;
    const b = (await other.send("/api/fridge")).body;
    expect(a).toEqual({ say: LINES.whatsInThere, mood: "taking", speech: expect.any(String) });
    expect(b.speech).toBe(a.speech);
    expect(s.spoken()).toBe(1);
    expect(s.rows("SELECT visitor FROM voice").map((r) => r.visitor)).toEqual([""]);
    expect(s.rows("SELECT * FROM turns")).toEqual([]);
  });

  test("said the old way, it is the same shared voice", async () => {
    const s = speaking();
    // The first line of a visit has the hour in it, and is that visitor's own; after it the line is everybody's.
    const other = visitor(s.app);
    for (const v of [s.v, other]) for (let i = 0; i < 2; i++) await v.say("I'm at the fridge");
    await s.v.send("/api/fridge");
    expect(s.spoken()).toBe(3);
    expect(s.rows("SELECT visitor FROM voice WHERE visitor = ''")).toHaveLength(1);
  });

  test("what holds their own words stays theirs alone", async () => {
    const s = speaking();
    await s.v.say("I'm at the fridge");
    await s.v.say("ham, pickle");
    const mine = s.rows("SELECT visitor, key FROM voice").filter((r) => r.visitor !== "");
    expect(mine).toHaveLength(2);
    expect(mine.some((r: any) => /slices of ham and|1 pickle/.test(r.key))).toBe(true);
    expect(s.rows("SELECT key FROM voice WHERE visitor = ''").some((r) => /pickle/i.test(r.key))).toBe(false);
  });
});

describe("«I'm at the fridge», said by the phone", () => {
  const both = async (words: string, profile?: object) => {
    const old = visitor(kitchen().app);
    const now = visitor(kitchen().app);
    if (profile) for (const v of [old, now]) await v.post("/api/profile", profile);
    await old.say("I'm at the fridge");
    const a = (await old.say(words)).body;
    const b = (await now.post("/api/talk", { text: words, fridge: true })).body;
    return { a, b };
  };

  test.each([
    ["eggs and cheddar", undefined],
    ["meatballs, pickles, cheese", seat({ allergies: ["dairy"] })],
    ["nothing", undefined],
    ["I can't breathe", undefined],
    ["I've been purging", undefined],
    ["I'm having a bagel", undefined],
  ])("«%s» answers as if the server had opened it", async (words, profile) => {
    const { a, b } = await both(words, profile);
    // The phone said the first line, so the hour comes with this one instead.
    const food = (s: string) => unled(s).match(/\d .*?(?= Go\.|\.)/)?.[0] ?? unled(s);
    expect([food(b.say), b.mood, b.state.check, b.state.fridge]).toEqual([food(a.say), a.mood, a.state.check, a.state.fridge]);
  });

  test("a recording carries it too", async () => {
    const s = speaking({ heard: "eggs and cheddar", chat: [eat()] });
    const form = new FormData();
    const { mp4 } = await import("./audio");
    form.append("audio", new File([mp4({ size: 1000 })], "a"));
    form.append("fridge", "1");
    const out = (await s.v.send("/api/talk", { method: "POST", body: form })).body;
    expect(out.state.check.lines.map((l: any) => [l.what, l.table])).toEqual([["eggs, cheddar", "Refrigerator Room"]]);
  });

  test("his last line is remembered, and it goes once", async () => {
    const k = kitchen();
    const v = visitor(k.app);
    const set = (await v.post("/api/talk", { text: "eggs and cheddar", fridge: true })).set!;
    const kept = k.app.peek(set.split(";")[0]!.split("=")[1]!)!;
    expect(kept.said[0]).toBe(LINES.whatsInThere);
    expect(kept.turns).toBe(2);
    const next = (await v.say("ham and pickle")).body;
    expect(next.state.check.lines.every((l: any) => l.what !== "ham, pickle")).toBe(true);
  });
});

describe("the words do not wait for the voice", () => {
  const apart = { "x-voice": "apart" };

  test("words and a ticket at once, the voice already being bought; a second fetch buys nothing", async () => {
    let done!: () => void;
    const s = speaking({ chat: [eat()] }, new Promise<void>((r) => (done = r)));
    const out = (await s.v.send("/api/talk", json({ text: "a bagel" }, apart))).body;
    expect(out.speech).toBeNull();
    expect(out.say).toContain("bagel");
    expect(out.voice).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.spoken()).toBe(1);
    done();
    const one = (await s.v.send(`/api/voice?t=${out.voice}`)).body;
    const two = (await s.v.send(`/api/voice?t=${out.voice}`)).body;
    expect(one.speech).toBeString();
    expect(two.speech).toBe(one.speech);
    expect(s.spoken()).toBe(1);
  });

  test("the ticket is nobody else's, and a made-up one is nothing", async () => {
    const s = speaking({ chat: [eat()] });
    const out = (await s.v.send("/api/talk", json({ text: "a bagel" }, apart))).body;
    const other = visitor(s.app);
    await other.state();
    const theirs = await other.send(`/api/voice?t=${out.voice}`);
    expect(theirs.status).toBe(404);
    expect(theirs.body.speech).toBeUndefined();
    expect((await s.v.send("/api/voice?t=nope")).status).toBe(404);
    expect((await visitor(s.app).send(`/api/voice?t=${out.voice}`)).status).toBe(404);
  });

  test("a wipe takes the ticket with it", async () => {
    const s = speaking({ chat: [eat()] });
    const out = (await s.v.send("/api/talk", json({ text: "a bagel" }, apart))).body;
    await s.v.post("/api/reset", {});
    expect((await s.v.send(`/api/voice?t=${out.voice}`)).status).toBe(404);
  });

  test("not asked for, the voice is inside the answer as before", async () => {
    const s = speaking({ chat: [eat()] });
    const out = (await s.v.say("a bagel")).body;
    expect(out.speech).toBeString();
    expect(out.voice).toBeUndefined();
  });

  test("the emergency line stays in the answer", async () => {
    const s = speaking();
    const out = (await s.v.send("/api/talk", json({ text: "I can't breathe" }, apart))).body;
    expect(out.say).toBe(LINES.emergency);
    expect(out.speech).toBeString();
    expect(out.voice).toBeUndefined();
  });
});

describe("a timing we can read", () => {
  const took = (s: ReturnType<typeof speaking>, value: string) => s.v.send("/api/state", { headers: { "x-took": value } });
  const rows = (s: ReturnType<typeof speaking>) => s.rows("SELECT * FROM timings ORDER BY rowid");

  test("the phone's two figures and the server's own, and no words", async () => {
    const s = speaking({ chat: [eat()] });
    await s.v.say("a bagel");
    await took(s, "type,2300,900");
    const [row] = rows(s);
    expect(Object.keys(row).sort()).toEqual(["at", "kind", "server_ms", "sound_ms", "visitor", "words_ms"]);
    expect([row.kind, row.words_ms, row.sound_ms]).toEqual(["type", 2300, 900]);
    expect(row.server_ms).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(row)).not.toContain("bagel");
  });

  test("the fridge from the phone had no server, and a silent turn no sound", async () => {
    const s = speaking();
    await s.v.say("hello");
    await took(s, "fridge,12,");
    expect(rows(s).map((r) => [r.kind, r.words_ms, r.sound_ms, r.server_ms])).toEqual([["fridge", 12, null, null]]);
  });

  test("anything else is dropped, and a huge figure is capped", async () => {
    const s = speaking();
    await s.v.post("/api/undo", {});
    for (const bad of ["ham,1,2", "type,-1,2", "type,abc,", "type,1,2,3", "type," + "9".repeat(50) + ",1"]) await took(s, bad);
    expect(rows(s)).toEqual([]);
    await took(s, "hold,9999999,9999999");
    expect([rows(s)[0].words_ms, rows(s)[0].sound_ms]).toEqual([600000, 600000]);
  });

  test("the newest 300 are kept", async () => {
    const s = speaking();
    await s.v.post("/api/undo", {});
    for (let i = 0; i < 305; i++) await took(s, `type,${i},1`);
    const kept = rows(s);
    expect(kept).toHaveLength(300);
    expect(kept[0].words_ms).toBe(5);
  });

  test("a wipe takes theirs, and only theirs", async () => {
    const s = speaking();
    await s.v.post("/api/undo", {});
    await took(s, "type,1,1");
    const other = visitor(s.app);
    await other.post("/api/undo", {});
    await other.send("/api/state", { headers: { "x-took": "hold,2,2" } });
    await s.v.post("/api/reset", {});
    expect(rows(s).map((r) => r.kind)).toEqual(["hold"]);
  });
});
