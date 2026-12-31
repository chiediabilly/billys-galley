// The money guard.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { billedCredits, hearCredits, openCaps } from "../lib/caps";
import { openStore } from "../lib/store";
import { kitchen, visitor, gateway, eat, NOON } from "./helpers";

function counted(opts: Parameters<typeof gateway>[0] = {}) {
  const g = gateway({ chat: [eat()], ...opts });
  const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
  const k = kitchen({ env: g.env, fetch: g.fake, db });
  const used = () => (new Database(db).query("SELECT COALESCE(SUM(used), 0) AS n FROM credits").get() as { n: number }).n;
  const voice = () => g.calls.filter((c) => c.path.includes("/text-to-speech/")).reduce((n, c) => n + billedCredits(c.body.text.length * 0.2), 0);
  return { ...k, g, v: visitor(k.app), used, beyondVoice: () => used() - voice(), voice };
}

describe("size and length", () => {
  test("over 400 KB is refused before anything is bought", async () => {
    const c = counted();
    expect((await c.v.record(400 * 1024 + 1)).status).toBe(413);
    expect(c.g.calls).toHaveLength(0);
    expect(c.used()).toBe(0);
  });
  test("missing seconds are billed as the longest let in", async () => {
    const typed = counted(), spoken = counted({ noSeconds: true });
    await typed.v.say("a bagel");
    await spoken.v.record();
    expect(spoken.beyondVoice() - typed.beyondVoice()).toBeCloseTo(hearCredits(), 5);
  });
  test("reported seconds are billed as reported", async () => {
    const typed = counted(), spoken = counted({ seconds: 9 });
    await typed.v.say("a bagel");
    await spoken.v.record();
    expect(spoken.beyondVoice() - typed.beyondVoice()).toBeCloseTo(hearCredits(9), 5);
  });
});

describe("reserve, then reconcile", () => {
  test("a reservation that would pass the month's credits is refused", () => {
    const caps = openCaps(openStore(":memory:"), 100);
    expect(caps.reserve(200, NOON)).toBeNull();
    const slip = caps.reserve(80, NOON)!;
    expect(slip).not.toBeNull();
    expect(caps.reserve(80, NOON)).toBeNull();
    caps.settle(slip, 10);
    expect(caps.reserve(80, NOON)).not.toBeNull();
    expect(caps.reserve(80, Date.parse("2027-01-01T00:00:01Z"))).not.toBeNull(); // the 1st
  });
  test("thinking costs no voice credits", async () => {
    const c = counted({ usage: { input_tokens: 100, output_tokens: 20 } });
    await c.v.say("a bagel");
    expect(c.beyondVoice()).toBeCloseTo(0, 8);
  });
  test("a failed voice call keeps its reservation", async () => {
    const c = counted({ ttsFails: true });
    await c.v.say("a bagel");
    expect(c.voice()).toBeGreaterThan(0);
    expect(c.used()).toBeCloseTo(c.voice(), 8);
  });
});

describe("dropping the cookie", () => {
  test("only 60 brand-new visitors an hour get paid turns", async () => {
    const { app, clock } = kitchen();
    const first = visitor(app);
    await first.say("a bagel");
    for (let i = 1; i < 60; i++) await visitor(app).say("a bagel");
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
