// He counts what you say: the same food eaten again, what was eaten off somebody else's plate,
// and a nudge that never calls a check empty when something is on it.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { LINES } from "../lib/billy";
import { unfilled } from "../lib/push";
import { blankVisit } from "../lib/store";
import { gateway, kitchen, visitor } from "./helpers";

const FOODS = join(import.meta.dir, "../data/foods.json");
const HOUR = 3600e3;
const family = {
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Mia", kind: "kid", nevers: [] }],
  plates: ["Pasta e fagioli"], allergies: [], nevers: [], tz: "UTC",
};
const reply = (o: object) => JSON.stringify({ act: "eat", lines: [], mood: "taking", say: "Sure.", ...o });
const pizza = { who: "you", what: "half a pizza", food: "pizza", amount: 0.5, unit: "piece", size: "normal", kind: "grain" };
const beans = { who: "you", what: "pasta e fagioli", food: "pasta e fagioli", amount: null, unit: null, size: "normal", kind: "dish" };

async function sat(chat?: string[]) {
  const g = chat ? gateway({ chat }) : null;
  const { app, clock } = kitchen({ env: g ? { ...g.env, BILLY_FOODS: FOODS } : { BILLY_FAKE: "1", BILLY_FOODS: FOODS }, fetch: g?.fake });
  const v = visitor(app);
  await v.post("/api/profile", { profile: family });
  const say = async (text: string) => (await v.say(text)).body;
  return { v, clock, say };
}
const kcal = (out: any) => out.state.check.lines.map((l: any) => l.kcal);

describe("the same food said again later is eaten again", () => {
  for (const [name, second] of [
    ["talk", { act: "chat", say: "Already got it." }],
    ["the same line corrected to itself", { act: "fix", id: 1, factor: null, lines: [pizza] }],
    ["a half of the first one", { act: "fix", id: 1, factor: 0.5 }],
    ["food and a half of the first one", { lines: [pizza], id: 1, factor: 0.5 }],
  ] as const) {
    test(`half a pizza twice, though the brain takes the second for ${name}`, async () => {
      for (const words of ["half a pizza", "I had half a pizza", "I just had half a pizza"]) {
        const t = await sat([reply({ lines: [pizza] }), reply(second)]);
        const one = kcal(await t.say(words))[0];
        t.clock.ms += 3 * HOUR;
        const out = await t.say(words);
        expect(out.state.check.lines.map((l: any) => l.what)).toEqual(["half a pizza", "half a pizza"]);
        expect(kcal(out)).toEqual([one, one]);
      }
    });
  }

  for (const words of ["another bowl of pasta e fagioli", "I had pasta e fagioli again", "had some more pasta e fagioli"]) {
    test(`«${words}», with the brain calling it talk or a correction`, async () => {
      for (const second of [{ act: "chat" }, { act: "fix", id: 1, lines: [beans] }]) {
        const t = await sat([reply({ lines: [beans] }), reply(second)]);
        await t.say("pasta e fagioli");
        t.clock.ms += 3 * HOUR;
        const got = kcal(await t.say(words));
        expect(got).toHaveLength(2);
        expect(got[1]).toBe(got[0]);
      }
    });
  }

  test("«half of that», «only half a pizza» and another amount are still corrections", async () => {
    for (const [words, first] of [["half of that", pizza], ["only half a pizza", pizza], ["half a pizza", { ...pizza, what: "a pizza", amount: 1 }]] as const) {
      const t = await sat([reply({ lines: [first] }), reply({ act: "fix", id: 1, factor: 0.5 })]);
      await t.say(first.what);
      expect((await t.say(words)).state.check.lines).toHaveLength(1);
    }
  });

  test("«another half a pizza» is a half, «another slice» a slice", async () => {
    const t = await sat();
    const of = async (words: string) => kcal(await t.say(words)).at(-1);
    const half = await of("half a pizza");
    expect(await of("another half a pizza")).toBe(half);
    const slice = await of("a slice of pizza");
    expect(await of("I had another slice of pizza")).toBe(slice);
    expect(await of("half a pizza again")).toBe(half);
  });

  test("tonight's plate named again hours later is a second plate; said twice running it is one", async () => {
    const t = await sat();
    await t.v.post("/api/bell", { at: "16:00" });
    const first = await t.say("I had the pasta e fagioli");
    expect(first.state.check.lines).toHaveLength(1);
    const same = await t.say("I had the pasta e fagioli");
    expect(same.say).toBe(LINES.alreadyOn);
    expect(same.state.check.lines).toHaveLength(1);
    t.clock.ms += 3 * HOUR;
    expect((await t.say("ate it")).say).toBe(LINES.alreadyOn); // «it» is the plate already written
    expect((await t.say("I had the pasta e fagioli")).state.check.lines).toHaveLength(2);
  });

  test("tapped as eating and then said is one plate", async () => {
    const t = await sat();
    await t.v.post("/api/bell", { at: "16:00" });
    await t.v.post("/api/claim", { who: ["Sam"] });
    t.clock.ms += 3 * HOUR;
    const out = await t.say("I had the pasta e fagioli");
    expect(out.say).toBe(LINES.alreadyOn);
    expect(out.state.check.lines).toHaveLength(1);
  });
});

describe("what was eaten off somebody else's plate is on the check", () => {
  for (const words of [
    "crusts off my daughter's sandwich", "I ate the crusts off my daughter's sandwich", "the crusts off Mia's sandwich",
    "finished my daughter's fries", "I had the rest of my son's mac and cheese", "ate Mia's leftovers", "picked at my kid's nuggets",
  ]) {
    test(`«${words}», though the brain only chats`, async () => {
      const t = await sat([reply({ act: "chat", say: "Crusts. Classy." })]);
      const lines = (await t.say(words)).state.check.lines;
      expect(lines).toHaveLength(1);
      expect(lines[0].who).toBe("Sam");
    });
  }

  test("crusts are a slice of bread, not the whole sandwich", async () => {
    const t = await sat();
    const crusts = kcal(await t.say("crusts off my daughter's sandwich"))[0];
    expect(crusts).toBeGreaterThan(0);
    expect(crusts).toBeLessThanOrEqual(100);
  });

  test("cutting them off, throwing them out or asking is not eating", async () => {
    for (const words of ["I cut the crusts off my daughter's sandwich", "I threw out the crusts off my daughter's sandwich",
      "I didn't eat the crusts off my daughter's sandwich", "should I finish my daughter's fries?"]) {
      const t = await sat([reply({ act: "chat" })]);
      expect((await t.say(words)).state.check.lines).toHaveLength(0);
    }
  });
});

describe("the nudge", () => {
  test("never says the check is empty when a coffee is on it", () => {
    const visit = blankVisit();
    visit.lines.push({ id: 1, at: "08:00", who: "you", what: "a coffee", kcal: 5, protein: 0, carbs: 0, fat: 0, was: null });
    for (let n = 0; n < 30; n++) {
      expect(unfilled({ kind: "missed", again: false }, visit, n)).not.toMatch(/nothin' on your check|on air|blank check/i);
    }
  });

  test("an empty check may still be called empty", () => {
    expect(unfilled({ kind: "missed", again: false }, blankVisit(), 0)).toContain("Nothin' on your check");
  });
});
