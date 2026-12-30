// Piece Z3: the right cheese, and a share of the day that is never said bigger than the count.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { openFoods } from "../lib/foods";
import { partOf } from "../lib/balance";
import { progress, standing } from "../lib/progress";
import { blankVisit, type Line, type Visit } from "../lib/store";
import { createApp } from "../server";
import { gateway, visitor, NOON } from "./helpers";
import table from "../data/foods.json";
import house from "../data/house.json";

const foods = openFoods(table as any, house as any);
const name = (food: string) => foods.find(food)?.name;

// What is meant to stay apart: a honey cake is not honey, a grape fruit not a grape, a butter sauce not butter.
const APART = [
  ...["gelato", "muffin", "donut", "raisins", "nutella", "jam", "honey", "sugar", "candy", "cookie", "torrone", "amaretti", "cantucci",
    "sfogliatella", "cannoncino", "zuppa inglese", "chiacchiere", "cheesecake", "banana bread", "pie", "pudding", "mochi", "cannolo",
    "cinnamon roll", "scone", "danish", "pop tart", "churro", "tart", "kit kat", "oreo", "twix", "frozen yogurt", "sorbet",
    "ice cream bar", "caramel"].map((f) => `${f} cake`),
  "ice cream cake", "chocolate cake", "dark chocolate cake", "chocolate bar cake", "rice pudding cake", "m and ms cake",
  "avocado toast bread", "pancake bread", "waffle bread", "french toast bread", "crepe bread", "cracker bread", "rice cake bread",
  "cereal bread", "granola bread", "oatmeal bread", "biscuit and gravy bread", "grapes fruit", "butter sauce", "cream sauce",
  "lemon sauce", "pizza sandwich", "margherita pizza sandwich", "pepperoni pizza sandwich", "sushi fish", "onigiri fish",
  "poke fish", "crab cake fish", "dal rice", "yogurt cheese",
];

describe("a named food beats the general word behind it", () => {
  test.each([
    ["stracchino cheese", "stracchino"], ["crescenza cheese", "stracchino"], ["squacquerone cheese", "squacquerone"],
    ["gorgonzola cheese", "gorgonzola"], ["burrata cheese", "burrata"], ["some fresh stracchino cheese", "stracchino"],
    ["a slice of stracchino cheese", "stracchino"], ["local stracchino cheese", "stracchino"],
    ["mozzarella cheese", "mozzarella"], ["tuna fish", "tuna"], ["focaccia bread", "focaccia"], ["gnocchi pasta", "gnocchi"],
    ["ramen soup", "ramen"], ["panettone cake", "panettone"], ["burger sandwich", "burger"], ["prosecco wine", "white wine"],
  ])("«%s» is %s", (said, food) => {
    expect(name(said)).toBe(food);
    expect(foods.whole(said)?.name ?? food).toBe(food);
  });

  test.each([
    ["cream cheese", "cream cheese"], ["vegan cream cheese", "cream cheese"], ["mac and cheese", "mac and cheese"], ["fish fingers", "fried fish"],
    ["cheese bread", "bread, cheese"], ["pizza bread", "bread"], ["oat bread", "bread"], ["honey cake", "cake"], ["cheese cake", "cake"],
    ["grape fruit", "fruit"], ["butter sauce", undefined], ["taleggio cheese", "cheese"], ["blorp fish", "fish"], ["cheese sandwich", "cheese sandwich"],
  ])("«%s» stays what it was", (said, food) => expect(name(said)).toBe(food as string));

  test("no name is no food", () => expect([foods.find(""), foods.whole("the")]).toEqual([null, null]));
  test("«cottage cheese» is the survey's own", () => expect(name("cottage cheese")).toBe("cheese, cottage"));

  // Every house food of a kind that has a general word, said with it and without it.
  test("the sweep", () => {
    const WORD: Record<string, string> = { cheese: "cheese", fish: "fish", bread: "bread", pasta: "pasta", soup: "soup", meat: "meat",
      "rice dish": "rice", salad: "salad", sauce: "sauce", "egg dish": "egg", fruit: "fruit", sandwich: "sandwich", sweet: "cake" };
    const differ: string[] = [];
    for (const h of house.foods as { name: string; kind?: string }[]) {
      const word = WORD[h.kind ?? ""];
      if (!word || h.name.split(" ").includes(word)) continue;
      const alone = foods.find(h.name)!.name;
      const said = foods.find(`${h.name} ${word}`)?.name;
      if (said !== alone) differ.push(`${h.name} ${word}`);
    }
    expect(differ.sort()).toEqual([...APART].sort());
  });
});

const line = (kcal: number): Line => ({ id: 1, at: "08:00", who: "you", what: "toast", kcal, was: null, protein: 5, carbs: 30, fat: 5, fiber: 2 });
const day = (kcal: number): Visit => ({ ...blankVisit(), day: "2026-12-28", lines: [line(kcal)] });
const RUNGS: [string, number, string][] = [
  ["barely a bite", 0, "barely a bite in"], ["about a sixth", 1 / 6, "a sixth of the day's food is in"], ["about a fifth", 0.2, "a fifth of the day's food is in"],
  ["about a quarter", 0.25, "a quarter of the day's food is in"], ["about a third", 1 / 3, "a third of the day's food is in"],
  ["not quite half", 0.4, "not quite half the day's food is in"], ["about half", 0.5, "half the day's food is in"],
  ["a little over half", 0.6, "a little over half the day's food is in"], ["about two thirds", 2 / 3, "two thirds of the day's food is in"],
  ["about three quarters", 0.75, "three quarters of the day's food is in"], ["most of it", 0.8, "most of the day's food is in"],
  ["nearly all of it", 0.9, "you're a bite or two from done"], ["all of it", 1, "all the day's food is in"],
];

describe("the share is never said bigger than the count", () => {
  test.each([[282, "barely a bite"], [300, "about a sixth"], [354, "about a fifth"], [500, "about a quarter"], [350, "about a fifth"], [667, "about a third"], [1000, "about half"],
    [1500, "about three quarters"], [1999, "nearly all of it"], [2000, "all of it"]])("%i is %s", (kcal, word) => {
    expect(progress(day(kcal as number), 14 * 60).word).toBe(word as string);
  });

  test("every count from nothing to a full day: the pot, the page and his voice agree", () => {
    let last = 0;
    for (let kcal = 1; kcal <= 2100; kcal++) {
      const visit = day(kcal), share = kcal / 2000;
      const { part, word } = progress(visit, 14 * 60);
      const rung = RUNGS.find(([w]) => w === word)!;
      expect([kcal, !!rung]).toEqual([kcal, true]);
      expect([kcal, part]).toEqual([kcal, rung[1]]);
      expect(part).toBe(partOf(visit, 14 * 60));
      // «About» is fifty on the day at the most, and the nearest rung under that.
      expect([kcal, part * 2000 <= kcal + 50]).toEqual([kcal, true]);
      expect([kcal, part]).toEqual([kcal, share >= 1 ? 1 : RUNGS.map((r) => r[1]).filter((r) => r < 1 && r <= share + 0.025 + 1e-9).at(-1)!]);
      expect([kcal, word === "all of it"]).toEqual([kcal, kcal >= 2000]);
      expect(standing(visit, 14 * 60)).toEndWith(`, ${rung[2]}`);
      expect(part).toBeGreaterThanOrEqual(last);
      last = part;
    }
  });
});

test("a coffee, then 120 grams of stracchino cheese: about 350 and about a fifth", async () => {
  const eat = (what: string, food: string, amount: number, unit: string, kind: string) =>
    JSON.stringify({ act: "eat", lines: [{ who: "you", what, food, amount, unit, size: "normal", kind }], mood: "taking", say: "Noted." });
  const g = gateway({ chat: [eat("a coffee", "coffee", 1, "cup", "drink"), eat("120 grams of stracchino cheese", "stracchino cheese", 120, "g", "cheese")] });
  const v = visitor(createApp({ env: { ...g.env, BILLY_FOODS: join(import.meta.dir, "..", "data", "foods.json") }, db: ":memory:", now: () => NOON, fetch: g.fake }));
  await v.say("a coffee");
  const out = (await v.say("I had about 120 grams of stracchino cheese")).body;
  expect(Math.abs(out.state.check.lines.at(-1).kcal - 350)).toBeLessThanOrEqual(25);
  expect(out.state.progress.word).toBe("about a fifth");
  expect(out.say).not.toMatch(/third|quarter/);
});
