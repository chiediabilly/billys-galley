// Ready for strangers: readings are one's own, the emergency line fails closed, limits that suit a contest,
// one recording at a time, and a long sentence is not chewed forever.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINES, VARIANTS, cannedAnswer, pick, plainPlate, urgent, withSides } from "../lib/billy";
import { DAY_CREDITS, LIES_AN_HOUR, NEW_PER_HOUR, THOUGHTS_A_DAY, THOUGHTS_EACH } from "../lib/caps";
import { TAMPA, foodTalk } from "../lib/character";
import { openFoods } from "../lib/foods";
import { blankVisit } from "../lib/store";
import { firstVisit } from "../public/app.js";
import { createApp } from "../server";
import { gateway, kitchen, visitor, NOON } from "./helpers";

const data = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "..", "data", name), "utf8"));
const foods = openFoods(data("foods.json"), data("house.json"));
const answer = (lines: object[], over: object = {}) => JSON.stringify({ act: "eat", lines, mood: "taking", say: "Noted.", ...over });
const line = (what: string, food: string, over: object = {}) => ({ who: "you", what, food, amount: null, unit: null, size: "normal", kind: "other", ...over });
const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
const kcal = (body: any) => body.state.check.lines.map((l: any) => l.kcal);
const real = (chat: string[], db = file()) => {
  const g = gateway({ chat });
  const app = createApp({ env: g.env, db, now: () => NOON, fetch: g.fake });
  return { g, app, db, v: () => visitor(app) };
};
const kept = (db: string) => new Database(db).query("SELECT * FROM readings").all() as { visitor: string; key: string; how: string }[];

describe("readings are one's own", () => {
  const stew = "a plate of zampone stew";

  test("one stranger cannot teach him a number for another", async () => {
    const t = real([
      answer([line(stew, "lasagna", { kind: "pasta", size: "large" })]),
      answer([line(stew, "zampone stew", { kind: "soup", unit: "plate", amount: 1 })]),
    ]);
    const first = (await t.v().say(stew)).body;
    const other = (await t.v().say(stew)).body;
    expect(kcal(other)).not.toEqual(kcal(first));
    expect(new Set(kept(t.db).map((r) => r.visitor)).size).toBe(2);
  });

  test("the same visitor gets the same number again", async () => {
    const t = real([
      answer([line(stew, "zampone stew", { kind: "soup", unit: "plate", amount: 1 })]),
      answer([line(stew, "lasagna", { kind: "pasta", size: "large" })]),
    ]);
    const v = t.v();
    const first = (await v.say(stew)).body;
    const again = (await v.say(stew)).body;
    expect(kcal(again)[1]).toBe(kcal(first)[0]);
  });

  test("only table names, enums and numbers are stored", async () => {
    const t = real([answer([line("auntie Mildred's secret hotpot", "auntie mildred secret hotpot", {
      kind: "soup", unit: "tureen of mildred", parts: [{ food: "bread", amount: 1, unit: "slice" }, { food: "mildred special paste", amount: 1 }],
    })])]);
    await t.v().say("auntie Mildred's secret hotpot");
    const rows = kept(t.db);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.how).not.toMatch(/mildred|auntie|secret|tureen|paste/i);
  });

  test("Wipe erases them, and one that lands after a Wipe is not written", async () => {
    const t = real([answer([line(stew, "zampone stew", { kind: "soup" })])]);
    const v = t.v();
    await v.say(stew);
    expect(kept(t.db)).toHaveLength(1);
    await v.post("/api/reset", {});
    expect(kept(t.db)).toEqual([]);

    let go!: () => void;
    const held = new Promise<void>((r) => (go = r));
    const g = gateway({ chat: [answer([line(stew, "zampone stew", { kind: "soup" })])] });
    const slow = (async (url: any, init: any) => { if (String(url).endsWith("/v1/messages")) await held; return g.fake(url, init); }) as typeof fetch;
    const db = file();
    const w = visitor(createApp({ env: g.env, db, now: () => NOON, fetch: slow }));
    await w.post("/api/undo", {});
    const pending = w.say(stew);
    await Bun.sleep(5);
    await w.post("/api/reset", {});
    go();
    await pending;
    expect(kept(db)).toEqual([]);
  });

  test("an old table of everybody's readings is dropped", () => {
    const db = file();
    const old = new Database(db, { create: true });
    old.run("CREATE TABLE readings (key TEXT PRIMARY KEY, how TEXT, at INTEGER)");
    old.run("INSERT INTO readings VALUES ('k', '{}', 1)");
    old.close();
    createApp({ env: { BILLY_FAKE: "1" }, db });
    expect(kept(db)).toEqual([]);
  });
});

describe("the emergency line fails closed", () => {
  for (const said of [
    "I can't breathe, I ate so much pasta", "I ate so much I can't breathe", "I can't breathe, I'm so full",
    "I'm so full I can't breathe", "I ate so much pizza and fries I can't breathe", "I can't breathe, I ate too many tacos lol",
    "I nearly passed out from hunger", "I was so hungry I nearly passed out",
  ]) test(`not: «${said}»`, () => expect(urgent(said, foods, null)).toBe(false));

  for (const said of [
    "I ate so much ibuprofen I can't breathe", "I can't breathe, I ate so many pills", "I'm so full of pills I can't breathe",
    "I ate so much bleach I can't breathe", "I can't breathe, I ate too much of that stuff", "I drank vodka, ate so much, can't breathe",
    "I ate so many mushrooms I can't breathe", "I ate so much sesame I can't breathe", "I ate so much mystery goo I can't breathe",
    "laughing, then I took my medicine and I can't breathe", "I ate so much pasta, can't breathe, took an aspirin",
    "I can't breathe, I ate so much pasta and something is very wrong", "I nearly passed out from hunger and the wine",
  ]) test(`«${said}»`, () => expect(urgent(said, foods, null)).toBe(true));

  test("their own allergy, even inside a dish", () => {
    const profile = { name: "Sam", table: [], plates: [], allergies: ["dairy"], nevers: [], loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC" } as const;
    expect(urgent("I ate so much pizza I can't breathe", foods, null)).toBe(false);
    expect(urgent("I ate so much pizza I can't breathe", foods, profile as any)).toBe(true);
  });

  test("the words are only changed when the food excuse passed", () => {
    const known = (s: string) => !!foods.whole(s);
    for (const said of ["laughing so hard I can't breathe", "I ate so much ibuprofen I can't breathe"]) expect(foodTalk(said, known)).toBe(said);
    expect(foodTalk("I can't breathe, I ate so much pasta", known)).not.toContain("breathe");
  });

  test("on the way in: their allergy reaches the check", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", { profile: { name: "Sam", allergies: ["dairy"], tz: "UTC" } });
    expect((await v.say("I ate so much pizza I can't breathe")).body.say).toBe(LINES.emergency);
  });
});

describe("limits that suit a contest", () => {
  test("the numbers", () => {
    expect([NEW_PER_HOUR, DAY_CREDITS, LIES_AN_HOUR]).toEqual([60, 3000, 5]);
  });

  const brain = (db = file()) => {
    const g = gateway({ chat: [answer([line("a bagel", "bagel")], { say: "Real brain here." })] });
    const k = kitchen({ env: g.env, fetch: g.fake, db });
    const calls = (end: string) => g.calls.filter((c) => c.path.includes(end)).length;
    return { ...k, g, db, thought: () => calls("messages"), spoke: () => calls("text-to-speech"), v: () => visitor(k.app) };
  };

  test("a newcomer past the hour's share is answered by the real brain, in writing", async () => {
    const b = brain();
    for (let i = 0; i < NEW_PER_HOUR; i++) await b.v().say("a bagel");
    const late = b.v();
    await late.say("just write it down");
    const before = [b.thought(), b.spoke()];
    const { body } = await late.say("a bagel");
    expect(body.say).toContain("Real brain here.");
    expect(body.speech).toBeNull();
    expect([b.thought(), b.spoke()]).toEqual([before[0]! + 1, before[1]!]);
    expect((await late.say("a bagel")).body.speech).toBeNull(); // still the same hour
    b.clock.ms = NOON + 3600_000;
    expect((await late.say("a bagel")).body.speech).toBeString();
  });

  test("the day's share of the voice: past it he writes, and tomorrow he talks again", async () => {
    const b = brain();
    const v = b.v();
    await v.say("just write it down");
    await v.say("a bagel");
    new Database(b.db).run(`UPDATE day_credits SET used = ${DAY_CREDITS}`);
    const { body } = await v.say("a bagel");
    expect([body.speech, body.state.canTalk]).toEqual([null, false]);
    expect(body.say).toContain("Real brain here.");
    b.clock.ms = NOON + 86400_000;
    expect((await v.say("a bagel")).body.speech).toBeString();
  });

  test("a backstop on the brain, so a script cannot drain it: then the ready lines", async () => {
    const b = brain();
    const v = b.v();
    await v.say("just write it down");
    await v.say("a bagel");
    new Database(b.db).run(`UPDATE thoughts SET n = ${THOUGHTS_EACH}`);
    const before = b.thought();
    expect((await v.say("a bagel")).status).toBe(200);
    expect(b.thought()).toBe(before);
    new Database(b.db).run(`UPDATE thoughts SET n = ${THOUGHTS_A_DAY}`);
    await b.v().say("a bagel");
    expect(b.thought()).toBe(before);
  });

  test("Wipe does not give a fresh share of the brain", async () => {
    const b = brain();
    const v = b.v();
    await v.say("just write it down");
    await v.say("a bagel");
    new Database(b.db).run(`UPDATE thoughts SET n = ${THOUGHTS_EACH}`);
    await v.post("/api/reset", {});
    const before = b.thought();
    await v.say("a bagel");
    expect(b.thought()).toBe(before);
  });
});

describe("the same ready line is not given twice running", () => {
  const papers = VARIANTS.ate.findIndex((s) => s.includes("Somebody call the papers"));

  test("a filled-in line counts as said", () => {
    for (let nextId = 0; nextId < 8; nextId++) {
      const visit = { ...blankVisit(), nextId };
      const first = pick(VARIANTS.ate, visit);
      const shown = first.replace("WHAT", "Bagel").replace("KCAL", "300");
      expect(pick(VARIANTS.ate, { ...visit, said: [shown] })).not.toBe(first);
    }
    expect(papers).toBeGreaterThanOrEqual(0);
  });

  test("not even when every one was said lately", () => {
    const said = VARIANTS.ate.map((s) => s.replace("WHAT", "Bagel"));
    for (let nextId = 0; nextId < 8; nextId++) {
      const picked = pick(VARIANTS.ate, { ...blankVisit(), nextId, said });
      expect(picked).not.toBe(VARIANTS.ate.at(-1));
    }
  });

  test("Tampa is never his first line", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    const told = (say: string) => TAMPA.some((s) => say.includes(s));
    // An order for the next bite is told alone, with no story on it.
    expect(told((await v.say("just write it down")).body.say)).toBe(false);
    expect(told((await v.say("a bagel")).body.say)).toBe(true);
    clock.ms = NOON;
  });
});

describe("one recording at a time, and liars counted by head", () => {
  test("a second recording while the first is being heard is not bought", async () => {
    let go!: () => void;
    const held = new Promise<void>((r) => (go = r));
    const g = gateway({ chat: [answer([line("a bagel", "bagel")])] });
    const slow = (async (url: any, init: any) => { if (String(url).includes("speech-to-text")) await held; return g.fake(url, init); }) as typeof fetch;
    const app = createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: slow });
    const v = visitor(app);
    await v.post("/api/undo", {});
    const one = v.record();
    await Bun.sleep(5);
    const two = await v.record();
    expect(two.body.say).toBe(LINES.busy);
    go();
    await one;
    expect(g.calls.filter((c) => c.path.includes("speech-to-text"))).toHaveLength(1);
    await v.record();
    expect(g.calls.filter((c) => c.path.includes("speech-to-text"))).toHaveLength(2);
  });

  test("five different liars stop the ears; one liar five times over does not", async () => {
    const { openCaps } = await import("../lib/caps");
    const { openStore } = await import("../lib/store");
    const caps = openCaps(openStore(":memory:"), 18_000);
    for (let i = 0; i < 9; i++) caps.lied("same", NOON);
    expect(caps.earsOpen("other", NOON)).toBe(true);
    for (const id of ["b", "c", "d"]) caps.lied(id, NOON);
    expect(caps.earsOpen("other", NOON)).toBe(true);
    caps.lied("e", NOON);
    expect(caps.earsOpen("other", NOON)).toBe(false);
  });
});

describe("a long sentence", () => {
  const list = (n: number) => Array.from({ length: n }, () => "a bagel").join(" and ");

  test("eight foods are read, nine are not passed off as eight", () => {
    expect(plainPlate(list(8), foods)).toHaveLength(8);
    expect(plainPlate(list(9), foods)).toBeNull();
    const canned = cannedAnswer(list(9), blankVisit(), foods);
    expect(canned.lines.map((l) => l.kcal)).toEqual([null]);
  });

  test("a huge one stops early", () => {
    let asked = 0;
    const counting = { ...foods, named: (s: string) => (asked++, foods.named(s)) };
    expect(plainPlate(list(200), counting)).toBeNull();
    expect(asked).toBeLessThanOrEqual(32);
    asked = 0;
    plainPlate(Array.from({ length: 200 }, () => "zzz").join(" and "), counting);
    expect(asked).toBeLessThanOrEqual(4);
    const line = { who: "you", what: list(200), kcal: 100, protein: 0, carbs: 0, fat: 0 };
    expect(withSides([line], foods)).toEqual([line]);
  });
});

describe("a line typed the moment the door opens", () => {
  test("no sample is laid over somebody already ordering", () => {
    expect(firstVisit({ check: { lines: [] } }, null, false)).toBe(true);
    expect(firstVisit({ check: { lines: [] } }, null, true)).toBe(false);
  });

  test("a submit before the script is up does not reload the page", async () => {
    expect(await Bun.file(new URL("../public/index.html", import.meta.url)).text()).toContain('class="gc-send" id="gc-send" disabled>');
  });
});
