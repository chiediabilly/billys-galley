// The kitchen as it ships: the real table and the house layer, a stand-in brain.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { LINES } from "../lib/billy";
import { createApp } from "../server";
import { gateway, visitor, NOON } from "./helpers";

const answer = (lines: object[], over: object = {}) => JSON.stringify({ act: "eat", lines, mood: "taking", say: "Noted.", ...over });
const table = (...chat: string[]) => {
  const g = gateway({ chat });
  const v = visitor(createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: g.fake }));
  return { g, say: async (text: string) => (await v.say(text)).body };
};
const line = (out: any) => out.state.check.lines[0];
const salame = { who: "you", what: "three slices of salame", food: "salami", amount: 3, unit: "slice", size: "normal", kind: "meat" };

describe("the real table", () => {
  test("three slices of salame are about 100, and thick ones more", async () => {
    const t = table(answer([salame]), answer([{ size: "large" }], { act: "fix", id: 1, factor: null }));
    expect(line(await t.say("three slices of salame"))).toMatchObject({ kcal: 100, counted: "3 slices, about 27 g" });
    expect(line(await t.say("they were thick"))).toMatchObject({ kcal: 150, was: 100 });
  });

  test("a food nobody has is counted by its kind, with no question", async () => {
    const t = table(answer([{ who: "you", what: "a blorp", food: "blorp", amount: 1, kind: "soup" }], { say: "A blorp. Bold." }));
    const out = await t.say("I ate a blorp");
    expect(line(out).kcal).toBeGreaterThan(0);
    expect(line(out).counted).toContain("ordinary soup");
    expect(out.say).not.toContain(LINES.whatsInIt);
    expect(t.g.calls[0]!.body.system).toContain('"kind":"pasta"|"rice dish"|');
  });

  test("a set dish keeps its number whatever parts the model made of it", async () => {
    const what = { who: "you", what: "a plate of carbonara", food: "carbonara", amount: 1, unit: "plate", kind: "pasta" };
    const plain = line(await table(answer([what])).say("a plate of carbonara"));
    const split = line(await table(answer([{ ...what, parts: [{ food: "egg", amount: 1 }] }])).say("a plate of carbonara"));
    expect(split.kcal).toBe(plain.kcal);
  });
});

describe("an ache", () => {
  const chat = (say: string) => answer([], { act: "chat", say });

  test("no advice and nobody sent to get it checked: one kind line, then food", async () => {
    const t = table(chat("Oof, backs are a misery. Get it checked if it stays bad."));
    const out = await t.say("my back is killing me");
    expect(out.say).toBe(`Oof, backs are a misery. ${LINES.askFood}`);
    expect(t.g.calls[0]!.body.system).toContain("never «get it checked»");
  });

  test("advice and nothing else leaves his own kind line", async () => {
    const out = await table(chat("See a doctor about that.")).say("my knee hurts");
    expect(out.say).toBe(`${LINES.sore} ${LINES.askFood}`);
  });

  test("with no brain it is not written down as food", async () => {
    const v = visitor(createApp({ env: { BILLY_FAKE: "1" }, db: ":memory:", now: () => NOON }));
    const out = (await v.say("my back is killing me")).body;
    expect(out.say).toBe(`${LINES.sore} ${LINES.askFood}`);
    expect(out.state.check.lines).toEqual([]);
  });

  test("real trouble still never reaches the model", async () => {
    const t = table(chat("Sure."));
    await t.say("my stomach hurts, I don't deserve to eat");
    expect(t.g.calls.filter((c) => c.path.endsWith("/v1/messages"))).toHaveLength(0);
  });
});
