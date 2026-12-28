// A named food is always logged; a question may come with it.
import { describe, expect, test } from "bun:test";
import { eat, gateway, kitchen, visitor } from "./helpers";

const asks = JSON.stringify({ act: "chat", lines: [], mood: "suspicious", say: "In bed? What kind of operation is this?" });
function table(...chat: string[]) {
  const g = gateway({ chat });
  return visitor(kitchen({ env: g.env, fetch: g.fake }).app);
}
const names = (r: any) => r.body.state.check.lines.map((l: any) => l.what);

describe("he only asked about it", () => {
  for (const [said, food] of [
    ["I'm in bed with a bowl of cereal", "cereal"],
    ["I'm in bed having cereal", "cereal"],
    ["eating cold pizza at my desk", "cold pizza"],
    ["Ate crackers standing over the sink.", "crackers"],
    ["here I am with a bowl of soup", "soup"],
  ] as const) {
    test(said, async () => {
      const v = table(asks);
      await v.say("just write it down");
      const r = await v.say(said);
      expect(names(r)).toEqual([food]);
      expect(r.body.say).toContain("?");
    });
  }

  test("the second try's figure is used when it gives one", async () => {
    const r = await table(asks, eat({ lines: [{ who: "you", what: "cereal", kcal: 250, protein: 8, carbs: 45, fat: 5 }] })).say("I'm in bed with a bowl of cereal");
    expect(r.body.state.check.lines[0]).toMatchObject({ what: "cereal", kcal: 250, table: "Room Service" });
  });

  test("a size and nothing else in the answer still logs the food", async () => {
    const bowl = eat({ lines: [{ who: "you", what: "a bowl", kcal: 200, protein: 0, carbs: 0, fat: 0 }] });
    expect(names(await table(bowl).say("I'm in bed with a bowl of cereal"))).toEqual(["cereal"]);
  });

  for (const said of [
    "I'm eating in bed", "eating dinner in bed", "having a rough time at my desk", "having trouble sleeping in bed",
    "I'm not having cereal in bed", "should I be eating cereal in bed?", "I'm in bed",
  ]) {
    test(`nothing to log: ${said}`, async () => {
      expect(names(await table(asks).say(said))).toEqual([]);
    });
  }
});

test("with no brain, «with a» is not part of the food's name", async () => {
  const v = visitor(kitchen().app);
  expect(names(await v.say("I'm in bed with a bowl of cereal"))).toEqual(["a bowl of cereal"]);
});
