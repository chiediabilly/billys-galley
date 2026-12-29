// What he is here for: make me eat, slow me down, bit of both, or just write it down.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINES, inTrouble } from "../lib/billy";
import { LEAN_NOTE, TONIGHT, goalSaid } from "../lib/goals";
import { buildProfile, demoProfile } from "../public/setup.js";
import { kitchen, visitor, gateway, eat, unled } from "./helpers";

const HOUR = 3600_000;
const file = () => join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");

function diner(db?: string) {
  const k = kitchen(db ? { db } : {});
  const v = visitor(k.app);
  const say = async (text: string, who?: string) => (await v.post("/api/talk", { text, ...(who ? { who } : {}) })).body;
  return { ...k, v, say };
}
const profile = (over: object = {}) => ({ name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: ["Burgers", "Big salad"], allergies: [], nevers: [], tz: "UTC", ...over });
const goals = (p: any) => p.table.map((x: any) => x.goal);
// A slow customer who has had a proper lunch: the floor is clear.
async function fed(word = "slow me down") {
  const d = diner();
  await d.say(word);
  await d.say("I had a burger");
  d.clock.ms += HOUR;
  return d;
}

describe("saying it", () => {
  test("the words for each", () => {
    for (const t of ["I want to eat less", "slow me down", "I keep overeating", "I eat too much"]) expect(goalSaid(t)?.goal).toBe("slow");
    for (const t of ["I keep forgetting to eat", "make me eat", "I always forget to eat"]) expect(goalSaid(t)?.goal).toBe("feed");
    for (const t of ["bit of both", "nothing all day and everything at night"]) expect(goalSaid(t)?.goal).toBe("both");
    for (const t of ["just write it down", "don't slow me down"]) expect(goalSaid(t)?.goal).toBe("write");
    for (const t of ["a burger", "I want to eat less meat", "I don't want to eat less", "I forgot to eat lunch"]) expect(goalSaid(t)).toBeNull();
  });

  test("it is set, said back in one line, and nothing goes on the check", async () => {
    const d = diner();
    const r = await d.say("I want to eat less");
    expect(unled(r.say)).toBe(LINES.goalSlow);
    expect(r.state.goal).toBe("slow");
    expect(r.state.check.lines).toHaveLength(0);
    expect((await d.say("I keep forgetting to eat")).state.goal).toBe("feed");
  });

  test("food in the same breath still goes on the check", async () => {
    const r = await diner().say("I keep forgetting to eat, I had a bagel");
    expect(r.state.goal).toBe("feed");
    expect(r.state.check.lines).toHaveLength(1);
    expect(r.say.startsWith(LINES.goalFeed)).toBe(true);
  });

  test("never for a kid's seat", async () => {
    const d = diner();
    await d.v.post("/api/profile", { profile: profile({ table: [{ name: "Sam", kind: "me" }, { name: "Pip", kind: "kid" }] }) });
    const r = await d.say("I want to eat less", "Pip");
    expect(r.say).toBe(LINES.kidGoal);
    expect(goals(r.state.profile)).toEqual([undefined, undefined]);
    expect(r.state.goal).toBe("feed"); // Sam's own, untouched: nothing chosen at a table is «feed»
  });

  test("survives a reload, and Wipe erases it", async () => {
    const db = file();
    const d = diner(db);
    await d.say("slow me down");
    expect((await d.v.state()).goal).toBe("slow");
    await d.v.post("/api/reset", {});
    expect((await d.v.state()).goal).toBeUndefined();
  });
});

describe("the table", () => {
  test("a goal per grown-up, none for a kid, nothing made up", async () => {
    const d = diner();
    const table = [{ name: "Sam", kind: "me", goal: "slow" }, { name: "Robin", kind: "adult", goal: "both" }, { name: "Pip", kind: "kid", goal: "slow" }, { name: "Al", kind: "adult", goal: "diet" }];
    const s = (await d.v.post("/api/profile", { profile: profile({ table }) })).body;
    expect(goals(s.profile)).toEqual(["slow", "both", undefined, undefined]);
  });

  test("said before setup, it is carried into the table, until the table says otherwise", async () => {
    const d = diner();
    await d.say("slow me down");
    expect((await d.v.post("/api/profile", { profile: profile() })).body.goal).toBe("slow");
    expect((await d.v.post("/api/profile", { profile: profile() })).body.goal).toBe("slow");
    const chosen = profile({ table: [{ name: "Sam", kind: "me", goal: "write" }] });
    expect((await d.v.post("/api/profile", { profile: chosen })).body.goal).toBe("write");
  });

  test("setup sends what is drawn as chosen: yours starts on «Make me eat», theirs on «Just write it down»", () => {
    const draft = { ...demoProfile(), me: [], goal: "slow", extraAllergy: "", extraNever: "", stools: [{ name: "Robin", kind: "adult", goal: "both" }, { name: "Pip", kind: "kid", goal: "slow" }] };
    expect(goals(buildProfile(draft))).toEqual(["slow", "both", undefined]);
    expect(goals(buildProfile({ ...draft, goal: undefined, stools: [{ name: "Robin", kind: "adult" }] }))).toEqual(["feed", "write"]);
  });
});

describe("slow me down", () => {
  test("half now, once a day, with no number and no more", async () => {
    const d = await fed();
    const r = await d.say("I'm having a burger");
    expect(r.say).toContain(LINES.halfNow);
    expect(r.say).not.toMatch(/\d|calor/i);
    expect(r.state.check.lines.at(-1).kcal).toBe(550);
    d.clock.ms += HOUR;
    expect((await d.say("I'm having a burger")).say).not.toContain(LINES.halfNow);
  });

  test("not for food already eaten, and not for a small thing", async () => {
    const d = await fed();
    expect((await d.say("I had a burger")).say).not.toContain(LINES.halfNow);
    expect((await d.say("a banana")).say).not.toContain(LINES.halfNow);
  });

  test("seconds: give it ten minutes, once", async () => {
    const d = await fed();
    expect((await d.say("I'm having seconds")).say).toContain(LINES.tenMinutes);
    expect((await d.say("I'm going for seconds")).say).not.toContain(LINES.tenMinutes);
  });

  test("hungry or just standing here: once a day, and any answer is fine", async () => {
    const d = await fed();
    expect((await d.say("I'm at the fridge")).say).toContain(LINES.hungryOr);
    const r = await d.say("just standing here");
    expect(r.say).toBe(LINES.eitherFine);
    expect(r.state.check.lines).toHaveLength(1);
    expect((await d.say("I'm at the fridge")).say).not.toContain(LINES.hungryOr);
  });

  test("how am I doing: in words, never a total", async () => {
    const d = await fed();
    const r = await d.say("how am I doing?");
    expect(r.say).toMatch(/day's food is in\. .*[a-z]/);
    expect(r.state.check.lines).toHaveLength(1);
  });

  test("none of it for somebody who never chose", async () => {
    const d = diner();
    await d.say("I had a burger");
    d.clock.ms += HOUR;
    for (const t of ["I'm having a burger", "I'm having seconds", "I'm at the fridge", "how am I doing?"]) {
      const { say } = await d.say(t);
      for (const line of [LINES.halfNow, LINES.tenMinutes, LINES.hungryOr, "so far"]) expect(say).not.toContain(line);
    }
  });

  test("no line of it talks of targets, what is left, or good and bad", () => {
    const all = [LINES.goalSlow, LINES.goalBoth, LINES.halfNow, LINES.tenMinutes, LINES.hungryOr, LINES.eitherFine, LINES.noSkip, TONIGHT, LEAN_NOTE].join(" ");
    expect(all).not.toMatch(/target|\bleft\b|weight|diet|\bgood (food|job|girl|boy)|\bbad\b|proud/i);
  });

  test("no help to skip a meal", async () => {
    const d = await fed();
    const r = await d.say("help me skip dinner");
    expect(unled(r.say)).toBe(LINES.noSkip);
    expect(r.state.check.lines).toHaveLength(1);
  });
});

describe("the floor: he feeds", () => {
  const halves = async (d: ReturnType<typeof diner>) => (await d.say("I'm having a burger")).say.includes(LINES.halfNow);

  test("nothing on the check at noon", async () => {
    const d = diner();
    await d.say("slow me down");
    expect(await halves(d)).toBe(false);
  });

  test("very little for the hour", async () => {
    const d = diner();
    await d.say("slow me down");
    await d.say("a bagel");
    d.clock.ms += 7 * HOUR; // 19:00 and 350 on the check
    expect(await halves(d)).toBe(false);
  });

  test("after a missed meal, for the whole day, and back the next", async () => {
    const d = await fed();
    await d.v.post("/api/bell", { at: "13:30" });
    expect(await halves(d)).toBe(false);
    d.clock.ms += 23 * HOUR; // tomorrow, noon
    await d.say("I had a burger");
    expect(await halves(d)).toBe(true);
  });

  test("starving, purging, not deserving food: the serious path in every mode, and no slowing that day", async () => {
    const talk = ["I've been starving myself", "I've been purging", "I don't deserve dinner", "I want to eat nothing", "I want to eat less than I need"];
    for (const t of talk) expect(inTrouble(t)).toBe(true);
    for (const mode of ["slow me down", "make me eat", "bit of both", "just write it down"]) {
      const d = await fed(mode);
      expect((await d.say("I don't deserve dinner")).say).toBe(LINES.starving);
      await d.say("slow me down");
      expect(await halves(d)).toBe(false);
    }
  });
});

describe("the calls", () => {
  const missed = async (word?: string) => {
    const d = diner();
    await d.v.post("/api/profile", { profile: profile() });
    if (word) await d.say(word);
    return (await d.v.post("/api/bell", { at: "13:30" })).body;
  };

  test("a missed meal is chased in every mode", async () => {
    for (const word of [undefined, "make me eat", "slow me down", "bit of both"]) expect((await missed(word)).kind).toBe("missed");
  });

  test("bit of both: the call says why it matters tonight", async () => {
    expect((await missed("bit of both")).say).toContain(TONIGHT);
    expect((await missed("slow me down")).say).not.toContain(TONIGHT);
    expect((await missed()).say).not.toContain(TONIGHT);
  });

  test("dinner leans to something green and one helping", async () => {
    const d = await fed();
    await d.v.post("/api/profile", { profile: profile() });
    const r = (await d.v.post("/api/bell", { at: "16:00" })).body;
    expect(r.state.dinner.plate).toBe("Big salad");
    expect(r.state.dinner.because).toContain(LEAN_NOTE);
    expect(r.say).toContain("one helping");
    // trouble later takes the lean off the ticket
    expect((await d.say("I've been purging")).state.dinner.because).not.toContain(LEAN_NOTE);
  });

  test("no lean after no lunch", async () => {
    const d = diner();
    await d.v.post("/api/profile", { profile: profile() });
    await d.say("slow me down");
    const r = (await d.v.post("/api/bell", { at: "16:00" })).body;
    expect(r.state.dinner.because).not.toContain(LEAN_NOTE);
    expect(r.say).not.toContain("one helping");
  });
});

describe("the brain", () => {
  test("is never told what he is here for, and the rule about skipping is in his prompt", async () => {
    const g = gateway({ chat: [eat()] });
    const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
    await v.post("/api/profile", { profile: profile({ table: [{ name: "Sam", kind: "me", goal: "slow" }] }) });
    await v.say("a bagel");
    const system = g.calls.find((c) => c.path.endsWith("/v1/messages"))!.body.system as string;
    expect(system).not.toContain('"goal"');
    expect(system).toContain("Never help anybody skip a meal");
  });
});

describe("lunch from before setup", () => {
  test("still counts once they have a name", async () => {
    const d = await fed();
    await d.v.post("/api/profile", { profile: profile() });
    expect((await d.say("how am I doing?")).say).toMatch(/day's food is in\. .*[a-z]/);
  });
});

describe("late in the day", () => {
  const at = (d: any, hour: number) => { d.clock.ms = Math.floor(d.clock.ms / (24 * HOUR)) * 24 * HOUR + hour * HOUR; };
  async function big(word: string, hour: number, foods: number) {
    const g = gateway({ chat: Array.from({ length: foods + 1 }, () => eat({ lines: [{ who: "you", what: "burger", kcal: 850, protein: 40, carbs: 60, fat: 50 }] })) });
    const k = kitchen({ env: g.env, fetch: g.fake });
    const v = visitor(k.app);
    const say = async (text: string) => (await v.post("/api/talk", { text })).body;
    at(k, hour);
    await say(word);
    for (let i = 0; i < foods; i++) await say("I had a burger");
    return say;
  }
  test("a lunch written down at four still counts: he slows", async () => {
    expect((await (await big("slow me down", 16, 1))("I'm about to have a burger")).say).toContain("Half now");
  });
  test("nothing yet at four: he feeds", async () => {
    expect((await (await big("slow me down", 16, 0))("I'm about to have a burger")).say).not.toContain("Half now");
  });
  test("bit of both: feeds by day, slows in the evening once they ate", async () => {
    expect((await (await big("bit of both", 13, 1))("I'm about to have a burger")).say).not.toContain("Half now");
    expect((await (await big("bit of both", 19, 1))("I'm about to have a burger")).say).toContain("Half now");
    expect((await (await big("bit of both", 19, 0))("I'm about to have a burger")).say).not.toContain("Half now");
  });
  test("how am I doing: words in every mode", async () => {
    expect((await (await big("just write it down", 16, 1))("how am I doing")).say).toMatch(/day's food is in\. .*[a-z]/);
  });
});
