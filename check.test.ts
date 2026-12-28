import { describe, expect, test } from "bun:test";
import { checkModel, checkHTML, dinnerHTML, chestHTML, SAMPLE, esc } from "./public/check.js";
import { pickMime, level, hintFor, holdVerdict, clockLabel, firstVisit, quickProfile, pencilFor } from "./public/app.js";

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
  test("a correction keeps the old words, struck, and re-pencils once", () => {
    const after = state([line({ what: "one egg", wasWhat: "Two eggs", rev: 1 })]);
    const m = checkModel(after, state([line()]));
    expect(m.rows[0]).toMatchObject({ redone: true, fresh: false });
    expect(checkModel(after, after).rows[0].redone).toBe(false);
    expect(checkHTML(m)).toContain('<s class="gc-was">Two eggs</s>');
  });
  test("who is shown only when more than one eats here", () => {
    expect(checkModel(state([line()]), null).rows[0].who).toBe("");
    const two = state([line()]);
    two.profile.table.push({ name: "Kit", kind: "kid", nevers: [] });
    expect(checkModel(two, null).rows[0].who).toBe("Sam");
  });
  test("strokes, the word and the one missing thing sit at the foot, and no figure", () => {
    const html = checkHTML(checkModel(state([line()], { tally: { strokes: 6, word: "Fed" }, missing: "an apple" }), null));
    expect(html.match(/<i[ >]/g)).toHaveLength(6);
    expect(html).toContain('class="gc-slash"');
    for (const s of ["Fed", "Missin': an apple", "Amount due: somebody set the table"]) expect(html).toContain(s);
    expect(html).not.toMatch(/about \d|calor|protein|carbs|left today|target|goal/i);
  });
  test("a new stroke is drawn in, an old one is not", () => {
    const one = state([line()], { tally: { strokes: 1, word: "Fed" } });
    const two = state([line()], { tally: { strokes: 2, word: "Fed" } });
    expect(checkHTML(checkModel(two, one))).toContain("gc-new");
    expect(checkHTML(checkModel(two, two))).not.toContain("gc-new");
  });
  test("somebody else's placemat carries no tally of yours", () => {
    const s = state([line({ who: "Kit" })], { tally: { strokes: 1, word: "Fed" }, missing: "an egg" });
    s.profile.table.push({ name: "Kit", kind: "kid", nevers: [] });
    expect(checkHTML(checkModel(s, null, "Kit"))).not.toMatch(/gc-tally|Missin/);
    expect(checkHTML(checkModel(s, null, "Sam"))).toContain("gc-tally");
  });
  test("an empty check says what to do", () => {
    expect(checkHTML(checkModel(state(), null))).toContain("Say what you're about to eat");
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

describe("the check and the door", () => {
  test("the sample is cereal over the sink, one stroke, with nothing to open", () => {
    const html = checkHTML(SAMPLE);
    expect(html).toContain("Cereal over the sink");
    expect(html).toContain("gc-strokes");
    expect(html).not.toMatch(/about \d/);
    expect(html).not.toContain("<button");
  });
  test("the sample is for a stranger only", () => {
    expect(firstVisit({ ...state(), profile: null }, null)).toBe(true);
    expect(firstVisit({ ...state(), profile: null }, "1")).toBe(false);
    expect(firstVisit({ ...state([line()]), profile: null }, null)).toBe(false);
    expect(firstVisit(state(), null)).toBe(false);
  });
  test("the short sheet saves a table of one with its allergies", () => {
    expect(quickProfile(["peanuts"], "Europe/Rome")).toMatchObject({
      name: "pal", table: [{ name: "pal", kind: "me" }], allergies: ["peanuts"], tz: "Europe/Rome",
    });
  });
  test("the chest shows every old check, and nothing in it is markup", () => {
    const html = chestHTML({ days: [{ date: "2026-12-22", lines: [line({ what: "<b>x" })] }, { date: "2026-12-23", lines: [] }] });
    expect(html).toContain("Tue, Dec 22");
    expect(html).toContain("Wed, Dec 23");
    expect(html).not.toContain("<b>x");
    expect(chestHTML(null)).toBe("");
  });
  test("the pencil gets shorter, a stub by the seventh visit", () => {
    expect(pencilFor(undefined)).toBe(1);
    expect(pencilFor(3)).toBeLessThan(pencilFor(2));
    expect(pencilFor(7)).toBe(0);
    expect(pencilFor(30)).toBe(0);
  });
});
