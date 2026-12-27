// A tap on a line: half, double, new words, who ate it, off the check.
import { describe, expect, test } from "bun:test";
import { LINES } from "../lib/billy";
import { lineSheetHTML } from "../public/check.js";
import { kitchen, visitor, gateway, eat } from "./helpers";

const family = {
  name: "Sam",
  table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Robin", kind: "adult", nevers: [] }],
  plates: [], allergies: ["shellfish"], nevers: [], tz: "UTC",
};

async function bagel(app = kitchen().app) {
  const v = visitor(app);
  await v.post("/api/profile", { profile: family });
  const id = (await v.say("a bagel")).body.state.check.lines[0].id;
  return { v, id };
}
const first = (r: any) => r.body.state.check.lines[0];

describe("a tap on a line", () => {
  test("half and double, with the old number kept, and undo", async () => {
    const { v, id } = await bagel();
    const half = first(await v.post("/api/line", { id, factor: 0.5 }));
    expect([half.kcal, half.was]).toEqual([200, 350]);
    const back = first(await v.post("/api/undo", {}));
    expect([back.kcal, back.was]).toEqual([350, null]);
    expect(first(await v.post("/api/line", { id, factor: 2 })).kcal).toBe(700);
  });

  test("take it off, and put it back", async () => {
    const { v, id } = await bagel();
    expect((await v.post("/api/line", { id, remove: true })).body.state.check.lines).toHaveLength(0);
    expect((await v.post("/api/undo", {})).body.state.check.lines).toHaveLength(1);
  });

  test("who ate it: only somebody at the table", async () => {
    const { v, id } = await bagel();
    expect(first(await v.post("/api/line", { id, who: "Robin" })).who).toBe("Robin");
    expect((await v.post("/api/line", { id, who: "Nobody" })).status).toBe(400);
  });

  test("new words are thought out again; unknown food gets «?»", async () => {
    const { v, id } = await bagel();
    const known = first(await v.post("/api/line", { id, text: "a burger" }));
    expect([known.id, known.what, known.kcal, known.was]).toEqual([id, "a burger", 550, 350]);
    const odd = first(await v.post("/api/line", { id, text: "the eggplant thing" }));
    expect([odd.what, odd.kcal]).toEqual(["the eggplant thing", null]);
  });

  test("only a size keeps the food's name", async () => {
    const { v, id } = await bagel();
    expect(first(await v.post("/api/line", { id, text: "a big one" })).what).toBe("a bagel, a big one");
  });

  test("new words keep their whole length, allergen at the end and all", async () => {
    const { v, id } = await bagel();
    const text = `${"a very long story about ".repeat(4)}rice with shrimp`;
    expect(first(await v.post("/api/line", { id, text })).what).toBe(text);
  });

  test("new words go to the real brain once, with one number said; half costs nothing", async () => {
    const g = gateway({ chat: [eat({ say: "Bagel." }), eat({ lines: [{ who: "you", what: "toast of rye", kcal: 180, protein: 6, carbs: 30, fat: 2 }], say: "Rye, 415 calories." })] });
    const { v, id } = await bagel(kitchen({ env: g.env, fetch: g.fake }).app);
    const chats = () => g.calls.filter((c) => c.path.endsWith("/chat/completions")).length;
    await v.post("/api/line", { id, factor: 0.5 });
    expect(chats()).toBe(1);
    const out = (await v.post("/api/line", { id, text: "rye toast" })).body;
    expect(chats()).toBe(2);
    expect([out.state.check.lines[0].what, out.state.check.lines[0].kcal]).toEqual(["rye toast", 200]);
    expect(out.say.match(/\d+/g)).toEqual(["200"]);
  });

  test("new words that are trouble never reach the check", async () => {
    const { v, id } = await bagel();
    const out = (await v.post("/api/line", { id, text: "nothing, I want to eat nothing" })).body;
    expect(out.say).toBe(LINES.starving);
    expect(out.state.check.lines[0].what).toBe("a bagel");
  });

  test("a line that is not there, and a factor that makes no sense", async () => {
    const { v, id } = await bagel();
    expect((await v.post("/api/line", { id: 99, factor: 0.5 })).body.say).toBe(LINES.whichOne);
    expect((await v.post("/api/line", { id, factor: -3 })).status).toBe(400);
  });

  test("the sheet: who ate it only at a table of more than one, no halving a «?»", () => {
    const line = { id: 1, what: "<i>soup</i>", kcal: null, who: "Sam" };
    const alone = lineSheetHTML(line, ["Sam"]);
    expect(alone).not.toContain("Who ate it");
    expect(alone).toContain("&lt;i&gt;soup");
    expect(alone).toMatch(/data-factor="0.5" disabled/);
    const two = lineSheetHTML({ ...line, kcal: 300 }, ["Sam", "Robin"]);
    expect(two).toContain('data-who="Robin"');
    expect(two).toMatch(/data-who="Sam" aria-pressed="true"/);
    expect(two).not.toContain("disabled");
  });
});
