// Piece Y4: a filling dinner on an empty day, a refusal that stays with the hand, fresh after a hot
// breakfast, and no other alphabet reading as «no allergies».
import { describe, expect, test } from "bun:test";
import { blocks, listed, understood } from "../lib/allergens";
import { BITES, nextBite, ranked } from "../lib/bites";
import { chooseDinner } from "../lib/dinner";
import { figures, recipeNamed } from "../lib/recipes";
import { blankVisit, type Line, type Profile, type Visit } from "../lib/store";

const line = (over: Partial<Line> = {}): Line => ({
  id: 1, at: "08:00", who: "you", what: "toast", kcal: 200, was: null, protein: 5, carbs: 30, fat: 5, fiber: 2, ...over,
});
const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const day = (lines: Line[] = [], over: Partial<Visit> = {}): Visit => ({ ...blankVisit(), day: "2026-12-28", lines, ...over });
const on = (n: number, lines: Line[] = [], over: Partial<Visit> = {}) =>
  day(lines, { day: `2026-12-${String(n).padStart(2, "0")}`, ...over });

const fumes = () => [
  line({ at: "05:42", what: "coffee with milk", kcal: 15, protein: 1, carbs: 1, fat: 1, fiber: 0 }),
  line({ id: 2, at: "13:30", what: "two forkfuls of egg", kcal: 45, protein: 4, carbs: 0, fat: 3, fiber: 0 }),
  line({ id: 3, at: "14:00", what: "a yogurt", kcal: 90, protein: 5, carbs: 7, fat: 5, fiber: 0 }),
  line({ id: 4, at: "15:00", what: "a ham sandwich", kcal: 300, protein: 16, carbs: 30, fat: 12, fiber: 2 }),
];
const plateOf = (v: Visit) => figures(recipeNamed(chooseDinner(v, 16 * 60)!.recipe!)!);

describe("dinner on an empty day", () => {
  const filling = (v: Visit) => {
    const f = plateOf(v);
    expect(f.protein).toBeGreaterThanOrEqual(30);
    expect(f.kcal).toBeGreaterThanOrEqual(550);
  };
  test("is filling on any day of the month, with and without a profile", () => {
    for (let n = 1; n <= 28; n++) {
      filling(on(n, fumes()));
      filling(on(n, [], { profile: profile() }));
    }
  });
  test("a liked list of light plates does not make it light", () => {
    filling(on(28, fumes(), { profile: profile({ plates: ["Ramen", "Bean soup"] }) }));
  });
  test("a liked plate that is filling is the one", () => {
    const d = chooseDinner(on(28, fumes(), { profile: profile({ plates: ["Ramen", "Burgers"] }) }), 16 * 60)!;
    expect(d.plate).toBe("Burgers");
  });
  test("a table with no big plate still gets dinner", () => {
    const v = on(28, fumes(), { profile: profile({ allergies: ["meat", "fish", "soy", "dairy"] }) });
    expect(chooseDinner(v, 16 * 60)).not.toBeNull();
  });
});

describe("«I don't have that» stays with what is in their hand", () => {
  const yogurt = () => day([line({ at: "14:00", what: "a yogurt", kcal: 90, protein: 5, carbs: 7, fat: 5, fiber: 0 })]);
  test("another thing for the yogurt, twice over", () => {
    const refused = ["pumpkin seeds"];
    for (let i = 0; i < 3; i++) {
      const bite = nextBite(yogurt(), 14 * 60 + 5, { refused })!;
      expect(bite.on).toContain("yogurt");
      refused.push(bite.name);
    }
  });
  test("said two hours later, it is still about the yogurt", () => {
    expect(nextBite(yogurt(), 16 * 60 + 15, { refused: ["pumpkin seeds"] })!.on).toContain("yogurt");
  });
  test("honey and oats is one of them", () => {
    expect(ranked(yogurt(), 14 * 60 + 5, { refused: ["pumpkin seeds"] }).map((b) => b.name)).toContain("honey and oats");
  });
  test("nothing nobody eats alone from the can", () => {
    for (const name of ["a can of beans", "a can of lentils"]) expect(BITES.map((b) => b.name)).not.toContain(name);
    for (const b of BITES) {
      if (/^(beans|lentils|chickpeas)$/.test(b.of[0]![0]) && b.of.length === 1) expect(b.name).toContain(" with ");
    }
  });
});

describe("after bacon, eggs and toast", () => {
  test("something fresh", () => {
    const what = ["two eggs", "bacon", "toast"];
    for (let n = 1; n <= 28; n++) {
      const v = on(n, what.map((w, i) => line({ id: i + 1, what: w, kcal: 150, protein: 8, carbs: 10, fat: 8 })));
      expect(nextBite(v, 8 * 60 + 5)!.name).toMatch(/orange|apple|mandarin|kiwi|pear|banana|berr/);
    }
  });
});

describe("the phrase fits the thing", () => {
  test("cottage cheese is some of it, never «the»", () => {
    for (const b of BITES) expect(b.name).not.toMatch(/^(the|cottage cheese)\b/);
  });
});

describe("«none» in another alphabet", () => {
  test.each(["No 花生", "no арахис", "No 🥜", "🥜", "none ✓ 花生", "eggs, арахис"])("%s is a word he does not know", (said) => {
    expect(understood(said)).toBe(false);
    expect(listed(said)).toBe(false);
  });
  test.each(["none", " No. ", "n/a", "no allergies!", "(nessuna)", "«niente»", "nothing…"])("%s means none", (said) => {
    expect(understood(said)).toBe(true);
    expect(blocks(said, true)).toEqual([]);
  });
});

describe("a long box of words", () => {
  test("is read in no time, again and again", () => {
    const long = (i: number) => `${"q ".repeat(130)}${"abcdefghijkl"[i]}`;
    const v = day([line()], { profile: profile({ allergies: Array.from({ length: 12 }, (_, i) => long(i)) }) });
    const began = performance.now();
    for (let i = 0; i < 20; i++) { understood(long(i % 12)); ranked(v, 14 * 60); }
    expect(performance.now() - began).toBeLessThan(300);
  });
});
