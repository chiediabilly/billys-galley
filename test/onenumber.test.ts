// After a food or a fix, exactly one calorie amount is said: the check's own.
import { describe, expect, test } from "bun:test";
import { oneNumber, withNumber } from "../lib/character";
import { prompt } from "../lib/billy";
import { blankVisit } from "../lib/store";
import { kitchen, visitor, gateway, eat } from "./helpers";

const amounts = (s: string) => s.match(/\b(?:400|415|420|380|300|sixteen|four hundred|hundred|calories|kcal)\b/gi) ?? [];

describe("one number", () => {
  test("the one seen live", () => {
    const out = withNumber("A whole plate of it, about 415. Eat it while it's still in the room. About 400.", 400);
    expect(out).toBe("A whole plate of it, about 400. Eat it while it's still in the room.");
  });

  for (const say of [
    "Burrito. That's 415 calories of ambition. About 400.",
    "Burrito. Four hundred and fifteen, give or take. About 400.",
    "About 420. Burrito, roughly four hundred, a classic.",
    "Burrito, 380 to 420 calories. Bold.",
    "Burrito. Call it four hundred. It's got a zip code. 400.",
    "Burrito. Somewhere near 415 calories of trouble, pal.",
    "Burrito, about four hundred. Fine. That's about 415 on the books.",
  ]) {
    test(`«${say}»`, () => {
      const out = withNumber(say, 400);
      expect(out).toContain("Burrito");
      expect(amounts(out)).toEqual(["400"]);
      expect(out).not.toMatch(/(^|[.!?] )(of|give|to)\b|,\s*[.!?]|\bnear of\b|\bnear\./i);
    });
  }

  test("several foods: every part goes, the total is said once", () => {
    const out = withNumber("Burger's about 550, fries about 300. Big day.", 850, false);
    expect(out.match(/\d+/g)).toEqual(["850"]);
    expect(out).toContain("Big day.");
  });

  test("counts, times, years and jokes stay", () => {
    for (const keep of [
      "Three meatballs. Very formal.",
      "Toasted both sides. Four years of college.",
      "Since 1998 I ain't seen that.",
      "Tampa, ninety-eight, forty pounds of ham.",
      "See you at 4:00, in 20 minutes.",
      "Fifty meatballs, a hundred percent.",
    ]) expect(oneNumber(keep, 400)).toEqual({ say: keep, said: false });
  });

  test("a part of it that has no total is not said at all", () => {
    expect(oneNumber("Burger, about 550. And the eggplant thing.", null).say).toBe("Burger. And the eggplant thing.");
  });

  test("through the server: a food, several foods and a fix", async () => {
    const two = eat({
      lines: [{ who: "you", what: "burger", kcal: 550, protein: 30, carbs: 40, fat: 30 }, { who: "you", what: "fries", kcal: 300, protein: 4, carbs: 40, fat: 15 }],
      say: "Burger, about 550. Fries, three hundred calories. Bold.",
    });
    const fix = JSON.stringify({ act: "fix", lines: [], factor: 0.5, id: 1, mood: "taking", say: "Half. 275 calories now, about 300. Fixed." });
    const g = gateway({ chat: [two, fix] });
    const k = kitchen({ env: g.env, fetch: g.fake });
    const v = visitor(k.app);
    expect((await v.say("a burger and fries")).body.say).toStartWith("Burger. Fries. Bold. About 850.");
    const out = (await v.say("half the burger")).body;
    expect(out.say.match(/\d+/g)).toEqual([String(out.state.check.lines[0].kcal)]);
  });

  test("the brain is asked to be short", () => {
    expect(prompt(blankVisit(), "12:00")).toContain("two short sentences at most, under 100 characters");
  });
});
