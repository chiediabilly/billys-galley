// The sign's Wipe rules on the newer roads in: copy, line, undo, fridge.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NOON, eat, gateway, kitchen, visitor } from "./helpers";

const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
const voices = (db: string) => new Database(db).query("SELECT visitor, key FROM voice").all() as { visitor: string; key: string }[];
const idOf = (set: string | null) => set!.match(/billy=([0-9a-f-]{36})/)![1]!;
const rows = (db: string, id: string) => new Database(db).query("SELECT 1 FROM visitors WHERE id = ?").all(id).length
  + new Database(db).query("SELECT 1 FROM voice WHERE visitor = ?").all(id).length;
const reset = { method: "POST" };

function setUp(hold?: string) {
  const g = gateway({ chat: [eat()], heard: "same as yesterday" });
  let release!: () => void, reached!: () => void, armed = false;
  const gate = new Promise<void>((r) => (release = r));
  const waiting = new Promise<void>((r) => (reached = r));
  const fake = (async (url: any, init: any) => {
    if (armed && hold && String(url).includes(hold)) { reached(); await gate; }
    return g.fake(url, init);
  }) as typeof fetch;
  const db = file();
  const k = kitchen({ env: g.env, fetch: fake, db });
  return { ...k, g, db, v: visitor(k.app), release, waiting, arm: () => (armed = true) };
}

describe("new words on a line", () => {
  test("what he says about them is saved for that visitor only", async () => {
    const s = setUp();
    const first = await s.v.say("a bagel");
    await s.v.post("/api/line", { id: first.body.state.check.lines[0].id, text: "a roll" });
    // The second is a fixed line now, with no figure in it: anybody may hear it from the file.
    expect(voices(s.db).map((v) => v.visitor).sort()).toEqual(["", idOf(first.set)]);
  });

  for (const path of ["/v1/messages", "/text-to-speech/"]) {
    test(`Wipe while ${path} is out: nothing written, nothing handed back`, async () => {
      const s = setUp(path);
      const first = await s.v.say("a bagel");
      const id = idOf(first.set);
      s.arm();
      const late = s.v.post("/api/line", { id: first.body.state.check.lines[0].id, text: "a roll" });
      await s.waiting;
      await s.v.send("/api/reset", reset);
      s.release();
      const r = await late;
      expect(r.status).toBe(409);
      expect(r.set).toBeNull();
      expect(rows(s.db, id)).toBe(0);
    });
  }
});

describe("Wipe while a body is still being read", () => {
  for (const [path, body] of [["/api/line", '{"id":1,"text":"a roll"}'], ["/api/copy", '{"ids":[1]}']] as const) {
    test(path, async () => {
      const db = file();
      const { app } = kitchen({ db });
      const cookie = (await visitor(app).post("/api/undo", {})).set!.split(";")[0]!;
      let control!: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({ start: (c) => { control = c; } });
      const late = app.handle(new Request("http://billy.test" + path, { method: "POST", headers: { cookie }, body: stream }));
      await app.handle(new Request("http://billy.test/api/reset", { method: "POST", headers: { cookie } }));
      control.enqueue(new TextEncoder().encode(body));
      control.close();
      expect((await late).status).toBe(409);
      expect(new Database(db).query("SELECT * FROM turns").all()).toEqual([]);
    });
  }
});

test("Wipe while a recording is being heard: «same as yesterday» is refused too", async () => {
  const s = setUp("/v1/speech-to-text");
  const id = idOf((await s.v.post("/api/undo", {})).set);
  s.arm();
  const late = s.v.record();
  await s.waiting;
  await s.v.send("/api/reset", reset);
  s.release();
  expect((await late).status).toBe(409);
  expect(rows(s.db, id)).toBe(0);
});

test("after a copy, a tap, an undo and a plate from the fridge, Wipe leaves no word of it", async () => {
  const db = file();
  const k = kitchen({ db });
  const v = visitor(k.app);
  await v.say("a quince");
  k.clock.ms = NOON + 86400_000;
  await v.post("/api/copy", { ids: [1] });
  await v.post("/api/line", { id: 2, remove: true });
  await v.post("/api/undo", {});
  await v.say("I'm at the fridge. pickled zucchini");
  await v.send("/api/reset", reset);
  const text = Bun.file(db);
  const bytes = Buffer.from(await text.arrayBuffer()).toString("latin1");
  expect(bytes).not.toContain("quince");
  expect(bytes).not.toContain("zucchini");
});
