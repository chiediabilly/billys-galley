// Piece T1: the hour, how far along, what is left, and how much.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BITES, biteNamed, measured, nextBite } from "../lib/bites";
import { amountOf, plateful } from "../lib/measures";
import { hourSaid, rightMeal } from "../lib/clock";
import { asksLeft, progress, standing } from "../lib/progress";
import { blankVisit, type Line, type Profile, type Visit } from "../lib/store";
import { words as message } from "../lib/push";
import { RECIPES } from "../lib/recipes";
import { LINES } from "../lib/billy";
import { eat, gateway, kitchen, visitor } from "./helpers";

const REAL = join(import.meta.dir, "..", "data", "foods.json");
const MIDNIGHT = Date.parse("2026-12-28T00:00:00Z");
const line = (over: Partial<Line> = {}): Line => ({
  id: 1, at: "08:00", who: "you", what: "toast", kcal: 200, was: null, protein: 5, carbs: 30, fat: 5, fiber: 2, ...over,
});
const day = (lines: Line[] = [], over: Partial<Visit> = {}): Visit => ({ ...blankVisit(), day: "2026-12-28", lines, ...over });
const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
// An amount: a count, a hand, or something out of the drawer.
const AMOUNT = /\b\d+ [a-z]|\bhalf an? |\b(?:a|two|three|four|five) (?:fist|palm|thumb|handful|cupped hand|spoonful|glass|mug)/i;
const BANNED = /calor|kcal|protein|carbs|macro|\bgrams?\b|\bounces?\b|\boz\b|\bcups?\b(?!ped)|serving|portion|\bsome\b|\d ?g\b/i;
const HOUR = /\b(?:past|to) (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|noon|midnight)\b|o'clock|\bnoon\b|\bmidnight\b/i;
const FAR = /day's (?:food is )?in|in yet|in since|bite in|from done/i;

function table(hhmm = "14:10", over: Partial<Profile> | null = null, env?: ReturnType<typeof gateway>) {
  const k = kitchen({ env: { ...(env ? env.env : { BILLY_FAKE: "1" }), BILLY_FOODS: REAL }, fetch: env?.fake });
  const v = visitor(k.app);
  const at = (t: string) => { k.clock.ms = MIDNIGHT + (Number(t.slice(0, 2)) * 60 + Number(t.slice(3))) * 60_000; };
  at(hhmm);
  const say = async (text: string, who?: string) => (await v.raw("/api/talk", { text, ...(who ? { who } : {}) })).body;
  const sit = async () => { if (over) await v.post("/api/profile", { profile: profile(over) }); };
  return { ...k, v, at, say, sit };
}

describe("amounts", () => {
  test("every bite he can order has one, on an empty day, a middling one and a covered one", () => {
    for (const b of BITES) for (const kcal of [0, 600, 2000]) {
      const said = measured(b, day(kcal ? [line({ kcal })] : []), 14 * 60);
      expect([said, AMOUNT.test(said), BANNED.test(said), /undefined|NaN|\{|\ba few\b/.test(said)]).toEqual([said, true, false, false]);
    }
  });
  test("in pieces it is a count, the rest a hand or the drawer", () => {
    for (const [food, said] of [["crackers", "10 crackers"], ["cheese", "half a fist of cheese"], ["eggs", "2 eggs"], ["banana", "1 banana"], ["toast", "2 slices of toast"],
      ["rice", "a fist of rice"], ["chicken", "a palm of chicken"], ["peanut butter", "a thumb of peanut butter"], ["nuts", "a handful of nuts"],
      ["berries", "a cupped hand of berries"], ["milk", "a glass of milk"], ["honey", "a spoonful of honey"], ["soup", "a mug of soup"]] as const) {
      expect(amountOf(food).say).toBe(said);
    }
  });
  test("less on a covered day, more on an empty one, never silly", () => {
    const crackers = (kcal: number) => Number(measured(biteNamed("cheese and crackers")!, day(kcal ? [line({ kcal })] : []), 14 * 60).match(/\d+/)![0]);
    expect(crackers(0)).toBeGreaterThan(crackers(600));
    expect(crackers(600)).toBeGreaterThan(crackers(2100));
    expect(crackers(0)).toBeLessThanOrEqual(14);
    expect(crackers(2100)).toBeGreaterThanOrEqual(4);
  });
  test("every dinner has one", () => {
    for (const r of RECIPES) for (const size of ["small", "usual", "big"] as const) {
      const said = plateful(r.name, size, 4);
      expect([r.name, said, /\d|fist|palm|mug/.test(said), BANNED.test(said)]).toEqual([r.name, said, true, false]);
    }
  });
});

describe("at the fridge", () => {
  const box = async (t: ReturnType<typeof table>, things: string) => { await t.say("I'm at the fridge"); return t.say(things); };
  test("«cheese and crackers»: about ten crackers and half a fist of cheese", async () => {
    const t = table("14:10");
    await t.say("a bowl of pasta");
    const out = await box(t, "cheese and crackers");
    const n = Number(out.say.match(/(\d+) crackers and half a fist of cheese/)?.[1]);
    expect(n).toBeGreaterThanOrEqual(8);
    expect(n).toBeLessThanOrEqual(12);
    expect(out.state.check.lines.at(-1).what).toBe("cheese, crackers");
  });
  test("the count on the check is of what he told them, and follows the day", async () => {
    const kcal = async (before: string[]) => {
      const t = table("14:10");
      for (const b of before) await t.say(b);
      await t.say("I'm at the fridge");
      return (await t.v.say("cheese and crackers")).body.state.check.lines.at(-1).kcal;
    };
    const empty = await kcal([]);
    expect(empty).toBeGreaterThan(200);
    expect(await kcal(["a pizza", "a burger"])).toBeLessThan(empty);
  });
  test("things nobody measured get a hand, what there is of it is the most", async () => {
    const t = table();
    const out = await box(t, "my aunt's zork, a slice of pizza, a jar of olives");
    expect(out.say).toContain("a fist of aunt's zork");
    expect(out.say).toContain("1 slice of pizza");
    expect(out.say).toContain("handful");
  });
  test("four things and things left off: no amount is cut off the end", async () => {
    const t = table("14:10", { allergies: ["dairy"] });
    await t.sit();
    const out = await box(t, "leftover chicken, roast potatoes, cherry tomatoes, whole wheat crackers, cheddar cheese, strawberry yogurt");
    for (const f of ["chicken", "potatoes", "tomatoes", "crackers"]) expect(out.say).toMatch(new RegExp(`(\\d+|fist|palm)[^,.]*${f.slice(0, 6)}`, "i"));
    expect(out.say).toContain("Left off");
    expect(out.say.slice(out.say.indexOf(".", out.say.indexOf("Left off")))).not.toMatch(/cheddar|yogurt/);
  });
});

describe("every order has an amount", () => {
  test("after food, asked, and refused", async () => {
    const t = table();
    for (const text of ["a yogurt", "what should I eat?", "I don't have that", "a black coffee"]) {
      const out = await t.say(text);
      expect([text, out.say, AMOUNT.test(out.say), BANNED.test(out.say.replace(/that cup's/i, ""))]).toEqual([text, out.say, true, false]);
      if (out.state.missing) expect(out.say).toContain(out.state.missing);
    }
  });
  test("messages", () => {
    for (const p of [null, profile()]) for (let n = 0; n < 12; n++) {
      const said = message({ kind: "missed", again: n % 2 === 0 }, day([], { profile: p }), n, 14 * 60);
      expect([said, AMOUNT.test(said), BANNED.test(said)]).toEqual([said, true, false]);
    }
  });
  test("dinner: the call, the message, and one they changed", async () => {
    const t = table("16:00", { plates: ["Burgers"] });
    await t.sit();
    const call = (await t.v.post("/api/bell", { at: "16:00" })).body;
    expect(call.say).toMatch(/Burgers, \d/);
    const nah = await t.say("nah, tacos");
    expect(nah.say).toMatch(/\d for you/);
    const v = day([], { profile: profile(), dinner: { plate: "Tomato pasta", for: 1, pull: "the sauce", because: "", crossed: null } });
    expect(message({ kind: "dinner", again: false }, v, 0, 16 * 60)).toMatch(/fist/);
  });
  test("an order of the brain's own, in talk, becomes code's with its amount", async () => {
    const g = gateway({ chat: [JSON.stringify({ act: "chat", lines: [], mood: "taking", say: "Ships don't float on opinions. Go grab a banana." })] });
    const t = table("14:10", null, g);
    const out = await t.say("do ships dream?");
    expect(out.say).toContain("Ships don't float on opinions.");
    expect(out.say).not.toContain("a banana");
    expect(out.say).toContain(out.state.missing);
    expect(out.say).toMatch(AMOUNT);
    expect(g.calls.find((c) => c.path.endsWith("/v1/messages"))!.body.system).toContain(out.state.missing);
  });
});

describe("«what do I still have to eat?»", () => {
  const ASKED = ["what do I still have to eat?", "how much do i still have to eat", "what's left", "whats left today?", "How much more?", "am I done?", "am i done eating for today",
    "what do I still need", "how am I doing?", "how far along am I?", "have I eaten enough today?", "how much have I eaten", "do I need to eat anything else?", "Billy, what's still missing?", "what else do I have to eat today",
    "cosa mi manca?", "quanto devo ancora mangiare?", "che cosa devo ancora mangiare oggi", "ho finito?", "ho mangiato abbastanza?", "a che punto sono?", "quanto manca", "come sto andando?"];
  const NOT = ["what's left of the pizza", "I ate what's left", "I still have to eat", "I'm done", "how are you doing", "how you doing", "how much pizza is left", "what should I make for dinner", "is it done?",
    "how many calories do I have left", "a bagel", "ho mangiato una pizza", "what else is in a burrito", "can I have more", "still hungry", "half of that", "what's left in the fridge"];
  test.each(ASKED)("«%s» is that question", (s) => expect(asksLeft(s)).toBe(true));
  test.each(NOT)("«%s» is not", (s) => expect(asksLeft(s)).toBe(false));

  test("the hour, how far, two or three foods with amounts, and the one for now; nothing goes on the check", async () => {
    for (const q of ["what do I still have to eat?", "quanto devo ancora mangiare?", "how am I doing?"]) {
      const t = table("14:10");
      await t.say("a bowl of pasta");
      const out = await t.say(q);
      expect(out.say).toMatch(/^Ten past two, /);
      expect(out.say).toMatch(FAR);
      const still = out.say.match(/Still owed: (.+?)\.$/)![1].split(/, then |, | and (?=an? |half|\d|two|three)/);
      expect(still.length).toBeGreaterThanOrEqual(2);
      expect(still[0]).toBe(`${out.state.missing} now`);
      for (const s of still) expect([s, AMOUNT.test(s)]).toEqual([s, true]);
      expect(out.say).toContain(out.state.missing);
      expect(out.say).not.toMatch(BANNED);
      expect(out.say).toMatch(/[.!]$/);
      expect(out.state.check.lines).toHaveLength(1);
    }
  });
  test("a covered day: he says so and stops", async () => {
    const t = table("20:00");
    for (const f of ["a pizza", "a burger", "a pizza", "a big salad"]) await t.say(f);
    const out = await t.say("am I done?");
    expect(out.say).toContain("all the day's food is in");
    expect(out.say).not.toMatch(/Still owed|\bNow\b|Next/);
    expect(out.state.progress).toEqual({ part: 1, word: "all of it", left: [] });
  });
  test("the brain is not asked", async () => {
    const g = gateway({ chat: [eat()] });
    const t = table("14:10", null, g);
    await t.say("what do I still have to eat?");
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toHaveLength(0);
  });
  test("whatever he would say, at any hour and on any day, it is whole", async () => {
    for (const hhmm of ["05:35", "08:25", "11:35", "14:10", "18:38", "21:25", "23:35"]) for (const before of [[], ["a yogurt"], ["a pizza"], ["a pizza", "a burger"]]) for (const allergies of [[], ["celiac", "dairy"], ["kryptonite"]]) {
      const t = table(hhmm, { allergies });
      await t.sit();
      for (const f of before) await t.say(f);
      const out = await t.say("what do I still have to eat?");
      expect([hhmm, before, out.say, /[.!?]$/.test(out.say), HOUR.test(out.say), FAR.test(out.say)]).toEqual([hhmm, before, out.say, true, true, true]);
      if (out.state.missing) expect(out.say).toContain(out.state.missing);
    }
  });
});

describe("the hour and how far along", () => {
  test("diner talk", () => {
    for (const [m, said] of [[14 * 60 + 10, "ten past two"], [18 * 60 + 38, "twenty to seven"], [18 * 60 + 30, "half past six"], [12 * 60, "noon"], [11 * 60 + 45, "quarter to noon"],
      [0, "midnight"], [23 * 60 + 58, "midnight"], [9 * 60 + 1, "nine o'clock"], [13 * 60 + 35, "twenty-five to two"]] as const) expect(hourSaid(m)).toBe(said);
  });
  test("coffee is not food", () => {
    expect(standing(day(), 14 * 60)).toBe("Two o'clock, nothin' in yet");
    expect(standing(day([line({ what: "a black coffee", kcal: 0 })]), 14 * 60)).toBe("Two o'clock, nothin' in since coffee");
    expect(standing(day([line({ kcal: 1000 })]), 14 * 60)).toBe("Two o'clock, half the day's food is in");
  });
  const told = (say: string) => HOUR.test(say) && FAR.test(say);
  test("on the first line of a visit, whatever it is about", async () => {
    for (const text of ["a yogurt", "hello", "I'm at the fridge", "what should I eat?", "an apple and a burger", "I want to eat less"]) {
      const out = await table().say(text);
      expect([text, out.say, told(out.say)]).toEqual([text, out.say, true]);
    }
  });
  test("then at least every third answer, and after an hour, on their own clock", async () => {
    const t = table("10:00");
    const seen: boolean[] = [];
    for (const text of ["a yogurt", "an apple", "hello", "a bagel", "some chips", "a cookie", "hello", "a pear"]) seen.push(told((await t.say(text)).say));
    expect(seen[0]).toBe(true);
    for (let i = 0; i + 3 <= seen.length; i++) expect([i, seen.slice(i, i + 3).includes(true)]).toEqual([i, true]);
    expect(seen.slice(0, 3)).toEqual([true, false, false]);
    const gap = table("10:00");
    await gap.say("a yogurt");
    gap.at("11:05");
    const late = await gap.say("a pear");
    expect(late.say).toContain("ive past eleven");
    gap.at("11:10");
    await gap.v.state(); // back at the counter
    expect(told((await gap.say("a cookie")).say)).toBe(true);
  });
  test("the clock moved by hand is the one he reads, in their zone", async () => {
    const t = table("10:00", { tz: "Europe/Rome" });
    await t.sit();
    expect((await t.say("a yogurt")).say).toMatch(/eleven o'clock/i);
    await t.v.post("/api/bell", { at: "14:10" });
    expect((await t.say("what's left?")).say).toMatch(/^Ten past two/);
  });
  test("a kid's plate, «just write it down», trouble and an emergency hear none of it", async () => {
    const t = table("14:10", { table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Pip", kind: "kid", nevers: [] }] });
    await t.sit();
    expect(told((await t.say("a yogurt", "Pip")).say)).toBe(false);
    expect((await t.say("I've been starving myself")).say).toBe(LINES.starving);
    expect((await t.say("I can't breathe")).say).toBe(LINES.emergency);
    const w = table();
    await w.say("just write it down");
    for (const f of ["a yogurt", "a pear", "a bagel", "a cookie"]) expect(told((await w.say(f)).say)).toBe(false);
  });
});

describe("the meal fits the hour", () => {
  test.each([["08:10", "breakfast"], ["13:00", "lunch"], ["18:38", "dinner"], ["23:30", "late supper"]])("%s is %s", async (hhmm, meal) => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "6 eggs cooked in butter", food: "egg", amount: 6 }], say: `Six eggs in butter, a real ${meal === "breakfast" ? "dinner" : "breakfast"}.` })] });
    const out = await table(hhmm, null, g).say("6 eggs cooked in butter");
    expect(out.say).toContain(`Six eggs in butter, a real ${meal}.`);
    expect(g.calls[0]!.body.system).toContain(hourSaid(Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))));
  });
  test("a word of theirs, another meal and both at once are left alone", () => {
    expect(rightMeal("Cereal for breakfast.", "breakfast cereal", 18 * 60)).toBe("Cereal for breakfast.");
    expect(rightMeal("First thing since breakfast.", "", 18 * 60)).toBe("First thing since breakfast.");
    expect(rightMeal("Breakfast for dinner. Respect.", "", 18 * 60)).toBe("Breakfast for dinner. Respect.");
  });
});

describe("for the page", () => {
  test("the state and every answer carry it; a new visitor and a wiped one have nothing in", async () => {
    const t = table();
    const fresh = await t.v.state();
    expect(fresh.progress.part).toBe(0);
    expect(fresh.progress.word).toBe("nothin' yet");
    expect(fresh.progress.left).toHaveLength(3);
    const out = await t.say("a pizza");
    expect(out.state.progress.part).toBeGreaterThan(0.2);
    expect(Number.isInteger(out.state.progress.part * 10)).toBe(true);
    for (const l of out.state.progress.left) expect([l, AMOUNT.test(l)]).toEqual([l, true]);
    expect((await t.v.post("/api/reset", {})).body.progress.part).toBe(0);
  });
  test("half a day is about half", () => {
    expect(progress(day([line({ kcal: 1000 })]), 14 * 60)).toMatchObject({ part: 0.5, word: "about half" });
  });
  test("an allergy and a never hold on what is left, and a word he does not know leaves nothing", () => {
    const left = (over: Partial<Profile>, lines: Line[] = []) => progress(day(lines, { profile: profile(over) }), 14 * 60).left.join(" ");
    for (const [rule, bad] of [["meat", /chicken/], ["egg", /egg/], ["fish", /tuna/], ["gluten", /bread|pasta/], ["dairy", /cheese/], ["legumes", /beans|lentils|peas/]] as const) {
      for (const k of ["allergies", "nevers"] as const) expect([rule, left({ [k]: [rule] })]).toEqual([rule, expect.not.stringMatching(bad)]);
    }
    expect(left({ allergies: ["kryptonite"] })).toBe("");
    expect(nextBite(day([], { profile: profile({ allergies: ["kryptonite"] }) }), 14 * 60)).toBeNull();
  });
});
