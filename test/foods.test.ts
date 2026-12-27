// The numbers come from the table: same words, same number, and never one that is not in it.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openFoods, mergeHow, readHow } from "../lib/foods";
import { makeFoods } from "../bin/make-foods";
import fixture from "./foods.fixture.json";

const foods = openFoods(fixture);
const how = (food: string, amount: number | null = null, unit: string | null = null, more: object = {}) =>
  ({ food, amount, unit, size: null, ...more });

describe("counting", () => {
  test("three slices of salame: 30 g, the same every time", () => {
    const one = foods.count(how("salame", 3, "slices"))!;
    expect(one.kcal).toBeCloseTo(114, 5);
    expect(one.counted).toBe("3 slices, about 30 g");
    expect(foods.count(how("salami", 3, "slice"))).toEqual(one);
  });
  test("thick ones weigh more, small ones less", () => {
    expect(foods.count(how("salami", 3, "slice", { size: "large" }))!.counted).toBe("3 large slices, about 42 g");
    expect(foods.count(how("salami", 3, "slice", { size: "small" }))!.kcal).toBeLessThan(114);
  });
  test("grams and ounces are taken as said", () => {
    expect(foods.count(how("salami", 100, "g"))).toMatchObject({ kcal: 380, counted: "about 100 g" });
    expect(foods.count(how("salami", 1, "oz"))!.counted).toBe("1 oz, about 28 g");
  });
  test("nothing said is one serving, a bare count is pieces", () => {
    expect(foods.count(how("salami"))!.counted).toBe("1 serving, about 30 g");
    expect(foods.count(how("egg", 2))!.counted).toBe("2 pieces, about 100 g");
    expect(foods.count(how("eggs", 2, "egg"))!.counted).toBe("2 pieces, about 100 g");
  });
  test("a dish in parts is the sum of them, times how many", () => {
    const parts = [how("bread", 2, "slice"), how("turkey", 3, "slice"), how("cheese", 1, "slice")];
    const one = foods.count(how("turkey melt", null, null, { parts }))!;
    expect(one.kcal).toBeCloseTo(0.6 * 265 + 0.84 * 105 + 0.2 * 400, 5);
    expect(one.counted).toBe("bread 2 slices, turkey 3 slices, cheese 1 slice, about 164 g");
    expect(foods.count(how("turkey melt", 2, null, { parts }))!.kcal).toBeCloseTo(one.kcal * 2, 5);
  });
  test("a part that is not there leaves no number at all, unless the dish itself is there", () => {
    const parts = [how("bread", 2, "slice"), how("zorblat")];
    expect(foods.count(how("zorblat melt", null, null, { parts }))).toBeNull();
    expect(foods.count(how("sandwich", null, null, { parts }))!.kcal).toBeCloseTo(400, 5);
  });
  test("not in the table, or a measure it has no weight for: nothing", () => {
    expect(foods.count(how("eggplant thing"))).toBeNull();
    expect(foods.count(how("chicken soup"))).toBeNull(); // never the known half of a name
    expect(foods.count(how("coffee", 3, "slice"))).toBeNull();
    expect(foods.count(how(""))).toBeNull();
  });
  test("Italian names and dressing words find the plain food", () => {
    for (const [said, found] of [["prosciutto crudo", "prosciutto"], ["prosciutto cotto", "ham"], ["gelato", "ice cream"],
      ["grissini", "breadsticks"], ["ragù", "meat sauce"], ["parmigiano", "parmesan cheese"], ["sliced smoked turkey", "turkey"],
      ["hamburgers", "burger"]]) expect(foods.find(said!)?.name).toBe(found!);
  });
});

test("a correction keeps whatever it does not change", () => {
  const old = how("salami", 3, "slice");
  expect(mergeHow(old, how("", null, null, { size: "large" }))).toMatchObject({ food: "salami", amount: 3, unit: "slice", size: "large" });
  expect(mergeHow(old, how("", 5))).toMatchObject({ amount: 5, unit: "slice" });
  expect(mergeHow(old, how("", 100, "g"))).toMatchObject({ amount: 100, unit: "g" });
  const dish = how("melt", 1, null, { parts: [how("bread", 2, "slice")] });
  expect(mergeHow(dish, how("", 2)).parts).toHaveLength(1);
  expect(mergeHow(dish, how("salami")).parts).toBeUndefined();
});

test("what the model sends is read with care", () => {
  expect(readHow({ food: "salami", amount: "3", unit: 7, size: "huge", kcal: 350 }, "salame")).toEqual(how("salami", null, null));
  expect(readHow({ amount: -1 }, "x").amount).toBeNull();
  expect(readHow({ food: "x", parts: Array.from({ length: 9 }, () => ({ food: "egg" })) }, "x").parts).toHaveLength(6);
});

test("the USDA survey file becomes the compact table, generic entries first", () => {
  const n = (number: string, amount: number) => ({ nutrient: { number }, amount });
  const food = (description: string, portions: [string, number][]) => ({
    description, foodNutrients: [n("208", 400), n("203", 20), n("205", 2), n("204", 35)],
    foodPortions: portions.map(([portionDescription, gramWeight]) => ({ portionDescription, gramWeight })),
  });
  const table = makeFoods({ SurveyFoods: [
    food("Cheese, Cheddar", [["1 slice", 21], ["Quantity not specified", 30]]),
    food("Salami, NFS", [["1 thin slice", 5], ["1 medium slice", 10], ["1 cup, diced", 130]]),
    food("Egg, whole, raw", [["1 large", 50], ["1 small", 38], ["1 medium", 44]]),
  ] });
  expect(table[0]!.name).toBe("salami");
  expect(table[0]!.portions).toEqual({ slice: 10, cup: 130 });
  expect(table[0]!.per100).toEqual({ kcal: 400, protein: 20, carbs: 2, fat: 35 });
  const read = openFoods(table);
  expect(read.find("cheddar cheese")?.portions).toEqual({ slice: 21, serving: 30 });
  expect(read.find("egg whole raw")?.portions.piece).toBe(44);
});
