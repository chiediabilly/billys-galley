// The allergy check reads every word. Names are shortened only to be shown, never before the check.
import { describe, expect, test } from "bun:test";
import { excerpt } from "../lib/billy";
import { kitchen, visitor, gateway } from "./helpers";

const LONG = "that leftover thing from Sunday night that nobody wanted to claim with shrimp";
const seat = (over: object = {}) => ({
  profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: ["shellfish"], tz: "UTC", ...over },
});
const table = async (over: object = {}, app = kitchen().app) => {
  const v = visitor(app);
  await v.post("/api/profile", seat(over));
  return v;
};
const brain = (answer: object) => {
  const g = gateway({ chat: [JSON.stringify({ lines: [], factor: null, id: null, plate: null, mood: "taking", say: "Sure.", ...answer })] });
  return kitchen({ env: g.env, fetch: g.fake }).app;
};

describe("the allergen at the end of a long name", () => {
  test("the fridge leaves it off, and the shown name keeps the part that matters", async () => {
    const v = await table();
    await v.say("I'm at the fridge");
    const out = (await v.say(`ham, ${LONG}`)).body;
    expect(out.state.check.lines.map((l: any) => l.what)).toEqual(["ham"]);
    expect(out.say).toContain("shrimp");
  });

  test("a long run of talk is read to the end", async () => {
    const v = await table();
    await v.say("I'm at the fridge");
    const out = (await v.say(`ham, ${"very ".repeat(65)}old casserole with shrimp`)).body;
    expect(out.state.check.lines.map((l: any) => l.what)).toEqual(["ham"]);
  });

  test("dinner named by the brain", async () => {
    const v = await table({}, brain({ act: "dinner", plate: LONG }));
    const out = (await v.say("something else tonight")).body;
    expect(out.state.dinner).toBeNull();
    expect(out.say).toContain("on your list"); // they never said it: it is not named back
  });

  test("dinner typed by name", async () => {
    const v = await table();
    await v.post("/api/bell", { at: "16:30" });
    const out = (await v.say(`nah, ${LONG}`)).body;
    expect(out.state.dinner.plate).not.toContain("leftover");
    expect(out.say).toContain("shrimp");
  });

  test("a liked plate and a long allergy word", async () => {
    const v = await table({ plates: [LONG] });
    await v.post("/api/bell", { at: "16:30" });
    expect((await v.state()).dinner.plate).not.toContain("leftover");
    const long = await table({ allergies: [`${"the really very particular kind of ".repeat(2)}shrimp`], plates: ["shrimp", "chicken and rice"] });
    await long.post("/api/bell", { at: "16:30" });
    expect((await long.state()).dinner.plate).toBe("chicken and rice");
  });

  test("a corrected line keeps the whole name", async () => {
    const what = `${"a very long story about ".repeat(4)}rice with shrimp`;
    const v = await table({}, brain({ act: "eat", lines: [{ who: "you", what, kcal: 300, protein: 10, carbs: 30, fat: 5 }] }));
    expect((await v.say(what)).body.state.check.lines[0].what).toBe(what);
  });

  test("a copied line keeps the whole name", async () => {
    const k = kitchen();
    const v = await table({}, k.app);
    const said = `${"a very long story about ".repeat(4)}rice with shrimp`;
    await v.say(said);
    k.clock.ms += 86400_000;
    const [old] = (await v.state()).yesterday.lines;
    expect((await v.post("/api/copy", { ids: [old.id] })).body.state.check.lines[0].what).toEndWith("with shrimp");
  });

  test("shortening for show keeps the word that broke the rule", () => {
    const profile = { ...seat().profile, nevers: [] } as any;
    const short = excerpt(LONG, profile);
    expect(short.length).toBeLessThanOrEqual(31);
    expect(short).toEndWith("shrimp");
    expect(excerpt("ham", profile)).toBe("ham");
  });
});
