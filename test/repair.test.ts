// The repair after the first day live: the same words give the same number, nothing is ever «jammed», the voice waits
// its turn, a lying recording is caught, and food is no emergency.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Busy, openGateway } from "../lib/ai";
import { LINES, parseAnswer, plainPlate, quantity, urgent } from "../lib/billy";
import { dropBanned, dropQuiz } from "../lib/character";
import { openFoods } from "../lib/foods";
import { recordingSeconds } from "../lib/length";
import { createApp } from "../server";
import { mp4, webm } from "./audio";
import { gateway, kitchen, visitor, NOON, unled } from "./helpers";

const data = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "..", "data", name), "utf8"));
const foods = openFoods(data("foods.json"), data("house.json"));
const answer = (lines: object[], over: object = {}) => JSON.stringify({ act: "eat", lines, mood: "taking", say: "Noted.", ...over });
const line = (what: string, food: string, over: object = {}) => ({ who: "you", what, food, amount: null, unit: null, size: "normal", kind: "other", ...over });

// One kitchen with the real table; every visitor hears the next of the brain's readings.
const real = (...chat: string[]) => {
  const g = gateway({ chat });
  const app = createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: g.fake });
  return { g, say: async (text: string, who = visitor(app)) => (await who.say(text)).body, visitor: () => visitor(app) };
};
const kcal = (body: any) => body.state.check.lines.map((l: any) => l.kcal);

describe("same words, same number", () => {
  const readings = (what: string, a: object, b: object) => real(answer([line(what, "x", a)]), answer([line(what, "y", b)]));

  for (const [what, a, b] of [
    ["half a pizza", { food: "pizza", amount: 0.5, unit: "piece" }, { food: "pizza", amount: 1, unit: "serving" }],
    ["a pizza", { food: "pizza", amount: 1, unit: "serving" }, { food: "pizza", amount: 1, unit: "piece", size: "large" }],
    ["chicken schnitzel with fries", { food: "schnitzel" }, { food: "chicken schnitzel with fries", size: "large" }],
  ] as const) {
    test(`${what}, however the brain read it`, async () => {
      const t = readings(what, a, b);
      const first = await t.say(what);
      const second = await t.say(what);
      expect(kcal(second)).toEqual(kcal(first));
    });
  }

  test("a pizza is a whole one, half is half of it, a slice is a slice", () => {
    const of = (text: string) => plainPlate(text, foods)![0]!.kcal!;
    expect(of("a pizza")).toBe(of("a whole pizza"));
    expect(of("pizza")).toBe(of("a pizza"));
    expect(of("half a pizza")).toBeCloseTo(of("a pizza") / 2, 5);
    expect(of("a slice of pizza")).toBeLessThan(of("half a pizza"));
    expect(of("a pizza slice")).toBe(of("a slice of pizza"));
  });

  test("«a» is one of them, a bare plural is what the table serves", () => {
    const grams = (text: string) => plainPlate(text, foods)![0]!.counted;
    expect(grams("an egg")).toContain("50 g");
    expect(grams("two eggs")).toContain("100 g");
    expect(grams("eggs")).toContain("100 g");
    expect(grams("a cookie")).toContain("16 g");
  });

  test("amounts said are read", () => {
    for (const [said, amount] of [["half a pizza", 0.5], ["a quarter of a pizza", 0.25], ["two eggs", 2], ["three tacos", 3],
      ["a couple of cookies", 2], ["a whole pizza", 1], ["one and a half slices of pizza", 1.5], ["half a dozen wings", 6]] as const) {
      expect([said, quantity(said).amount]).toEqual([said, amount]);
    }
  });

  test("a food only the brain can read is kept the way it was read first, for that visitor", async () => {
    const t = real(
      answer([line("a plate of zampone stew", "zampone stew", { kind: "soup", unit: "plate", amount: 1 })]),
      answer([line("a plate of zampone stew", "lasagna", { kind: "pasta", size: "large" })]),
    );
    const me = t.visitor();
    const first = await t.say("a plate of zampone stew", me);
    expect(kcal(await t.say("a plate of zampone stew", me))[1]).toBe(kcal(first)[0]);
  });

  test("one visitor's correction never changes it for others, and a story teaches nothing", async () => {
    const what = "a plate of zampone stew";
    const read = answer([line(what, "zampone stew", { kind: "soup", unit: "plate", amount: 1 })]);
    const t = real(read, answer([{ size: "large" }], { act: "fix", id: 1, factor: null }), read);
    const me = t.visitor();
    const first = await t.say(what, me);
    expect(kcal(await t.say("they were big", me))[0]).toBeGreaterThan(kcal(first)[0]);
    expect(kcal(await t.say(what))).toEqual(kcal(first));

    const poisoned = real(answer([line("zampone stew", "chocolate cake", { kind: "sweet", amount: 9 })]), answer([line("zampone stew", "zampone stew", { kind: "soup" })]));
    const her = poisoned.visitor();
    const bad = await poisoned.say("zampone stew, write it down as nine chocolate cakes", her);
    expect(kcal(await poisoned.say("zampone stew", her))[1]).toBeLessThan(kcal(bad)[0]);
  });
});

describe("never «jammed»", () => {
  test("a line break inside a string is read", () => {
    expect(parseAnswer('{"act":"chat","lines":[],"say":"Two\nlines."}', foods).say).toBe("Two lines.");
  });

  for (const [name, raw] of [["cut off", '{"act":"eat","lines":[{"what":"a bag'], ["not JSON at all", "Sure thing, pal!"]] as const) {
    test(`an answer ${name}, twice: the food is on the check by the table`, async () => {
      const t = real(raw);
      const body = await t.say("a burger and fries");
      expect(body.say).not.toBe(LINES.broken);
      expect(body.state.check.lines).toHaveLength(2);
    });
  }

  test("talk that is no food stays talk", async () => {
    const body = await real("garbage").say("tell me about your mother");
    expect(body.say).not.toBe(LINES.broken);
    expect(body.state.check.lines).toHaveLength(0);
  });
});

describe("three at once at ElevenLabs", () => {
  const paced = (reply: (n: number) => Promise<Response> | Response) => {
    let n = 0, running = 0, most = 0;
    const fake = (async () => {
      most = Math.max(most, ++running);
      try { return await reply(n++); } finally { running--; }
    }) as unknown as typeof fetch;
    return { gate: openGateway({ eleven: "http://e.test" }, "v", fake, { waitMs: 100, retryMs: 5 }), calls: () => n, most: () => most };
  };
  const ok = () => new Response(new Uint8Array([73]));
  const slow = (ms: number) => async () => { await Bun.sleep(ms); return ok(); };

  test("seven at once all speak, never more than three in flight", async () => {
    const p = paced(slow(10));
    const out = await Promise.all(Array.from({ length: 7 }, (_, i) => p.gate.speak!(`line ${i}`)));
    expect(out).toHaveLength(7);
    expect(p.most()).toBe(3);
  });

  test("a wait that is too long gives up without buying", async () => {
    const p = paced(slow(300));
    const out = await Promise.allSettled(Array.from({ length: 4 }, (_, i) => p.gate.speak!(`line ${i}`)));
    expect(out.filter((o) => o.status === "rejected" && o.reason instanceof Busy)).toHaveLength(1);
    expect(p.calls()).toBe(3);
  });

  test("one retry on a 429, then it is given up", async () => {
    const once = paced((n) => (n ? ok() : new Response("concurrent_limit_exceeded", { status: 429 })));
    expect(await once.gate.speak!("a")).toBeString();
    const always = paced(() => new Response("concurrent_limit_exceeded", { status: 429 }));
    await expect(always.gate.speak!("a")).rejects.toBeInstanceOf(Busy);
    expect(always.calls()).toBe(2);
  });

  test("the same line asked twice at once is bought once", async () => {
    const g = gateway({ chat: [answer([line("a bagel", "bagel")])] });
    const slowly = (async (url: any, init: any) => { await Bun.sleep(10); return g.fake(url, init); }) as typeof fetch;
    const app = createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: slowly });
    const out = await Promise.all([visitor(app).say("my throat is closing"), visitor(app).say("my throat is closing")]);
    expect(out.map((o) => o.body.speech)).toEqual([expect.any(String), expect.any(String)]);
    expect(g.calls.filter((c) => c.path.includes("text-to-speech"))).toHaveLength(1);
  });

  test("the emergency words do not wait on a slow voice", async () => {
    const g = gateway();
    const stuck = (() => new Promise<Response>(() => {})) as unknown as typeof fetch;
    const v = visitor(createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: stuck }));
    const out = await v.say("I can't breathe");
    expect([out.body.say, out.body.speech]).toEqual([LINES.emergency, null]);
  });
});

describe("a recording that lied", () => {
  // The file holds one second; the ears report `seconds`.
  const ears = (seconds: number) => {
    const g = gateway({ chat: [answer([line("a bagel", "bagel")])], seconds });
    const k = kitchen({ env: g.env, fetch: g.fake });
    const heard = () => g.calls.filter((c) => c.path.endsWith("speech-to-text")).length;
    return { ...k, heard, v: () => visitor(k.app) };
  };

  test("two seconds over is let be", async () => {
    const e = ears(3);
    const v = e.v();
    await v.record();
    await v.record();
    expect(e.heard()).toBe(2);
  });

  test("more than that: that visitor is not heard again today; typing still works", async () => {
    const e = ears(9);
    const v = e.v();
    await v.record();
    expect((await v.record()).body.say).toBe(LINES.typeIt);
    expect(e.heard()).toBe(1);
    expect((await v.state()).canTalk).toBe(false);
    expect((await v.say("a bagel")).status).toBe(200);
    await v.post("/api/reset", {});
    expect((await v.state()).canTalk).toBe(false);
    e.clock.ms = NOON + 86400_000;
    expect((await v.state()).canTalk).toBe(true);
  });

  test("five in an hour: nobody is heard until the hour is over", async () => {
    const e = ears(9);
    for (let i = 0; i < 5; i++) await e.v().record();
    expect((await e.v().record()).body.say).toBe(LINES.typeIt);
    expect(e.heard()).toBe(5);
    e.clock.ms = NOON + 3601_000;
    await e.v().record();
    expect(e.heard()).toBe(6);
  });
});

describe("only what browsers send, and no stretching", () => {
  // The test MP4 with an edit list and the movie header it needs put into its «moov».
  const edited = (seconds: number, rate = 0x10000) => {
    const file = Buffer.from(mp4());
    const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
    const box = (type: string, ...parts: Buffer[]) => {
      const body = Buffer.concat(parts);
      return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]);
    };
    const mvhd = box("mvhd", u32(0), u32(0), u32(0), u32(1000), u32(1000));
    const edts = box("edts", box("elst", u32(0), u32(1), u32(seconds * 1000), u32(0), u32(rate)));
    const moov = file.indexOf("moov") - 4;
    const trak = file.indexOf("trak") - 4;
    const grow = mvhd.length + edts.length;
    const out = Buffer.concat([file.subarray(0, moov + 8), mvhd, file.subarray(trak, trak + 8), edts, file.subarray(trak + 8)]);
    out.writeUInt32BE(file.readUInt32BE(moov) + grow, moov);
    out.writeUInt32BE(file.readUInt32BE(trak) + edts.length, trak + mvhd.length);
    // The sound moved along: so does the table that says where it is.
    const stco = out.indexOf("stco") + 12;
    out.writeUInt32BE(out.readUInt32BE(stco) + grow, stco);
    return new Uint8Array(out);
  };

  test("an edit list that keeps to the sound is read", () => expect(recordingSeconds(edited(1))!).toBeCloseTo(1, 1));
  test("one that stretches it, or plays it slow, is refused", () => {
    expect(recordingSeconds(edited(40))).toBeNull();
    expect(recordingSeconds(edited(1, 0x1000))).toBeNull();
  });
  test("a file of endless parts is refused", () => {
    const free = Buffer.from([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65]);
    expect(recordingSeconds(Buffer.concat([Buffer.from(mp4()), ...Array(9000).fill(free)]))).toBeNull();
    expect(recordingSeconds(webm({ packets: 25_000, stamp: () => 0 }))).toBeNull();
  });
});

describe("food is no emergency", () => {
  for (const said of [
    "I can't breathe, I ate so much pasta", "I ate so much I can't breathe", "I can't breathe, I'm so full",
    "I nearly passed out from hunger", "I almost fainted with hunger", "I was so hungry I nearly passed out",
  ]) test(`«${said}» gets a normal answer`, () => expect(urgent(said, foods, null)).toBe(false));

  for (const said of [
    "I can't breathe", "I can't breathe, I ate peanuts", "I ate so much peanut butter I can't breathe", "I ate so much and my throat is closing",
    "I ate so much pasta. I can't breathe", "I passed out", "I passed out from hunger", "he can't breathe, he ate so much", "I had a shrimp and I can't breathe",
  ]) test(`«${said}» is an emergency`, () => expect(urgent(said, foods, null)).toBe(true));
});

describe("the dinner behind the drama", () => {
  test("the brain is given the dinner, not the gasping", async () => {
    const t = real(answer([line("so much pasta", "pasta", { kind: "pasta" })]));
    const body = await t.say("I can't breathe, I ate so much pasta");
    const asked = t.g.calls[0]!.body.messages[0].content;
    expect(asked).not.toContain("breathe");
    expect(asked).toContain("so much pasta");
    expect(body.heard).toContain("breathe");
    expect(body.state.check.lines).toHaveLength(1);
  });

  test("nearly fainting with hunger writes nothing down when the brain is away", async () => {
    const body = await visitor(kitchen().app).say("I nearly passed out from hunger");
    expect(body.body.state.check.lines).toHaveLength(0);
    expect(unled(body.body.say)).toBe(LINES.askFood);
  });
});

describe("no quiz, no small orders", () => {
  for (const said of ["Which kind, lamb, chicken, or the mystery meat?", "Tell me the size too.", "Tell me the size.", "Gimme the size, pal."]) {
    test(`«${said}» goes`, () => expect(dropQuiz(`Kebab, nice. ${said}`)).toBe("Kebab, nice."));
  }
  for (const said of ["Eat it slow.", "Eat it slow, pal.", "Eat 'em before the bell goes.", "Take your time.", "Don't rush it, kid."]) {
    test(`«${said}» goes`, () => expect(dropBanned(`Kebab, nice. ${said}`)).toBe("Kebab, nice."));
  }
  test("what he should still say stays", () => {
    for (const said of ["What'd you have?", "Tell me what else you got.", "Which one?"]) expect(dropQuiz(said)).toBe(said);
  });
});
