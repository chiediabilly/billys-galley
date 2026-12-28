// What an allergy word means: typed words, hidden carriers, and failing closed on a word he does not know.
import { describe, expect, test } from "bun:test";
import { brokenRule, unknownAllergies } from "../lib/billy";
import { BITES, nextBite, safeBite } from "../lib/bites";
import { chooseDinner, platesFor } from "../lib/dinner";
import { words as message } from "../lib/push";
import { blankVisit, type Profile, type Visit } from "../lib/store";
import { kitchen, visitor } from "./helpers";

const profile = (...allergies: string[]): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
});
const visit = (p: Profile): Visit => ({ ...blankVisit(), profile: p, day: "2026-12-28" });
const stops = (word: string, food: string) => expect([word, food, !!brokenRule(food, profile(word))]).toEqual([word, food, true]);
const lets = (word: string, food: string) => expect([word, food, !!brokenRule(food, profile(word))]).toEqual([word, food, false]);

describe("typed words", () => {
  test("conditions, spellings, Italian, and what hides it", () => {
    for (const w of ["celiac", "coeliac disease", "flour", "celiachia", "glutine", "gluton"]) stops(w, "spaghetti");
    for (const w of ["soya", "soja"]) stops(w, "tofu");
    for (const w of ["prawns", "crustaceans", "crostacei"]) stops(w, "peeled shrimp");
    stops("garlic", "pesto");
    stops("garlic", "hummus");
    stops("tomato", "salsa");
    stops("pomodoro", "ketchup");
    stops("corn", "cornmeal polenta");
    stops("corn", "corn tortillas tortilla, corn");
    stops("lactose intolerant", "parmesan");
    stops("vegan", "eggs");
    stops("vegetarian", "ground beef");
    stops("kosher", "bacon");
    stops("halal", "sausages");
    stops("pregnant", "mayonnaise");
    stops("kiwi", "a kiwi");
  });

  test("not what only sounds like it", () => {
    lets("gluten", "corn tortillas tortilla, corn");
    lets("dairy", "peanut butter");
    lets("pork", "hot dog buns");
    lets("vegetarian", "bean burgers");
  });

  test("one nut is the nut family, mixes included", () => {
    const nuts = ["almonds", "cashew", "walnuts", "pistachios", "pecan", "hazelnuts", "pine nuts"];
    const mixes = BITES.filter((b) => /trail mix|granola|cereal/.test(b.name));
    expect(mixes.length).toBeGreaterThanOrEqual(3);
    for (const nut of nuts) {
      for (const mix of mixes) expect([nut, mix.name, safeBite(mix, profile(nut))]).toEqual([nut, mix.name, false]);
      for (const food of ["protein bar", "pesto", "a handful of walnuts", "a handful of almonds"]) stops(nut, food);
    }
  });
});

describe("a word he does not know fails closed", () => {
  const strange = profile("zorbitol");
  test("no dinner, no bite, no stand-in, no food in the message", () => {
    expect(unknownAllergies(strange)).toEqual(["zorbitol"]);
    expect(chooseDinner(visit(strange), 16 * 60)).toBeNull();
    expect(platesFor(visit(strange))).toEqual([]);
    expect(nextBite(visit(strange), 13 * 60)).toBeNull();
    expect(BITES.filter((b) => safeBite(b, strange))).toEqual([]);
    expect(message({ kind: "missed" } as never, visit(strange), 0)).toContain("somethin' safe for you");
  });

  test("a plain food or a listed word is understood", () => {
    expect(unknownAllergies(profile("kiwi", "celiac", "tree nuts", "shellfish allergy"))).toEqual([]);
  });

  test("the fridge and «what should I eat»: he asks what they can eat", async () => {
    for (const said of [["I'm at the fridge", "bread and an egg"], ["what should I eat?"], ["I had a banana"]]) {
      const v = visitor(kitchen().app);
      await v.post("/api/profile", { profile: strange });
      let body;
      for (const s of said) body = (await v.say(s)).body;
      expect(body.say).toContain("I don't know «zorbitol»");
      expect(body.state.missing ?? null).toBeNull();
      expect(body.state.check.lines.filter((l: { what: string }) => /bread/.test(l.what))).toEqual([]);
    }
  });
});
