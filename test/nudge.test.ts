// Three answers when he yells: Ate already, Ten minutes, 86 Billy today.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NUDGE, nudgeSaid } from "../lib/nudge";
import { LINES } from "../lib/billy";
import { gateway, kitchen, visitor } from "./helpers";

const profile = { name: "Sam", plates: ["burgers", "chicken and rice"], tz: "UTC" };
const HOUR = 3600_000, DAY = 24 * HOUR;
const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");

// Noon UTC on 28/12; the bell is rung at 13:30 on the skipped-ahead clock.
async function seated(k = kitchen()) {
  const v = visitor(k.app);
  await v.post("/api/profile", { profile });
  const ring = async (at = "13:30") => (await v.post("/api/bell", { at })).body;
  const poll = async () => (await v.send("/api/bell")).body;
  const tap = async (what: string) => (await v.post("/api/nudge", { do: what })).body;
  const later = (minutes: number) => (k.clock.ms += minutes * 60_000);
  return { ...k, v, ring, poll, tap, later };
}

describe("the words, read in code", () => {
  test.each([
    ["I ate already", "ate"], ["already ate", "ate"], ["Yeah, I already ate.", "ate"], ["I've already eaten", "ate"], ["ate already, Billy", "ate"],
    ["gimme ten", "later"], ["Give me ten minutes.", "later"], ["10 more minutes", "later"], ["ten minutes, Billy", "later"],
    ["86 Billy", "off"], ["Eighty-six Billy today.", "off"], ["86, Billy", "off"], ["leave me alone today", "off"], ["Billy, leave me alone for today!", "off"],
    ["let him back in", "back"],
  ])("%s", (said, what) => expect(nudgeSaid(said) as string).toBe(what));

  test.each([
    "I ate a bagel already", "I haven't eaten", "ten chicken wings", "86 the bacon", "leave me alone", "ten", "I ate nothing",
    "86 Billy today, I'm purging", "gimme ten meatballs",
  ])("%s is not one of them", (said) => expect(nudgeSaid(said)).toBeNull());
});

describe("three answers stand under a call", () => {
  test("a missed meal and a dinner call both offer them; nothing else does", async () => {
    const s = await seated();
    expect((await s.v.state()).nudge).toBeUndefined();
    expect((await s.ring()).state.nudge.buttons).toEqual(["ate", "later", "off"]);
    expect((await s.ring("16:00")).state.nudge.buttons).toEqual(["ate", "later", "off"]);
  });

  test("they are still there after a reload, with what he said", async () => {
    const s = await seated();
    const bell = await s.ring();
    expect((await s.v.state()).nudge).toMatchObject({ buttons: ["ate", "later", "off"], say: bell.say });
  });

  test("food written on the check answers the call", async () => {
    const s = await seated();
    await s.ring();
    expect((await s.v.say("a bagel")).body.state.nudge).toBeUndefined();
  });
});

describe("Ate already", () => {
  test("he asks once what it was, and takes their word: nothing on the check, not chased again", async () => {
    const s = await seated();
    await s.ring();
    const out = await s.tap("ate");
    expect(out).toMatchObject({ say: NUDGE.ate, ask: true });
    expect(out.state.check.lines).toEqual([]);
    expect(out.state.nudge).toBeUndefined();
    s.later(8 * 60);
    const next = await s.poll();
    expect(next?.kind).not.toBe("missed");
  });

  test("what they then say goes on the check", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("ate");
    expect((await s.v.say("a bagel")).body.state.check.lines).toHaveLength(1);
  });

  test("lunch taken on their word is not thrown back at them at dinner", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("ate");
    const dinner = await s.ring("16:00");
    expect(dinner.state.dinner.because).not.toContain("No lunch");
    expect(dinner.say).not.toMatch(/lunch/i);
  });

  test("dinner taken on their word brings no missed-meal yell after it", async () => {
    const s = await seated();
    await s.ring("16:00");
    await s.tap("ate");
    s.later(10 * 60);
    expect(await s.poll()).toBeNull();
  });

  test("typed, it is read in code: the brain is never asked", async () => {
    const g = gateway();
    const s = await seated(kitchen({ env: g.env, fetch: g.fake }));
    await s.ring();
    const { body } = await s.v.say("I ate already");
    expect(body).toMatchObject({ heard: "I ate already", say: NUDGE.ate, ask: true });
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toEqual([]);
  });

  test("with no call standing the words go to the kitchen as before", async () => {
    const s = await seated();
    expect((await s.v.say("I ate already")).body.say).not.toBe(NUDGE.ate);
  });
});

describe("Ten minutes", () => {
  test("pencils the time and calls back exactly once, about the same thing", async () => {
    const s = await seated();
    await s.ring();
    const out = await s.tap("later");
    expect(out.say).toBe(NUDGE.later);
    expect(out.state.nudge).toEqual({ back: "13:40" });
    s.later(9);
    expect(await s.poll()).toBeNull();
    s.later(1);
    const back = await s.poll();
    expect(back).toMatchObject({ kind: "missed", say: NUDGE.backMissed });
    expect(back.state.nudge.buttons).toEqual(["ate", "off"]);
    s.later(30);
    expect(await s.poll()).toBeNull();
  });

  test("a dinner put off comes back as dinner", async () => {
    const s = await seated();
    const { plate } = (await s.ring("16:00")).state.dinner;
    await s.tap("later");
    s.later(10);
    const back = await s.poll();
    expect(back.kind).toBe("dinner");
    expect(back.say.toLowerCase()).toBe(NUDGE.backDinner.replace("DISH", plate).toLowerCase());
  });

  test("after the callback there is no second ten minutes", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("later");
    s.later(10);
    await s.poll();
    expect((await s.tap("later")).state.nudge.buttons).toEqual(["ate", "off"]);
  });

  test("a callback answered with something else is closed", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("later");
    s.later(10);
    await s.poll();
    expect((await s.v.say("how you doing")).body.state.nudge).toBeUndefined();
  });

  test("eating inside the ten minutes means no callback", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("later");
    await s.v.say("a bagel");
    s.later(10);
    expect(await s.poll()).toBeNull();
  });

  test("tapped twice it does not move the time", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("later");
    s.later(5);
    expect((await s.tap("later")).state.nudge).toEqual({ back: "13:40" });
  });

  test("said, with no profile at the table, he still calls back", async () => {
    const k = kitchen();
    const v = visitor(k.app);
    await v.post("/api/bell", { at: "13:30" });
    expect((await v.say("gimme ten")).body.say).toBe(NUDGE.later);
    k.clock.ms += 10 * 60_000;
    expect((await v.send("/api/bell")).body.say).toBe(NUDGE.backMissed);
  });
});

describe("86 Billy today", () => {
  test("one «Aye, Chef.», then no call of any kind until midnight", async () => {
    const s = await seated();
    await s.ring();
    const out = await s.tap("off");
    expect(out.say).toBe("Aye, Chef.");
    expect(out.state.nudge).toEqual({ off: true });
    s.later(4 * 60);
    expect(await s.poll()).toBeNull();
    const skipped = await s.ring("17:00");
    expect(skipped).toMatchObject({ quiet: true, speech: null, state: { clock: "17:00", nudge: { off: true }, dinner: null } });
    expect(skipped.say).toBeUndefined();
  });

  test("a callback already promised is dropped", async () => {
    const s = await seated();
    await s.ring();
    await s.tap("later");
    await s.tap("off");
    s.later(10);
    expect(await s.poll()).toBeNull();
  });

  test("it works said, with no call standing", async () => {
    const s = await seated();
    expect((await s.v.say("leave me alone today")).body.state.nudge).toEqual({ off: true });
  });

  test("talking to him still works, and an emergency is still answered", async () => {
    const s = await seated();
    await s.tap("off");
    const food = (await s.v.say("a bagel")).body;
    expect(food.state.check.lines).toHaveLength(1);
    expect(food.state.nudge).toEqual({ off: true });
    expect((await s.v.say("I can't breathe")).body.say).toBe(LINES.emergency);
  });

  test("survives a reload and the server's own clock, which picks no dinner for them", async () => {
    const db = file();
    const s = await seated(kitchen({ db }));
    await s.tap("off");
    s.clock.ms += 5 * HOUR;
    expect(s.app.tick()).toEqual({ dinner: 0 });
    expect((await s.v.state()).nudge).toEqual({ off: true });
  });

  test("one tap lets him back in", async () => {
    const s = await seated();
    await s.tap("off");
    const out = await s.tap("back");
    expect(out.say).toBe(NUDGE.back);
    expect(out.state.nudge).toBeUndefined();
    expect((await s.ring()).say).toBeString();
  });

  test("at midnight it is over by itself", async () => {
    const s = await seated();
    await s.tap("off");
    s.clock.ms += DAY;
    expect((await s.v.state()).nudge).toBeUndefined();
    expect((await s.poll()).kind).toBe("missed");
  });

  test("a new time zone does not lift it", async () => {
    const k = kitchen();
    const v = visitor(k.app);
    await v.post("/api/nudge", { do: "off" });
    const moved = await v.send("/api/state", { headers: { "x-zone": "Pacific/Auckland" } });
    expect(moved.body.nudge).toEqual({ off: true });
  });

  test("is theirs alone, and Wipe erases it", async () => {
    const db = file();
    const s = await seated(kitchen({ db }));
    const other = await seated(s);
    await s.tap("off");
    expect((await other.v.state()).nudge).toBeUndefined();
    await s.v.post("/api/reset", {});
    expect((await s.v.state()).nudge).toBeUndefined();
    const rows = new Database(db).query("SELECT data FROM visitors").all() as { data: string }[];
    expect(rows.some((r) => r.data.includes('"off":true'))).toBe(false);
  });

  test("a call still being voiced when 86 lands never arrives", async () => {
    const g = gateway();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let first = true;
    const slow = (async (url: any, init: any) => {
      if (String(url).includes("text-to-speech") && first) { first = false; await held; }
      return g.fake(url, init);
    }) as typeof fetch;
    const s = await seated(kitchen({ env: g.env, fetch: slow }));
    const bell = s.ring();
    await Bun.sleep(5);
    await s.tap("off");
    release();
    expect(await bell).toMatchObject({ quiet: true });
  });
});

describe("the voice and the edges", () => {
  test("his lines here carry no number and are bought once for everybody", async () => {
    for (const line of Object.values(NUDGE)) expect(line).not.toMatch(/\d/);
    const g = gateway();
    const k = kitchen({ env: g.env, fetch: g.fake });
    const spoken = () => g.calls.filter((c) => c.path.includes("text-to-speech")).length;
    expect((await visitor(k.app).post("/api/nudge", { do: "off" })).body.speech).toBeString();
    expect((await visitor(k.app).say("86 Billy")).body.speech).toBeString();
    expect(spoken()).toBe(1);
  });

  test("a stale or unknown button changes nothing", async () => {
    const s = await seated();
    expect((await s.tap("later")).say).toBe("");
    expect((await s.v.post("/api/nudge", { do: "dance" })).status).toBe(400);
  });

});

test("which buttons stand on the screen", async () => {
  const { nudgeButtons } = await import("../public/app.js");
  expect(nudgeButtons(undefined)).toEqual([]);
  expect(nudgeButtons({ back: "13:40" })).toEqual([]);
  expect(nudgeButtons({ buttons: ["ate", "off"] })).toEqual(["ate", "off"]);
  expect(nudgeButtons({ off: true })).toEqual(["back"]);
});
