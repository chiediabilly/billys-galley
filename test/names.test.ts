// An allergy knows the food by its real name: every name of ours is also read as what it is.
import { describe, expect, test } from "bun:test";
import house from "../data/house.json";
import { brokenRule, onYourList } from "../lib/billy";
import type { Profile } from "../lib/store";

const profile = (...allergies: string[]): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
});
const NINE = ["dairy", "egg", "fish", "shellfish", "gluten", "peanut", "nut", "soy", "sesame"];
const PROFILES = NINE.map((a) => profile(a));
const caught = (food: string) => NINE.filter((_, i) => brokenRule(food, PROFILES[i]!));

// Asked for by name, the bare word.
const SAID: Record<string, string> = {
  dairy: "burrata, stracchino, gorgonzola, pecorino, taleggio, mascarpone, brie, provolone, scamorza, squacquerone, paneer, philadelphia, panna cotta, caffellatte, marocchino, frappuccino",
  fish: "branzino, orata, salmone, tonno, sashimi, poke",
  shellfish: "granchio, aragosta, astice, polpo",
  gluten: "rigatoni, tagliatelle, cappelletti, birra, tigelle, gnocco fritto, cotoletta",
  egg: "tagliatelle, tortelli, maionese, pandoro",
  peanut: "pbj, amaretti, frutta secca",
  nut: "pbj, amaretti, frutta secca",
};

describe("said by its own name", () => {
  for (const [word, foods] of Object.entries(SAID)) {
    test(word, () => {
      const p = profile(word);
      const through = foods.split(", ").filter((f) => !brokenRule(f, p) || !onYourList([{ what: f }], p));
      expect(through).toEqual([]);
    });
  }
  test("one of them in the allergy box means the family", () => {
    for (const [food, other] of [["burrata", "yogurt"], ["branzino", "cod"], ["polpo", "mussels"], ["rigatoni", "bread"], ["amaretti", "walnuts"]]) {
      expect([food, !!brokenRule(other!, profile(food!))]).toEqual([food, true]);
    }
  });
});

describe("what is not that food", () => {
  const lets = (word: string, food: string) => expect([word, food, !!brokenRule(food, profile(word))]).toEqual([word, food, false]);
  test("gluten free, plant milks, rice noodles and cakes, maize", () => {
    for (const f of ["gluten free bread", "gluten-free pasta", "pasta senza glutine", "rice noodles", "rice cake", "galletta", "arepa"]) lets("gluten", f);
    lets("egg", "rice noodles");
    lets("egg", "rice cake");
    for (const f of ["latte di mandorla", "latte d'avena", "latte di soia", "soya milk", "oat milk", "cream soda"]) lets("dairy", f);
  });
  test("a shell is not a fish", () => {
    for (const f of ["gamberi", "granchio", "polpo", "cozze", "lobster"]) lets("fish", f);
  });
});

describe("every name in the house list", () => {
  const PLANT = /^(rice cake|galletta|galette di riso|latte di mandorla|latte d avena|latte di soia|soya milk)$/;
  test("an alias is caught by all that catches its main name", () => {
    const missed: string[] = [];
    for (const h of house.foods) {
      const main = caught(h.name);
      for (const alias of ((h as { also?: string[] }).also ?? []).filter(Boolean)) {
        const got = caught(alias);
        const lost = main.filter((a) => !got.includes(a));
        if (lost.length && !PLANT.test(alias)) missed.push(`${h.name} / ${alias}: ${lost}`);
      }
    }
    expect(missed).toEqual([]);
  });
  test("its kind brings its family", () => {
    const BY_KIND: Record<string, string> = { cheese: "dairy", pasta: "gluten", bread: "gluten", sandwich: "gluten", fish: "fish", "egg dish": "egg" };
    const SHELLS = ["shrimp", "calamari", "crab", "lobster", "mussels", "clams", "oysters", "octopus"];
    const NO_WHEAT = ["rice cake", "arepa", "taco"];
    const missed = house.foods.filter((h) => {
      const family = BY_KIND[h.kind ?? ""];
      if (!family || (family === "fish" && SHELLS.includes(h.name)) || (family === "gluten" && NO_WHEAT.includes(h.name))) return false;
      return !caught(h.name).includes(family);
    });
    expect(missed.map((h) => h.name)).toEqual([]);
  });
});

// Read one by one, 30/12: none of the nine is in these as a rule. Anything new in the house list lands here or is caught.
const LET_THROUGH = `
salame, prosciutto crudo, prosciutto cotto, mortadella, bresaola, coppa, speck, pepperoni, pancetta, cotechino, porchetta, culatello, nduja,
steak, beef, pork chop, ribs, chicken breast, chicken, chicken thigh, chicken wing, chicken drumstick, pulled pork, brisket, ground beef,
lamb chop, veal, duck, rabbit, liver, turkey, bacon, tagine, goulash, curry, curry with rice, feijoada, chili, dolma,
banana, apple, orange, pear, peach, apricot, grapes, strawberry, blueberry, raspberry, cherry, watermelon, melon, pineapple, mango, kiwi,
clementine, fruit, raisins, avocado, tomato, carrot, cucumber, bell pepper, salad, dressed salad, vegetables, broccoli, spinach, green peas,
green beans, zucchini, eggplant, mushroom, corn, potato, boiled potatoes, roast potatoes, sweet potato, french fries, potato chips, popcorn,
hash brown, olives, beans, lentils, chickpeas, rice, jollof, rice and beans, quinoa, polenta, rice cake, arepa,
jam, honey, sugar, olive oil, ketchup, guacamole, ragu, tomato sauce, syrup, mustard, vinegar, salsa, lemon, barbecue sauce, sweetener,
candy, mochi, sorbet, red bull, monster, coffee, espresso, tea, water, orange juice, cola, diet coke, energy drink, red wine, white wine,
spritz, whiskey, cocktail, iced coffee, apple juice, iced tea, lemonade, kombucha, sports drink, root beer, gin and tonic, vodka and soda,
champagne punch, taco
`.split(",").map((s) => s.trim());

describe("what none of the nine stops", () => {
  test("is this list and no more", () => {
    const through = house.foods.filter((h) => !caught(h.name).length).map((h) => h.name);
    expect(through.sort()).toEqual([...LET_THROUGH].sort());
  });
  test("what a dish carries without saying it", () => {
    const HIDDEN: [string, string][] = [
      ["egg", "shakshuka"], ["egg", "lasagne"], ["egg", "caesar salad"], ["dairy", "cacio e pepe"], ["dairy", "tzatziki"], ["dairy", "caprese"],
      ["gluten", "cotoletta"], ["gluten", "fish and chips"], ["sesame", "falafel"], ["sesame", "big mac"], ["soy", "beef jerky"],
      ["nut", "confetti"], ["peanut", "snickers"], ["fish", "pad thai"],
    ];
    expect(HIDDEN.filter(([a, f]) => !brokenRule(f, profile(a)))).toEqual([]);
  });
});

test("cheeses said by their own name are dairy, in the list or not", () => {
  const said = "caciotta, tomino, stracciatella, robiola, caprino, gruyere, camembert, halloumi, casatella, raviggiolo, primo sale, bufala, manchego, provola, roquefort, pepper jack, queso fresco, raita, buttered pasta, egg mcmuffin".split(", ");
  expect(said.filter((name) => !brokenRule(name, profile("dairy")))).toEqual([]);
});

test("an exception never reaches into the next food, nor past a «not»", () => {
  const two = (...names: string[]) => names.map((what) => ({ what, how: undefined }));
  for (const [allergy, ...names] of [["gluten", "rice", "cake"], ["egg", "rice", "cake"], ["gluten", "rice", "noodles"], ["dairy", "ice cream", "soda"]] as const)
    expect([allergy, names, !!onYourList(two(...names), profile(allergy))]).toEqual([allergy, names, true]);
  for (const [allergy, plate] of [["gluten", "rice + cake"], ["gluten", "not gluten free bread"], ["gluten", "non-gluten-free pasta"], ["gluten", "this isn't really gluten free bread"], ["egg", "zabaione"], ["egg", "zabaglione"], ["dairy", "ice cream soda"]] as const)
    expect([plate, !!brokenRule(plate, profile(allergy))]).toEqual([plate, true]);
  expect(brokenRule("gluten free bread", profile("gluten"))).toBeNull();
  expect(brokenRule("cream soda", profile("dairy"))).toBeNull();
});
