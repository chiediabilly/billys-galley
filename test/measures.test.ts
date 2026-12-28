// What the hidden key showed: small measures, weights in words, whole sandwiches, fillings, food said alone.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { openFoods } from "../lib/foods";
import { counted, parseAnswer } from "../lib/billy";
import table from "../data/foods.json";
import house from "../data/house.json";
import { kitchen, visitor, gateway } from "./helpers";

const foods = openFoods(table as any, house as any);
const read = (what: string, how: object) => counted({ who: "you", what, how: { amount: null, unit: null, size: null, ...how } as any }, foods);
const between = (n: number | null, low: number, high: number) => {
  expect(n).toBeGreaterThanOrEqual(low);
  expect(n).toBeLessThanOrEqual(high);
};

describe("food said alone is food", () => {
  const real = join(import.meta.dir, "..", "data", "foods.json");
  const asked = JSON.stringify({ act: "chat", lines: [], mood: "suspicious", say: "Name or dinner order? I can't tell." });
  const tell = async (said: string) => {
    const g = gateway({ chat: [asked] });
    const v = visitor(kitchen({ env: { ...g.env, BILLY_FOODS: real }, fetch: g.fake }).app);
    return (await v.say(said)).body;
  };
  for (const said of ["Meatloaf.", "I had meatloaf", "meatloaf"]) {
    test(said, async () => {
      const body = await tell(said);
      expect(body.state.check.lines.map((l: any) => l.what.toLowerCase())).toEqual(["meatloaf"]);
      expect(body.say).not.toContain("can't tell");
    });
  }
  for (const said of ["meatloaf?", "Thanks Billy", "no meatloaf"]) {
    test(`«${said}» stays talk`, async () => expect((await tell(said)).state.check.lines).toEqual([]));
  }
});

describe("small measures and units nobody knows", () => {
  test("a forkful is not a plate", () => between(read("two forkfuls of my kid's spaghetti", { food: "spaghetti", amount: 2, unit: "forkful" }).kcal, 35, 90));
  test("an unweighable unit never multiplies plates", () => {
    const one = read("lasagna", { food: "lasagna" }).kcal!;
    expect(read("three trays of lasagna", { food: "lasagna", amount: 3, unit: "tray" }).kcal).toBe(one);
    const unknown = read("zorblat", { food: "zorblat", kind: "other" }).kcal!;
    expect(read("four thingies of zorblat", { food: "zorblat", kind: "other", amount: 4, unit: "thingy" }).kcal).toBe(unknown);
  });
});

describe("a sandwich is a whole sandwich", () => {
  const thin = (filling: string) => [{ food: "bread", amount: 1, unit: "slice" }, { food: filling, amount: 1, unit: "slice" }];
  test("turkey, from thin parts", () => between(read("a turkey sandwich", { food: "turkey sandwich", parts: thin("turkey") }).kcal, 280, 450));
  test("prosciutto panino, from thin parts", () => between(read("a prosciutto panino", { food: "panino", parts: thin("prosciutto") }).kcal, 320, 500));
  test("a sandwich with no name of ours", () => between(read("a bresaola sandwich", { food: "bresaola sandwich", parts: thin("bresaola") }).kcal, 230, 450));
  test("parts they listed are theirs", () => {
    between(read("a sandwich with one slice of bread and one slice of ham", { food: "sandwich", parts: thin("ham") }).kcal, 80, 170);
  });
});

describe("what is in it is added", () => {
  test("piadina, the brain gave the bare one", () => between(read("a piadina with prosciutto and squacquerone", { food: "piadina" }).kcal, 470, 650));
  test("a filling with no name in the table counts by its kind", () => {
    const bare = read("a piadina with prosciutto", { food: "piadina" }).kcal!;
    between(read("a piadina with prosciutto and zorblat", { food: "piadina" }).kcal! - bare, 40, 180);
    const parts = [{ food: "piadina" }, { food: "prosciutto" }, { food: "zorblat", kind: "cheese" }];
    between(read("a piadina with prosciutto and zorblat", { food: "piadina", parts }).kcal! - bare, 55, 180);
  });
  test("parts already counted are not counted twice", () => {
    const parts = [{ food: "piadina" }, { food: "prosciutto" }, { food: "squacquerone" }];
    between(read("a piadina with prosciutto and squacquerone", { food: "piadina", parts }).kcal, 470, 650);
  });
  test("toast, wrap, pizza", () => {
    between(read("a toast with ham and cheese", { food: "toast" }).kcal, 330, 500);
    between(read("a wrap with chicken and cheese", { food: "wrap" }).kcal, 330, 520);
    between(read("a pizza with sausage and mushrooms", { food: "pizza" }).kcal, 900, 1150);
    between(read("a slice of pizza with nduja", { food: "pizza", amount: 1, unit: "slice" }).kcal, 300, 420);
  });
  test("the model's «wrap» inside a wrap is the tortilla, not a second filled wrap", () => {
    const parts = [{ food: "wrap" }, { food: "chicken" }, { food: "soft cheese", kind: "cheese" }];
    between(read("a wrap with chicken and a soft cheese", { food: "wrap", parts }).kcal, 300, 520);
  });
  test("a drink beside it or company is not a filling", () => {
    const bare = read("a pizza", { food: "pizza" }).kcal!;
    expect(read("a pizza with friends", { food: "pizza" }).kcal).toBe(bare);
    expect(read("a pizza with a coke", { food: "pizza" }).kcal).toBe(bare);
  });
  test("the brain's parts keep their kind", () => {
    const answer = parseAnswer(JSON.stringify({ act: "eat", say: "Got it.", lines: [{ who: "you", what: "a piadina with zorblat", food: "piadina", parts: [{ food: "piadina" }, { food: "zorblat", kind: "cheese" }] }] }), foods);
    expect(answer.lines[0]!.how!.parts![1]!.kind).toBe("cheese");
    between(answer.lines[0]!.kcal, 380, 500);
  });
});
