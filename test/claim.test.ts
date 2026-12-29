// Tonight's special: tap it, tap who is eating, it lands on their check.
import { describe, expect, test } from "bun:test";
import { LINES } from "../lib/billy";
import { claimSheetHTML, dinnerHTML } from "../public/check.js";
import { eat, gateway, kitchen, visitor } from "./helpers";

const family = {
  name: "Sam",
  table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Robin", kind: "adult", nevers: [] }],
  plates: ["Burgers"], allergies: [], nevers: [], tz: "UTC",
};
// A plate with no recipe of ours: its number still comes through the brain.
const ours = { ...family, plates: ["Mystery supper"] };
async function atFour(app = kitchen().app, profile: object = family) {
  const v = visitor(app);
  await v.post("/api/profile", { profile });
  await v.post("/api/bell", { at: "16:00" });
  return v;
}
const lines = (r: any) => r.body.state.check.lines;

describe("claiming tonight's special", () => {
  test("a line each for whoever is eating, and no number said", async () => {
    const v = await atFour();
    const r = await v.post("/api/claim", { who: ["Sam", "Robin"] });
    expect(lines(r).map((l: any) => [l.what, l.who, l.kcal])).toEqual([["Burgers", "Sam", expect.any(Number)], ["Burgers", "Robin", expect.any(Number)]]);
    expect(r.body.say).not.toMatch(/\d|calor/i);
  });

  test("twice is once, and undo takes it back", async () => {
    const v = await atFour();
    await v.post("/api/claim", { who: ["Sam"] });
    expect(lines(await v.post("/api/claim", { who: ["Sam", "Robin"] }))).toHaveLength(2);
    const again = await v.post("/api/claim", { who: ["Sam"] });
    expect(again.body.say).toBe(LINES.alreadyOn);
    expect(lines(again)).toHaveLength(2);
    expect(lines(await v.post("/api/undo", {}))).toHaveLength(1);
  });

  test("nobody picked, a stranger, and no dinner", async () => {
    const v = await atFour();
    expect((await v.post("/api/claim", { who: [] })).body.say).toBe(LINES.nobodyEating);
    expect((await v.post("/api/claim", { who: ["Nobody"] })).status).toBe(400);
    const early = visitor(kitchen().app);
    const r = await early.post("/api/claim", { who: ["you"] });
    expect(r.body.say).toBe(LINES.noDinner);
    expect(lines(r)).toEqual([]);
  });

  test("alone at the table: no names needed", async () => {
    const v = await atFour(kitchen().app, { ...family, table: [family.table[0]] });
    expect(lines(await v.post("/api/claim", {})).map((l: any) => l.who)).toEqual(["Sam"]);
  });

  test("the brain is asked for the number once; a figure it cannot give is «?»", async () => {
    for (const [reply, kcal] of [
      [eat({ lines: [{ who: "you", what: "Mystery supper", kcal: 612, protein: 30, carbs: 40, fat: 30 }] }), 900], // nothing eaten all day: the plate he named is half as big again
      [eat({ lines: [{ who: "you", what: "Mystery supper", kcal: null }] }), null],
    ] as const) {
      const g = gateway({ chat: [reply] });
      const v = await atFour(kitchen({ env: g.env, fetch: g.fake }).app, ours);
      const chats = () => g.calls.filter((c) => c.path.endsWith("/v1/messages")).length;
      expect(lines(await v.post("/api/claim", { who: ["Sam"] }))[0].kcal).toBe(kcal);
      expect(lines(await v.post("/api/claim", { who: ["Robin"] }))[1].kcal).toBe(kcal);
      expect(chats()).toBe(1);
    }
  });

  test("the whole dinner name goes through the allergy filter", async () => {
    const v = await atFour();
    // The allergy comes after the dinner was called, and the name is long with the food at the end.
    await v.say(`nah, ${"a very long name ".repeat(5)}with shrimp`);
    await v.post("/api/profile", { profile: { ...family, allergies: ["shellfish"] } });
    const r = await v.post("/api/claim", { who: ["Sam"] });
    expect(lines(r)).toEqual([]);
  });

  test("Wipe while the number is being fetched: nothing written", async () => {
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const waiting = new Promise<void>((r) => (reached = r));
    const g = gateway({ chat: [eat()] });
    const fake = (async (url: any, init: any) => {
      if (String(url).endsWith("/v1/messages")) { reached(); await gate; }
      return g.fake(url, init);
    }) as typeof fetch;
    const v = await atFour(kitchen({ env: g.env, fetch: fake }).app, ours);
    const late = v.post("/api/claim", { who: ["Sam"] });
    await waiting;
    await v.send("/api/reset", { method: "POST" });
    release();
    expect((await late).status).toBe(409);
    expect((await v.state()).check.lines).toEqual([]);
  });

  test("the ticket is a button, and the sheet asks who", () => {
    const html = dinnerHTML({ plate: "Burgers", for: 2, pull: "buns", because: "", crossed: null }, null);
    expect(html).toContain('role="button"');
    const sheet = claimSheetHTML({ plate: "<b>x</b>" }, ["Sam", "Robin"]);
    expect(sheet).toContain("&lt;b&gt;x");
    expect(sheet).toContain('value="Robin"');
    expect(sheet).not.toContain("checked");
    expect(sheet).toContain('data-do="everybody"');
    const alone = claimSheetHTML({ plate: "Burgers" }, ["Sam"]);
    expect(alone).not.toContain("checkbox");
    expect(alone).toContain('data-do="claim"');
  });
});
