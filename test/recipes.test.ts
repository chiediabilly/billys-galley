// Dinner from real recipes: the file, the filter on every ingredient, the pick, the ticket.
import { describe, expect, test } from "bun:test";
import { PLATES } from "../public/setup.js";
import { dinnerHTML, recipeSheetHTML } from "../public/check.js";
import { chooseDinner, makeDinner } from "../lib/dinner";
import { balance, cardFor, checkRecipes, figures, matchRecipe, RECIPES, recipeQuestion, recipeRule } from "../lib/recipes";
import { blankVisit, type Profile, type Visit } from "../lib/store";
import { kitchen, visitor, gateway, eat } from "./helpers";

const person = (name: string, kind: "me" | "adult" | "kid" = "adult") => ({ name, kind, nevers: [] as string[] });
const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [person("Sam", "me")], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const visit = (p = profile(), over: Partial<Visit> = {}): Visit => ({ ...blankVisit(), profile: p, day: "2026-12-28", ...over });
const day = (n: number) => new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10);
const recipe = (name: string) => RECIPES.find((r) => r.name === name)!;
const without = (word: string) => RECIPES.filter((r) => !recipeRule(r, profile({ allergies: [word] })));

describe("the recipe file", () => {
  test("passes the check", () => expect(checkRecipes()).toEqual([]));
  test("about fifty, half of them quick, enough without each of the big four", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(48);
    expect(RECIPES.filter((r) => r.minutes <= 25).length * 2).toBeGreaterThanOrEqual(RECIPES.length);
    for (const word of ["meat", "dairy", "gluten", "eggs"]) expect(without(word).length).toBeGreaterThanOrEqual(10);
  });
  test("every plate setup offers has one", () => {
    for (const [plate] of PLATES) expect(matchRecipe(plate!, profile())?.name.toLowerCase()).toContain(plate!.toLowerCase());
  });
  test("a plate too big, too small, a food that is not there and chicken with no temperature are refused", () => {
    const r = recipe("Chicken and rice");
    const bad = (over: object) => checkRecipes([{ ...r, ...over }]).join(" ");
    expect(bad({ ingredients: r.ingredients.map((i) => ({ ...i, g: i.g * 3 })) })).toContain("kcal");
    expect(bad({ ingredients: r.ingredients.map((i) => ({ ...i, g: i.g / 5 })) })).toContain("kcal");
    expect(bad({ ingredients: [{ ...r.ingredients[0]!, food: "unobtanium" }] })).toContain("unobtanium");
    expect(bad({ steps: ["Cook it.", "Serve it.", "Eat it."] })).toContain("temperature");
  });
  test("figures come from the table, per plate", () => {
    const f = figures(recipe("Chicken and rice"));
    expect(f.kcal).toBeGreaterThan(400);
    expect(f.protein).toBeGreaterThan(25);
    expect(f.green).toBeGreaterThan(80);
  });
});

describe("allergies and nevers on every ingredient, not the name", () => {
  const off = (name: string, over: Partial<Profile>) => expect(recipeRule(recipe(name), profile(over))).not.toBeNull();
  const fine = (name: string, over: Partial<Profile>) => expect(recipeRule(recipe(name), profile(over))).toBeNull();
  test("what hides in an ingredient", () => {
    off("Ricotta spinach pasta", { allergies: ["tree nuts"] });
    off("Pesto pasta with chicken", { allergies: ["dairy"] });
    off("Pesto pasta with chicken", { allergies: ["tree nuts"] });
    off("Burgers", { allergies: ["eggs"] });
    off("Stir-fry", { allergies: ["gluten"] });
    off("Stir-fry", { allergies: ["soy"] });
    off("Bacon and pea risotto", { nevers: ["pork"] });
    off("Ramen", { nevers: ["mushrooms"] });
    off("Sweet potato and black bean tacos", { table: [person("Sam", "me"), { ...person("Jo", "kid"), nevers: ["avocado"] }] });
  });
  test("cooking oil from olives stops an allergy, not somebody who skips olives", () => {
    fine("Sheet pan chicken thighs", { nevers: ["olives"] });
    off("Sheet pan chicken thighs", { allergies: ["olive"] });
    off("Tuna pasta", { nevers: ["olives"] });
  });
});

describe("the pick", () => {
  const all = (v: Visit) => chooseDinner(v, 16 * 60)!;
  test("fills what the day lacks and says it as food, never a number", () => {
    const beige = { id: 1, at: "12:30", who: "Sam", what: "bagel with cream cheese", kcal: 450, was: null, protein: 30, carbs: 60, fat: 15 };
    const v = visit(profile(), { lines: [beige] });
    expect(balance(v, 16 * 60).short[0]).toBe("green");
    const d = all(v);
    expect(d.because).toMatch(/greens/i);
    expect(d.because).not.toMatch(/\d/);
    expect(figures(matchRecipe(d.plate, v.profile)!).green).toBeGreaterThanOrEqual(150);
    expect(d.pull).toBeTruthy();
  });
  test("a full day is said so", () => {
    const feast = { id: 1, at: "13:00", who: "Sam", what: "feast", kcal: 2400, was: null, protein: 90, carbs: 300, fat: 90 };
    expect(balance(visit(profile(), { lines: [feast] }), 16 * 60).full).toBe(true);
  });
  test("not the same as the last five", () => {
    for (const plates of [[], ["Burgers", "Tacos", "Pizza", "Curry", "Ramen", "Pancakes"]]) {
      const lunch = { id: 1, at: "12:00", who: "Sam", what: "lunch", kcal: 900, was: null, protein: 25, carbs: 100, fat: 35 };
      const v = visit(profile({ plates }), { lines: [lunch] }); // fed: on fumes only the big plates stand
      const had: string[] = [];
      for (let n = 1; n <= 20; n++) {
        v.day = day(n);
        const name = all(v).plate.replace("Pita pizza", "Pizza");
        expect(had.slice(-5)).not.toContain(name);
        had.push(name);
      }
      if (plates.length) expect(had.every((n) => plates.includes(n))).toBe(true);
    }
  });
  test("asked twice the same day, the same answer", () => {
    const v = visit();
    expect(all(v).plate).toBe(all(v).plate);
  });
  test("never anything that breaks a rule, over two months", () => {
    const p = profile({ allergies: ["dairy", "gluten"], nevers: ["pork"] });
    const v = visit(p);
    for (let n = 1; n <= 60; n++) {
      v.day = day(n);
      const found = matchRecipe(all(v).plate, p)!;
      expect(recipeRule(found, p)).toBeNull();
    }
  });
  test("a liked plate whose recipe breaks a rule is not picked", () => {
    const v = visit(profile({ plates: ["Burgers", "Chicken and rice"], allergies: ["eggs"] }));
    for (let n = 1; n <= 8; n++) {
      v.day = day(n);
      expect(all(v).plate).toBe("Chicken and rice");
    }
  });
  test("a named plate gets its recipe, an unknown one stays a name", () => {
    expect(makeDinner("burgers", visit()).recipe).toBe("Burgers");
    expect(makeDinner("a burger", visit()).recipe).toBe("Burgers");
    expect(makeDinner("Mystery supper", visit()).recipe).toBeUndefined();
    expect(makeDinner("burgers", visit(profile({ allergies: ["eggs"] }))).recipe).toBeUndefined();
  });
});

describe("the ticket and the recipe", () => {
  const four = [person("Sam", "me"), person("Robin"), person("Pip", "kid"), person("Dot", "kid")];
  test("amounts follow the people at the table", () => {
    const at = (n: number) => cardFor(makeDinner("Chicken and rice", visit()), profile({ table: four.slice(0, n) }))!;
    expect(at(4).buy).toContain("600 g chicken breast");
    expect(at(2).buy).toContain("300 g chicken breast");
    expect(at(4).buy.join()).toMatch(/300 g rice \(1½ cups\)/);
    expect(at(1).steps.length).toBeGreaterThanOrEqual(3);
    expect(cardFor(makeDinner("Mystery supper", visit()), profile())).toBeNull();
  });
  test("the questions he answers from the recipe", () => {
    for (const q of ["what do I need?", "Billy, what do we need for dinner", "how do I make it?", "how do we cook that", "what's the recipe"])
      expect(recipeQuestion(q)).not.toBeNull();
    for (const q of ["I need a coffee", "how do I make it stop raining", "what do I need to lose"]) expect(recipeQuestion(q)).toBeNull();
  });
  test("ticket: name, why, pull, a tap for the recipe and one for eating it", () => {
    const d = { plate: "Burgers", for: 2, pull: "the patties", because: "why", crossed: null, card: { minutes: 25, for: 2, buy: ["<b>x</b>"], steps: ["one"] } };
    const html = dinnerHTML(d, null);
    for (const has of ['data-do="recipe"', 'data-do="eat"', "Pull this now", "the patties", "why"]) expect(html).toContain(has);
    const sheet = recipeSheetHTML(d);
    expect(sheet).toContain("&lt;b&gt;x");
    expect(sheet).toContain("<ol");
    expect(sheet).toContain('data-do="eat"');
  });

  const atFour = async (app: ReturnType<typeof kitchen>["app"], over: object = {}) => {
    const v = visitor(app);
    await v.post("/api/profile", { profile: { ...profile({ plates: ["Burgers"] }), ...over } });
    await v.post("/api/bell", { at: "16:00" });
    return v;
  };
  test("state carries the recipe; what do I need and how do I make it cost no brain call", async () => {
    const g = gateway({ chat: [eat()] });
    const v = await atFour(kitchen({ env: g.env, fetch: g.fake }).app);
    expect((await v.state()).dinner.card.buy.length).toBeGreaterThan(3);
    const calls = () => g.calls.filter((c) => c.path.endsWith("/v1/messages")).length;
    const before = calls();
    const need = (await v.say("what do I need?")).body;
    expect(need.open).toBe("recipe");
    expect(need.say).toContain("ground beef");
    expect(need.say.length).toBeLessThanOrEqual(160);
    const how = (await v.say("how do I make it?")).body;
    expect(how.open).toBe("recipe");
    expect(how.say).toContain("25 minutes");
    expect(calls()).toBe(before);
  });
  test("«nah, tacos» brings the taco recipe, a new allergy takes an unsafe one away", async () => {
    const v = await atFour(kitchen().app);
    const swap = (await v.say("nah, tacos")).body;
    expect(swap.state.dinner.card.buy.join()).toContain("corn tortillas");
    const after = (await v.post("/api/profile", { profile: profile({ nevers: ["avocado"] }) })).body;
    expect(after.dinner).toBeNull();
  });
});
