// Setup and the demo survive a dropped line; nine ordinary allergy answers are understood.
import { describe, expect, test } from "bun:test";
import { blocks, realAllergy, understood } from "../lib/allergens";
import { barred, judge } from "../lib/recipes";

const table = (word: string) =>
  ({ name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [word], nevers: [], dinnerAt: "16:00" }) as any;
const out = (word: string, food: string) => barred(judge(food, table(word)));
const read = (name: string) => Bun.file(new URL(`../public/${name}`, import.meta.url)).text();

describe("ordinary answers", () => {
  test("no allergy, said four ways", () => {
    for (const word of ["nope", "Nope.", "non ho allergie", "Non ho allergia", "nka", "NKA", "n.k.a.", "-", "—", " - "])
      expect([word, understood(word), realAllergy(word), blocks(word, true).length]).toEqual([word, true, false, 0]);
  });
  const FAMILY: Record<string, string[]> = {
    "sesame seeds": ["hummus"], "sesame seed": ["tahini"],
    "egg whites": ["meringue", "mayonnaise"], "egg white": ["omelette"],
    "cow's milk": ["cheese", "butter"], "cow’s milk": ["yogurt"], "cows milk": ["cheese"], "cow milk": ["cheese"],
    "latte e uova": ["cheese", "omelette"], "uova e latte": ["cheese", "omelette"],
    "sono celiaco": ["bread", "spaghetti"], "sono celiaca": ["bread"],
  };
  for (const [word, foods] of Object.entries(FAMILY))
    test(`«${word}» is understood and keeps its family off`, () => {
      expect(understood(word)).toBe(true);
      for (const food of foods) expect([food, out(word, food)]).toEqual([food, true]);
      expect(out(word, "grilled chicken and rice")).toBe(false);
    });
  test("«no nuts» stays a nut allergy", () => {
    expect([realAllergy("no nuts"), understood("no nuts"), out("no nuts", "walnut")]).toEqual([true, true, true]);
  });
  test("any other unknown word stays shut", () => {
    for (const word of ["--x", "- zorblium", "nope zorblium", "sono", "sono zorblium", "e", "vitamin e", "latte e zorblium", "seeds", "whites", "cow", "non ho zorblium"])
      expect([word, understood(word)]).toEqual([word, false]);
  });
});

// The page itself is walked in WebKit; these hold the order of things.
describe("a save that fails", () => {
  test("the draft goes and setup closes only after the save said yes", async () => {
    const js = await read("setup.js");
    const finish = js.slice(js.indexOf("async function finish"), js.indexOf("el.append(form);", js.indexOf("async function finish")));
    expect(finish.indexOf("await Promise.resolve(onDone(result))")).toBeGreaterThan(0);
    expect(finish.indexOf("removeItem(DRAFT_KEY)")).toBeGreaterThan(finish.indexOf("await Promise.resolve(onDone(result))"));
    const app = await read("app.js");
    const done = app.slice(app.indexOf("onDone: async (profile)"), app.indexOf("addMessages();", app.indexOf("onDone: async (profile)")));
    expect(done.indexOf('keep.set(WELCOMED, "1")')).toBeGreaterThan(done.indexOf("if (!saved) return false;"));
    expect(done.indexOf("closeTable()")).toBeGreaterThan(done.indexOf("if (!saved) return false;"));
  });
});

describe("a demo started with the line down", () => {
  test("Skip starts it again", async () => {
    expect(await read("judge.js")).toContain('if (dead) return void enter("again");');
  });
});
