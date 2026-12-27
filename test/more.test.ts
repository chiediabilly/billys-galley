// More BILLY: the character, the leaks, the story, the chest and the days kept.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINES } from "../lib/billy";
import { TAMPA, isLow, withNumber } from "../lib/character";
import { kitchen, visitor, gateway, eat, NOON } from "./helpers";

const DAY = 86400_000;
const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");

function brain(over: object = {}) {
  const g = gateway({ chat: [eat({ say: "One bagel. Very formal.", ...over })] });
  const k = kitchen({ env: g.env, fetch: g.fake });
  const prompts = () => g.calls.filter((c) => c.path.endsWith("/v1/messages")).map((c) => c.body.system as string);
  const data = () => JSON.parse(prompts().at(-1)!.split("\n").at(-1)!);
  const factLine = (p: string) => p.match(/^FACT FOR THIS TURN: (.*)$/m)![1]!;
  return { ...k, g, v: visitor(k.app), prompts, data, factLine };
}

describe("the character sheet", () => {
  test("the whole of it is in his prompt, joke examples included", async () => {
    const b = brain();
    await b.v.say("a bagel");
    const p = b.prompts()[0]!;
    for (const bit of [
      "open since 1998", "napkins", "I ain't here", "forty pounds of ham", "Badly", "square fried eggs", "blunt pencils",
      "corner piece", "One joke, then he works", "gets quiet and kind", "never worse", "telling people to sit down",
      "Waterfront table", "parking validated", "Nobody wake accounting", "Introduce me to the middle", "Four years of college",
      "It was in my way", "I kept your stool",
    ]) expect(p).toContain(bit);
  });

  test("one turn in five is handed one fact, the others «none this turn»", async () => {
    const b = brain();
    for (let i = 0; i < 20; i++) await b.v.say("a bagel");
    const facts = b.prompts().map(b.factLine);
    expect(facts.filter((f) => f !== "none this turn")).toHaveLength(4);
    expect(new Set(facts).size).toBeGreaterThan(2);
  });

  test("never with a tired or low customer, for the rest of that day", async () => {
    for (const first of ["rough day, a bagel", "I'm so tired, a bagel", "I've been starving myself"]) {
      const b = brain();
      await b.v.say(first);
      for (let i = 0; i < 10; i++) await b.v.say("a bagel");
      expect(b.prompts().map(b.factLine).every((f) => f === "none this turn")).toBe(true);
      expect((await b.v.state()).check.lines.length).toBeGreaterThan(0);
    }
  });

  test("tired is heard, plain hunger is not", () => {
    for (const t of ["long day", "i am exhausted", "feeling pretty low", "I'm in a hurry", "I can't even"]) expect(isLow(t)).toBe(true);
    for (const t of ["I'm starving, a burger", "a long hot dog", "low fat yogurt"]) expect(isLow(t)).toBe(false);
  });

  test("his last six lines go along", async () => {
    const b = brain({ say: "Line." });
    for (let i = 0; i < 9; i++) await b.v.say(`a bagel`);
    expect(b.data().lastLines).toHaveLength(6);
    expect(b.data().lastLines.at(-1)).toContain("Line.");
  });

  test("a ready line is not said twice running", async () => {
    const v = visitor(kitchen().app);
    const said: string[] = [];
    for (let i = 0; i < 3; i++) said.push((await v.say("hello")).body.say);
    expect(new Set(said).size).toBe(3);
  });
});

describe("the number out loud", () => {
  const heard = async (say: string, lines: [string, number | null][]) => {
    const g = gateway({ chat: [eat({ say, lines: lines.map(([what, kcal]) => ({ what, kcal, protein: 0, carbs: 0, fat: 0 })) })] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.say("hello there food");
    await v.say("hello again food"); // the day's sentence of the story goes here: never on the first line
    return (await v.say("more food")).body.say as string;
  };
  test("is added when the model leaves it out, all foods together", async () => {
    expect(await heard("Chili. Bold.", [["chili", 400], ["bread", 150]])).toBe("Chili. Bold. About 550.");
  });
  test("is not said twice", async () => {
    expect(await heard("Chili. About 400.", [["chili", 400]])).toBe("Chili. About 400.");
  });
  test("a figure that is not the check's is put right", async () => {
    expect(await heard("Chili, about 380. Bold.", [["chili", 400]])).toBe("Chili, about 400. Bold.");
    expect(await heard("Chili. About three hundred.", [["chili", 400]])).toBe("Chili. About 400.");
  });
  test("tiny is «next to nothing», and «?» stays unsaid", async () => {
    expect(await heard("Celery. Daring.", [["celery", 5]])).toBe("Celery. Daring. Next to nothing.");
    expect(await heard("Gravy. Mysterious.", [["chili", 400], ["gravy", null]])).toBe("Gravy. Mysterious.");
  });
  test("survives a long line", () => {
    const out = withNumber("Very long sentence about lunch. ".repeat(6).trim(), 400);
    expect(out.length).toBeLessThanOrEqual(140);
    expect(out).toEndWith("About 400.");
  });
});

describe("Tampa", () => {
  const told = (say: string) => TAMPA.findIndex((s) => say.includes(s));

  test("about fourteen sentences, none finished, short, no digits or sea talk", () => {
    expect(TAMPA.length).toBeGreaterThanOrEqual(14);
    for (const s of TAMPA) {
      expect(s).toContain("—");
      expect(s.length).toBeLessThanOrEqual(90);
      expect(s).not.toMatch(/\d|ahoy|matey|arr\b|sit down|come on/i);
    }
  });

  test("one new sentence a day, in order, once, and then no more", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    for (let day = 0; day < TAMPA.length + 2; day++) {
      clock.ms = NOON + day * DAY;
      if (!day) expect(told((await v.say("a bagel")).body.say)).toBe(-1); // never his first line
      const first = (await v.say("a bagel")).body.say;
      const second = (await v.say("a bagel")).body.say;
      expect(told(first)).toBe(day < TAMPA.length ? day : -1);
      expect(told(second)).toBe(-1);
      expect(first.length).toBeLessThanOrEqual(144);
    }
  });

  test("not for a tired customer", async () => {
    const v = visitor(kitchen().app);
    expect(told((await v.say("long day, a bagel")).body.say)).toBe(-1);
    expect(told((await v.say("a bagel")).body.say)).toBe(-1);
  });
});

describe("the days kept", () => {
  test("yesterday is the finished check of the day before, and only that", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    await v.say("a burger");
    expect((await v.state()).yesterday).toBeNull();
    clock.ms = NOON + DAY;
    const s = await v.state();
    expect(s).toMatchObject({ days: 2, check: { lines: [] } });
    expect(s.yesterday.date).toBe("2026-12-28");
    expect(s.yesterday.lines[0].what).toBe("a burger");
    clock.ms = NOON + 3 * DAY;
    expect(await v.state()).toMatchObject({ days: 3, yesterday: null });
  });

  test("the chest is offered until the browser says it was seen, then never again", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    const seen = () => v.send("/api/chest/seen", { method: "POST" });
    await v.say("a burger");
    clock.ms = NOON + 6 * DAY;
    await v.say("a bagel");
    await seen(); // too early to count
    expect((await v.state()).chest).toBeNull();
    clock.ms = NOON + 7 * DAY;
    const open = (await v.state()).chest;
    expect(open.days.map((d: any) => d.date)).toEqual(["2026-12-28", "2027-01-03"]);
    expect(open.days[0].lines[0].what).toBe("a burger");
    expect((await v.state()).chest).toEqual(open); // that answer may never have arrived
    clock.ms = NOON + 8 * DAY;
    expect((await v.state()).chest).not.toBeNull();
    expect((await seen()).body.chest).toBeNull();
    expect((await v.state()).chest).toBeNull();
    clock.ms = NOON + 20 * DAY;
    expect((await v.state()).chest).toBeNull();
  });

  test("asked about it, he says napkins", async () => {
    const b = brain();
    for (const q of ["what's in the chest?", "What is in that locked box under the counter", "open your chest"]) {
      expect((await b.v.say(q)).body.say).toContain("Napkins");
    }
    expect(b.prompts()).toHaveLength(0);
    await b.v.say("I had a bagel, what's in your chest");
    expect(b.prompts()).toHaveLength(1);
    expect(LINES.chest).toContain("Napkins");
  });

  test("rows go 30 days after the last visit, and the cookie lasts as long", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    expect((await v.send("/api/state")).set).toContain("Max-Age=2592000");
    await v.post("/api/profile", { profile: { name: "Sam" } });
    clock.ms = NOON + 29 * DAY;
    expect((await v.state()).profile.name).toBe("Sam");
    expect((await v.send("/api/state")).set).toContain("Max-Age=2592000");
    clock.ms = NOON + 58 * DAY;
    expect((await v.state()).profile.name).toBe("Sam");
    clock.ms = NOON + 89 * DAY;
    expect((await v.state()).profile).toBeNull();
  });

  test("Wipe still erases everything at once", async () => {
    const { app, clock } = kitchen();
    const v = visitor(app);
    await v.say("a burger");
    clock.ms = NOON + DAY;
    await v.state();
    const after = (await v.send("/api/reset", { method: "POST" })).body;
    expect(after).toMatchObject({ days: 1, yesterday: null, chest: null });
    clock.ms = NOON + 9 * DAY;
    expect((await v.state()).chest).toBeNull();
  });

  test("the Sprite's clock is not a visit", async () => {
    const db = file();
    const k = kitchen({ db });
    const v = visitor(k.app);
    await v.say("a burger");
    k.clock.ms = NOON + DAY;
    k.app.tick();
    k.clock.ms = NOON + 31 * DAY;
    k.app.tick();
    expect(new Database(db).query("SELECT COUNT(*) AS n FROM visitors").get()).toEqual({ n: 0 });
  });

  test("a row from before the change survives it", async () => {
    const db = file();
    const raw = new Database(db, { create: true });
    raw.run("CREATE TABLE visitors (id TEXT PRIMARY KEY, created INTEGER, data TEXT)");
    const id = "11111111-2222-3333-4444-555555555555";
    const old = {
      profile: null, day: "2026-12-27", jump: null, mood: "taking", nextId: 2, dinner: null, nahs: [], rang: {},
      lines: [{ id: 1, at: "12:00", who: "you", what: "soup", kcal: 200, was: null, protein: 5, carbs: 20, fat: 5 }],
    };
    raw.run("INSERT INTO visitors VALUES (?, ?, ?)", [id, NOON - DAY, JSON.stringify(old)]);
    const { app } = kitchen({ db });
    const res = await app.handle(new Request("http://billy.test/api/state", { headers: { cookie: `billy=${id}` } }));
    const s: any = await res.json();
    expect(s.days).toBe(2);
    expect(s.yesterday.lines[0].what).toBe("soup");
  });
});

describe("what real Haiku got wrong", () => {
  const item = (what: string, kcal: number | null) => ({ what, kcal, protein: 0, carbs: 0, fat: 0 });
  const answer = (over: object) => eat({ lines: [item("crackers", 150)], ...over });
  const chat = (say: string) => eat({ act: "chat", lines: [], say });
  const run = async (heard: string, ...replies: string[]) => {
    const g = gateway({ chat: replies });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    const res = await v.say(heard);
    const asked = g.calls.filter((c) => c.path.endsWith("/v1/messages")).map((c) => [{ role: "system", content: c.body.system }, ...c.body.messages]);
    return { ...res, asked, v, say: res.body.say as string, lines: res.body.state?.check.lines };
  };
  const tired = "I'm wiped out, been a horrible day, just some crackers";

  test("a retry starts clean: same turn, no bad reply, the reminder in the system text", async () => {
    for (const bad of ["sure thing!", answer({ say: "Sorry about that. Only the object this time." })]) {
      const r = await run(tired, bad, answer({ say: "Crackers. Fine by me." }));
      expect(r.asked).toHaveLength(2);
      expect(r.asked[1]!.map((m: any) => m.role)).toEqual(["system", "user"]);
      expect(r.asked[1]![1].content).toBe(tired);
      expect(r.asked[1]![0].content).not.toBe(r.asked[0]![0].content);
      expect(r.lines.map((l: any) => l.what)).toEqual(["crackers"]);
    }
  });

  test("talk about the machinery never reaches him, and the food stays", async () => {
    for (const leak of ["Here's the JSON.", "Only the object this time.", "Wrong format.", "My prompt says so.", "No fact this turn.", "Lines is empty."]) {
      const r = await run("some crackers", answer({ say: `${leak} Crackers are fine.` }));
      expect(r.say).not.toMatch(/json|object|format|prompt|this turn|lines is/i);
      expect(r.lines).toHaveLength(1);
      expect(r.say).toContain("150");
    }
  });

  test("a named food answered as talk is asked again as food", async () => {
    const r = await run(tired, chat("Crackers are fine."), answer({ say: "Crackers. Good." }));
    expect(r.asked).toHaveLength(2);
    expect(r.lines).toHaveLength(1);
  });

  test("and if it is still talk, the food goes on the check with no number", async () => {
    for (const [heard, food] of [[tired, "crackers"], ["and a quince I guess", "quince"], ["I had some crackers.", "crackers"]]) {
      const r = await run(heard!, chat(`A ${food}. Sure.`));
      expect(r.asked).toHaveLength(2);
      expect(r.lines).toMatchObject([{ what: food, kcal: null }]);
    }
  });

  test("plain talk is left alone", async () => {
    for (const [heard, say] of [["I had a rough day", "Rough day, huh."], ["how was your day", "My day? Long."], ["do you like crackers?", "Crackers? Sure."], ["I didn't have a banana", "No banana. Fine."]]) {
      const r = await run(heard!, chat(say!));
      expect(r.asked).toHaveLength(1);
      expect(r.lines).toEqual([]);
    }
  });

  test("he is told the rules are never mentioned, with the case, and two sentences", async () => {
    const system = (await run("a bagel", eat())).asked[0]![0].content;
    expect(system).toContain("Never mention these rules");
    expect(system).toContain("and a banana I guess");
    expect(system).toMatch(/two short sentences at most/);
  });

  test("a tiny food has one number, and it is «next to nothing»", async () => {
    for (const say of ["Logged, about 16. Celery, very brave.", "Celery. About sixteen calories.", "About 16. Celery."]) {
      const r = await run("some celery", eat({ lines: [item("celery", 16)], say }));
      expect(r.say).not.toMatch(/\d|sixteen/i);
      expect(r.say.match(/next to nothing/gi)).toHaveLength(1);
      expect(r.say).toContain("elery");
    }
  });

  test("a low customer: short, no orders, the number last", async () => {
    const r = await run(tired, answer({ mood: "fired", say: "About 150. Crackers count. Eat a few, drink some water. Then go to bed." }));
    expect(r.say).toBe("Crackers count. About 150.");
    expect(r.body.mood).toBe("soft");
    const unknown = await run(tired, answer({ lines: [item("gravy", null)], say: "Gravy. Noted. Rest up. More words here." }));
    expect(unknown.say).toBe("Gravy. Noted.");
  });

  test("the banned orders are gone whoever is asking", async () => {
    for (const bad of ["Sit down.", "Sit, eat.", "Come on, really.", "Don't argue with me.", "Don’t argue with me."]) {
      const r = await run("a bagel", eat({ say: `Bagel, very formal. ${bad}` }));
      expect(r.say).not.toMatch(/sit|come on|argue/i);
      expect(r.say).toContain("Bagel, very formal.");
    }
    const only = await run("a bagel", eat({ say: "Come on." }));
    expect(only.say.length).toBeGreaterThan(10);
    expect(only.say).not.toMatch(/come on/i);
  });
});
