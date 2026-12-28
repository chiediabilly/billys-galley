// In the ALLERGY box one food of a family means the whole family. A never is a dislike: that food only.
import { describe, expect, test } from "bun:test";
import { BITES, safeBite } from "../lib/bites";
import { brokenRule, stumped } from "../lib/billy";
import { RECIPES, recipeRule } from "../lib/recipes";
import type { Profile } from "../lib/store";

const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const blocked = (word: string) => {
  const p = profile({ allergies: [word] });
  return new Set([
    ...RECIPES.filter((r) => recipeRule(r, p)).map((r) => r.name),
    ...BITES.filter((b) => !safeBite(b, p)).map((b) => `bite: ${b.name}`),
  ]);
};

const FAMILIES: Record<string, string[]> = {
  gluten: ["bread", "couscous", "noodles"],
  dairy: ["yogurt", "mozzarella", "parmesan"],
  egg: ["mayo", "omelette", "frittata"],
  fish: ["cod", "anchovies", "sardines"],
  shellfish: ["mussels", "shrimp", "clams", "crab"],
  peanut: ["peanuts", "groundnuts", "peanut butter"],
  nut: ["almonds", "walnuts", "cashews"],
  soy: ["tofu", "miso", "edamame"],
  sesame: ["tahini", "sesame", "sesamo"],
  mustard: ["mustard", "mayonnaise", "senape"],
  celery: ["celery", "celeriac", "sedano"],
  sulphite: ["wine", "vinegar", "dried apricots"],
  lupin: ["lupin", "lupini", "lupine"],
};
// What each of these hides besides its own family.
const COMPOSITES: Record<string, string[]> = {
  hummus: ["chickpeas", "sesame", "garlic"], mayo: ["egg", "mustard"], pesto: ["dairy", "nuts", "garlic"], bread: ["gluten"],
};

describe("one food means its family", () => {
  for (const [family, foods] of Object.entries(FAMILIES)) {
    test(family, () => {
      const all = blocked(family);
      for (const food of foods) {
        const got = blocked(food);
        expect([food, [...all].filter((x) => !got.has(x))]).toEqual([food, []]);
        expect([food, stumped(profile({ allergies: [food] }))]).toEqual([food, null]);
      }
    });
  }
  test("a mixed thing means everything in it", () => {
    for (const [food, families] of Object.entries(COMPOSITES)) {
      const got = blocked(food);
      for (const family of families) {
        expect([food, family, [...blocked(family)].filter((x) => !got.has(x))]).toEqual([food, family, []]);
      }
    }
  });
  test("an umbrella word on a plate counts for every family under it", () => {
    for (const [word, plate] of [["shrimp", "shellfish stew"], ["mussels", "shellfish stew"], ["mussels", "seafood pie"], ["cod", "seafood pie"], ["almonds", "nut brownie"], ["yogurt", "dairy shake"]]) {
      expect([word, plate, !!brokenRule(plate!, profile({ allergies: [word!] }))]).toEqual([word, plate, true]);
    }
  });
  test("a never is that food only", () => {
    const p = profile({ nevers: ["yogurt"] });
    expect(brokenRule("a yogurt", p)).toBeTruthy();
    expect(brokenRule("mozzarella and tomato", p)).toBeNull();
    expect(brokenRule("cheese on toast", p)).toBeNull();
  });
});
