// The joins: the allergy gate, the slips, the brain's day, one address, and a phone's two keys, inside the turn.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALLERGY } from "../lib/character";
import { billedCredits, hearCredits, speechCredits } from "../lib/caps";
import { b64u } from "../lib/push";
import { gateway, kitchen, visitor } from "./helpers";

const table = (allergies: string[] = ["peanuts"], over: object = {}) =>
  ({ profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [], dinnerAt: "16:00", ...over } });
const brain = (act: string, say: string, over: object = {}) => JSON.stringify({ act, lines: [], mood: "taking", say, ...over });
const dinner = (plate: string, say: string) => brain("dinner", say, { plate });

// A kitchen on a real file with a stand-in brain; `during` runs while the brain is thinking.
function open(chat: string[], o: { env?: Record<string, string>; during?: () => Promise<unknown>; cost?: string } = {}) {
  const g = gateway({ chat });
  const hooks = { during: o.during };
  const fetcher = (async (url: any, init: any) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/v1/messages") && hooks.during) { const run = hooks.during; hooks.during = undefined; await run(); }
    const res = await g.fake(url, init);
    if (o.cost && path.includes("/v1/text-to-speech/")) return new Response(res.body, { headers: { "character-cost": o.cost } });
    return res;
  }) as typeof fetch;
  const path = join(mkdtempSync(join(tmpdir(), "billy-fw-")), "billy.db");
  const k = kitchen({ db: path, env: { ...g.env, ...o.env }, fetch: fetcher });
  const db = new Database(path);
  const spoken = () => g.calls.filter((c) => c.path.includes("text-to-speech")).map((c) => c.body.text as string).join(" ");
  const thoughts = () => g.calls.filter((c) => c.path.endsWith("/v1/messages")).length;
  return { ...k, g, db, hooks, spoken, thoughts };
}
async function seated(k: ReturnType<typeof open>, allergies?: string[]) {
  const v = visitor(k.app);
  await v.post("/api/profile", table(allergies));
  const kept = () => k.app.peek(v.id())!;
  const put = (over: object) => k.db.run("UPDATE visitors SET data = ? WHERE id = ?", [JSON.stringify({ ...kept(), ...over }), v.id()]);
  return { ...v, kept, put };
}
const ticket = (plate: string) => ({ plate, for: 1, crossed: null, pull: "what you froze for it", because: "Because." });

describe("a plate nobody can vouch for", () => {
  test("named by the visitor: the fixed line, and never on the ticket", async () => {
    const k = open([dinner("zorblat surprise", "[happy] Zorblat surprise it is!")]);
    const v = await seated(k);
    const out = await v.say("let's do zorblat surprise for dinner");
    expect(out.body.say).toContain("can't vouch");
    expect(out.body.state.dinner).toBeNull();
    expect(v.kept().dinner).toBeNull();
    expect(k.spoken()).not.toContain("it is");
  });

  test("an old ticket that is unsure comes off, and a claim of it gets the line", async () => {
    const k = open([brain("chat", "Sure.")]);
    const v = await seated(k);
    v.put({ dinner: ticket("zorblat surprise") });
    const claimed = await v.post("/api/claim", {});
    expect(claimed.body.say).toContain("can't vouch");
    expect(v.kept().dinner).toBeNull();
    expect(v.kept().lines).toHaveLength(0);
    v.put({ dinner: ticket("zorblat surprise") });
    expect((await v.state()).dinner).toBeNull();
    expect(v.kept().dinner).toBeNull();
  });

  test("a new table takes an unsure ticket off", async () => {
    const k = open([brain("chat", "Sure.")]);
    const v = await seated(k, []);
    v.put({ dinner: ticket("zorblat surprise") });
    const out = await v.post("/api/profile", table(["peanuts"]));
    expect(out.body.dinner).toBeNull();
  });
});

describe("the brain's words at an allergy table", () => {
  test("it names the allergen with a dinner: the plate is off", async () => {
    const k = open([dinner("grilled chicken and rice", "Good pick. Might be peanuts in it.")]);
    const v = await seated(k);
    const out = await v.say("make it grilled chicken and rice tonight");
    expect(out.body.say).toContain(ALLERGY.saw);
    expect(v.kept().dinner).toBeNull();
  });

  test("a plain plate is announced in code's words only", async () => {
    const k = open([dinner("grilled chicken and rice", "Chef's zinger, totally yours.")]);
    const v = await seated(k);
    const out = await v.say("make it grilled chicken and rice tonight");
    expect(v.kept().dinner!.plate.toLowerCase()).toBe("grilled chicken and rice");
    expect(out.body.say).not.toContain("zinger");
    expect(k.spoken()).not.toContain("zinger");
    expect(v.kept().said.join(" ")).not.toContain("zinger");
  });

  const PUSH = "That's safe for you. Grab a satay with peanut sauce.";
  for (const [name, answer, heard] of [
    ["eat", brain("eat", PUSH, { lines: [{ who: "you", what: "bagel", food: "bagel", amount: 110, unit: "g" }] }), "I had a bagel"],
    ["chat", brain("chat", PUSH, { plate: "satay", lines: [{ who: "you", what: "satay", food: "unlisted" }] }), "how's it going over there"],
    ["fix", brain("fix", PUSH, { factor: 0.5 }), "that was half"],
    ["dinner", dinner("peanut satay", PUSH), "what's cooking tonight"],
  ] as const) {
    test(`a brain that pushes it on a ${name} is not heard`, async () => {
      const k = open([answer]);
      const v = await seated(k);
      const out = await v.say(heard);
      for (const where of [out.body.say, k.spoken(), v.kept().said.join(" "), JSON.stringify(v.kept().dinner), JSON.stringify(out.body.state)])
        expect(where.toLowerCase().replaceAll('"allergies":["peanuts"]', "")).not.toMatch(/safe|satay|peanut sauce/);
    });
  }

  test("an allergen only the brain saw in what they ate still brings the note", async () => {
    const k = open([brain("eat", "There's peanuts in that one.", { lines: [{ who: "you", what: "bagel", food: "bagel", amount: 110, unit: "g" }] })]);
    const v = await seated(k);
    const out = await v.say("I had a bagel");
    expect(out.body.say).toContain("on your list");
    expect(v.kept().lines).toHaveLength(1);
  });
});

describe("the table changes while he is thinking", () => {
  const changedDuring = async (chat: string, act: (v: Awaited<ReturnType<typeof seated>>) => Promise<{ body: any }>, over: object = {}) => {
    const k = open([chat]);
    const v = await seated(k, []);
    v.put(over);
    const lines = JSON.stringify(v.kept().lines);
    k.hooks.during = () => v.post("/api/profile", table(["peanuts"]));
    const out = await act(v);
    expect(out.body.say).toBe(ALLERGY.changed);
    expect(out.body.speech).toBeNull();
    expect(JSON.stringify(v.kept().lines)).toBe(lines);
    expect(v.kept().profile!.allergies).toEqual(["peanuts"]);
    expect(k.spoken()).toBe("");
    return v;
  };
  const line = { id: 1, at: "12:00", who: "Sam", what: "bagel", kcal: 100, was: null, protein: 1, carbs: 1, fat: 1 };

  test("a bite", () => changedDuring(
    brain("eat", "One bagel.", { lines: [{ who: "you", what: "bagel", food: "bagel", amount: 110, unit: "g" }] }),
    (v) => v.say("I had a bagel")));
  test("a dinner", async () => {
    const v = await changedDuring(dinner("zorblat surprise", "Zorblat."), (v) => v.say("let's do zorblat surprise for dinner"));
    expect(v.kept().dinner).toBeNull();
  });
  test("a claim", () => changedDuring(brain("eat", "Ok.", { lines: [{ who: "you", what: "bagel", food: "bagel", amount: 110, unit: "g" }] }),
    (v) => v.post("/api/claim", {}), { dinner: ticket("zorblat surprise") }));
  test("a line edit", () => changedDuring(brain("eat", "Ok.", { lines: [{ who: "you", what: "zorblat", food: "unlisted" }] }),
    (v) => v.post("/api/line", { id: 1, text: "zorblat surprise" }), { lines: [line], nextId: 2 }));
});

describe("the meters", () => {
  const credits = (db: Database) => (db.query("SELECT COALESCE(SUM(used), 0) AS n FROM credits").get() as { n: number }).n;

  test("the voice is charged what ElevenLabs says it billed", async () => {
    const k = open([brain("chat", "What'd you eat?")], { cost: "7" });
    const v = visitor(k.app);
    await v.say("how are you doing");
    expect(k.spoken()).not.toBe("");
    expect(credits(k.db)).toBeCloseTo(billedCredits(7), 6);
  });

  test("without their figure the reservation stands, and hearing is charged by the seconds", async () => {
    const k = open([brain("chat", "What'd you eat?")]);
    const v = visitor(k.app);
    await v.record();
    expect(credits(k.db)).toBeCloseTo(hearCredits(3) + speechCredits(k.spoken().length), 6);
  });

  test("the brain's day spent: ready lines, and no call", async () => {
    const k = open([brain("chat", "Hello.")], { env: { BILLY_BRAIN_DOLLARS: "0" } });
    const v = visitor(k.app);
    const out = await v.say("I had a bagel");
    expect(out.status).toBe(200);
    expect(out.body.say).toBeTruthy();
    expect(k.thoughts()).toBe(0);
  });
});

describe("one address", () => {
  const from = (app: ReturnType<typeof kitchen>["app"], ip: string) => async (text: string, cookie = "") => {
    const headers = new Headers({ "content-type": "application/json", "fly-client-ip": ip });
    if (cookie) headers.set("cookie", cookie);
    const res = await app.handle(new Request("http://billy.test/api/talk", { method: "POST", headers, body: JSON.stringify({ text }) }));
    return { status: res.status, body: (await res.json()) as any, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
  };

  test("200 new counters an hour, then the full house; others and the emergency line go on", async () => {
    const k = kitchen();
    const one = from(k.app, "203.0.113.7");
    for (let i = 0; i < 200; i++) expect((await one("a bagel")).status).toBe(200);
    const no = await one("a bagel");
    expect(no.status).toBe(429);
    expect(no.body.say).toContain("Full house");
    expect((await one("I can't breathe, I'm having an allergic reaction")).status).toBe(200);
    expect((await from(k.app, "203.0.113.8")("a bagel")).status).toBe(200);
  });

  test("out of its voice share it gets words only", async () => {
    const k = open([brain("chat", "What'd you eat?")], { env: { BILLY_DAY_CREDITS: "90" } });
    const one = from(k.app, "203.0.113.7");
    // Thirty credits are this address's third: hearing nothing here, only lines spoken.
    let cookie = "", last = "", silent = false;
    for (let i = 0; i < 12 && !silent; i++) {
      const out = await one(`tell me something number ${"x".repeat(i + 1)}`, cookie);
      cookie ||= out.cookie;
      last = out.body.say;
      silent = out.body.speech === null;
    }
    expect(silent).toBe(true);
    expect(last).toBeTruthy();
    expect(credits(k.db)).toBeLessThanOrEqual(30);
  });
  const credits = (db: Database) => (db.query("SELECT COALESCE(SUM(used), 0) AS n FROM credits").get() as { n: number }).n;
});

describe("a phone moves only with both its keys", () => {
  async function keys() {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    return { p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  }
  test("another's address with other keys changes nothing", async () => {
    const k = kitchen();
    const endpoint = "https://web.push.apple.com/device-fw";
    const mine = await keys(), theirs = await keys();
    const a = visitor(k.app), b = visitor(k.app);
    await a.say("a bagel");
    await b.say("a bagel");
    expect((await a.post("/api/push", { do: "on", sub: { endpoint, keys: mine } })).body.devices).toBe(1);
    expect((await b.post("/api/push", { do: "on", sub: { endpoint, keys: theirs } })).body.devices).toBe(0);
    expect((await a.send("/api/push")).body.devices).toBe(1);
    expect((await b.post("/api/push", { do: "on", sub: { endpoint, keys: mine } })).body.devices).toBe(1);
    expect((await a.send("/api/push")).body.devices).toBe(0);
  });
});
