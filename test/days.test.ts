// The pick a cook would make: whole days with the clock moved by hand, printed with DAYS=1.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PARTNERS, biteNamed, nextBite, safeBite } from "../lib/bites";
import { ateTonight, stumped } from "../lib/billy";
import { blankVisit, type Line, type Profile } from "../lib/store";
import { kitchen, visitor } from "./helpers";

const REAL = join(import.meta.dir, "..", "data", "foods.json");
const MIDNIGHT = Date.parse("2026-12-28T00:00:00Z");
const profile = (over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies: [], nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});

async function play(title: string, steps: [string, string][], over: Partial<Profile> = {}) {
  const k = kitchen({ env: { BILLY_FAKE: "1", BILLY_FOODS: REAL } });
  const v = visitor(k.app);
  const at = (hhmm: string) => (k.clock.ms = MIDNIGHT + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * 60_000);
  at(steps[0]![0]);
  await v.post("/api/profile", { profile: profile(over) });
  const out: { at: string; text: string; say: string; missing: string | null; offer?: string; lines: any[]; dinner: any; word: string }[] = [];
  for (const [time, text] of steps) {
    at(time);
    const body = text === "(bell)" ? (await v.post("/api/bell", {})).body : (await v.raw("/api/talk", { text })).body;
    out.push({ at: time, text, say: body.say, missing: body.state.missing, offer: k.app.peek(v.id())?.offer?.name, lines: body.state.check.lines, dinner: body.state.dinner, word: body.state.tally.word });
  }
  if (process.env.DAYS) console.log(`\n== ${title}\n` + out.map((o) => `${o.at}  ${o.text}\n       ${o.say}`).join("\n"));
  return out;
}

const BREAKFAST = /egg|toast|bacon|yogurt|oat|cereal|peanut butter|banana|apple|pear|orange|mandarin|berr|kiwi|seeds|apricot|date|kefir|milk|cottage|ricotta|smoothie|bread/i;

describe("five days", () => {
  test("the chef who forgets", async () => {
    const d = await play("chef who forgets", [
      ["05:42", "a coffee with milk"], ["11:00", "what should I eat?"], ["13:30", "(bell)"],
      ["13:35", "two forkfuls of spaghetti"], ["14:30", "a yogurt"], ["14:35", "what am I missing?"],
      ["16:00", "(bell)"], ["18:30", "ate it, two plates, and a beer"], ["21:30", "what should I eat?"],
    ]);
    expect(d[0]!.missing).toMatch(BREAKFAST);
    expect(d[4]!.missing).toBeTruthy();
    expect(d[5]!.say).toMatch(/^Twenty-five to three, .*Still owed: /);
    const claimed = d[7]!.lines.find((l) => /plates of/.test(l.what));
    expect(claimed.what).toStartWith("two plates of ");
    expect(d[7]!.lines.some((l) => /beer/.test(l.what))).toBe(true);
    expect(d[8]!.say).toEndWith("You're fed. Kitchen's closed.");
    expect(d[8]!.missing).toBeNull();
  });
  test("the big breakfast", async () => {
    const d = await play("big breakfast", [
      ["08:00", "three eggs, bacon, two slices of toast with butter and a banana"], ["12:30", "a salad"],
      ["12:40", "what am I missing?"], ["19:00", "a bowl of soup"], ["21:30", "what next?"],
    ]);
    expect(d[1]!.missing).toBeTruthy();
    expect(PARTNERS.get("salad")).toContain(d[1]!.offer!);
  });
  test("the vegetarian", async () => {
    const d = await play("vegetarian", [
      ["07:30", "a yogurt"], ["12:00", "a salad"], ["15:00", "toast"], ["17:00", "what should I eat?"],
    ], { allergies: ["vegetarian"] });
    expect(d[0]!.missing).toBe("a handful of pumpkin seeds");
    expect(d[0]!.say).toContain("now put a handful of pumpkin seeds on it.");
    for (const o of d) expect(o.missing ?? "").not.toMatch(/bacon|ham|turkey|chicken|salami|tuna|salmon|sardine|beef/);
  });
  test("the nut allergy", async () => {
    const d = await play("nut allergy", [
      ["07:00", "a coffee"], ["10:00", "a yogurt"], ["13:00", "a bowl of soup"], ["16:00", "(bell)"], ["16:30", "had it"],
    ], { allergies: ["nuts"] });
    for (const o of d) expect(o.missing ?? "").not.toMatch(/peanut|almond|walnut|cashew|pistachio|trail|granola|cereal/);
  });
  test("the snacker", async () => {
    const d = await play("snacker", [
      ["09:00", "an apple"], ["10:45", "some chips"], ["12:00", "a cookie"], ["15:00", "some crackers"],
      ["17:00", "a chocolate bar"], ["20:45", "a banana"],
    ]);
    const picks = d.map((o) => o.missing && o.offer).filter(Boolean) as string[];
    const mains = picks.map((p) => biteNamed(p)!.of[0]![0]);
    expect(new Set(mains).size).toBe(mains.length);
    expect(mains.filter((m) => m === "avocado").length).toBeLessThanOrEqual(1);
    expect(picks.join(" ")).not.toMatch(/strawberr|peach|melon/);
  });
});

const line = (what: string, at: string, over: Partial<Line> = {}): Line => ({
  id: 1, at, who: "you", what, kcal: 100, was: null, protein: 3, carbs: 10, fat: 3, fiber: 1, ...over,
});
const visit = (lines: Line[] = [], over: Partial<Profile> | null = null) =>
  ({ ...blankVisit(), day: "2026-12-28", lines, profile: over ? profile(over) : null });

describe("what goes with it", () => {
  test("every everyday food has a partner he can name", () => {
    for (const [food, names] of PARTNERS) {
      for (const n of names) expect([food, n, !!biteNamed(n)]).toEqual([food, n, true]);
      const bite = nextBite(visit([line(food, "12:00", { kcal: 400 })]), 12 * 60 + 5)!;
      expect([food, names.includes(bite.name) ? "partner" : bite.name]).toEqual([food, "partner"]);
    }
  });
  test("until half past ten, only breakfast", () => {
    const refused: string[] = [];
    for (let i = 0; i < 120; i++) {
      const b = nextBite(visit([line("a coffee with milk", "05:42")]), 5 * 60 + 42, { refused });
      if (!b) break;
      expect(b.name).toMatch(BREAKFAST);
      refused.push(b.name);
    }
  });
});

describe("«none» is no allergy", () => {
  test("in every spelling of it", () => {
    for (const word of ["none", "no", "n/a", "N/A", "nothing", "No allergies", "nessuna", "none."]) {
      const p = profile({ allergies: [word] });
      expect([word, stumped(p)]).toEqual([word, null]);
      expect(safeBite(biteNamed("leftover chicken")!, p)).toBe(true);
    }
  });
});

describe("«ate it»", () => {
  const plate = "Polenta with mushrooms and beans";
  test("claims tonight's plate, as many as they said", () => {
    expect(ateTonight("ate it", plate)).toEqual({ plates: 1, rest: "" });
    expect(ateTonight("Had it.", plate)).toEqual({ plates: 1, rest: "" });
    expect(ateTonight("had the polenta", plate)).toEqual({ plates: 1, rest: "" });
    expect(ateTonight("two plates of it", plate)).toEqual({ plates: 2, rest: "" });
    expect(ateTonight("Ate it, two plates, and a beer", plate)).toEqual({ plates: 2, rest: "a beer" });
  });
  test("and nothing else", () => {
    for (const no of ["ate that banana", "had a burger", "have I had it?", "I haven't had it", "had the soup"]) {
      expect([no, ateTonight(no, plate)]).toEqual([no, null]);
    }
  });
});
