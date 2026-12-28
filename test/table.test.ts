// What goes on the table: allergies, the freezer pull, and the lines he has ready.
import { describe, expect, test } from "bun:test";
import { PLATES } from "../public/setup.js";
import { cannedAnswer, isSafe, VARIANTS } from "../lib/billy";
import { openFoods } from "../lib/foods";
import fixture from "./foods.fixture.json";
import { makeDinner } from "../lib/dinner";
import { blankVisit, type Profile } from "../lib/store";
import { kitchen, visitor, gateway, eat } from "./helpers";

const avoiding = (...words: string[]): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: words, nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
});
const seatedVisit = (p: Profile) => ({ ...blankVisit(), profile: p, day: "2026-12-28" });
const pullOf = (plate: string, p = avoiding()) => makeDinner(plate, seatedVisit(p)).pull;
const NEUTRAL = "what you froze for it";

describe("the freezer pull", () => {
  test("only names what the plate says", () => {
    expect(pullOf("Spaghetti")).not.toContain("meatball");
    expect(pullOf("Spaghetti and meatballs")).toBe("the ground beef");
    expect(pullOf("Big salad")).toBe("the bread");
    expect(pullOf("Mystery supper")).toBe(NEUTRAL);
    for (const [plate] of PLATES) expect(pullOf(plate!)).not.toBe(NEUTRAL);
  });
  test("goes neutral when the pull itself breaks a rule", () => {
    expect(pullOf("Turkey burger night", avoiding("patty"))).toBe(NEUTRAL);
  });
});

describe("filter gaps", () => {
  test("seafood on a plate is off for fish and for shellfish", () => {
    expect(isSafe("Seafood stew", avoiding("fish"))).toBe(false);
    expect(isSafe("Seafood stew", avoiding("shellfish"))).toBe(false);
  });
  for (const [one, many] of [["sandwich", "sandwiches"], ["curry", "curries"], ["anchovy", "anchovies"], ["cherry", "cherries"], ["radish", "radishes"]]) {
    test(`${one} and ${many} are the same`, () => {
      expect(isSafe(`${many} plate`, avoiding(one!))).toBe(false);
      expect(isSafe(`${one} plate`, avoiding(many!))).toBe(false);
    });
  }
  test("stir-fry, teriyaki and soy sauce count as gluten", () => {
    for (const p of ["Stir-fry", "Teriyaki bowl", "Rice with soy sauce"])
      expect(isSafe(p, avoiding("gluten"))).toBe(false);
  });

  const family = {
    name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Jo", kind: "kid", nevers: ["fish"] }],
    plates: ["Tacos", "Fish tacos"], allergies: ["dairy"], tz: "UTC",
  };
  test("«nah» is filtered for the whole table, names the rule and offers another", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", { profile: family });
    await v.post("/api/bell", { at: "16:00" });
    const fish = (await v.say("nah, fish tacos")).body;
    expect(fish.say).toContain("Jo");
    expect(fish.say).toContain("fish");
    expect(fish.say).toContain("tacos");
    expect(fish.state.dinner.plate).toBe("Tacos");
    const dairy = (await v.say("nah, mac and cheese")).body;
    expect(dairy.say).toContain("dairy");
    expect(dairy.state.dinner.plate).toBe("Tacos");
  });

  test("an allergy he does not know: match by name, say check the label, never say safe", async () => {
    expect(isSafe("Kiwi bowl", avoiding("kiwi"))).toBe(false);
    for (const nevers of [["kiwi"], ["kiwi", "mushrooms"]]) {
      const v = visitor(kitchen().app);
      await v.post("/api/profile", { profile: { ...family, allergies: nevers, plates: ["Tomato soup and grilled cheese"] } });
      const { body } = await v.post("/api/bell", { at: "16:00" });
      expect(body.say.toLowerCase()).toContain("check the label");
      expect(body.state.dinner.because.toLowerCase()).toContain("check the label");
      expect(body.say + body.state.dinner.because).not.toMatch(/\bsafe\b/i);
      const swap = (await v.say("nah, burgers")).body;
      expect(swap.say.toLowerCase()).toContain("check the label");
      expect(swap.state.dinner.because.toLowerCase()).toContain("check the label");
    }
  });

  test("a word he does not understand: no dinner by himself, he asks", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", { profile: { ...family, allergies: ["a very long and unusual allergen name here"] } });
    const { body } = await v.post("/api/bell", { at: "16:00" });
    expect(body.say).toContain("I don't know");
    expect(body.say).toContain("What can you eat?");
    expect(body.state.dinner).toBeNull();
    expect(body.state.missing ?? null).toBeNull();
  });
});

describe("lines with variants", () => {
  test("picked by day and turn, the same every time", () => {
    const said = new Set<string>();
    for (let day = 1; day <= 9; day++) {
      const visit = { ...blankVisit(), day: `2026-12-0${day}` };
      const say = cannedAnswer("hello", visit, openFoods(fixture)).say;
      expect(cannedAnswer("hello", visit, openFoods(fixture)).say).toBe(say);
      said.add(say);
    }
    expect(said.size).toBe(VARIANTS.chat.length);
  });
  test("coder jokes are a third at most", () => {
    const all = Object.values(VARIANTS).flat();
    const coder = all.filter((l) => /typing|build|deploy|keyboard|merge|patched/i.test(l));
    expect(coder.length * 3).toBeLessThanOrEqual(all.length);
  });
  test("every line fits the voice", () => {
    for (const l of Object.values(VARIANTS).flat())
      expect(l.replace("NAME", "x".repeat(30)).replace("PLATE", "tomato soup and grilled cheese").replace("PULL", NEUTRAL).length).toBeLessThan(146);
  });
});
