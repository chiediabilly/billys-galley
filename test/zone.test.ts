// The visitor's own clock before there is a profile: the page sends its zone with every call.
import { describe, expect, test } from "bun:test";
import { kitchen, visitor, NOON } from "./helpers";

const HOUR = 3600_000;
const NY = "America/New_York"; // five hours behind UTC in December
const TOKYO = "Asia/Tokyo"; // nine ahead

function zoned(app = kitchen().app) {
  const v = visitor(app);
  const go = (path: string, zone?: string, body?: object) =>
    v.send(path, {
      method: body || path === "/api/reset" ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(zone ? { "x-zone": zone } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  const state = async (zone?: string) => (await go("/api/state", zone)).body;
  const say = async (text: string, zone?: string) => (await go("/api/talk", zone, { text })).body.state;
  return { go, state, say };
}

describe("X-Zone", () => {
  test("a first visitor gets their own clock and check times, and keeps them without the header", async () => {
    const v = zoned();
    expect((await v.say("a bagel", NY)).check.lines[0].at).toBe("07:00");
    expect((await v.state()).clock).toBe("07:00");
  });

  test("junk is ignored", async () => {
    for (const bad of ["Mars/Olympus", "x".repeat(70), ""]) expect((await zoned().state(bad)).clock).toBe("12:00");
    const v = zoned();
    await v.say("a bagel", NY);
    expect((await v.state("Nowhere")).clock).toBe("07:00");
  });

  test("the profile's own zone wins; one without takes the visitor's", async () => {
    const own = zoned();
    await own.go("/api/profile", NY, { profile: { name: "Sam", tz: TOKYO } });
    expect((await own.state(NY)).clock).toBe("21:00");
    const none = zoned();
    const s = (await none.go("/api/profile", NY, { profile: { name: "Sam" } })).body;
    expect(s).toMatchObject({ clock: "07:00", profile: { tz: NY } });
  });

  test("a zone that moves the date back or forward never drops or doubles the check", async () => {
    for (const [hours, zone] of [[-10, NY], [8, TOKYO]] as const) {
      const k = kitchen();
      k.clock.ms = NOON + hours * HOUR; // 02:00 or 20:00 UTC: another date over there
      const v = zoned(k.app);
      await v.say("a bagel");
      const s = await v.say("a burger", zone);
      expect(s.check.lines.map((l: any) => l.what)).toEqual(["a bagel", "a burger"]);
      expect(s).toMatchObject({ days: 1, yesterday: null });
      k.clock.ms += 24 * HOUR;
      const next = await v.state(zone);
      expect(next.check.lines).toEqual([]);
      expect(next.days).toBe(2);
      expect(next.yesterday.lines).toHaveLength(2);
    }
  });

  test("a check from a day already over is put away, not carried", async () => {
    const k = kitchen();
    const v = zoned(k.app);
    await v.say("a bagel");
    k.clock.ms = NOON + 24 * HOUR;
    const s = await v.state(NY);
    expect(s.check.lines).toEqual([]);
    expect(s.yesterday.lines).toHaveLength(1);
  });

  test("Wipe leaves the clock right", async () => {
    const v = zoned();
    await v.say("a bagel", NY);
    expect((await v.go("/api/reset", NY)).body).toMatchObject({ clock: "07:00", days: 1 });
  });
});

test("the page sends its zone on every call", async () => {
  const page = await Bun.file(new URL("../public/app.js", import.meta.url)).text();
  const calls = page.match(/\bfetch\([^\n]*/g)!;
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) expect(call).toContain("zoned(");
});
