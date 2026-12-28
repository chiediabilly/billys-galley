// What the real brain showed on 27/12: a real emergency, a vanished side, a quiz, a lost count, a slice that weighed a plate.
import { describe, expect, test } from "bun:test";
import { LINES, cannedAnswer, prompt } from "../lib/billy";
import { emergency } from "../lib/character";
import { blankVisit } from "../lib/store";
import { eat, gateway, kitchen, visitor } from "./helpers";

// The kitchen as it ships: the real table, a stand-in brain.
function table(...chat: string[]) {
  const g = gateway({ chat });
  return { g, v: visitor(kitchen({ env: { ...g.env, BILLY_FOODS: "" }, fetch: g.fake }).app) };
}
const line = (what: string, food: string, over: object = {}) => ({ who: "you", what, food, amount: null, unit: null, size: null, kind: "other", ...over });
const answer = (lines: object[], say = "Noted.", over: object = {}) => eat({ lines, say, ...over });
const names = (body: any) => body.state.check.lines.map((l: any) => l.what);

describe("a real emergency is not an ache", () => {
  const real = [
    "my throat is closing", "My throat’s swelling up", "I can't breathe", "I cannot breathe right", "he's not breathing",
    "I have chest pain", "my chest hurts", "I'm choking", "my kid is choking on a grape", "I think I'm going to faint",
    "she fainted", "I passed out", "it won't stop bleeding", "I'm bleeding heavily", "I'm having an allergic reaction",
    "I had some shrimp and my lips are swelling",
  ];
  const not = [
    "I'm choking down this salad", "this chili is killing me", "I'm out of breath from the stairs", "my back is killing me",
    "I passed out the cookies", "a faint smell of garlic", "chicken breast and a glass of milk", "I'm so full I can't breathe",
    "no allergic reaction this time, had the peanuts", "a bloody mary", "what's in the chest",
  ];
  for (const said of real) test(said, () => expect(emergency(said)).toBe(true));
  for (const said of not) test(`not: ${said}`, () => expect(emergency(said)).toBe(false));

  test("one fixed line, before the model: nothing on the check, no hook", async () => {
    const t = table(answer([line("shrimp", "shrimp")]));
    const body = (await t.v.say("I ate shrimp and my throat is closing")).body;
    expect(body.say).toBe(LINES.emergency);
    expect(body.say).toContain("emergency services");
    expect(body.say).not.toContain("?");
    expect(body.state.check.lines).toEqual([]);
    expect(t.g.calls.map((c) => c.path).filter((p) => p.endsWith("/v1/messages"))).toEqual([]);
    expect(t.g.calls[0]!.body.text).not.toContain("shouting");
  });

  test("said past the day's turns, it still comes", async () => {
    const v = visitor(kitchen().app);
    for (let i = 0; i < 61; i++) await v.say("a bagel");
    expect((await v.say("I can't breathe")).body.say).toBe(LINES.emergency);
  });

  test("his ready lines say it too", () => {
    const out = cannedAnswer("I had a nut and I can't breathe", blankVisit(), null as any);
    expect([out.act, out.say, out.lines]).toEqual(["chat", LINES.emergency, []]);
  });

  test("typed as new words for a line, the line stays as it was", async () => {
    const v = visitor(kitchen().app);
    await v.say("a bagel");
    const body = (await v.post("/api/line", { id: 1, text: "I'm choking" })).body;
    expect(body.say).toBe(LINES.emergency);
    expect(names(body)).toEqual(["a bagel"]);
  });

  test("the model is told an emergency is not an ache", () => {
    const told = prompt(blankVisit(), "12:00").split("\n").find((l) => l.startsWith("An ache, a pain"))!;
    expect(told).toMatch(/emergency services/);
  });
});

describe("what comes with it is counted too", () => {
  const logged = async (what: string, food: string, over: object = {}) => (await table(answer([line(what, food, over)])).v.say(what)).body;

  for (const [what, food, expected] of [
    ["chicken schnitzel with fries", "chicken schnitzel", ["chicken schnitzel", "fries"]],
    ["chicken schnitzel with fries", "chicken schnitzel with fries", ["chicken schnitzel", "fries"]],
    ["chicken schnitzel and a side of fries", "schnitzel", ["chicken schnitzel", "fries"]],
    ["banana on toast", "toast", ["banana", "toast"]],
    ["a burger with cheese and fries", "burger", ["a burger with cheese", "fries"]],
  ] as const) {
    test(`${what} (the model looked up «${food}»)`, async () => {
      const body = await logged(what, food);
      expect(names(body)).toEqual([...expected]);
      expect(body.state.check.lines.every((l: any) => l.kcal > 0)).toBe(true);
    });
  }

  for (const [what, food] of [
    ["pasta with ragù", "pasta with ragu"], ["spaghetti with tomato sauce", "spaghetti"], ["bread and butter", "bread"],
    ["coffee with milk", "coffee"], ["fish and chips", "fish and chips"], ["mac and cheese", "mac and cheese"],
    ["a sandwich with ham and cheese", "sandwich"], ["pizza with mushrooms", "pizza"], ["one and a half slices of pizza", "pizza"],
    ["a salad with no onion", "salad"], ["toast with butter", "toast"],
  ] as const) {
    test(`${what} stays one`, async () => expect(names(await logged(what, food))).toEqual([what]));
  }

  test("already in the parts, or on its own line: not twice", async () => {
    // Code splits it first, whatever parts the model made: each is there once.
    const parts = await logged("schnitzel with fries", "schnitzel with fries", { parts: [{ food: "schnitzel" }, { food: "french fries" }] });
    expect(names(parts)).toEqual(["schnitzel", "fries"]);
    const two = (await table(answer([line("schnitzel with fries", "schnitzel"), line("fries", "french fries")])).v.say("schnitzel with fries")).body;
    expect(two.state.check.lines).toHaveLength(2);
  });

  test("lobster roll and avocado toast are not bare bread or toast", async () => {
    for (const [what, bare] of [["lobster roll", "a roll"], ["avocado toast", "toast"]] as const) {
      const full = (await logged(what, what, { amount: 1 })).state.check.lines;
      const plain = (await logged(bare, bare.replace("a ", ""), { amount: 1 })).state.check.lines;
      expect(full).toHaveLength(1);
      expect(full[0].kcal).toBeGreaterThan(plain[0].kcal + 50);
    }
  });
});

describe("no quiz after a log", () => {
  // Somebody who only wants it written down: with no order to give, his own words are what is left.
  const said = async (say: string) => {
    const { v } = table(answer([line("salami", "salami")], say));
    await v.say("just write it down");
    return (await v.say("salami")).body.say as string;
  };

  for (const quiz of [
    "How much you eating, about 500?", "What's in it, and how big?", "How many slices we talkin'?", "What kind of salami?",
    "Big one or small?", "What did you put on it?",
  ]) {
    test(quiz, async () => {
      const out = await said(`Good salami. ${quiz}`);
      expect(out).toStartWith("Good salami.");
      expect(out).not.toContain("?");
    });
  }
  test("a quiz on the tail of a sentence goes, the rest stays", async () => {
    expect(await said("Good salami, how much of it?")).toStartWith("Good salami.");
  });
  for (const hook of ["What's in the fridge?", "What else you got?", "What's for dinner?", "What's in there to go with it?"]) {
    test(`the hook stays: ${hook}`, async () => expect(await said(`Salami. ${hook}`)).toContain(hook));
  }
});

describe("the count stays in the name", () => {
  const corrected = async (what: string, change: object) => {
    const t = table(answer([line("three slices of salame", "salami", { amount: 3, unit: "slice" })]),
      JSON.stringify({ act: "fix", id: null, factor: null, lines: [{ who: "you", what, ...change }], mood: "taking", say: "Thick. Noted." }));
    await t.v.say("three slices of salame");
    return names((await t.v.say("they were thick")).body)[0];
  };
  test("«thick slices of salame» keeps its three", async () => {
    expect(await corrected("thick slices of salame", { size: "large" })).toBe("three thick slices of salame");
  });
  test("«thick salame» too", async () => {
    expect(await corrected("thick salame", { size: "large" })).toContain("three");
  });
  test("a new count is the new one", async () => {
    expect(await corrected("five slices of salame", { amount: 5 })).toBe("five slices of salame");
  });
});

describe("a slice of something known only by its kind weighs a slice", () => {
  for (const kind of ["meat", "cheese", "bread", "sweet", "other"]) {
    test(kind, async () => {
      const body = (await table(answer([line("three slices of zampone", "zampone", { amount: 3, unit: "slice", kind })])).v.say("three slices of zampone")).body;
      const l = body.state.check.lines[0];
      expect(l.kcal).toBeGreaterThan(0);
      expect(l.kcal).toBeLessThanOrEqual(700);
    });
  }
});
