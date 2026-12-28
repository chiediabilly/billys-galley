// Piece Y: no numbers anywhere, the tally, and the one next thing to eat.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { balance } from "../lib/balance";
import { BITES, nextBite } from "../lib/bites";
import { openFoods } from "../lib/foods";
import { isEating, portioned, tally } from "../lib/tally";
import { blankVisit, type Line, type Profile, type Visit } from "../lib/store";
import { eat, FIGURES as NO_FIGURES, gateway, kitchen, visitor } from "./helpers";

const data = (f: string) => JSON.parse(readFileSync(join(import.meta.dir, "..", "data", f), "utf8"));
const foods = openFoods(data("foods.json"), data("house.json"));
const REAL = join(import.meta.dir, "..", "data", "foods.json");

const line = (over: Partial<Line> = {}): Line => ({
  id: 1, at: "08:00", who: "you", what: "toast", kcal: 200, was: null, protein: 5, carbs: 30, fat: 5, fiber: 2, ...over,
});
const day = (lines: Line[] = [], over: Partial<Visit> = {}): Visit => ({ ...blankVisit(), day: "2026-12-28", lines, ...over });
const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const FIGURES = /calor|kcal|\bcals?\b|protein|carbs|macro|\bgrams?\b|\babout \d|\b\d+ ?g\b/i;

describe("eating", () => {
  test("water, black coffee, coffee with a splash and tea are not eating", () => {
    for (const what of ["water", "black coffee", "a coffee with milk", "tea"]) {
      expect(isEating(line({ what, kcal: what.includes("milk") ? 50 : 0 }))).toBe(false);
    }
  });
  test("an egg, a latte and an unknown food are", () => {
    expect(isEating(line({ what: "an egg", kcal: 50 }))).toBe(true);
    expect(isEating(line({ what: "a latte", kcal: 200 }))).toBe(true);
    expect(isEating(line({ what: "my aunt's thing", kcal: null }))).toBe(true);
  });
});

describe("the tally", () => {
  test("one stroke for each time, within twenty minutes is one time", () => {
    const v = day([line({ at: "08:00" }), line({ at: "08:15" }), line({ at: "13:00" })]);
    expect(tally(v, 14 * 60).strokes).toBe(2);
  });
  test("coffee makes no stroke and a kid's plate is not theirs", () => {
    const v = day([line({ what: "black coffee", kcal: 0 }), line({ who: "Pip" })], { profile: profile() });
    expect(tally(v, 9 * 60).strokes).toBe(0);
  });
  test("the word follows the hidden count and the hour", () => {
    expect(tally(day(), 7 * 60).word).toBeNull();
    expect(tally(day(), 15 * 60).word).toBe("Runnin' on fumes");
    expect(tally(day([line({ kcal: 500 })]), 14 * 60).word).toBe("Somethin' in the tank");
    expect(tally(day([line({ kcal: 1600 })]), 18 * 60).word).toBe("Fed");
    expect(tally(day([line({ kcal: 2700 })]), 21 * 60).word).toBe("Fed, and then some");
  });
});

describe("words for part of it", () => {
  test("half and double read as what it now is", () => {
    expect(portioned("a grilled cheese", 0.5)).toBe("half a grilled cheese");
    expect(portioned("two eggs", 0.5)).toBe("one egg");
    expect(portioned("cereal", 0.5)).toBe("half the cereal");
    expect(portioned("cereal", 2)).toBe("double cereal");
    expect(portioned("cereal", 1)).toBe("cereal");
  });
});

describe("balance", () => {
  test("an empty day is short of food first, protein at the head", () => {
    const b = balance(day(), 9 * 60);
    expect(b.full).toBe(false);
    expect(b.short[0]).toBe("protein");
    expect(b.short).toContain("fiber");
    expect(b.short).toContain("green");
  });
  test("a day with all of it is short of nothing, and full", () => {
    const b = balance(day([line({ what: "apple and spinach salad with beans", kcal: 2100, protein: 90, carbs: 260, fat: 70, fiber: 30 }), line({ what: "banana", kcal: 100 })]), 20 * 60);
    expect(b).toEqual({ short: [], full: true });
  });
});

describe("the table has fiber", () => {
  test("for the survey and for ours", () => {
    for (const food of ["oats", "beans", "apple", "grissini", "salame"]) {
      expect(typeof (foods.find(food)!.per100 as any).fiber).toBe("number");
    }
    expect(foods.count({ food: "apple", amount: 1, unit: "piece", size: null })!.fiber).toBeGreaterThan(2);
    for (const h of data("house.json").foods) if (h.per100) expect(typeof h.per100.fiber).toBe("number");
  });
});

describe("what he can name", () => {
  test("about a hundred things, every one in the table, five minutes at most", () => {
    expect(BITES.length).toBeGreaterThanOrEqual(90);
    for (const b of BITES) {
      expect(b.min).toBeLessThanOrEqual(5);
      expect(b.name).not.toMatch(/\d/);
      for (const [food] of b.of) expect([b.name, food, !!foods.named(food)]).toEqual([b.name, food, true]);
    }
  });
  test("the same day gives the same bite", () => {
    const v = day([line()]);
    expect(nextBite(v, 9 * 60)!.name).toBe(nextBite(v, 9 * 60)!.name);
  });
  test("never an allergy or a never, hidden ones too", () => {
    const rules = ["egg", "dairy", "gluten", "nut", "peanut", "fish", "soy", "sesame", "pork"];
    for (const rule of rules) {
      const v = day([], { profile: profile({ allergies: [rule] }) });
      const refused: string[] = [];
      for (let i = 0; i < BITES.length; i++) {
        const bite = nextBite(v, 9 * 60, { refused });
        if (!bite) break;
        const text = [bite.name, ...bite.of.map((o) => o[0])].join(" ").toLowerCase();
        const bad: Record<string, RegExp> = {
          egg: /\begg|mayo/, dairy: /milk|cheese|yogurt|butter(?!nut)(?<!peanut butter)|parmigiano|mozzarella|ricotta/,
          gluten: /bread|toast|cracker|pasta|wrap|bagel/, nut: /almond|walnut|cashew|pistachio|peanut|pesto/, peanut: /peanut/,
          fish: /tuna|salmon|sardine/, soy: /soy|tofu|edamame/, sesame: /hummus|sesame/, pork: /bacon|ham\b|salami|prosciutto/,
        };
        expect([rule, text, bad[rule]!.test(text)]).toEqual([rule, text, false]);
        refused.push(bite.name);
      }
      expect(refused.length).toBeGreaterThan(10);
    }
  });
  test("not what they ate today, and not one of the last three", () => {
    const v = day([line({ what: "two eggs" })]);
    for (let i = 0; i < 5; i++) {
      const b = nextBite(v, 9 * 60)!;
      expect(b.of[0]![0]).not.toBe("egg");
      expect(v.bites ?? []).not.toContain(b.name);
      v.bites = [...(v.bites ?? []), b.name].slice(-3);
    }
  });
  test("a full day gets nothing", () => {
    expect(nextBite(day([line({ kcal: 2100 })]), 20 * 60)).toBeNull();
  });
});

// ---- over the wire ----
const home = (env: Record<string, string> = {}) => {
  const k = kitchen({ env: { BILLY_FAKE: "1", BILLY_FOODS: REAL, ...env } });
  return { ...k, v: visitor(k.app) };
};
const raw = async (v: ReturnType<typeof visitor>, text: string) => (await v.raw("/api/talk", { text })).body;

describe("no number reaches the page", () => {
  test("not in the answer, the check, the totals or what he says", async () => {
    const { v } = home();
    const out = await raw(v, "two eggs and toast");
    expect(out.say).not.toMatch(FIGURES);
    expect(out.state.check.totals).toBeUndefined();
    for (const l of out.state.check.lines) {
      for (const key of ["kcal", "protein", "carbs", "fat", "fiber", "counted", "how", "was"]) expect(l[key]).toBeUndefined();
    }
    expect(JSON.stringify(out.state)).not.toMatch(/"(kcal|protein|carbs|fat|fiber|counted|rough)"/);
    expect(out.state.tally).toEqual({ strokes: 1, word: "Somethin' in the tank" });
  });
  test("asked for calories he says how the day stands, in words", async () => {
    const { v } = home();
    await raw(v, "two eggs and toast");
    for (const q of ["how many calories?", "what are my macros?", "how much protein was that?"]) {
      const out = await raw(v, q);
      expect(out.say).toMatch(/^I don't do numbers\./);
      expect(out.say).not.toMatch(NO_FIGURES);
      expect(out.say).toContain("day's food is in");
      expect(out.state.check.lines.length).toBe(2);
    }
  });
});

describe("the next bite comes with every log", () => {
  test("what they ate, then an order, and a pencil line until it is eaten", async () => {
    const { v } = home();
    const out = await raw(v, "a yogurt");
    expect(out.state.missing).toBeTruthy();
    expect(out.say.toLowerCase()).toContain(out.state.missing.replace(/^(a|an|some|two) /, "").split(" ")[0]);
    expect(out.say).not.toContain("?");
  });
  test("black coffee is not food, and makes no stroke", async () => {
    const { v } = home();
    const out = await raw(v, "a black coffee");
    expect(out.say).toContain("That's not food");
    expect(out.state.tally.strokes).toBe(0);
  });
  test("«I don't have that» gives the next best, three in all, then asks what they have got", async () => {
    const { v } = home();
    const seen = [(await raw(v, "a black coffee")).state.missing];
    for (let i = 0; i < 2; i++) {
      const out = await raw(v, "I don't have that");
      expect(seen).not.toContain(out.state.missing);
      seen.push(out.state.missing);
    }
    const last = await raw(v, "nah");
    expect(last.say).toContain("What HAVE you got?");
    expect(last.state.fridge).toBe(true);
  });
  test("«what should I eat?» is answered with a food", async () => {
    const { v } = home();
    const out = await raw(v, "what should I eat?");
    expect(out.state.missing).toBeTruthy();
    expect(out.state.check.lines.length).toBe(0);
  });
  test("«just write it down» gets none, a kid's line gets none", async () => {
    const { v } = home();
    const out = await raw(v, "just write it down");
    expect((await raw(v, "a yogurt")).state.missing).toBeNull();
    const other = home();
    await other.v.post("/api/profile", { profile: profile({ table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Pip", kind: "kid", nevers: [] }] }) });
    const kid = (await other.v.raw("/api/talk", { text: "a yogurt", who: "Pip" })).body;
    expect(kid.state.missing).toBeNull();
  });
  test("the brain's joke stands, its order goes, and code's order names the food", async () => {
    const first = home();
    const bite = (await raw(first.v, "a yogurt")).state.missing as string;
    for (const [say, kept] of [[`Yogurt, lovely. Now eat ${bite}.`, true], ["Yogurt, about 150 calories. Want more?", false]] as const) {
      const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "a yogurt", food: "yogurt", amount: 1, unit: null }], say })] });
      const k = kitchen({ env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake });
      const out = await raw(visitor(k.app), "a yogurt");
      expect(out.say).not.toMatch(FIGURES);
      expect(out.say).not.toContain("?");
      expect(out.say).toContain(out.state.missing.split(" ").at(-1));
      expect(out.say.startsWith("Yogurt, lovely")).toBe(kept);
      const sent = g.calls.find((c) => c.path.endsWith("/v1/messages"))!;
      expect(JSON.stringify(sent.body)).toContain("NEXT BITE");
    }
  });
});

describe("corrections in words", () => {
  test("half of that is what it now is, the old words struck", async () => {
    const { v } = home();
    await raw(v, "a bagel");
    const out = await raw(v, "half of that");
    expect(out.state.check.lines[0].what).toBe("half a bagel");
    expect(out.state.check.lines[0].wasWhat).toBe("a bagel");
  });
});

describe("real food", () => {
  const kcal = async (text: string) => {
    const { v } = home();
    const out = await v.say(text);
    return out.body.state.check.lines.reduce((n: number, l: any) => n + l.kcal, 0);
  };
  test("half a chicken is half a bird, a whole one twice that", async () => {
    const half = await kcal("half a chicken");
    expect(half).toBeGreaterThanOrEqual(550);
    expect(half).toBeLessThanOrEqual(850);
    expect(await kcal("a whole chicken")).toBeGreaterThanOrEqual(1100);
  });
  test("a tuna wrap holds a filling", async () => {
    expect(await kcal("a tuna wrap")).toBeGreaterThanOrEqual(300);
  });
  test("more fillings than he can count are never cut silently", () => {
    const how = { food: "sandwich", amount: null, unit: null, size: null, told: true as const, parts: Array.from({ length: 7 }, () => ({ food: "ham", amount: 1, unit: "slice", size: null })) };
    expect(foods.count(how)).toBeNull();
  });
});

describe("what the chef's day showed", () => {
  test("toast on the check: no more toast is ordered", () => {
    const v = day([line({ what: "toast" })]);
    const refused: string[] = [];
    for (let i = 0; i < 60; i++) {
      const b = nextBite(v, 9 * 60, { refused });
      if (!b) break;
      expect(b.name).not.toContain("toast");
      refused.push(b.name);
    }
  });
  test("a long name is never cut in his order", async () => {
    const { v } = home();
    const out = await raw(v, "two forkfuls of my kid's spaghetti bolognese from last night");
    expect(out.say).not.toContain("…");
    expect(out.say.length).toBeLessThanOrEqual(130);
  });
  test("a correction is not told what to eat next", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "a bagel", food: "bagel", amount: 1 }] }), JSON.stringify({ act: "fix", lines: [], factor: 0.5, id: 1, mood: "taking", say: "Half it is." })] });
    const k = kitchen({ env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake });
    const v = visitor(k.app);
    await v.say("a bagel");
    await v.say("half of that");
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages")).at(-1)!.body.system).not.toContain("NEXT BITE:");
  });
});

describe("one line, one answer", () => {
  test("asked what is missing, he says what the pencil says", async () => {
    const { v } = home();
    const first = await raw(v, "a yogurt");
    const out = await raw(v, "what am I missing?");
    expect(out.state.missing).toBe(first.state.missing);
    expect(out.say).toContain(first.state.missing);
  });
});
