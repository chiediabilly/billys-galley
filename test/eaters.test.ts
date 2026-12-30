// Three eaters used him for a day each (29/12): what he got wrong, bug by bug.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { LINES, VARIANTS } from "../lib/billy";
import { TAMPA } from "../lib/character";
import { dueCall } from "../lib/dinner";
import { helping, plateful } from "../lib/measures";
import { NUDGE } from "../lib/nudge";
import { blankPhone, dueMessage, words as message } from "../lib/push";
import { cardFor, RECIPES } from "../lib/recipes";
import { blankVisit, type Line, type Visit } from "../lib/store";
import { eat, gateway, kitchen, visitor } from "./helpers";

const REAL = join(import.meta.dir, "..", "data", "foods.json");
const MIDNIGHT = Date.parse("2026-12-28T00:00:00Z");
const chat = (say: string, over: object = {}) => JSON.stringify({ act: "chat", lines: [], mood: "taking", say, ...over });
const AMOUNT = /\d|fist|palm|handful|thumb|cupped hand|spoonful|glass|mug/;

function seat(hhmm: string, over: any = {}, g?: ReturnType<typeof gateway>) {
  const k = kitchen(g ? { env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake } : { env: { BILLY_FAKE: "1", BILLY_FOODS: REAL } });
  const v = visitor(k.app);
  const at = (t: string) => { k.clock.ms = MIDNIGHT + (Number(t.slice(0, 2)) * 60 + Number(t.slice(3))) * 60_000; };
  at(hhmm);
  const { goal, more, ...rest } = over;
  const profile = { name: "Gus", table: [{ name: "Gus", kind: "me", nevers: [], ...(goal ? { goal } : {}) }, ...(more ?? [])], plates: ["Burgers", "Chicken and rice"], allergies: [], nevers: [], tz: "UTC", ...rest };
  const sit = () => v.post("/api/profile", { profile });
  const say = async (text: string, extra: object = {}) => (await v.post("/api/talk", { text, ...extra })).body;
  const poll = async () => (await v.send("/api/bell")).body;
  const bell = async (t: string) => (await v.post("/api/bell", { at: t })).body;
  return { ...k, v, at, sit, say, poll, bell, state: v.state, peek: () => k.app.peek(v.id())! };
}
type Seat = ReturnType<typeof seat>;
const full = async (t: Seat) => {
  t.at("08:00"); await t.say("four pancakes, bacon and 3 eggs");
  t.at("13:00"); const out = await t.say("a pizza and 2 beers");
  await t.say("a burger");
  if ((await t.state()).progress.part !== 1) throw new Error("not full: " + JSON.stringify(out.state.progress));
};
const box = { fridge: true };

describe("1. at the fridge only food goes on the check", () => {
  test.each(["what can I snack on", "what should I eat", "What can I have?", "what do you recommend", "cosa posso mangiare?", "cosa mangio"])("«%s» gets one bite with its amount", async (q) => {
    const t = seat("14:10"); await t.sit();
    const out = await t.say(q, box);
    expect(out.state.check.lines).toEqual([]);
    expect(out.state.missing).toBeTruthy();
    expect(out.say).toContain(out.state.missing);
    expect(out.say).toMatch(AMOUNT);
  });
  test("said along with the arrival, too, and the allergies hold", async () => {
    const t = seat("14:10", { allergies: ["dairy", "gluten", "egg"] }); await t.sit();
    const out = await t.say("I'm at the fridge, what can I eat?");
    expect(out.state.check.lines).toEqual([]);
    expect(out.say).toContain(out.state.missing);
    expect(out.say).not.toMatch(/toast|cheese|yogurt|egg/);
  });
  test.each(["I don't know", "dunno", "hmm", "idk", "not sure", "um, no idea", "boh", "non lo so", "stuff"])("«%s» is not an answer", async (q) => {
    const t = seat("14:10"); await t.sit();
    const out = await t.say(q, box);
    expect(out.state.check.lines).toEqual([]);
    expect(out.say).toContain(LINES.nameOne);
    expect(out.state.fridge).toBe(true);
  });
  test.each(["is the yogurt still good", "is the yogurt still good?", "can I eat this old ham", "il latte è ancora buono?"])("«%s» is a question, answered short, never «it's good»", async (q) => {
    const t = seat("14:10"); await t.sit();
    const out = await t.say(q, box);
    expect(out.state.check.lines).toEqual([]);
    expect(out.say).not.toMatch(/still good|it's fine|safe/i);
  });
  test("whatever the brain makes of a question there, nothing is written", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "mustard", food: "mustard" }], say: "Mustard. Bold." })] });
    const t = seat("14:10", {}, g); await t.sit();
    for (const q of ["what goes with mustard", "how long does mustard keep?"]) expect((await t.say(q, box)).state.check.lines).toEqual([]);
  });
  test("a remark is no food", async () => {
    const t = seat("14:10"); await t.sit();
    expect((await t.say("it smells weird in here", box)).state.check.lines).toEqual([]);
    expect((await t.say("I don't know, cheese and crackers", box)).state.check.lines.map((l: any) => l.what)).toEqual(["cheese, crackers"]);
  });
  test("real food still is, known or not, also with a question in the voice", async () => {
    for (const [said, what] of [["leftover lasagna", "leftover lasagna"], ["my aunt's zork", "aunt's zork"], ["cheese and crackers?", "cheese, crackers"], ["a can of tuna", "can of tuna"], ["what about some hummus", "hummus"]] as const) {
      const t = seat("14:10"); await t.sit();
      expect((await t.say(said, box)).state.check.lines.map((l: any) => l.what)).toEqual([what]);
    }
  });
  test("asked on a covered day: the covered line", async () => {
    const t = seat("08:00"); await t.sit(); await full(t);
    expect((await t.say("what can I snack on", box)).say).toContain(LINES.covered);
  });
});

describe("2. a full day is not nagged", () => {
  test.each([undefined, "feed", "slow", "both", "write"])("goal %s: no call by the clock, and no message", async (goal) => {
    const t = seat("08:00", { goal }); await t.sit(); await full(t);
    for (const h of ["16:05", "18:30", "20:30", "21:50"]) {
      t.at(h); await t.state();
      expect([h, await t.poll()]).toEqual([h, null]);
      const visit = t.peek();
      const minutes = Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
      const phone = { ...blankPhone(), subs: [{}] as any };
      expect(dueMessage(visit, phone, { day: visit.day, minutes, visit: minutes, at: () => ({ day: visit.day, minutes: 0 }) })).toBeNull();
    }
  });
  test("with others at the table, dinner is called for them, once, and he is not told to eat", async () => {
    const t = seat("08:00", { more: [{ name: "Teo", kind: "kid", nevers: [] }] }); await t.sit(); await full(t);
    t.at("18:30");
    const call = await t.poll();
    expect(call.kind).toBe("dinner");
    expect(call.say).toContain(call.state.dinner.plate);
    expect(call.say).toMatch(/you're (fed|done)/i);
    expect(call.say).not.toMatch(/\beat\b|clean|blank|Refrigerator/i);
    t.at("20:30");
    expect(await t.poll()).toBeNull();
  });
  test("the judges' buttons still ring, without a lie", async () => {
    const t = seat("08:00"); await t.sit(); await full(t);
    const noon = await t.bell("14:30");
    expect(noon).toMatchObject({ kind: "missed" });
    expect(noon.say).not.toMatch(/clean|blank|\beat\b|when did you/i);
    expect(noon.state.nudge).toBeUndefined();
    expect(await t.bell("16:00")).toMatchObject({ kind: "dinner" });
  });
  test("the check is never called clean when there is something on it", async () => {
    const line: Line = { id: 1, at: "08:00", who: "you", what: "an egg", kcal: 80, was: null, protein: 5, carbs: 0, fat: 5 };
    for (let n = 0; n < 12; n++) expect(message({ kind: "missed", again: false }, { ...blankVisit(), day: "2026-12-28", lines: [line], nextId: 2 }, n)).not.toMatch(/nothin' on|blank|on air/i);
    for (let d = 1; d < 10; d++) {
      const t = seat("08:00"); t.clock.ms += d * 86400_000; await t.sit();
      await t.say("an egg");
      expect((await t.bell("14:30")).say).not.toMatch(/clean|frame/);
    }
  });
  test("the ticket's reason follows the check", async () => {
    const t = seat("16:05"); await t.sit(); await t.poll();
    t.peek();
    await t.say("an egg");
    expect((await t.state()).dinner?.because ?? "").not.toMatch(/blank/);
  });
});

describe("3. the fridge on a covered day, and with «slow»", () => {
  test.each(["feed", "slow", "both", "write"])("%s: fed, nothing ordered or written, one light thing for later", async (goal) => {
    const t = seat("08:00", { goal }); await t.sit(); await full(t);
    t.at("15:00");
    const had = (await t.state()).check.lines.length;
    const out = await t.say("leftover lasagna, ice cream and cake", box);
    expect(out.state.check.lines).toHaveLength(had);
    expect(out.say).not.toMatch(/lasagna|ice cream|cake|That's a plate/);
    expect(out.say).toMatch(/fed/i);
    expect(out.say).toMatch(/Still hungry in ten minutes/);
    const later = await t.say("still hungry");
    expect(later.say).toMatch(AMOUNT);
    expect(later.state.check.lines).toHaveLength(had);
  });
  test("slow, not covered: two things at most", async () => {
    const t = seat("14:10", { goal: "slow" }); await t.sit(); await t.say("a bowl of pasta");
    expect((await t.say("ham, cheese, bread and olives", box)).state.check.lines.at(-1).what).toBe("ham, cheese");
  });
});

describe("5. a kept line is made from how things stand", () => {
  test("the new plate on every later opening, and the hour as it is", async () => {
    const t = seat("08:00"); await t.sit(); await t.say("two eggs and toast");
    t.at("12:30"); await t.say("a ham sandwich");
    t.at("16:05"); const call = await t.poll();
    const other = call.state.dinner.plate === "Burgers" ? "chicken and rice" : "burgers";
    await t.say(`nah, ${other}`);
    for (const h of ["16:30", "19:40"]) {
      t.at(h);
      const s = await t.state();
      expect(s.dinner.plate.toLowerCase()).toBe(other);
      expect(s.nudge.say.toLowerCase()).toContain(other);
      expect(s.nudge.say).not.toContain(call.state.dinner.plate);
      expect(s.nudge.say).not.toMatch(/five past four/i);
    }
  });
  test("«Dinner's early» does not live past dinner time", async () => {
    const t = seat("15:05"); await t.sit();
    const call = await t.poll();
    expect(VARIANTS.early.some((l) => call.say.startsWith(l.replace("NAME", "Gus").slice(0, 12)))).toBe(true);
    t.at("20:20");
    expect((await t.state()).nudge.say).not.toMatch(/early/i);
  });
  test("the callback names the plate on the ticket", async () => {
    const t = seat("16:05"); await t.sit(); const call = await t.poll();
    const other = call.state.dinner.plate === "Burgers" ? "Chicken and rice" : "Burgers";
    await t.v.post("/api/nudge", { do: "later" });
    await t.say(`nah, ${other}`);
    const visit = t.peek();
    expect(message({ kind: "dinner", again: true }, visit, 0, 975).toLowerCase()).toContain(other.toLowerCase());
    t.at("16:20");
    const back = await t.poll();
    expect(back.say).toStartWith("Ten minutes is up.");
    expect(back.say.toLowerCase()).toContain(other.toLowerCase());
  });
});

describe("6. the kitchen is closed only on a covered day or late", () => {
  const twoThirds = async (goal: string) => {
    const t = seat("08:00", { goal, plates: ["Tomato pasta"] }); await t.sit(); await t.say("two eggs and toast");
    t.at("13:00"); await t.say("a yogurt");
    t.at("16:05"); await t.poll();
    t.at("19:40"); const ate = await t.say("ate it");
    return { t, ate };
  };
  test("feed: the next bite follows dinner", async () => {
    const { ate } = await twoThirds("feed");
    expect(ate.state.progress.part).toBeLessThan(0.8);
    expect(ate.say).not.toMatch(/closed/i);
    expect(ate.say).toContain(ate.state.missing);
  });
  test("whenever he says closed, nothing is left on the pot", async () => {
    for (const goal of ["feed", "slow", "both"]) {
      const { t, ate } = await twoThirds(goal);
      if (/closed/i.test(ate.say)) expect(ate.state.progress.left).toEqual([]);
      t.at("21:30");
      const late = await t.say("what do I still have to eat");
      if (/closed/i.test(late.say)) expect(late.state.progress.left).toEqual([]);
    }
  });
});

describe("8. same as yesterday", () => {
  const monday = async () => {
    const t = seat("08:00"); await t.sit(); await t.say("two eggs");
    t.at("19:00"); await t.say("a burger");
    t.clock.ms += 13 * 3600_000; // 08:00 the next day
    const { yesterday } = await t.state();
    return { t, yesterday };
  };
  test("lines later than now are not taken unasked", async () => {
    const { t, yesterday } = await monday();
    expect(yesterday.lines.map((l: any) => l.at)).toEqual(["08:00", "19:00"]);
    expect((await t.v.post("/api/copy", {})).body.state.check.lines.map((l: any) => l.what)).toEqual(["two eggs"]);
  });
  test("asked by id, they are", async () => {
    const { t, yesterday } = await monday();
    expect((await t.v.post("/api/copy", { ids: yesterday.lines.map((l: any) => l.id) })).body.state.check.lines).toHaveLength(2);
  });
});

describe("9. one answer, one list", () => {
  test("the pot, the pencil and the answer agree, all day", async () => {
    for (const goal of ["feed", "slow", "both"]) for (const allergies of [[], ["dairy", "nuts"]]) {
      const t = seat("08:00", { goal, allergies }); await t.sit();
      for (const [h, food] of [["08:00", "a yogurt"], ["10:30", "an apple"], ["13:10", "a bowl of pasta"], ["17:20", "a banana"], ["19:30", "a burger"]] as const) {
        t.at(h); await t.say(food);
        const pot = (await t.state());
        const out = await t.say("what do I still have to eat");
        const { left } = out.state.progress;
        expect([h, left]).toEqual([h, pot.progress.left]);
        if (!left.length) continue;
        expect(out.state.missing).toBe(left[0]);
        expect(out.say).toContain(left[0]);
        if (left.length > 1) expect([h, out.say, out.say.includes(left[1]) || out.say.includes(left[2])]).toEqual([h, out.say, true]);
        for (const l of left.slice(1)) if (out.say.includes(l)) expect(out.say.indexOf(l)).toBeGreaterThan(out.say.indexOf(left[0]));
      }
    }
  });
  test("an order whose meal has gone by is replaced", async () => {
    const t = seat("07:00"); await t.sit(); await t.say("a black coffee");
    t.at("07:10"); const early = (await t.say("what should I eat?")).state;
    expect(early.missing).toBe(early.progress.left[0]);
    t.at("18:30");
    const s = await t.state();
    expect(s.missing).toBeTruthy();
    expect(s.missing).toBe(s.progress.left[0]);
    const again = await t.say("what do I still have to eat");
    expect(again.say).toContain(s.missing);
    // and refused, it is that one he takes back
    expect((await t.say("I don't have that")).say).not.toContain(s.missing);
  });
});

describe("10. the ticket", () => {
  test("leaves once dinner is on the check, and comes back with an undo", async () => {
    for (const words of ["ate it", null]) {
      const t = seat("16:05"); await t.sit(); const { dinner } = (await t.poll()).state;
      t.at("19:00");
      const out = await t.say(words ?? dinner.plate);
      expect(out.state.check.lines.length).toBeGreaterThan(0);
      expect(out.state.dinner).toBeNull();
      expect(await t.poll()).toBeNull();
    }
    const t = seat("16:05"); await t.sit(); await t.poll();
    expect((await t.v.post("/api/claim", { who: [] })).body.state.dinner).toBeNull();
    expect((await t.v.post("/api/undo", {})).body.dinner ?? (await t.state()).dinner).toBeTruthy();
  });
  test("the steps are for the people at the table", () => {
    const profile = (n: number): any => ({ name: "Gus", table: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, kind: i ? "adult" : "me", nevers: [] })), plates: [], allergies: [], nevers: [] });
    const steps = (plate: string, n: number) => cardFor({ plate, recipe: plate, for: n, pull: "", because: "", crossed: null }, profile(n))!.steps.join(" ");
    for (const plate of ["Burgers", "Turkey burgers", "Bean burgers"]) {
      expect(steps(plate, 1)).toMatch(/one patty/i);
      expect(steps(plate, 1)).not.toMatch(/patties/i);
      expect(steps(plate, 2)).toMatch(/two patties/i);
      expect(steps(plate, 4)).toMatch(/four patties/i);
      expect(steps(plate, 6)).toMatch(/six patties/i);
    }
    for (const r of RECIPES) for (const n of [1, 3, 4]) expect(steps(r.name, n)).not.toMatch(/[{}|]/);
  });
});

describe("11. an allergy eaten is written down and said", () => {
  test.each([["dairy", "a bowl of cereal with milk", /Dairy's on your list/], ["dairy", "a cappuccino", /Dairy's on your list/], ["dairy", "lasagna", /Dairy's on your list/],
    ["dairy", "ice cream", /Dairy's on your list/], ["peanuts", "toast with peanut butter", /Peanuts are on your list/], ["gluten", "a bagel", /Gluten's on your list/]])("%s, «%s»", async (allergy, food, said) => {
    for (const goal of ["feed", "slow", "write"]) for (const h of ["09:00", "19:00"]) {
      const t = seat(h, { goal, allergies: [allergy] }); await t.sit();
      const out = await t.say(food);
      expect(out.state.check.lines.length).toBeGreaterThan(0);
      expect(out.say).toMatch(said);
      expect(out.say.length).toBeLessThanOrEqual(150);
    }
  });
  test("with the brain, and on a changed line; nothing for food that is fine", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "cereal with milk", food: "cereal", kind: "other" }], say: "Cereal. A box with a cartoon on it." })] });
    const t = seat("09:00", { allergies: ["dairy"] }, g); await t.sit();
    expect((await t.say("cereal with milk for me I guess, long story")).say).toContain("Dairy's on your list.");
    const f = seat("09:00", { allergies: ["dairy"] }); await f.sit();
    const apple = await f.say("an apple");
    expect(apple.say).not.toContain("on your list");
    expect((await f.v.post("/api/line", { id: apple.state.check.lines[0].id, text: "a yogurt" })).body.say).toContain("Dairy's on your list.");
  });
});

describe("12. back to the real hour", () => {
  test("the skip ends, the day and the check stay, nobody is called", async () => {
    const t = seat("14:20"); await t.sit(); await t.say("a yogurt");
    expect((await t.state()).skipped).toBeUndefined();
    const jumped = await t.bell("16:00");
    expect(jumped.state.skipped).toBe(true);
    const back = await t.bell("now");
    expect(back.say).toBeTruthy();
    expect(back.kind).toBeUndefined();
    expect(back.state).toMatchObject({ clock: "14:20" });
    expect(back.state.skipped).toBeUndefined();
    expect(back.state.nudge).toBeUndefined();
    expect(back.state.check.lines).toHaveLength(1);
    expect(await t.poll()).toBeNull();
    t.at("16:05"); // the real one still comes
    expect((await t.poll()).kind).toBe("dinner");
  });
  test("under 86 he moves the clock and keeps quiet", async () => {
    const t = seat("14:20"); await t.sit(); await t.bell("16:00"); await t.v.post("/api/nudge", { do: "off" });
    expect(await t.bell("now")).toMatchObject({ quiet: true, state: { clock: "14:20" } });
  });
});

describe("13. small", () => {
  const HOURS = /half past four|four[- ]thirty|4:30/gi;
  test("the hour once, also when the brain said it", async () => {
    for (const say of ["Half past four and you call that lunch.", "A bagel at 4:30. Very formal.", "A bagel at four-thirty, sure."]) {
      const t = seat("16:30", {}, gateway({ chat: [eat({ say })] })); await t.sit();
      const out = await t.say("I had a bagel, long story");
      expect([out.say, out.say.match(HOURS)?.length]).toEqual([out.say, 1]);
      expect(out.say).toMatch(/day's (food is )?in|a bite in|nothin' in/i);
      const c = seat("16:30", {}, gateway({ chat: [chat(say)] })); await c.sit();
      const talk = await c.say("tell me about your boat");
      expect([talk.say, talk.say.match(HOURS)?.length]).toEqual([talk.say, 1]);
    }
  });
  test("no Tampa on top of a question of his", async () => {
    const g = gateway({ chat: [chat("Boats float. You had lunch?")] });
    const t = seat("12:00", {}, g); await t.sit();
    for (let i = 0; i < 6; i++) { const { say } = await t.say("do boats float"); expect(TAMPA.some((s) => say.includes(`? ${s}`))).toBe(false); }
  });
});

describe("14. another dinner named always changes the ticket", () => {
  const up = async (reply: string) => {
    const t = seat("16:05", { plates: ["Chicken and rice"] }, gateway({ chat: [reply] })); await t.sit(); await t.poll();
    return t;
  };
  const replies = [chat("Burgers. Fine. You got buns?"), eat({ lines: [{ who: "you", what: "burgers", food: "burger" }], say: "Burgers. Bold." }), chat("Why?", { act: "dinner", plate: "Tacos" }), chat("Burgers it is.", { act: "dinner", plate: "Burgers" })];
  test.each(["nah, burgers", "make it burgers", "burgers instead", "No. Burgers.", "nah let's do burgers", "burgers instead of chicken and rice", "how about burgers?"])("«%s»", async (said) => {
    for (const r of replies) {
      const t = await up(r);
      const out = await t.say(said);
      expect([out.say, out.state.dinner.plate.toLowerCase()]).toEqual([out.say, "burgers"]);
      expect(out.state.dinner.crossed).toBe("Chicken and rice");
      expect(out.state.check.lines).toEqual([]);
      expect(out.say).toMatch(/burgers/i);
      expect(out.say).not.toMatch(/tacos/i);
    }
  });
  test("no other sentence does", async () => {
    for (const said of ["nah", "nah, I'm good", "no, two slices", "make it two", "no thanks", "nah, half of that", "no, I had a salad", "make it quick"]) {
      const t = await up(chat("Sure thing, pal."));
      expect([said, (await t.say(said)).state.dinner.plate]).toEqual([said, "Chicken and rice"]);
    }
  });
  test("an allergy is refused as ever", async () => {
    const t = seat("16:05", { plates: ["Chicken and rice"], allergies: ["gluten"] }, gateway({ chat: [chat("Burgers. Fine.")] })); await t.sit(); const { plate } = (await t.poll()).state.dinner;
    const out = await t.say("nah, burgers");
    expect(out.state.dinner.plate).toBe(plate);
    expect(out.say).toContain("gluten allergy");
  });
});

describe("no goal chosen is «feed»", () => {
  test("the state says so, and the table is not written on", async () => {
    const t = seat("09:00");
    expect((await t.state()).goal).toBeUndefined();
    await t.sit(); const s = (await t.sit()).body;
    expect(s.goal).toBe("feed");
    expect(s.profile.table[0].goal).toBeUndefined();
  });
});

describe("leftovers: the amount and the recipe agree", () => {
  const upTo = async (over: any, noon: string | null) => {
    const t = seat("08:00", { plates: ["Chicken and rice"], ...over }); await t.sit();
    if (noon) { t.at("12:30"); await t.say(noon); }
    t.at("16:05"); await t.poll();
    return t;
  };
  const buns = (s: any) => Number(s.dinner.card.buy.find((b: string) => /hamburger bun/.test(b))?.match(/^\d+/)?.[0]);
  test("no lunch: 2 for you, and meat, buns and patties for 2; still so after a small bite", async () => {
    const t = await upTo({}, null);
    const out = await t.say("nah, burgers");
    expect(out.say).toContain("2 for you");
    const { card } = out.state.dinner;
    expect(card.buy.join(", ")).toContain("300 g ground beef");
    expect(buns(out.state)).toBe(2);
    expect(card.steps.join(" ")).toMatch(/two patties/i);
    expect(card.for).toBe(out.state.dinner.for);
    t.at("16:40"); const later = await t.say("a ham sandwich");
    expect(buns(later.state)).toBe(2);
    expect(later.state.nudge?.say ?? "2 for you").toContain("2 for you");
  });
  test("lunch in: 1 and for 1; a table of three after no lunch: 2 each and six", async () => {
    const one = await (await upTo({}, "a ham sandwich")).say("nah, burgers");
    expect([one.say.includes("1 for you"), buns(one.state)]).toEqual([true, 1]);
    const more = [{ name: "Al", kind: "adult", nevers: [] }, { name: "Teo", kind: "kid", nevers: [] }];
    const three = await (await upTo({ more }, null)).say("nah, burgers");
    expect(three.say).toContain("2 each");
    expect(buns(three.state)).toBe(6);
    expect(three.state.dinner.card.steps.join(" ")).toMatch(/six patties/i);
  });
  test("every counted plate: what he says is what is bought", () => {
    const items: [string, RegExp][] = [["Burgers", /hamburger bun/], ["Tacos", /tortilla/], ["Hot dogs", /hot dogs?$/], ["Burritos", /tortilla/], ["Chicken quesadillas", /tortilla/], ["Pita pizza", /pita/], ["Eggs and toast", /eggs?$/],
      ["Turkey burgers", /hamburger bun/], ["Bean burgers", /hamburger bun/], ["Fish tacos", /tortilla/], ["Sweet potato and black bean tacos", /tortilla/], ["Bean burritos", /tortilla/], ["Chicken pita", /pita/], ["Hummus and veg pitas", /pita/]];
    for (const [plate, what] of items) for (const size of ["small", "usual", "big"] as const) for (const n of [1, 3]) {
      const profile: any = { name: "Gus", table: Array.from({ length: n }, () => ({ name: "x", kind: "me", nevers: [] })), plates: [], allergies: [], nevers: [] };
      const card = cardFor({ plate, recipe: plate, for: n, pull: "", because: "", crossed: null }, profile, helping(plate, size))!;
      const each = Number(plateful(plate, size, n).match(/^\d+/)![0]);
      expect([plate, size, n, Number(card.buy.find((b) => what.test(b))!.match(/^\d+/)![0])]).toEqual([plate, size, n, each * n]);
    }
  });
});

describe("leftovers: a covered day at the fridge and in talk", () => {
  test("«I'm at the fridge»: fed at once, one light thing, and the page has the line", async () => {
    for (const goal of ["feed", "slow", "write"]) {
      const t = seat("08:00", { goal }); await t.sit();
      expect((await t.state()).fridgeLine).toBeUndefined();
      await full(t); t.at("15:00");
      const { fridgeLine } = await t.state();
      expect(fridgeLine).toMatch(/fed.*Still hungry in ten minutes\? Then .*(\d|a )/);
      for (const text of ["I'm at the fridge", "the fridge is empty"]) {
        const out = await t.say(text);
        expect([text, out.say.includes(fridgeLine), /Name me|just standin'/.test(out.say)]).toEqual([text, true, false]);
      }
      expect((await t.v.send("/api/fridge")).body.say).toBe(fridgeLine);
      // the page said the line itself, then their words arrive
      const had = (await t.state()).check.lines.length;
      expect((await t.say("cheese", box)).state.check.lines).toHaveLength(had);
      expect(t.peek().said).not.toContain(LINES.whatsInThere);
    }
  });
  const OFFER = /garlic|saved you|fridge|icebox|for dessert|\?|eatin'|havin'|room for|banana/i;
  const says = ["Whole pie, two beers. Respect. What's in the fridge for the rest?", "Garlic knots?", "Bold. Go grab a banana.", "Bold. Still got room for dessert.", "Bold. There's pie in the icebox.", "Bold. Saved you the corner of dinner."];
  test.each(["write", "feed", "slow", "both"])("%s: whatever the brain says, no more food is offered", async (goal) => {
    for (const s of says) {
      const pizza = { who: "you", what: "a whole pie and two beers", food: "pizza", amount: 1, unit: null };
      const one = eat({ lines: [{ ...pizza, amount: 900, unit: "g" }], say: s });
      const g = gateway({ chat: [one, one, chat(s)] });
      const t = seat("13:00", { goal }, g); await t.sit();
      await t.say("I had a whole pie and two beers, long story");
      const ate = await t.say("I had a whole pie and two beers, long story");
      expect(ate.state.progress.part).toBe(1);
      expect([goal, s, ate.say, OFFER.test(ate.say)]).toEqual([goal, s, ate.say, false]);
      for (let i = 0; i < 4; i++) {
        const talk = await t.say("tell me about your boat");
        expect([goal, s, talk.say, OFFER.test(talk.say)]).toEqual([goal, s, talk.say, false]);
        expect(talk.say.length).toBeGreaterThan(4);
      }
    }
  });
  test("no brain, the chest and a sore back: the same", async () => {
    const t = seat("08:00", { goal: "write" }); await t.sit(); await full(t);
    for (const q of ["hello", "what's in the chest?", "my back hurts"]) { const { say } = await t.say(q); expect([q, say, OFFER.test(say)]).toEqual([q, say, false]); }
  });
  test("the rest of what he said stays, and a day not covered is as before", async () => {
    const g = gateway({ chat: [chat("Boats float. That's the job. What's in the fridge?")] });
    const t = seat("13:00", {}, g); await t.sit();
    expect((await t.say("tell me about your boat")).say).toContain("What's in the fridge?");
    const c = seat("08:00", {}, gateway({ chat: [...Array(4).fill(eat({ lines: [{ who: "you", what: "pizza", food: "pizza", amount: 900, unit: "g" }] })), chat("Boats float. That's the job. What's in the fridge?")] })); await c.sit();
    for (let i = 0; i < 4; i++) await c.say("I had pizza, a long story");
    expect((await c.state()).progress.part).toBe(1);
    expect((await c.say("tell me about your boat")).say).toContain("Boats float. That's the job.");
  });
});

describe("leftovers: his own measures said back, with no brain", () => {
  const lines = (s: any) => s.check.lines.map((l: any) => l.what);
  test("a palm and a half is food, and weighs what he meant by it", async () => {
    const t = seat("08:00"); await t.sit(); await t.say("2 eggs on 2 slices of toast");
    const before = lines(await t.state()).length;
    t.at("13:00");
    const out = await t.say("a palm and a half of chicken, a fist and a half of salad and a fist and a half of rice");
    expect(lines(out.state).slice(before)).toEqual(["a palm and a half of chicken", "a fist and a half of salad", "a fist and a half of rice"]);
    const [chicken, , rice] = t.peek().lines.slice(before);
    expect(chicken!.kcal).toBeGreaterThan(200); expect(chicken!.kcal).toBeLessThan(400);
    expect(rice!.kcal).toBeGreaterThan(200); expect(rice!.kcal).toBeLessThan(400);
    for (const s of ["half a fist of cheese", "two fists of rice", "a handful and a half of nuts"]) {
      const n = lines(await t.state()).length;
      expect([s, lines((await t.say(s)).state).slice(n)]).toEqual([s, [s]]);
    }
  });
  test("corrections still correct", async () => {
    for (const s of ["half of that", "nah, half", "I only had half", "twice that"]) {
      const t = seat("13:00"); await t.sit(); await t.say("a bagel");
      const out = await t.say(s);
      expect([s, out.state.check.lines.length, !!out.state.check.lines[0].rev]).toEqual([s, 1, true]);
    }
  });
});

describe("last leftovers", () => {
  test("back to now: a ticket made on the skip goes with it, and so does its big plate", async () => {
    const t = seat("07:45"); await t.sit();
    const skip = await t.bell("16:00");
    expect(skip.state.dinner.because).toContain("No lunch");
    expect((await t.bell("now")).state.dinner).toBeNull();
    t.at("12:30"); await t.say("a ham sandwich");
    t.at("16:05"); const real = (await t.poll()).state.dinner;
    expect(real.because).not.toContain("No lunch");
    expect(real.big).toBeUndefined();
  });
  test("one that was there before comes back as it was, two skips and a change later", async () => {
    const t = seat("12:30"); await t.sit(); await t.say("a ham sandwich");
    t.at("16:05"); const before = (await t.poll()).state.dinner;
    await t.bell("18:00"); await t.bell("20:00");
    const other = before.plate === "Burgers" ? "chicken and rice" : "burgers";
    expect((await t.say(`nah, ${other}`)).state.dinner.plate.toLowerCase()).toBe(other);
    expect((await t.bell("now")).state.dinner).toEqual(before);
  });
  test("dinner eaten on the skip stays eaten", async () => {
    const t = seat("14:20"); await t.sit(); await t.bell("16:00"); await t.say("ate it");
    const back = await t.bell("now");
    expect(back.state.check.lines).toHaveLength(1);
    expect(back.state.dinner).toBeNull();
    t.at("16:10");
    expect((await t.poll())?.kind).not.toBe("dinner");
  });

  const nearly = async (goal: string, allergies: string[] = []) => {
    const t = seat("08:00", { goal, allergies }); await t.sit(); await t.say("three pancakes");
    t.at("13:00"); const out = await t.say("a double cheeseburger, fries and 2 beers");
    expect(out.state.progress.part).toBeGreaterThanOrEqual(0.75); // three quarters and over, said no bigger
    expect(out.state.progress.part).toBeLessThan(1);
    return { t, out };
  };
  test("slow, most of the day in: no order, one easing-off line, nothing pencilled", async () => {
    const { t, out } = await nearly("slow", ["dairy"]);
    expect(out.say).toStartWith("Dairy's on your list.");
    expect(out.say).toEndWith(LINES.eased);
    expect(out.state.missing).toBeNull();
    expect(out.state.progress.left).toEqual([]);
    for (const q of ["what should I eat?", "what do I still have to eat?"]) {
      const asked = await t.say(q);
      expect([q, asked.say.includes(LINES.eased), asked.state.missing, asked.state.progress.left]).toEqual([q, true, null, []]);
    }
    t.at("17:30");
    expect((await t.poll())?.kind).not.toBe("missed");
    expect(LINES.eased).not.toMatch(/salad|green|eat\b|fridge/i);
  });
  test("slow, and the brain wants to sell him something: it does not get through", async () => {
    const eaten = eat({ lines: [{ who: "you", what: "pizza", food: "pizza", amount: 650, unit: "g" }] });
    const t = seat("13:00", { goal: "slow" }, gateway({ chat: [eaten, chat("Boats float. Garlic knots?")] })); await t.sit();
    const { progress } = (await t.say("I had pizza, a long story")).state;
    expect(progress.part).toBeGreaterThanOrEqual(0.75); expect(progress.part).toBeLessThan(1);
    const { say } = await t.say("tell me about your boat");
    expect([say, /garlic|\?/i.test(say)]).toEqual([say, false]);
  });
  test("feed on the same day is still fed, and a missed meal still lifts «slow»", async () => {
    expect((await nearly("feed")).out.state.missing).toBeTruthy();
    const { t } = await nearly("slow");
    await t.bell("14:30"); // the missed-meal button: the floor
    expect((await t.say("what should I eat?")).say).not.toContain(LINES.eased);
  });

  test("the page opens on a covered day with nothing asked", async () => {
    const { openerFor } = await import("../public/app.js");
    const t = seat("08:00"); await t.sit();
    expect(openerFor(await t.state())).toBe("What are you eating? Don't say nothing.");
    await full(t);
    const line = openerFor(await t.state());
    expect(line).toMatch(/fed/i);
    expect(line).not.toMatch(/\?|eating|sit\b/i);
    expect(openerFor({})).toBe("What're you having?");
    expect(openerFor({ nudge: { off: true }, fridgeLine: "x" })).toBe("Aye, Chef.");
    expect(openerFor({ nudge: { say: "Dinner." }, fridgeLine: "x" })).toBe("Dinner.");
  });

  test("a bigger plate eaten counts as the bigger plate, by voice and by tap", async () => {
    const eaten = async (how: "say" | "tap", lunch: boolean) => {
      const t = seat("12:30", { plates: ["Burgers"] }); await t.sit();
      if (lunch) await t.say("a ham sandwich");
      t.at("16:05"); const call = await t.poll();
      expect(call.say).toContain(lunch ? "1 for you" : "2 for you");
      t.at("19:00");
      if (how === "say") await t.say("ate it"); else await t.v.post("/api/claim", { who: [] });
      return t.peek().lines.find((l) => l.copyOf)!;
    };
    for (const how of ["say", "tap"] as const) {
      const one = await eaten(how, true), two = await eaten(how, false);
      expect([how, Math.abs(two.kcal! - 2 * one.kcal!) <= 50, two.protein >= 2 * one.protein - 5, two.fiber! > one.fiber!]).toEqual([how, true, true, true]);
    }
  });
});
