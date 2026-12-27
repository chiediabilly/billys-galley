import { describe, expect, test } from "bun:test";
import { checkModel, checkHTML, dinnerHTML, esc } from "./public/check.js";
import { pickMime, level, hintFor, holdVerdict, clockLabel } from "./public/app.js";

const line = (o = {}) => ({ id: 1, at: "08:10", who: "Sam", what: "Two eggs", kcal: 150, was: null, protein: 15, carbs: 0, fat: 10, ...o });
const state = (lines: any[] = [], o: any = {}) => ({
  profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }] },
  clock: "08:10", mood: "opening", dinner: null, canTalk: true,
  check: { lines, totals: { kcal: 150, protein: 15, carbs: 0, fat: 10 } }, ...o,
});

describe("the check", () => {
  test("first paint marks nothing as new", () => {
    expect(checkModel(state([line()]), null).rows[0].fresh).toBe(false);
  });
  test("a line that was not there before prints", () => {
    const m = checkModel(state([line(), line({ id: 2 })]), state([line()]));
    expect(m.rows.map((r) => r.fresh)).toEqual([false, true]);
  });
  test("a correction keeps the old number, crossed out, and re-pencils once", () => {
    const after = state([line({ kcal: 100, was: 150 })]);
    const m = checkModel(after, state([line()]));
    expect(m.rows[0]).toMatchObject({ was: 150, kcal: 100, redone: true, fresh: false });
    expect(checkModel(after, after).rows[0].redone).toBe(false);
    const html = checkHTML(m);
    expect(html).toContain("<s ");
    expect(html).toContain("150");
    expect(html).toContain("about 100");
  });
  test("who is shown only when more than one eats here", () => {
    expect(checkModel(state([line()]), null).rows[0].who).toBe("");
    const two = state([line()]);
    two.profile.table.push({ name: "Kit", kind: "kid", nevers: [] });
    expect(checkModel(two, null).rows[0].who).toBe("Sam");
  });
  test("macros sit at the foot with the sign-off", () => {
    const html = checkHTML(checkModel(state([line()]), null));
    for (const s of ["Protein", "Carbs", "Fat", "about 150", "Amount due: somebody set the table"]) expect(html).toContain(s);
    expect(html).not.toMatch(/left today|target|goal/i);
  });
  test("an empty check says what to do and shows no totals", () => {
    const html = checkHTML(checkModel(state(), null));
    expect(html).toContain("Say what you're about to eat");
    expect(html).not.toContain("Protein");
  });
  test("nothing from the model becomes markup", () => {
    const html = checkHTML(checkModel(state([line({ what: '<img src=x onerror="a()">' })]), null));
    expect(html).not.toContain("<img");
    expect(esc(`"'&<>`)).toBe("&quot;&#39;&amp;&lt;&gt;");
  });
  test("dinner shows plate, table size, freezer pull and the crossed-out call", () => {
    const html = dinnerHTML({ plate: "Burgers", for: 3, pull: "buns", because: "you said nah", crossed: "Soup" }, null);
    for (const s of ["Burgers", "for 3", "buns", "you said nah", "Soup</s>"]) expect(html).toContain(s);
    expect(dinnerHTML(null, null)).toBe("");
  });
});

describe("the counter", () => {
  test("iPhone gets mp4, others fall back to webm", () => {
    expect(pickMime((t: string) => t.startsWith("audio/mp4") || t.startsWith("audio/webm"))).toStartWith("audio/mp4");
    expect(pickMime((t: string) => t.startsWith("audio/webm"))).toStartWith("audio/webm");
    expect(pickMime(() => false)).toBe("");
  });
  test("mouth level is 0 for silence and capped at 1", () => {
    expect(level(new Uint8Array([128, 128, 128]))).toBe(0);
    expect(level(new Uint8Array([0, 255, 0, 255]))).toBe(1);
  });
  test("letting go: send, too short, or slid away", () => {
    expect(holdVerdict(900, 0)).toBe("send");
    expect(holdVerdict(200, 0)).toBe("short");
    expect(holdVerdict(900, 120)).toBe("cancel");
  });
  test("the typing hint teaches the next move", () => {
    expect(hintFor(state())).toContain("eggs");
    expect(hintFor(state([line()]))).toContain("half");
    expect(hintFor(state([], { dinner: { plate: "Soup" } }))).toContain("burgers");
  });
  test("clock reads like a diner clock", () => {
    expect(clockLabel("16:00")).toBe("4:00 PM");
    expect(clockLabel("00:05")).toBe("12:05 AM");
    expect(clockLabel(undefined)).toBe("");
  });
});
