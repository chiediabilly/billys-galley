// From the table to the check: the model's own numbers are never read, and a correction is counted again.
import { describe, expect, test } from "bun:test";
import { LINES } from "../lib/billy";
import { lineSheetHTML } from "../public/check.js";
import { gateway, kitchen, visitor } from "./helpers";

const salami = { who: "you", what: "three slices of salame", food: "salami", amount: 3, unit: "slice", size: "normal", kcal: 350 };
const answer = (over: object) => JSON.stringify({ act: "eat", lines: [salami], mood: "taking", say: "Salame. Very continental.", ...over });
const fix = (line: object) => answer({ act: "fix", id: 1, factor: null, lines: [line], say: "Pencil's out." });
const chat = (say: string) => answer({ act: "chat", lines: [], say });
const table = (...replies: string[]) => {
  const g = gateway({ chat: replies });
  const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
  return { g, v, say: async (text: string) => (await v.say(text)).body };
};
const line = (out: any) => out.state.check.lines[0];

describe("the numbers are the table's", () => {
  test("three slices of salame: the same number every time, the model's 350 ignored", async () => {
    for (const reply of [answer({}), answer({ lines: [{ ...salami, kcal: 600 }] }), answer({ say: "Salame. 350 calories." })]) {
      const out = await table(reply).say("three slices of salame");
      expect(line(out)).toMatchObject({ what: "three slices of salame", kcal: 100, counted: "3 slices, about 30 g" });
      expect(out.say).toContain("About 100.");
      expect(out.say).not.toMatch(/350/);
    }
  });

  test("«they were thick», «more like five», «100 grams»: counted again, the rest kept", async () => {
    const only = (over: object) => ({ who: "you", what: "", food: "", amount: null, unit: null, size: null, ...over });
    const t = table(answer({}), fix(only({ size: "large" })), fix(only({ what: "more like five", amount: 5 })), fix(only({ amount: 100, unit: "g" })));
    await t.say("three slices of salame");
    expect(line(await t.say("they were thick"))).toMatchObject({ what: "three slices of salame", kcal: 150, was: 100, counted: "3 large slices, about 42 g" });
    expect(line(await t.say("more like five"))).toMatchObject({ what: "5 slices of salame", counted: "5 large slices, about 70 g", kcal: 250 });
    expect(line(await t.say("100 grams"))).toMatchObject({ counted: "about 100 g", kcal: 400 });
  });

  test("with no brain the same corrections work", async () => {
    const v = visitor(kitchen().app);
    const say = async (text: string) => line((await v.say(text)).body);
    expect(await say("three slices of salame")).toMatchObject({ kcal: 100, counted: "3 slices, about 30 g" });
    expect(await say("they were thick")).toMatchObject({ kcal: 150 });
    expect(await say("more like five")).toMatchObject({ kcal: 250, counted: "5 large slices, about 70 g" });
    expect(await say("100 grams")).toMatchObject({ kcal: 400 });
  });

  test("half on a tap halves the count under it too", async () => {
    const t = table(answer({}));
    await t.say("three slices of salame");
    const out = (await t.v.post("/api/line", { id: 1, factor: 0.5 })).body;
    expect(line(out)).toMatchObject({ kcal: 50, was: 100, counted: "1.5 slices, about 15 g" });
    expect(lineSheetHTML(line(out))).toContain("1.5 slices, about 15 g");
  });

  test("not in the table: no number, and no quiz", async () => {
    const out = await table(answer({ lines: [{ who: "you", what: "a zorblat", food: "zorblat", kcal: 500 }], say: "A zorblat. Bold." })).say("a zorblat");
    expect(line(out)).toMatchObject({ kcal: null });
    expect(line(out).counted).toBeUndefined();
    expect(out.say).toStartWith("A zorblat. Bold.");
    expect(out.say).not.toContain("?");
  });
});

describe("talk", () => {
  test("no figure of the brain's gets into a chat answer", async () => {
    const out = await table(chat("Salami is a fine thing. It runs 380 calories. What's in the fridge?")).say("do you like salami?");
    expect(out.say).not.toMatch(/380/);
  });

  test("the same hook twice running is dropped", async () => {
    const t = table(chat("Rain, sure. What's in the fridge?"), chat("Football, sure. What's in the fridge?"));
    await t.say("it is raining");
    expect((await t.say("my team lost")).say).not.toContain("fridge");
  });

  test("by the third off-topic line he is told to be short and asks what they ate", async () => {
    const t = table(chat("Rain, sure. Dinner's comin'."), chat("Football, sure. Lunch waits."), chat("Planets, sure. Big ones."));
    await t.say("it is raining");
    await t.say("my team lost");
    const out = await t.say("planets are big");
    expect(out.say).toContain(LINES.askFood);
    expect(t.g.calls.filter((c) => c.path.endsWith("/v1/messages")).at(-1)!.body.system).toContain("off the subject for a while");
  });

  test("the prompt: one real sentence, one hook, no homework", async () => {
    const t = table(chat("Sure."));
    await t.say("write me some code");
    const system = t.g.calls[0]!.body.system;
    for (const part of ["one real sentence", "one short hook", "No homework, code, news, law or medical answers", "No hook when they sound low"]) expect(system).toContain(part);
    expect(system).not.toContain('"kcal"');
  });
});
