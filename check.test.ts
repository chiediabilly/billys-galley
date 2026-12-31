import { describe, expect, test } from "bun:test";
import { checkModel, checkHTML, dinnerHTML, chestHTML, copySheetHTML, esc } from "./public/check.js";
import { pickMime, level, hintFor, holdVerdict, clockLabel, firstVisit, quickProfile, pencilFor, stagePlan } from "./public/app.js";
import { partsOf } from "./public/setup.js";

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
  test("a check that is only looked at: one stroke, with nothing to open", () => {
    const html = checkHTML({ rows: [{ id: "sample", at: "", who: "", what: "Cereal over the sink" }], tally: { strokes: 1, word: "Somethin' in the tank" }, drawn: false, missing: null });
    expect(html).toContain("Cereal over the sink");
    expect(html).toContain("gc-strokes");
    expect(html).not.toMatch(/about \d/);
    expect(html).not.toContain("<button");
  });
  test("the welcome is for a stranger only", () => {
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

describe("him and his words", () => {
  const phone = { base: 354, room: 610, over: 240, side: 330, low: 53, column: 153, short: false };
  const free = (p: any, over: number) => p.stage - p.him - over;
  test("a short word: the stage and he are the size they always were", () => {
    const p = stagePlan({ ...phone, over: 47 });
    expect(p).toMatchObject({ side: false, stage: 354, cut: false });
    expect(Math.round(p.him)).toBe(262);
  });
  test("a long one: the check gives way and he keeps his size, clear of the words", () => {
    const p = stagePlan(phone);
    expect(Math.round(p.him)).toBe(262);
    expect(p.stage).toBeGreaterThan(354);
    expect(free(p, 240)).toBeGreaterThanOrEqual(10);
  });
  test("then he gets smaller, or stands beside: never gone, never under the words", () => {
    for (let room = 330; room <= 900; room += 10) for (const over of [47, 150, 240, 300]) {
      const p = stagePlan({ ...phone, base: Math.min(354, room), room, over, side: over + 60 });
      expect(p.stage).toBeLessThanOrEqual(room);
      if (p.cut) continue;
      expect(p.him).toBeGreaterThanOrEqual(100);
      if (!p.side) expect(free(p, over)).toBeGreaterThanOrEqual(9.99);
    }
  });
  test("a short phone: always beside", () => {
    expect(stagePlan({ ...phone, base: 138, room: 400, short: true })).toMatchObject({ side: true, stage: 340, cut: false });
  });
  test("no check under him (a Mac, a keyboard): his place stays, he makes room inside it", () => {
    expect(stagePlan({ ...phone, base: 600, room: 0 })).toMatchObject({ side: false, stage: 600, him: 350 });
  });
});

describe("the hours", () => {
  test("a line says its hour like the clock", () => {
    expect(checkHTML(checkModel(state([line({ at: "14:20" })]), null))).toContain(">2:20 PM</time>");
  });
  test("yesterday's copy at eight: breakfast ticked, up to an hour ahead; the rest waits", () => {
    const at = (id: number, hour: string) => line({ id, at: hour, what: `food ${id}` });
    const [now, later] = copySheetHTML({ lines: [at(1, "07:30"), at(2, "09:00"), at(3, "09:01"), at(4, "19:00")] }, "08:00").split("Later today");
    expect(now!.match(/ checked/g)).toHaveLength(2);
    expect(later).toContain("food 3");
    expect(later).toContain("food 4");
    expect(later).not.toContain(" checked");
  });
  test("at night there is no later", () => {
    const html = copySheetHTML({ lines: [line({ at: "19:00" })] }, "20:00");
    expect(html).not.toContain("Later today");
    expect(html).toContain(" checked");
  });
});

test("My table in five lines, each as it stands", () => {
  const parts = partsOf({ name: "Gus", me: [], stools: [{ name: "Pip", kind: "kid" }], plates: ["Tacos"], allergies: ["fish"], nevers: [], extraAllergy: "", extraNever: "olives", loud: "easy", checkAfterHours: 4 });
  expect(parts.map((p) => p[1])).toEqual(["Gus", "2 of you · Make me eat", "Tacos", "fish, olives", "Easy · bugs you after 4 hours"]);
});
