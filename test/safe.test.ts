import { describe, expect, test } from "bun:test";
import { isSafe } from "../lib/billy";
import type { Profile } from "../lib/store";

const avoiding = (word: string): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [word], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
});

// Every word setup offers, against the plates it offers.
describe("food groups", () => {
  const unsafe: Record<string, string[]> = {
    peanuts: ["Stir-fry with peanut sauce", "Pad thai"],
    "tree nuts": ["Pesto pasta"],
    dairy: ["Mac and cheese", "Pizza", "Pancakes", "Tomato soup and grilled cheese"],
    lactose: ["Mac and cheese"],
    eggs: ["Eggs and toast", "Pancakes", "Spaghetti and meatballs"],
    gluten: ["Burgers", "Burritos", "Hot dogs", "Ramen", "Eggs and toast", "Tomato soup and grilled cheese"],
    fish: ["Salmon and potatoes"],
    shellfish: ["Shrimp tacos"],
    seafood: ["Salmon and potatoes", "Shrimp tacos"],
    soy: ["Stir-fry", "Ramen"],
    sesame: ["Hummus plate"],
    pork: ["Hot dogs"],
    beef: ["Burgers", "Hot dogs", "Spaghetti and meatballs", "Tacos", "Burritos"],
    "spicy food": ["Curry"],
    mushrooms: ["Mushroom risotto"],
    olives: ["Olive pizza"],
    kiwi: ["Kiwi and yogurt"],
  };
  for (const [word, plates] of Object.entries(unsafe)) {
    test(word, () => {
      expect(plates.filter((p) => isSafe(p, avoiding(word)))).toEqual([]);
      expect(isSafe("Chicken and rice", avoiding(word))).toBe(true);
    });
  }
});
