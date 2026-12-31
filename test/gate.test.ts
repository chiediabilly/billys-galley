// One gate: a plate that has a recipe is judged by every ingredient, wherever a plate can appear.
import { describe, expect, test } from "bun:test";
import { chooseDinner, makeDinner, platesFor, ring, vet } from "../lib/dinner";
import { words as message } from "../lib/push";
import { judge, judgeDinner, RECIPES, type Recipe } from "../lib/recipes";
import { blankVisit, type Profile, type Visit } from "../lib/store";
import { gateway, kitchen, visitor } from "./helpers";

const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const visit = (p: Profile, over: Partial<Visit> = {}): Visit => ({ ...blankVisit(), profile: p, day: "2026-12-28", ...over });

// What each allergen is in, written out here and not taken from the code under test (pantry names as bought).
const BUNS = ["hamburger buns", "hot dog buns"];
const PASTA = ["pasta", "spaghetti", "ramen noodles", "gnocchi"];
const CHEESE = ["parmesan", "mozzarella", "cheddar", "feta", "ricotta", "pesto"];
const LINKS = ["sausages", "hot dogs"];
const MILK = [...CHEESE, ...BUNS, ...LINKS, "milk", "butter", "plain yogurt", "sour cream", "pancake batter", "crusty bread", "sandwich bread", "breadcrumbs"];
const GLUTEN = [...PASTA, ...BUNS, ...LINKS, "crusty bread", "sandwich bread", "breadcrumbs", "flour", "flour tortillas", "pita breads", "couscous", "pancake batter", "soy sauce", "vegetable broth"];
const NUTS = ["pesto", "walnuts", "peanut butter"];
const PORK = ["bacon", "sausages", "hot dogs", "boneless pork chops"];
const IN: Record<string, string[]> = {
  cheese: CHEESE, dairy: MILK, milk: MILK, lactose: MILK, gluten: GLUTEN, wheat: GLUTEN,
  nuts: NUTS, "tree nuts": NUTS, peanuts: ["peanut butter"],
  egg: ["eggs", "mayonnaise", "pancake batter", ...PASTA, ...BUNS],
  fish: ["salmon fillets", "white fish fillets", "canned tuna, drained", "curry sauce"],
  shellfish: ["peeled shrimp", "curry sauce"], shrimp: ["peeled shrimp", "curry sauce"],
  soy: ["soy sauce", "firm tofu"], sesame: ["sesame oil", "hummus", ...BUNS],
  mustard: ["mustard", "mayonnaise", ...LINKS], celery: ["vegetable broth", ...LINKS], pork: PORK,
  meat: [...PORK, "chicken breast", "boneless chicken thighs", "ground beef", "ground turkey"],
};
const holds = (r: Recipe, word: string) => r.ingredients.some((i) => IN[word]!.includes(i.as));
const byName = (plate: string) => RECIPES.filter((r) => [r.name, ...(r.also ?? [])].some((n) => n.toLowerCase() === plate.toLowerCase()));
/** Offered and unsafe: every recipe that name could mean holds the allergen. */
const bad = (plate: string, word: string) => byName(plate).length > 0 && byName(plate).every((r) => holds(r, word));
const NAMES = RECIPES.flatMap((r) => [r.name, ...(r.also ?? [])]);

describe("every allergen against every recipe on every path", () => {
  test("nothing offered", () => {
    const offered: string[] = [];
    for (const word of Object.keys(IN)) {
      const p = profile({ allergies: [word] });
      const look = (path: string, plate: string | null | undefined) => { if (plate && bad(plate, word)) offered.push(`${word} · ${path} · ${plate}`); };
      for (const name of NAMES) {
        if (bad(name, word)) expect(judge(name, p).rule).not.toBeNull();
        const v = visit(profile({ allergies: [word], plates: [name] }), {
          nahs: [{ day: "2026-12-21", kinds: ["Monday"], refused: name, wanted: name }],
        });
        const d = chooseDinner(v, 16 * 60);
        look("chosen", d?.plate);
        look("crossed", d?.crossed);
        for (const plate of platesFor(v)) look("offered", plate);
        const nah = d && d.because.match(/nah to (.+?) and wanted/)?.[1];
        look("remembered", nah);
        const stale = visit(p, { dinner: makeDinner(name, visit(profile())) });
        vet(stale);
        look("stored", stale.dinner?.plate);
        const rung = visit(p, { dinner: makeDinner(name, visit(profile())) });
        ring("dinner", rung, 16 * 60);
        look("rung", rung.dinner?.plate);
      }
      const v = visit(p);
      for (let n = 1; n <= 60; n++) {
        v.day = new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10);
        look("over two months", chooseDinner(v, 16 * 60)?.plate);
      }
    }
    expect(offered).toEqual([]);
  }, 30_000);

  test("asked for by name, through the kitchen: refused with what is in it", async () => {
    const offered: string[] = [];
    for (const word of Object.keys(IN)) {
      for (const r of RECIPES.filter((x) => holds(x, word))) {
        const chat = [JSON.stringify({ act: "dinner", plate: r.name, lines: [], mood: "taking", say: "Done." })];
        const g = gateway({ chat });
        const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
        await v.post("/api/profile", { profile: profile({ allergies: [word] }) });
        const { say, state } = (await v.say(`nah, ${r.name}`)).body;
        if (state.dinner && bad(state.dinner.plate, word)) offered.push(`${word} · asked · ${r.name}`);
        if (!/^(Check the label\. )?No /.test(say)) offered.push(`${word} · not refused · ${r.name}: ${say}`);
        const next = say.match(/How about (.+?)\?/)?.[1];
        if (next && bad(next, word)) offered.push(`${word} · in the refusal · ${next}`);
      }
    }
    expect(offered).toEqual([]);
  }, 60_000);
});

describe("broken is not the same as no recipe", () => {
  const egg = profile({ allergies: ["eggs"] });
  test("the verdict says what is in it", () => {
    expect(judge("Mystery supper", egg)).toEqual({ rule: null, within: null, unsure: true });
    expect(judge("Turkey burgers", profile({ nevers: ["mayonnaise"] })).within).toBe("mayonnaise");
    expect(judge("Burgers", egg).rule?.word).toBe("eggs");
  });
  test("nothing passes: he asks what they can eat", () => {
    const p = profile({ allergies: ["meat", "gluten", "dairy", "egg", "fish", "shellfish", "soy"], nevers: ["beans", "chickpeas", "rice", "potatoes", "lentils", "quinoa", "cornmeal", "tomatoes", "peas", "lettuce", "fruit"] });
    const v = visit(p);
    expect(chooseDinner(v, 16 * 60)).toBeNull();
    expect(ring("dinner", v, 16 * 60).say).toContain("what you can eat");
  });
  test("a ticket that now breaks a rule never reaches the phone", () => {
    const v = visit(egg, { dinner: makeDinner("Burgers", visit(profile())) });
    expect(judgeDinner(v.dinner!, egg).rule).not.toBeNull();
    vet(v);
    for (let n = 0; n < 6; n++) expect(message({ kind: "dinner", again: false }, v, n)).not.toMatch(/burger|patt|beef/i);
  });
});

describe("eating it", () => {
  test("logs the recipe's own plate from the table, no brain", async () => {
    const g = gateway({});
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.post("/api/profile", { profile: profile({ plates: ["Burgers"] }) });
    await v.post("/api/bell", { at: "16:00" });
    const out = (await v.post("/api/claim", {})).body;
    expect(g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toEqual([]);
    const line = out.state.check.lines.at(-1);
    expect(line.what).toBe("Burgers");
    expect(line.kcal).toBeGreaterThan(400);
  });
});

describe("the chef's list", () => {
  const of = (name: string) => RECIPES.find((r) => r.name === name)!;
  const has = (name: string, as: string) => of(name).ingredients.some((i) => i.as === as);
  test("thickener, binder, the name on pita, the pull", () => {
    expect(of("Mac and cheese").ingredients.find((i) => i.as === "flour")?.g).toBe(30);
    expect(of("Mac and cheese").steps.join(" ")).toMatch(/butter.*flour.*milk/is);
    expect(has("Bean burgers", "breadcrumbs")).toBe(true);
    expect(of("Bean burgers").steps.join(" ")).toContain("No egg");
    expect(has("Pork chops with apple and cabbage", "apples")).toBe(true);
    expect(makeDinner("Pizza", visit(profile())).plate).toBe("Pita pizza");
    for (const name of ["Spaghetti and meatballs", "Spaghetti with meat sauce"]) expect(of(name).pull).toBe("the ground beef");
    expect(of("Turkey chili").pull).toBe("the ground turkey");
  });
  test("rice on has water", () => {
    for (const r of RECIPES) for (const s of r.steps) if (/^Rice on/.test(s)) expect(s).toContain("water");
  });
});

test("the plain name of any ingredient is enough", () => {
  const through = RECIPES.flatMap((r) => r.ingredients.filter((i) => !judge(r.name, profile({ nevers: [i.as.split(",")[0]!] })).rule).map((i) => `${r.name}: ${i.as}`));
  expect(through).toEqual([]);
});
