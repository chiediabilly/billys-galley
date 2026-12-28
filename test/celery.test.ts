// From the last trial: a next-to-nothing food gets no other amount, and no word about eating less.
import { describe, expect, test } from "bun:test";
import { dropBanned, noNumbers } from "../lib/character";

describe("no numbers out loud", () => {
  test("no amount is said, in words or digits", () => {
    for (const say of [
      "Celery. About 100 grams, sixteen calories.",
      "Celery, roughly a hundred grams. Reason's your business.",
      "Celery. Sixteen calories of crunch.",
      "Celery. 100g, 16 kcal.",
      "Celery. That's maybe twenty five calories.",
      "Celery. Lotta protein in that.",
    ]) expect(noNumbers(say)).not.toMatch(/\d|gram|calorie|kcal|protein|sixteen|hundred|twenty/i);
  });

  test("words that are not amounts stay", () => {
    expect(noNumbers("Celery. One stalk, two ideas.")).toBe("Celery. One stalk, two ideas.");
  });

  test("he never says to eat less", () => {
    for (const s of ["Don't make it a meal.", "Go easy on those.", "Eat less of it.", "Cut back, pal."])
      expect(dropBanned(`Celery. ${s}`)).toBe("Celery.");
  });
});
