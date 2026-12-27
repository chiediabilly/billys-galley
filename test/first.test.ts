// He speaks first: what is due, and what he remembers.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demoProfile } from "../public/setup.js";
import { kitchen, visitor, gateway, eat } from "./helpers";

// 2026-12-28 is a Monday.
const at = (hhmm: string, days = 0) => Date.parse(`2026-12-28T${hhmm}:00Z`) + days * 86400_000;
const plain = {
  name: "Kim", table: [{ name: "Kim", kind: "me", nevers: [] }],
  plates: ["Burgers", "Tacos", "Pizza"], tz: "UTC",
};
const demo = () => ({ ...demoProfile(), tz: "UTC" });

async function seated(profile: object = plain, start = at("09:00"), over = {}) {
  const k = kitchen(over);
  k.clock.ms = start;
  const v = visitor(k.app);
  await v.post("/api/profile", { profile });
  const listen = async () => (await v.send("/api/bell")).body;
  return { ...k, v, listen };
}

describe("a call comes due", () => {
  test("nobody seated, nothing to say", async () => {
    const k = kitchen();
    k.clock.ms = at("17:00");
    expect((await visitor(k.app).send("/api/bell")).body).toBeNull();
  });

  test("no food for checkAfterHours since 08:00, once a day", async () => {
    const { clock, listen } = await seated();
    clock.ms = at("11:59");
    expect(await listen()).toBeNull();
    clock.ms = at("12:00");
    const call = await listen();
    expect(call).toMatchObject({ kind: "missed", mood: "worried", speech: null });
    expect(call.say).toContain("Kim");
    expect(call.state.clock).toBe("12:00");
    expect(await listen()).toBeNull();
    clock.ms = at("12:00", 1);
    expect((await listen()).kind).toBe("missed");
  });

  test("the hours count from the last thing eaten", async () => {
    const { clock, listen, v } = await seated();
    await v.say("a bagel");
    clock.ms = at("12:59");
    expect(await listen()).toBeNull();
    clock.ms = at("13:00");
    expect((await listen()).kind).toBe("missed");
  });

  test("never outside 08:00 to 22:00", async () => {
    const { clock, listen } = await seated(plain, at("03:00"));
    expect(await listen()).toBeNull();
    clock.ms = at("22:01");
    expect(await listen()).toBeNull();
  });

  test("dinner at dinnerAt, once", async () => {
    const { clock, listen } = await seated({ ...plain, dinnerAt: "18:00", checkAfterHours: 12 });
    clock.ms = at("16:59");
    expect(await listen()).toBeNull();
    clock.ms = at("18:00");
    const call = await listen();
    expect(call.kind).toBe("dinner");
    expect(call.state.dinner.pull).toBeString();
    expect(await listen()).toBeNull();
  });

  test("after a dinner call he does not also ask about the same empty day", async () => {
    const { clock, listen } = await seated();
    clock.ms = at("16:00");
    expect((await listen()).kind).toBe("dinner");
    expect(await listen()).toBeNull();
  });

  test("a call the judge rang is not rung again by itself", async () => {
    const { listen, v } = await seated();
    await v.post("/api/bell", { at: "13:30" });
    expect(await listen()).toBeNull();
    await v.post("/api/bell", { at: "16:00" });
    expect(await listen()).toBeNull();
  });

  test("the visitor's own time zone", async () => {
    const { clock, listen } = await seated({ ...plain, tz: "America/New_York" }, at("14:00"));
    clock.ms = at("16:59"); // 11:59 in New York
    expect(await listen()).toBeNull();
    clock.ms = at("17:00");
    expect((await listen()).kind).toBe("missed");
  });

  test("a delivered call is spoken", async () => {
    const g = gateway({ chat: [eat()] });
    const { clock, listen } = await seated(plain, at("09:00"), { env: g.env, fetch: g.fake });
    clock.ms = at("12:00");
    expect((await listen()).speech).toBeString();
  });
});

describe("eating too little", () => {
  test("no lunch: dinner comes an hour early and bigger, with no scolding", async () => {
    const { clock, listen } = await seated({ ...plain, checkAfterHours: 12 });
    clock.ms = at("15:00");
    const call = await listen();
    expect(call.kind).toBe("dinner");
    expect(call.say).toContain("early");
    expect(call.say).toContain("big");
    expect(call.state.dinner.because).toContain("big");
  });

  test("with lunch eaten, dinner waits for its hour", async () => {
    const { clock, listen, v } = await seated({ ...plain, checkAfterHours: 12 }, at("12:30"));
    await v.say("a sandwich");
    clock.ms = at("15:00");
    expect(await listen()).toBeNull();
    clock.ms = at("16:00");
    expect((await listen()).say).not.toContain("early");
  });
});

describe("a kept «nah»", () => {
  const ring = async (v: ReturnType<typeof visitor>) => (await v.post("/api/bell", { at: "16:00" })).body;
  const other = (first: string) => plain.plates.find((p) => p !== first)!;

  test("on the next such day he crosses out his own pick and says why", async () => {
    const { clock, v } = await seated();
    const first = (await ring(v)).state.dinner.plate;
    const want = other(first);
    await v.say(`nah, ${want}`);
    clock.ms = at("09:00", 2);
    const call = await ring(v);
    const d = call.state.dinner;
    expect(d.plate).toBe(want);
    expect(d.crossed).toBeString();
    expect(d.crossed).not.toBe(want);
    expect(d.because).toContain("lunch");
    expect(d.because).toContain(`nah to ${first.toLowerCase()}`);
    expect(call.say).toContain(want);
  });

  test("a different kind of day does not get it", async () => {
    const { clock, v } = await seated();
    const first = (await ring(v)).state.dinner.plate;
    await v.say(`nah, ${other(first)}`);
    clock.ms = at("12:00", 2);
    await v.say("a sandwich");
    await v.say("a banana");
    const d = (await ring(v)).state.dinner;
    expect(d.crossed).toBeNull();
    expect(d.because).not.toContain("nah");
  });

  test("he never invents one", async () => {
    const { v } = await seated();
    const d = (await ring(v)).state.dinner;
    expect(d.crossed).toBeNull();
    expect(d.because).not.toContain("nah");
  });

  test("a plate that is now off the table is not brought back", async () => {
    const { clock, v } = await seated();
    const first = (await ring(v)).state.dinner.plate;
    const want = other(first);
    await v.say(`nah, ${want}`);
    await v.post("/api/profile", { profile: { ...plain, nevers: [want.toLowerCase()] } });
    clock.ms = at("09:00", 1);
    const d = (await ring(v)).state.dinner;
    expect(d.plate).not.toBe(want);
    expect(d.because).not.toContain("nah");
  });

  test("the demo family has one from last week, so a judge sees it", async () => {
    for (let days = 0; days < 7; days++) {
      const { v } = await seated(demo(), at("09:00", days));
      const d = (await ring(v)).state.dinner;
      expect(d.plate).toBe("Burgers");
      expect(d.crossed).toBeString();
      expect(d.crossed).not.toBe("Burgers");
      expect(d.because).toContain("nah");
    }
  });

  test("the demo memory shows even after lunch", async () => {
    const { v } = await seated(demo(), at("12:30"));
    await v.say("a sandwich");
    const d = (await ring(v)).state.dinner;
    expect(d.crossed).toBeString();
    expect(d.because).toContain("Last Monday");
  });

  test("a family of your own does not inherit the demo's", async () => {
    const { v } = await seated(demo());
    await v.post("/api/profile", { profile: plain });
    const d = (await ring(v)).state.dinner;
    expect(d.crossed).toBeNull();
    expect(d.because).not.toContain("nah");
  });
});

describe("the Sprite's clock", () => {
  test("bin/tick.ts has dinner ready before anyone asks, and buys nothing", async () => {
    const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
    const k = kitchen({ db });
    k.clock.ms = Date.now();
    const v = visitor(k.app);
    // A zone where it is about 14:00 right now, so dinner at 08:00 is due on the real clock.
    const offset = 14 - new Date().getUTCHours();
    const tz = offset === 0 ? "UTC" : `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
    await v.post("/api/profile", { profile: { ...plain, tz, dinnerAt: "08:00" } });
    const run = Bun.spawnSync(["bun", join(import.meta.dir, "../bin/tick.ts")], {
      env: { ...process.env, BILLY_DB: db, BILLY_FAKE: "" },
    });
    expect(run.exitCode).toBe(0);
    expect(run.stdout.toString()).toContain("1 dinner");
    k.clock.ms = Date.now();
    expect((await v.state()).dinner.plate).toBeString();
    expect((await v.send("/api/bell")).body.kind).toBe("dinner");
    expect((new Database(db).query("SELECT usd FROM spend").get() as { usd: number }).usd).toBe(0);
  });
});
