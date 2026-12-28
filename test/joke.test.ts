// Piece F2: two halves, always both. The brain's joke about what they had, and code's order with the right food.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, type Profile } from "../lib/store";
import { QUIPS, ORDERS, jokeOf } from "../lib/character";
import { BITES } from "../lib/bites";
import { READY, SAID } from "../public/judge.js";
import { eat, gateway, kitchen, visitor } from "./helpers";

const REAL = join(import.meta.dir, "..", "data", "foods.json");
const wine = "A whole bottle of red at six in the morning. Bold. Don't tell accounting.";

function brain(say: string, what = "a yogurt", food = "yogurt") {
  const g = gateway({ chat: [eat({ lines: [{ who: "you", what, food, amount: 1, unit: null }], say })] });
  const k = kitchen({ env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake });
  return { g, v: visitor(k.app) };
}
const raw = async (v: ReturnType<typeof visitor>, text: string) => (await v.raw("/api/talk", { text })).body;
const sentences = (s: string) => s.match(/[^.!?]+[.!?]+/g) ?? [];
const biteIn = (say: string, bite: string) => expect(say.toLowerCase()).toContain(bite.toLowerCase());
const allQuips = Object.values(QUIPS).flat();

describe("the joke is never lost", () => {
  test("his line stands and the order with the chosen food comes after it", async () => {
    const { v, g } = brain("Yogurt at the sink. Waterfront dining.");
    const out = await raw(v, "a yogurt");
    expect(out.say).toStartWith("Yogurt at the sink. Waterfront dining. ");
    biteIn(out.say, out.state.missing);
    const system = g.calls.find((c) => c.path.endsWith("/v1/messages"))!.body.system;
    expect(system).toContain("NEXT BITE");
    expect(system).not.toContain(out.state.missing + "»");
  });
  test("an order, a food of its own, a number, a question or praise goes, the rest stays", () => {
    const own = new Set(["yogurt"]);
    const foreign = new Set(["salad", "egg", "yogurt", "bread"]);
    const of = (s: string) => jokeOf(s, own, foreign);
    for (const slip of ["Now eat a banana.", "Eat something real.", "Go get a fork.", "You need a plate.", "Where's the salad?", "This wants a salad beside it.",
      "That's 200 of somethin'.", "Good.", "Good choice.", "Good order.", "Nice one, chief.", "Proud of you.", "Grab the spoon, pal.", "Cute, now make a real one.", "Got it down. It's on your check."]) {
      expect([slip, of(`Yogurt, lovely. ${slip}`)]).toEqual([slip, ["Yogurt, lovely."]]);
    }
    expect(of("Yogurt, lovely, good. Standing up.")).toEqual(["Standing up."]);
    expect(of("Yogurt at 11:30. It's trying too hard.")).toHaveLength(2);
    expect(of(wine)).toEqual(sentences(wine).map((s) => s.trim()));
    expect(of("Yogurt for dinner. Somebody call the health inspector.")).toHaveLength(2);
    expect(of("Good lord, that yogurt's lonely.")).toHaveLength(1);
  });
  test("nothing left of it: a quip from the shelf, and still the order", async () => {
    const { v } = brain("Good. Now eat a steak.");
    const out = await raw(v, "a yogurt");
    expect(allQuips.some((q) => out.say.startsWith(q))).toBe(true);
    biteIn(out.say, out.state.missing);
    expect(out.say).not.toContain("Good.");
    expect(out.say).not.toContain("steak");
  });
  test("three sentences at most, short enough to be spoken whole", async () => {
    const { v } = brain("Yogurt. In a cup. With a spoon. Standing up. Like a horse at a very small trough, every single morning of the week, pal.");
    const out = await raw(v, "a yogurt");
    expect(sentences(out.say).length).toBeLessThanOrEqual(3);
    expect(out.say.length).toBeLessThanOrEqual(140);
    biteIn(out.say, out.state.missing);
  });
  test("«Good.» is never his answer to food, with no brain either", async () => {
    const k = kitchen({ env: { BILLY_FAKE: "1", BILLY_FOODS: REAL } });
    const v = visitor(k.app);
    const said: string[] = [];
    for (const text of ["a yogurt", "an apple", "a bagel", "a cookie", "a coffee", "a salad"]) {
      const out = await raw(v, text);
      expect(out.say).not.toMatch(/\bGood\./);
      expect(out.say).not.toEqual(said.at(-1));
      said.push(out.say);
    }
  });
});

describe("the shelf and the orders", () => {
  test("at least 25 quips by kind, none with an order, a food to eat or a number", () => {
    expect(Object.keys(QUIPS).sort()).toEqual(["coffee", "drink", "meal", "nothing", "snack", "sweet", "theirs", "veg"]);
    expect(allQuips.length).toBeGreaterThanOrEqual(25);
    expect(new Set(allQuips).size).toBe(allQuips.length);
    for (const q of allQuips) {
      expect([q, jokeOf(q, new Set(), new Set()).join(" ")]).toEqual([q, q]);
      expect(q.length).toBeLessThanOrEqual(75);
    }
  });
  test("a good handful of ways to say it, for plates, drinks, small things and toppings", () => {
    for (const list of Object.values(ORDERS)) {
      expect(list.length).toBeGreaterThanOrEqual(3);
      for (const o of list) expect(o).toContain("FOOD");
    }
  });
  test("never the same way twice running", async () => {
    const k = kitchen({ env: { BILLY_FAKE: "1", BILLY_FOODS: REAL } });
    const v = visitor(k.app);
    const frames: string[] = [];
    let out = await raw(v, "a black coffee");
    for (const text of ["what should I eat?", "what next?", "feed me", "what now?", "what should I eat now?"]) {
      out = await raw(v, text);
      frames.push(out.say.toLowerCase().replace(out.state.missing.toLowerCase(), "FOOD"));
    }
    frames.forEach((f, i) => i && expect(f).not.toBe(frames[i - 1]));
  });
});

describe("the judges' ready answers are written", () => {
  const judge = () => {
    const g = gateway({ chat: [eat({ say: "The brain spoke." })] });
    const k = kitchen({ env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake });
    const jar = new Map<string, string>();
    const call = async (path: string, body: unknown) => {
      const headers: Record<string, string> = { "content-type": "application/json", "x-seat": "judge" };
      if (jar.size) headers.cookie = [...jar].map(([a, b]) => `${a}=${b}`).join("; ");
      const res = await k.app.handle(new Request("http://billy.test" + path, { method: "POST", headers, body: JSON.stringify(body) }));
      for (const line of res.headers.getSetCookie()) { const [n, val] = line.split(";")[0]!.split("="); jar.set(n!, val!); }
      return await res.json() as any;
    };
    return { g, say: (text: string) => call("/api/talk", { text }), do: (what: string) => call("/api/judge", { do: what }) };
  };
  const thought = (g: ReturnType<typeof gateway>) => g.calls.filter((c) => c.path.endsWith("/v1/messages")).length;
  const low = (s: string) => s.toLowerCase();

  test("spaghetti: his line, the bite on the check named, no brain", async () => {
    const b = judge();
    await b.do("open");
    const r = await b.say(READY[1][0]);
    expect(r.say).toStartWith("Two forkfuls? That ain't lunch, that's shopliftin'. ");
    expect(r.say).toEndWith(". Now.");
    expect(low(r.say)).toContain(low(r.state.missing));
    expect(r.state.check.lines.length).toBeGreaterThan(0);
    expect(r.state.judge.beat).toBe(2);
    expect(thought(b.g)).toBe(0);
  });
  test("nothing: his line with the bite", async () => {
    const b = judge();
    await b.do("open");
    const r = await b.say(READY[1][1]);
    expect(r.say).toStartWith("Forty plates out, none in. You're fired. ");
    expect(r.say).toEndWith(", you're hired back.");
    expect(low(r.say)).toContain(low(r.state.missing));
    expect(thought(b.g)).toBe(0);
  });
  test("cheddar and crackers: his line, the plate on the check, no brain", async () => {
    const b = judge();
    await b.do("open");
    await b.do("skip");
    await b.do("four");
    const r = await b.say(READY[3][0]);
    expect(r.say).toMatch(/^\d+ crackers and half a fist of cheddar\. First one's yours\. I'll watch the grill\.$/);
    expect(r.state.check.lines.length).toBe(1);
    expect(r.state.judge.beat).toBe(4);
    expect(thought(b.g)).toBe(0);
  });
  test("their own words go to the brain", async () => {
    const b = judge();
    await b.do("open");
    const r = await b.say("a bagel");
    expect(thought(b.g)).toBeGreaterThan(0);
    expect(r.say).toStartWith("The brain spoke. ");
  });
});

describe("a written line never passes over an allergy", () => {
  const profile = (allergies: string[]): Profile => ({
    name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [],
    loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
  });
  function seated(allergies: string[] | null) {
    const g = gateway({ chat: [eat({ say: "The brain spoke." })] });
    const path = join(mkdtempSync(join(tmpdir(), "joke-")), "billy.db");
    const k = kitchen({ env: { ...g.env, BILLY_FOODS: REAL }, fetch: g.fake, db: path });
    const jar = new Map<string, string>();
    const call = async (url: string, body?: unknown) => {
      const headers: Record<string, string> = { "content-type": "application/json", "x-seat": "judge" };
      if (jar.size) headers.cookie = [...jar].map(([a, b]) => `${a}=${b}`).join("; ");
      const res = await k.app.handle(new Request("http://billy.test" + url, { method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
      for (const line of res.headers.getSetCookie()) { const [n, val] = line.split(";")[0]!.split("="); jar.set(n!, val!); }
      return await res.json() as any;
    };
    const open = async () => {
      await call("/api/judge", { do: "open" });
      if (!allergies) return;
      const store = openStore(path);
      const id = jar.get("billy-judge")!;
      store.save(id, { ...store.load(id)!, profile: profile(allergies) });
    };
    return { open, call, say: (text: string) => call("/api/talk", { text }), do: (what: string) => call("/api/judge", { do: what }) };
  }

  test("dairy: no cheddar line", async () => {
    const b = seated(["dairy"]);
    await b.open();
    await b.do("skip");
    await b.do("four");
    const r = await b.say(READY[3][0]);
    expect(r.say).not.toContain(SAID[READY[3][0]!]!);
    expect(r.say.toLowerCase()).not.toContain("first one's yours");
  });
  test("a word he does not know: none of the written lines", async () => {
    for (const [beat, ready] of [[1, READY[1][0]], [1, READY[1][1]], [3, READY[3][0]]] as const) {
      const b = seated(["zorblax"]);
      await b.open();
      if (beat === 3) { await b.do("skip"); await b.do("four"); }
      const r = await b.say(ready!);
      expect(r.say).not.toMatch(/shopliftin|Forty plates|First one's yours|Bread/);
    }
  });
  test("an allergy that the line does not touch keeps it", async () => {
    const b = seated(["peanut"]);
    await b.open();
    await b.do("skip");
    await b.do("four");
    expect((await b.say(READY[3][0])).say).toContain("First one's yours. I'll watch the grill.");
  });
  test("the seat takes no profile", async () => {
    const b = seated(null);
    await b.open();
    await b.call("/api/profile", { profile: profile(["dairy"]) });
    expect((await b.call("/api/state")).profile).toBeNull();
  });
});
