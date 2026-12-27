// He can say anything, and no number is ever made up.
import { describe, expect, test } from "bun:test";
import { checkModel, checkHTML } from "../public/check.js";
import { kitchen, visitor, gateway, eat } from "./helpers";

const fresh = () => visitor(kitchen().app);
const lines = (r: any) => r.body.state.check.lines;
const food = (what: string, kcal: number | null, protein: number | null = 0, carbs: number | null = 0, fat: number | null = 0) =>
  ({ who: "you", what, kcal, protein, carbs, fat });
const brain = (...chat: string[]) => {
  const g = gateway({ chat });
  return { g, v: visitor(kitchen({ env: g.env, fetch: g.fake }).app) };
};
const paint = (state: any) => checkHTML(checkModel(state, null));

describe("without the real brain", () => {
  test("a food he does not know gets no number and stays out of the totals", async () => {
    const v = fresh();
    await v.say("a bagel");
    const r = await v.say("I also had some quince for some reason");
    expect(lines(r)[1]).toMatchObject({ what: "quince", kcal: null, protein: 0, carbs: 0, fat: 0 });
    expect(r.body.state.check.totals).toEqual({ kcal: 350, protein: 10, carbs: 70, fat: 0 });
    expect(r.body.say).toContain("Can't put a number on it right now");
    expect(r.body.say).not.toMatch(/\d/);
  });

  test("known food plus unknown food is not numbered as the whole", async () => {
    for (const text of ["a bagel and quince", "chicken with my aunt's gravy", "a burger, fries and a shake", "six zorblats", "salad without dressing"]) {
      expect(lines(await fresh().say(text))[0].kcal).toBeNull();
    }
  });

  test("foods he knows still get numbers", async () => {
    for (const text of ["a bagel", "two eggs and toast", "I'm about to eat a burger", "chicken and rice", "a slice of pizza", "a bowl of pasta for lunch"]) {
      expect(lines(await fresh().say(text))[0].kcal).toBeGreaterThan(0);
    }
  });

  test("«half a bagel» after something else is a new line, not a correction", async () => {
    const v = fresh();
    await v.say("a burger");
    const r = await v.say("I also had half a bagel");
    expect(lines(r)).toHaveLength(2);
    expect(lines(r)[0].was).toBeNull();
  });

  test("halving a line with no number keeps it with no number", async () => {
    const v = fresh();
    await v.say("quince");
    const r = await v.say("nah, half of that");
    expect(lines(r)).toHaveLength(1);
    expect(lines(r)[0]).toMatchObject({ kcal: null, was: null });
    expect(r.body.say).toContain("no number");
  });

  test("a correction by name lands on that line", async () => {
    const v = fresh();
    await v.say("a burger");
    await v.say("a bagel");
    let r = await v.say("the burger was half");
    expect(lines(r)[0]).toMatchObject({ kcal: 300, was: 550 });
    expect(lines(r)[1].was).toBeNull();
    r = await v.say("take the burger off");
    expect(lines(r).map((l: any) => l.what)).toEqual(["a bagel"]);
  });

  test("a correction naming something that is not there changes nothing", async () => {
    const v = fresh();
    await v.say("a bagel");
    const r = await v.say("take the fries off");
    expect(lines(r)).toHaveLength(1);
    expect(lines(r)[0].was).toBeNull();
    expect(r.body.say).toContain("Which one");
  });

  test("out of voice for the month, an unknown food is still written with no number", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "quince", food: "quince" }] })] });
    const v = visitor(kitchen({ env: { ...g.env, BILLY_VOICE_CREDITS: "0" }, fetch: g.fake }).app);
    expect(lines(await v.say("quince"))[0].kcal).toBeNull();
    expect(g.calls.filter((c) => c.path.includes("speech"))).toHaveLength(0);
  });

  test("when the real brain is down he still writes, without inventing", async () => {
    const g = gateway({ chat: [eat()], chatFails: true });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const r = await v.say("some quince");
    expect(r.status).toBe(200);
    expect(lines(r)[0]).toMatchObject({ what: "quince", kcal: null });
    expect(r.body.say).toContain("Can't put a number");
  });
});

describe("tiny foods", () => {
  test("read next to nothing, on the check and in his mouth, with no small macros", async () => {
    const { v } = brain(eat({ lines: [food("celery", 6, 0.3, 1, 0.1)], say: "Celery. About 0 calories. Eat somethin' real." }));
    const r = await v.say("some celery");
    expect(lines(r)[0]).toMatchObject({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    expect(r.body.say).toContain("Next to nothing");
    expect(r.body.say).not.toMatch(/\b0\b|zero/i);
    const html = paint(r.body.state);
    expect(html).toContain("next to nothing");
    expect(html).not.toMatch(/about 0|Protein|Carbs|Fat/);
  });

  test("a macro under 5 g is left off, the others stay", async () => {
    // 100 g of «measured»: protein 5, carbs 10, fat 4. Without the rule the 4 would be printed as 5.
    const { v } = brain(eat({ lines: [{ who: "you", what: "toast", food: "measured", amount: 100, unit: "g" }] }));
    const html = paint((await v.say("toast")).body.state);
    const line = html.slice(0, html.indexOf("gc-total"));
    expect(line).toContain("Protein 5g");
    expect(line).toContain("Carbs 10g");
    expect(line).not.toMatch(/Fat/);
  });
});

describe("the check with no number", () => {
  const state = (kcals: (number | null)[]) => ({
    profile: null,
    check: {
      lines: kcals.map((kcal, i) => ({ id: i + 1, at: "12:00", who: "you", what: "x", kcal, was: null, protein: 0, carbs: 0, fat: 0 })),
      totals: { kcal: kcals.reduce((a: number, k) => a + (k ?? 0), 0), protein: 0, carbs: 0, fat: 0 },
    },
  });
  test("shows «?», and the total says what it leaves out", () => {
    const html = paint(state([350, null]));
    expect(html).toContain(">?</b>");
    expect(html).toContain("So far, without the\u00a0?");
    expect(html).toContain("about 350");
  });
  test("a check of only unknowns totals «?», never a figure", () => {
    const html = paint(state([null]));
    expect(html).not.toMatch(/about|next to nothing|null/);
  });
});

describe("the name on the line", () => {
  const named = async (said: string, what: string) => lines(await brain(eat({ lines: [food(what, 300)] })).v.say(said))[0].what;
  test("grams and guesses the customer never said are stripped", async () => {
    expect(await named("a burrito", "burrito (about 300g)")).toBe("burrito");
    expect(await named("a burrito", "burrito, approx. 300 grams")).toBe("burrito");
    expect(await named("a burrito", "300g burrito")).toBe("burrito");
    expect(await named("a burrito", "burrito (estimated, medium size)")).toBe("burrito");
    expect(await named("some celery", "celery - 2 stalks, ~80 g")).toBe("celery - 2 stalks");
  });
  test("what the customer did say stays", async () => {
    expect(await named("200 grams of chicken", "200 grams of chicken")).toBe("200 grams of chicken");
    expect(await named("a coke (diet)", "coke (diet)")).toBe("coke (diet)");
  });
});

describe("the real brain", () => {
  const two = eat({ lines: [food("burrito", 700, 30, 80, 25), food("fries", 400, 5, 50, 20)] });
  const fix = (o: object) => eat({ act: "fix", lines: [], factor: null, say: "Fine.", ...o });

  test("several foods come in as several lines", async () => {
    const { v } = brain(two);
    expect(lines(await v.say("a burrito and fries")).map((l: any) => l.what)).toEqual(["burrito", "fries"]);
  });

  test("it is sent today's lines with their ids, and told the rules", async () => {
    const { g, v } = brain(two);
    await v.say("a burrito and fries");
    await v.say("how was your day");
    const system = g.calls.filter((c) => c.path.endsWith("/v1/messages")).at(-1)!.body.system;
    const data = JSON.parse(system.split("\n").at(-1));
    expect(data.today).toEqual([
      { id: 1, what: "burrito", who: "you", counted: "about 700 g" },
      { id: 2, what: "fries", who: "you", counted: "about 400 g" },
    ]);
    expect(system).toContain('"id"');
    expect(system).toMatch(/null/);
  });

  test("a fix names any line, not only the last", async () => {
    const { v } = brain(two, fix({ id: 1, factor: 0.5 }), fix({ id: 2, factor: 0 }));
    await v.say("a burrito and fries");
    let r = await v.say("the burrito was half");
    expect(lines(r)[0]).toMatchObject({ kcal: 350, was: 700 });
    expect(lines(r)[1]).toMatchObject({ kcal: 400, was: null });
    r = await v.say("take the fries off");
    expect(lines(r).map((l: any) => l.what)).toEqual(["burrito"]);
  });

  test("a corrected food replaces the named line", async () => {
    const { v } = brain(two, fix({ id: 1, lines: [food("taco", 200)] }));
    await v.say("a burrito and fries");
    const r = await v.say("that burrito was a taco");
    expect(lines(r)[0]).toMatchObject({ id: 1, what: "taco", kcal: 200, was: 700 });
  });

  test("an id that is not on the check changes nothing", async () => {
    const { v } = brain(two, fix({ id: 9, factor: 0 }));
    await v.say("a burrito and fries");
    const r = await v.say("take the soup off");
    expect(lines(r)).toHaveLength(2);
    expect(r.body.say).toContain("Which one");
  });

  test("a correction and new food in one breath both land", async () => {
    const { v } = brain(two, eat({ lines: [food("coke", 150)], id: 1, factor: 0.5 }));
    await v.say("a burrito and fries");
    const r = await v.say("the burrito was half, and I had a coke");
    expect(lines(r).map((l: any) => l.kcal)).toEqual([350, 400, 150]);
  });

  test("it may leave the numbers out, and then none are shown", async () => {
    const { v } = brain(eat({ lines: [food("grandma's thing", null, null, null, null)] }));
    const r = await v.say("grandma's thing");
    expect(lines(r)[0]).toMatchObject({ kcal: null, protein: 0 });
    expect(r.body.state.check.totals.kcal).toBe(0);
  });
});

describe("a size is not a food", () => {
  const names = (r: any) => lines(r).map((l: any) => l.what);
  const ate = async (...whats: string[]) =>
    brain(eat({ lines: whats.map((w, i) => food(w, 100 * (i + 1))) })).v.say("x");

  test("it folds into the food before it, keeping that food's numbers", async () => {
    const r = await ate("chili", "big bowl", "celery");
    expect(names(r)).toEqual(["chili, big bowl", "celery"]);
    expect(lines(r).map((l: any) => l.kcal)).toEqual([100, 300]);
  });

  test("with nothing before it, into the food after it", async () => {
    const r = await ate("a big bowl", "chili");
    expect(names(r)).toEqual(["a big bowl, chili"]);
    expect(lines(r)[0].kcal).toBe(200);
  });

  test("every kind of size, amount, container and filler", async () => {
    for (const size of ["two of them", "the whole thing", "a couple slices", "like half", "2 cups", "a large plate"]) {
      expect(lines(await ate("chili", size))).toHaveLength(1);
    }
  });

  test("real foods with those words stay their own line", async () => {
    for (const real of ["rice bowl", "cup noodles", "slice of pizza", "a burrito bowl", "half and half"]) {
      expect(names(await ate("chili", real))).toEqual(["chili", real]);
    }
  });

  test("only a size: he asks what was in it and writes nothing", async () => {
    for (const v of [brain(eat({ lines: [food("big bowl", 500)] })).v, fresh()]) {
      const r = await v.say("a big bowl");
      expect(lines(r)).toEqual([]);
      expect(r.body.say).toContain("What was in it");
    }
  });

  test("a corrected size never renames the line", async () => {
    const { v } = brain(eat({ lines: [food("chili", 300)] }), eat({ act: "fix", id: 1, factor: null, lines: [food("big bowl", 600)] }));
    await v.say("chili");
    const r = await v.say("it was a big bowl");
    expect(lines(r)[0]).toMatchObject({ what: "chili", kcal: 600, was: 300 });
  });

  test("without the real brain «like half» is about the last line", async () => {
    const v = fresh();
    await v.say("a burger");
    expect(lines(await v.say("like half"))[0]).toMatchObject({ kcal: 300, was: 550 });
  });

  test("the real brain is told, with an example", async () => {
    const { g, v } = brain(eat());
    await v.say("x");
    const system = g.calls.find((c) => c.path.endsWith("/v1/messages"))!.body.system;
    expect(system).toContain("«chili, a big bowl» is ONE line");
  });
});

describe("who ate it", () => {
  test("before setup it is always «you»; somebody else keeps their name", async () => {
    const who = ["customer", "Customer", "the customer", "You", "me", "Dana"];
    const { v } = brain(eat({ lines: who.map((w) => ({ ...food("chili", 100), who: w })) }));
    expect(lines(await v.say("chili, Dana had one too")).map((l: any) => l.who)).toEqual(["you", "you", "you", "you", "you", "Dana"]);
  });
  test("a name nobody said is the model's guess, so the food is the customer's", async () => {
    const { v } = brain(eat({ lines: ["Casey", "my wife"].map((w) => ({ ...food("chili", 100), who: w })) }));
    expect(lines(await v.say("chili for me and the wife")).map((l: any) => l.who)).toEqual(["you", "my wife"]);
  });
});
