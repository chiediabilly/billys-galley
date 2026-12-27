// A placemat per person: tap yours, then talk. No comparing people.
import { describe, expect, test } from "bun:test";
import { checkModel, checkHTML, placematsHTML } from "../public/check.js";
import { eat, gateway, kitchen, visitor } from "./helpers";

const family = {
  name: "Sam",
  table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Robin", kind: "adult", nevers: [] }],
  plates: [], allergies: [], nevers: [], tz: "UTC",
};
async function seated(app = kitchen().app) {
  const v = visitor(app);
  await v.post("/api/profile", { profile: family });
  return v;
}
const who = (r: any) => r.body.state.check.lines.map((l: any) => l.who);

describe("who on /api/talk", () => {
  test("what is said at a placemat is theirs, typed or recorded", async () => {
    const v = await seated();
    expect(who(await v.post("/api/talk", { text: "a bagel", who: "Robin" }))).toEqual(["Robin"]);
    const form = new FormData();
    form.append("audio", new File([new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70])], "a"));
    form.append("who", "Robin");
    expect(who(await v.send("/api/talk", { method: "POST", body: form }))).toEqual(["Robin", "Robin"]);
  });

  test("somebody named out loud keeps the line", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "Robin", what: "bagel", kcal: 300, protein: 10, carbs: 55, fat: 2 }] })] });
    const v = await seated(kitchen({ env: g.env, fetch: g.fake }).app);
    expect(who(await v.post("/api/talk", { text: "Robin had a bagel", who: "Sam" }))).toEqual(["Robin"]);
    expect(JSON.stringify(g.calls)).toContain('\\"speaking\\":\\"Sam\\"');
  });

  test("the plate from the fridge is theirs too", async () => {
    const v = await seated();
    expect(who(await v.post("/api/talk", { text: "I'm at the fridge. ham", who: "Robin" }))).toEqual(["Robin"]);
  });

  test("«half of that» is about their own last line", async () => {
    const v = await seated();
    await v.post("/api/talk", { text: "a bagel", who: "Robin" });
    await v.post("/api/talk", { text: "a burger", who: "Sam" });
    const r = await v.post("/api/talk", { text: "half of that", who: "Robin" });
    expect(r.body.state.check.lines.map((l: any) => l.kcal)).toEqual([200, 550]);
  });

  test("only somebody at the table", async () => {
    const v = await seated();
    expect((await v.post("/api/talk", { text: "a bagel", who: "Nobody" })).status).toBe(400);
  });
});

describe("the check at a placemat", () => {
  const line = (id: number, name: string, kcal: number | null) => ({ id, who: name, what: "x" + id, at: "12:00", kcal, was: null, protein: 10, carbs: 0, fat: 0 });
  const state = {
    profile: family,
    check: { lines: [line(1, "Sam", 300), line(2, "Robin", 500), line(3, "Sam", null)], totals: { kcal: 800, protein: 30, carbs: 0, fat: 0 } },
  };

  test("shows that person and their own total", () => {
    const model = checkModel(state, null, "Sam");
    expect(model.rows.map((r: any) => r.id)).toEqual([1, 3]);
    expect(model.totals).toEqual({ kcal: 300, protein: 20, carbs: 0, fat: 0 });
    expect(checkModel(state, null, null).rows).toHaveLength(3);
    expect(checkModel(state, null, "Gone").rows).toHaveLength(3);
    expect(checkHTML(checkModel({ ...state, check: { lines: [], totals: {} } }, null, "Robin"))).toContain("Nothing on Robin's check");
  });

  test("tabs only when more than one is at the table, and no numbers on them", () => {
    expect(placematsHTML(["Sam"], null)).toBe("");
    const html = placematsHTML(["Sam", "<i>"], "Sam");
    expect(html).toContain("Everybody");
    expect(html).toContain("&lt;i&gt;");
    expect(html).toMatch(/data-seat="Sam" aria-pressed="true"/);
    expect(html).not.toMatch(/\d/);
  });
});
