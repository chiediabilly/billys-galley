// From the last trial: a next-to-nothing food gets no other amount, and no word about eating less.
import { describe, expect, test } from "bun:test";
import { dropBanned, withNumber } from "../lib/character";

describe("next to nothing", () => {
  test("no other amount is said, in words or digits", () => {
    for (const say of [
      "Celery. About 100 grams, sixteen calories.",
      "Celery, roughly a hundred grams. Reason's your business.",
      "Celery. Sixteen calories of crunch.",
      "Celery. 100g, 16 kcal.",
      "Celery. That's maybe twenty five calories.",
      "Celery, about twenty.",
    ]) {
      const out = withNumber(say, 0);
      expect(out).toContain("Celery");
      expect(out).toMatch(/next to nothing/i);
      expect(out).not.toMatch(/\d|gram|calorie|kcal|sixteen|hundred|twenty/i);
    }
  });

  test("words that are not amounts stay", () => {
    expect(withNumber("Celery. One stalk, two ideas.", 0)).toBe("Celery. One stalk, two ideas. Next to nothing.");
  });

  test("he never says to eat less", () => {
    for (const s of ["Don't make it a meal.", "Go easy on those.", "Eat less of it.", "Cut back, pal."])
      expect(dropBanned(`Celery. ${s}`)).toBe("Celery.");
  });
});
