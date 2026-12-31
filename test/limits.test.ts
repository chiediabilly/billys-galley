// One visitor can never stall the kitchen: the totals are capped, and too much is refused, never cut.
import { describe, expect, test } from "bun:test";
import { LINES, brokenRule } from "../lib/billy";
import { kitchen, visitor } from "./helpers";

// 12 people, 60 rules, 3,000 characters of rules: exactly at the limits. The last one is the shrimp.
const rule = (i: number, length = 50) => `${i === 59 ? "shrimp" : "zz"} ${"q ".repeat(40)}`.slice(0, length).padEnd(length, "q");
function atLimits(over: (p: any) => void = () => {}) {
  const rules = Array.from({ length: 60 }, (_, i) => rule(i));
  const profile = {
    name: "Sam", tz: "UTC", plates: Array.from({ length: 40 }, (_, i) => `plate ${i} of beans`),
    allergies: rules.slice(0, 12), nevers: rules.slice(12, 24),
    table: Array.from({ length: 12 }, (_, i) => ({ name: `p${i}`, kind: i ? "adult" : "me", nevers: rules.slice(24 + i * 3, 27 + i * 3) })),
  };
  over(profile);
  return { profile };
}
const timed = async (run: () => Promise<any>) => {
  const began = performance.now();
  const out = await run();
  return { out, ms: performance.now() - began };
};

describe("at the limits", () => {
  test("every request stays under 50 ms, and the last rule of all still counts", async () => {
    const v = visitor(kitchen().app);
    // Allergies he knows: one he does not would stop the fridge plate.
    const seated = await timed(() => v.post("/api/profile", atLimits((p) => { p.allergies = p.allergies.map(() => "kiwi"); })));
    expect(seated.out.status).toBe(200);
    expect(seated.ms).toBeLessThan(50);
    await v.say("I'm at the fridge");
    // Plain foods said the long way: at an allergy table anything else is left off.
    const things = [...["rice", "beans", "eggs", "corn", "peas", "kale", "leeks", "beets", "apples", "pears", "plums"].map((t) => `${"grilled roasted ".repeat(4)}${t}`), "shrimp"].join(", ");
    const cold = await timed(() => v.say(things));
    expect(cold.out.status).toBe(200);
    expect(cold.ms).toBeLessThan(50);
    expect(cold.out.body.say).toContain("Left off: shrimp.");
    const called = await timed(() => v.post("/api/bell", { at: "16:30" }));
    expect(called.ms).toBeLessThan(50);
  });
});

describe("just over is refused, and nothing is saved", () => {
  const over: [string, (p: any) => void][] = [
    ["13 people", (p) => p.table.push({ name: "p12", kind: "kid", nevers: [] })],
    ["61 rules", (p) => { p.allergies = [...p.allergies, "x"]; p.nevers = p.nevers.map((n: string) => n.slice(0, 40)); }],
    ["3,001 characters", (p) => { p.allergies = [`${p.allergies[0]}q`, ...p.allergies.slice(1)]; }],
    ["one rule of 301", (p) => { p.table = [p.table[0]]; p.nevers = []; p.allergies = [rule(0, 301)]; }],
    ["41 plates", (p) => p.plates.push("toast")],
    ["a plate of 301", (p) => { p.plates = [rule(0, 301)]; }],
  ];
  for (const [what, change] of over) {
    test(what, async () => {
      const v = visitor(kitchen().app);
      const r = await v.post("/api/profile", atLimits(change));
      expect(r.status).toBe(400);
      expect(r.body.say).toBe(LINES.tooMuch);
      expect((await v.state()).profile).toBeNull();
    });
  }

  test("13 things at the fridge", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    const r = await v.say(Array.from({ length: 13 }, () => "ham").join(", "));
    expect([r.status, r.body.say]).toEqual([400, LINES.tooMuch]);
    expect((await v.state()).check.lines).toHaveLength(0);
  });

  test("talk too long to read whole, said or as new words for a line", async () => {
    const v = visitor(kitchen().app);
    const id = (await v.say("a bagel")).body.state.check.lines[0].id;
    const long = `${"ham, ".repeat(200)}shrimp`;
    for (const r of [await v.say(long), await v.post("/api/line", { id, text: long })]) {
      expect([r.status, r.body.say]).toEqual([400, LINES.tooMuch]);
    }
    expect((await v.state()).check.lines.map((l: any) => l.what)).toEqual(["a bagel"]);
  });
});

test("the first rule in the list is still the one he names", () => {
  const profile = { allergies: ["dairy"], nevers: ["cheese"], table: [] } as any;
  expect(brokenRule("cheese", profile)).toEqual({ word: "dairy", who: null, kind: "allergy" });
});
