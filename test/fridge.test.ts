// Refrigerator dining: tables with names, and one cold plate out of what they named.
import { describe, expect, test } from "bun:test";
import { LINES, VARIANTS } from "../lib/billy";
import { dropBanned } from "../lib/character";
import { placeOf, withoutPlace } from "../lib/fridge";
import { kitchen, visitor, gateway, eat, unled } from "./helpers";

const seat = (over: object = {}) => ({ profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], tz: "UTC", ...over } });

describe("tables", () => {
  for (const [said, table] of [
    ["cereal over the sink", "Waterfront"], ["I'm standing at the open fridge eating ham", "Refrigerator Room"],
    ["a burger in the car", "Drive-Through"], ["toast in bed", "Room Service"], ["a sandwich at my desk", "The Office"],
    ["a banana, standing up", "The Bar"], ["a bagel", null], ["fridge cake", null],
  ] as const) test(`«${said}»`, () => expect(placeOf(said)).toBe(table));

  test("a place never becomes part of the food", () => {
    expect(withoutPlace("a burger in the car")).toBe("a burger");
    expect(withoutPlace("at my desk")).toBe("");
  });

  test("the check carries the table's name, and the food's name has no place in it", async () => {
    const v = visitor(kitchen().app);
    const [line] = (await v.say("a burger in the car")).body.state.check.lines;
    expect([line.what, line.table, line.kcal]).toEqual(["a burger", "Drive-Through", 550]);
  });

  test("a place alone, or a model that lists it as food, writes no place", async () => {
    const v = visitor(kitchen().app);
    expect((await v.say("I'm at my desk")).body.state.check.lines).toHaveLength(0);
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "sink", kcal: 0, protein: 0, carbs: 0, fat: 0 }, { who: "you", what: "cereal over the sink", kcal: 250, protein: 5, carbs: 45, fat: 5 }], say: "Waterfront." })] });
    const real = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    expect((await real.say("cereal over the sink")).body.state.check.lines.map((l: any) => [l.what, l.table])).toEqual([["cereal", "Waterfront"]]);
    expect(g.calls[0]!.body.system).toContain("Waterfront");
  });
});

describe("what's in there", () => {
  for (const said of ["I'm at the fridge", "i am standing in front of the open refrigerator", "I'm at the fridge."]) {
    test(`«${said}» asks, and writes nothing`, async () => {
      const v = visitor(kitchen().app);
      const out = (await v.say(said)).body;
      expect(unled(out.say)).toBe(LINES.whatsInThere);
      expect(out.state.fridge).toBe(true);
      expect(out.state.check.lines).toHaveLength(0);
    });
  }

  test("three things make one cold plate, named only with their words", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    const out = (await v.say("I see meatballs, a pickle and that cheese")).body;
    expect(out.state.check.lines.map((l: any) => [l.what, l.table, l.kcal])).toEqual([["meatballs, pickle, cheese", "Refrigerator Room", null]]);
    expect(out.say).toBe("4 meatballs, 1 pickle and half a fist of cheese. That's a plate. Go.");
    expect(out.state.fridge).toBe(false);
  });

  test("an allergy and a never are left out in code, and he says so", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", seat({ allergies: ["dairy"], nevers: ["pickle"] }));
    await v.say("I'm at the fridge");
    const out = (await v.say("meatballs, pickles, cheese")).body;
    expect(out.state.check.lines.map((l: any) => l.what)).toEqual(["meatballs"]);
    expect(out.say).toContain("Left off: pickles, cheese.");
    expect(out.say).not.toMatch(/safe|fine/i);
  });

  test("nothing left to eat: he asks again and writes nothing", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", seat({ allergies: ["dairy"] }));
    await v.say("I'm at the fridge");
    const out = (await v.say("cheese and yogurt")).body;
    expect(out.state.check.lines).toHaveLength(0);
    expect(out.state.fridge).toBe(true);
    expect(out.say).toContain("Name me somethin' else");
  });

  test("neither the number nor the words are the brain's", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "you", what: "a whole lasagna", food: "salami", amount: 3, unit: "slice", kcal: 900 }], say: "Lasagna with truffles!" })] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.say("I'm at the fridge");
    const out = (await v.say("ham, pickle, cheese")).body;
    expect(out.say).toBe("3 slices of ham, 1 pickle and half a fist of cheese. That's a plate. Go.");
    expect(out.state.check.lines[0].what).toBe("ham, pickle, cheese");
  });

  test("an empty fridge, a change of mind and plain food talk end it", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    expect((await v.say("nothing")).body.say).toBe(LINES.nothingThere);
    await v.say("I'm at the fridge");
    const out = (await v.say("I'm having a bagel")).body;
    expect(out.state.check.lines[0].what).toBe("a bagel");
    expect(out.state.fridge).toBe(false);
  });

  test("the forgotten-meal call offers the Refrigerator Room", () => {
    for (const line of VARIANTS.missed) expect(line).toContain("Refrigerator Room");
  });

  test("never «next time cook», never that old food is fine", () => {
    for (const s of ["Next time, cook.", "That's still good.", "Leftovers are fine."])
      expect(dropBanned(`Ham. ${s}`)).toBe("Ham.");
  });
});
