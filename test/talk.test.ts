import { LINES } from "../lib/billy";
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kitchen, visitor, gateway, eat, NOON, WEBM } from "./helpers";

describe("the check", () => {
  test("a new visitor gets an empty state and a private cookie", async () => {
    const v = visitor(kitchen().app);
    const r = await v.send("/api/state");
    expect(r.set).toBeNull(); // only looking: no counter yet
    expect(r.body).toEqual({
      profile: null, clock: "12:00", mood: "opening",
      check: { lines: [] }, // no row, so nothing kept for the helper to total
      tally: { strokes: 0, word: "Runnin' on fumes" }, missing: null,
      progress: { part: 0, word: "nothin' yet", left: expect.any(Array) },
      dinner: null, canTalk: true,
      days: 1, yesterday: null, chest: null, fridge: false, canUndo: false,
    });
    expect((await v.post("/api/undo", {})).set).toContain("HttpOnly");
  });

  test("saying a food writes a rounded line and totals", async () => {
    const v = visitor(kitchen().app);
    const { body } = await v.say("I'm about to eat a bagel");
    expect(body.heard).toBe("I'm about to eat a bagel");
    expect(body.speech).toBeNull();
    const [line] = body.state.check.lines;
    expect(line.what).toContain("bagel");
    expect(line.kcal % 50).toBe(0);
    for (const k of ["protein", "carbs", "fat"]) expect(line[k] % 5).toBe(0);
    expect(line.was).toBeNull();
    expect(body.state.check.totals.kcal).toBe(line.kcal);
  });

  test("«nah, half of that» halves the last line and keeps the old number", async () => {
    const v = visitor(kitchen().app);
    const first = (await v.say("a burger")).body.state.check.lines[0];
    const { body } = await v.say("Nah, half of that");
    expect(body.state.check.lines).toHaveLength(1);
    const line = body.state.check.lines[0];
    expect(line.was).toBe(first.kcal);
    expect(line.kcal).toBe(Math.round(first.kcal / 2 / 50) * 50);
  });

  test("«I didn't eat that» takes the line off", async () => {
    const v = visitor(kitchen().app);
    await v.say("a burger");
    expect((await v.say("nah I didn't eat that")).body.state.check.lines).toEqual([]);
  });

  test("each visitor has their own counter, and reset wipes only that one", async () => {
    const { app } = kitchen();
    const a = visitor(app), b = visitor(app);
    await a.say("a burger");
    await b.say("a bagel");
    expect((await a.send("/api/reset", { method: "POST" })).body.check.lines).toEqual([]);
    expect((await b.state()).check.lines).toHaveLength(1);
  });

  test("rows are gone 30 days after the last visit", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    await v.post("/api/profile", { profile: { name: "Sam" } });
    clock.ms = NOON + 31 * 86400_000;
    expect((await v.state()).profile).toBeNull();
  });

  test("a new day starts a clean check", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    await v.say("a burger");
    clock.ms = NOON + 86400_000;
    expect((await v.state()).check.lines).toEqual([]);
  });

  test("someone starving themselves gets fed, not logged or helped", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const { body } = await v.say("I've been starving myself");
    expect(body.mood).toBe("soft");
    expect(body.say).toContain("somebody you trust");
    expect(body.state.check.lines).toEqual([]);
    expect(g.calls.some((c) => c.path.endsWith("/v1/messages"))).toBe(false);
  });

  test("plain hunger is not treated as trouble", async () => {
    const v = visitor(kitchen().app);
    const { body } = await v.say("I'm starving, having a burger");
    expect(body.state.check.lines).toHaveLength(1);
  });

  test("empty text is refused with a line from Billy", async () => {
    const v = visitor(kitchen().app);
    const r = await v.say("   ");
    expect(r.status).toBe(400);
    expect(r.body.error).toBeString();
    expect(r.body.say).toBeString();
  });
});

const VOICE = "ZSWSO3mSuEXk4sBLKioG";

describe("the gateway", () => {
  test("a recording is heard, answered and spoken, with the tag off the screen", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const { body } = await v.record();
    expect(g.calls.map((c) => c.path)).toEqual(["/v1/speech-to-text", "/v1/messages", `/v1/text-to-speech/${VOICE}`]);
    const [stt, llm, tts] = g.calls.map((c) => c.body);
    expect(stt.model_id).toBe("scribe_v2");
    expect(stt.file.name).toBe("talk.m4a");
    expect(llm.model).toBe("claude-haiku-5-5");
    expect(tts.model_id).toBe("eleven_v4_turbo");
    expect(tts.text).toMatch(/^\[[a-z ]+\]\[gravelly, raspy[a-z ,]*\] [^\[\]]+$/);
    expect(tts.text.replace("[gravelly, raspy, talking fast]", "").replace("[gravelly, raspy]", "").length).toBeLessThan(160);
    expect(body.say).not.toContain("[");
    expect(body.speech).toBe(Buffer.from("ID3").toString("base64"));
    expect(body.state.check.lines[0]).toMatchObject({ what: "bagel", kcal: 300, protein: 10, carbs: 60, fat: 0 });
  });

  test("a WebM recording is sent as WebM", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.record(1000, WEBM);
    expect(g.calls[0]!.body.file.name).toBe("talk.webm");
  });

  test("a long answer is cut under 160 characters", async () => {
    const g = gateway({ chat: [eat({ say: "Eat the whole thing. ".repeat(30) })] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const { body } = await v.say("a bagel");
    expect(g.calls.at(-1)!.body.text.replace("[gravelly, raspy, talking fast]", "").replace("[gravelly, raspy]", "").length).toBeLessThan(160);
    expect(body.say.length).toBeGreaterThan(20);
  });

  test("the voice comes from BILLY_VOICE and the same line is bought once", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: { ...g.env, BILLY_VOICE: "george" }, fetch: g.fake }).app);
    await v.say("just write it down"); // a fixed line, bought on its own
    await v.say("a bagel"); // the first of the day carries a line of the story
    await v.say("a bagel");
    const second = await v.say("a bagel");
    const tts = g.calls.filter((c) => c.path.includes("/text-to-speech/"));
    expect(tts).toHaveLength(3);
    expect(g.calls.find((c) => c.path.includes("/text-to-speech/"))!.path).toBe("/v1/text-to-speech/george");
    expect(second.body.speech).toBeString();
  });

  test("bad JSON is asked for again, once", async () => {
    const g = gateway({ chat: ["sure thing!", "```json\n" + eat() + "\n```"] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const { body } = await v.say("a bagel");
    expect(body.state.check.lines).toHaveLength(1);
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toHaveLength(2);
  });

  test("two bad answers: the food still goes on the check, by the table", async () => {
    const g = gateway({ chat: ['{"act":"dance"}'] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const r = await v.say("a bagel");
    expect(r.status).toBe(200);
    expect(r.body.say).not.toBe(LINES.broken);
    expect(r.body.state.check.lines[0].kcal).toBeGreaterThan(0);
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toHaveLength(2);
  });

  test("if the voice fails he still writes", async () => {
    const g = gateway({ chat: [eat()], ttsFails: true });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const r = await v.say("a bagel");
    expect(r.status).toBe(200);
    expect(r.body.speech).toBeNull();
    expect(r.body.state.check.lines).toHaveLength(1);
  });

  test("a fix from the model changes the last line", async () => {
    const g = gateway({ chat: [eat(), eat({ act: "fix", lines: [], factor: 0.5 })] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.say("a bagel");
    const { body } = await v.say("nah, half of that");
    expect(body.state.check.lines).toHaveLength(1);
    expect(body.state.check.lines[0]).toMatchObject({ kcal: 150, was: 300 });
  });
});

describe("caps", () => {
  test("over 2 MB is refused before anything is bought", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const r = await v.record(2 * 1024 * 1024 + 1);
    expect(r.status).toBe(413);
    expect(r.body.say).toBeString();
    expect(g.calls).toHaveLength(0);
  });

  test("over 15 seconds is refused", async () => {
    const g = gateway({ chat: [eat()], seconds: 22 });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const r = await v.record();
    expect(r.status).toBe(413);
    expect(g.calls).toHaveLength(1);
    expect((await v.state()).check.lines).toEqual([]);
  });

  test("past 60 turns a day a visitor is answered in writing, nothing bought", async () => {
    const g = gateway({ chat: [eat()] });
    const { app, clock } = kitchen({ env: g.env, fetch: g.fake });
    const v = visitor(app);
    for (let i = 0; i < 60; i++) await v.say("a bagel");
    const voice = () => g.calls.filter((c) => !c.path.endsWith("/v1/messages")).length;
    const bought = voice();
    const typed = await v.say("a burger");
    expect(typed.status).toBe(200);
    expect(typed.body.speech).toBeNull();
    expect(typed.body.say).toBeString();
    expect(typed.body.state.canTalk).toBe(false);
    expect(typed.body.state.check.lines).toHaveLength(61);
    const spoken = await v.record();
    expect(spoken.status).toBe(200);
    expect(spoken.body.say).toContain("Type");
    expect(voice()).toBe(bought);
    clock.ms = NOON + 86400_000;
    expect((await v.state()).canTalk).toBe(true);
  });

  test("1,000 turns a day for everyone", async () => {
    const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
    const { app } = kitchen({ db });
    await visitor(app).say("a bagel");
    new Database(db).run("UPDATE turns SET n = 999");
    const v = visitor(app);
    expect((await v.state()).canTalk).toBe(true);
    await v.say("a bagel");
    expect((await visitor(app).state()).canTalk).toBe(false);
  });

  test("the voice stops at the month's credits, typing and thinking go on, and the 1st resets it", async () => {
    const g = gateway({ chat: [eat(), eat({ say: "Another one. Noted." })] });
    const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
    const { app, clock } = kitchen({ env: g.env, fetch: g.fake, db });
    const v = visitor(app);
    expect((await v.say("a bagel")).body.speech).toBeString();
    new Database(db).run("UPDATE credits SET used = 17999");
    const bought = () => g.calls.filter((c) => !c.path.endsWith("/v1/messages")).length;
    const before = bought();
    const { body } = await v.say("a bagel");
    expect(body.speech).toBeNull();
    expect(body.state.canTalk).toBe(false);
    expect(body.state.check.lines).toHaveLength(2);
    expect((await v.record()).body.say).toContain("Type");
    expect(bought()).toBe(before);
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toHaveLength(2);
    clock.ms = Date.parse("2027-01-01T12:00:00Z");
    expect((await v.state()).canTalk).toBe(true);
  });
});

describe("static files", () => {
  test("nothing outside public is served", async () => {
    const v = visitor(kitchen().app);
    for (const p of ["/server.ts", "/..%2fserver.ts", "/%2e%2e/package.json", "/nope.js"])
      expect((await v.send(p)).status).toBe(404);
  });
});
