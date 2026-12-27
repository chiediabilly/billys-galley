// The money guard.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openCaps } from "../lib/caps";
import { openStore } from "../lib/store";
import { kitchen, visitor, gateway, eat, NOON } from "./helpers";

const HEAR = 0.22 / 3600;

function counted(opts: Parameters<typeof gateway>[0] = {}) {
  const g = gateway({ chat: [eat()], ...opts });
  const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
  const k = kitchen({ env: g.env, fetch: g.fake, db });
  const usd = () => (new Database(db).query("SELECT usd FROM spend").get() as { usd: number }).usd;
  const voice = () => g.calls.filter((c) => c.path.endsWith("speech")).reduce((n, c) => n + c.body.input.length * 0.00004, 0);
  return { ...k, g, v: visitor(k.app), usd, beyondVoice: () => usd() - voice(), voice };
}

describe("size and length", () => {
  test("over 400 KB is refused before anything is bought", async () => {
    const c = counted();
    expect((await c.v.record(400 * 1024 + 1)).status).toBe(413);
    expect(c.g.calls).toHaveLength(0);
    expect(c.usd()).toBe(0);
  });
  test("missing seconds are billed as 15", async () => {
    const typed = counted(), spoken = counted({ noSeconds: true });
    await typed.v.say("a bagel");
    await spoken.v.record();
    expect(spoken.beyondVoice() - typed.beyondVoice()).toBeCloseTo(15 * HEAR, 5);
  });
  test("reported seconds are billed as reported", async () => {
    const typed = counted(), spoken = counted({ seconds: 9 });
    await typed.v.say("a bagel");
    await spoken.v.record();
    expect(spoken.beyondVoice() - typed.beyondVoice()).toBeCloseTo(9 * HEAR, 5);
  });
});

describe("reserve, then reconcile", () => {
  test("a reservation that would pass the budget is refused", () => {
    const caps = openCaps(openStore(":memory:"), 0.001);
    expect(caps.reserve(0.002)).toBe(false);
    expect(caps.reserve(0.0008)).toBe(true);
    expect(caps.reserve(0.0008)).toBe(false);
    caps.settle(0.0008, 0.0001);
    expect(caps.reserve(0.0008)).toBe(true);
  });
  test("reported token use replaces the worst case", async () => {
    const c = counted({ usage: { prompt_tokens: 100, completion_tokens: 20 } });
    await c.v.say("a bagel");
    expect(c.beyondVoice()).toBeCloseTo(100 * 0.1e-6 + 20 * 0.5e-6, 8);
  });
  test("a reported cost wins over the token count", async () => {
    const c = counted({ usage: { cost: 0.0007, prompt_tokens: 100, completion_tokens: 20 } });
    await c.v.say("a bagel");
    expect(c.beyondVoice()).toBeCloseTo(0.0007, 8);
  });
  test("a failed thinking call keeps its reservation", async () => {
    const c = counted({ chatFails: true });
    expect((await c.v.say("a bagel")).status).toBe(200); // he still writes; the money stays counted
    expect(c.usd()).toBeGreaterThan(0.0002);
  });
  test("each attempt is reserved", async () => {
    const once = counted(), twice = counted({ chat: ["nope", eat()] });
    await once.v.say("a bagel");
    await twice.v.say("a bagel");
    expect(twice.beyondVoice()).toBeGreaterThan(once.beyondVoice() * 1.8);
  });
  test("a failed voice call keeps its reservation", async () => {
    const c = counted({ ttsFails: true });
    await c.v.say("a bagel");
    expect(c.voice()).toBeGreaterThan(0);
    expect(c.usd()).toBeGreaterThan(c.voice() + 0.0002);
  });
});

describe("dropping the cookie", () => {
  test("only 20 brand-new visitors an hour get paid turns", async () => {
    const { app, clock } = kitchen();
    const first = visitor(app);
    await first.say("a bagel");
    for (let i = 1; i < 20; i++) await visitor(app).say("a bagel");
    const late = visitor(app);
    expect((await late.state()).canTalk).toBe(false);
    const typed = await late.say("a burger");
    expect(typed.status).toBe(200);
    expect(typed.body.speech).toBeNull();
    expect((await first.state()).canTalk).toBe(true);
    clock.ms = NOON + 3600_000;
    expect((await late.state()).canTalk).toBe(true);
  });
});
