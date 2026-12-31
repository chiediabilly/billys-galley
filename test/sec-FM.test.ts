// Piece FM: the money and the messages.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openAddresses } from "../lib/address";
import { Busy, openGateway } from "../lib/ai";
import { CREDITS_PER_SECOND, SAFETY, billedCredits, hearCredits, openCaps, speechCredits } from "../lib/caps";
import { claimEndpoint, registered, type Sub } from "../lib/push";
import { openStore } from "../lib/store";
import { NOON } from "./helpers";

const DAY = 24 * 3600_000;
const meter = (caps: ReturnType<typeof openCaps>) => caps.brainMeter(() => NOON);

describe("slips", () => {
  const setup = () => {
    const store = openStore(":memory:");
    const caps = openCaps(store, 10_000, 5000, 8000);
    const of = (table: string, where = "1") => (store.db.query(`SELECT used FROM ${table} WHERE ${where}`).get() as { used: number } | null)?.used;
    return { store, caps, of };
  };

  test("a slip says what, when and who", () => {
    const { caps } = setup();
    expect(caps.reserve(100, NOON, "a")).toMatchObject({ credits: 100, month: "2026-12", day: "2026-12-28", payer: "a" });
    expect(caps.reserve(100, NOON)).toMatchObject({ payer: null });
    expect(caps.reserve(20_000, NOON)).toBeNull();
  });

  test("settling moves that slip's month, day and payer, once, whenever it comes", () => {
    const { caps, of } = setup();
    const slip = caps.reserve(100, NOON, "a")!;
    caps.reserve(50, NOON + 5 * DAY, "a"); // the next month
    caps.settle(slip, 30);
    caps.settle(slip, 0);
    expect(of("credits", "month = '2026-12'")).toBe(30);
    expect(of("credits", "month = '2027-01'")).toBe(50);
    expect(of("day_credits", "day = '2026-12-28'")).toBe(30);
    expect(of("visitor_credits", "day = '2026-12-28'")).toBe(30);
  });

  test("a payer wiped meanwhile gets no row below nothing", () => {
    const { store, caps, of } = setup();
    const slip = caps.reserve(100, NOON, "a")!;
    const next = store.wipe("a");
    caps.settle(slip, 40);
    expect(of("visitor_credits", "visitor = 'a'")).toBeUndefined();
    expect(of("visitor_credits", `visitor = '${next}'`)).toBe(100);
    expect(of("credits")).toBe(40);
  });

  test("a figure that is no figure leaves the reservation", () => {
    const { caps, of } = setup();
    const slip = caps.reserve(100, NOON)!;
    caps.settle(slip, NaN);
    caps.settle(slip, -5);
    expect(of("credits")).toBe(100);
  });
});

describe("the meter reads what ElevenLabs bills", () => {
  test("the share covers December: theirs 7,177 where ours said 6,484", () => {
    expect(billedCredits(6484)).toBeGreaterThanOrEqual(7177);
  });
  test("speaking is held by the letter, with the share", () => {
    expect(speechCredits(100)).toBeCloseTo(20 * SAFETY, 8);
  });
  test("hearing is whole seconds rounded up, 16 when none are reported", () => {
    const of = (s: number) => s * CREDITS_PER_SECOND * SAFETY;
    expect(hearCredits(3.2)).toBeCloseTo(of(4), 8);
    expect(hearCredits(9)).toBeCloseTo(of(9), 8);
    for (const none of [undefined, NaN, 0, -1]) expect(hearCredits(none)).toBeCloseTo(of(16), 8);
  });
  const voice = (headers: Record<string, string>) =>
    openGateway({ eleven: "http://e.test" }, "v", (async () => new Response(new Uint8Array([73]), { headers })) as unknown as typeof fetch);
  test("the cost comes from the character-cost header", async () => {
    const out = await voice({ "character-cost": "25" }).speakBilled!("hello");
    expect(out.mp3).toBe("SQ==");
    expect(out.credits).toBeCloseTo(billedCredits(25), 8);
    expect(await voice({ "character-cost": "25" }).speak!("hello")).toBe("SQ==");
  });
  test("without the header there is no figure", async () => {
    expect((await voice({}).speakBilled!("hello")).credits).toBeNull();
    expect((await voice({ "character-cost": "lots" }).speakBilled!("hello")).credits).toBeNull();
  });
});

describe("the brain's money", () => {
  const caps = (dollars?: number, store = openStore(":memory:")) => openCaps(store, 100, 100, 100, dollars);
  const spentOf = (store: ReturnType<typeof openStore>) => store.db.query("SELECT input, output FROM brain").get() as { input: number; output: number };

  test("the worst case is held, then the real figure", () => {
    const store = openStore(":memory:");
    const m = meter(caps(10, store));
    const slip = m.hold(5000, 2400)!;
    expect(spentOf(store)).toEqual({ input: 5000, output: 2400 });
    m.settle(slip, { input_tokens: 900, output_tokens: 100 });
    m.settle(slip, { input_tokens: 0, output_tokens: 0 });
    expect(spentOf(store)).toEqual({ input: 900, output: 100 });
  });
  test("no usage keeps the worst case", () => {
    const store = openStore(":memory:");
    const m = meter(caps(10, store));
    m.settle(m.hold(5000, 2400)!, undefined);
    expect(spentOf(store)).toEqual({ input: 5000, output: 2400 });
  });
  test("$0.10 in and $0.50 out a million, and past the budget nothing until tomorrow", () => {
    const c = caps(1);
    const m = c.brainMeter(() => NOON);
    expect(m.hold(10_000_000, 0)).not.toBeNull(); // $1.00
    expect(m.hold(1, 0)).toBeNull();
    expect(c.brainMeter(() => NOON + DAY).hold(0, 2_000_000)).not.toBeNull(); // $1.00
    expect(c.brainMeter(() => NOON + DAY).hold(0, 1)).toBeNull();
  });
  test("$10 a day unless told otherwise", () => {
    for (const told of [undefined, NaN]) {
      const m = meter(caps(told));
      expect(m.hold(100_000_000, 0)).not.toBeNull();
      expect(m.hold(1, 0)).toBeNull();
    }
  });

  const brain = (c: ReturnType<typeof openCaps>, reply: () => Response | Promise<Response>) => {
    let calls = 0;
    const fake = (async () => { calls++; return reply(); }) as unknown as typeof fetch;
    return { gate: openGateway({ claude: "http://c.test" }, "v", fake, { meter: meter(c) }), calls: () => calls };
  };
  const said = (usage?: object, stop = "end_turn") => () => Response.json({ stop_reason: stop, content: [{ type: "text", text: "ok" }], usage });
  const ask = [{ role: "user", content: "a bagel" }];

  test("every attempt asks first, and is settled to what it used", async () => {
    const store = openStore(":memory:");
    const b = brain(caps(10, store), said({ input_tokens: 700, output_tokens: 50 }));
    await b.gate.chat!(ask);
    await b.gate.chat!(ask);
    expect(spentOf(store)).toEqual({ input: 1400, output: 100 });
  });
  test("with the money gone nothing goes out", async () => {
    const b = brain(caps(0), said());
    await expect(b.gate.chat!(ask)).rejects.toBeInstanceOf(Busy);
    expect(b.calls()).toBe(0);
  });
  test("a refusal is paid as reported; an error status costs nothing; a dead line keeps the hold", async () => {
    const paid = openStore(":memory:");
    await expect(brain(caps(10, paid), said({ input_tokens: 5, output_tokens: 1 }, "refusal")).gate.chat!(ask)).rejects.toThrow("refused");
    expect(spentOf(paid)).toEqual({ input: 5, output: 1 });
    const down = openStore(":memory:");
    await expect(brain(caps(10, down), () => new Response("down", { status: 500 })).gate.chat!(ask)).rejects.toThrow("500");
    expect(spentOf(down)).toEqual({ input: 0, output: 0 });
    const dead = openStore(":memory:");
    await expect(brain(caps(10, dead), () => { throw new Error("timeout"); }).gate.chat!(ask)).rejects.toThrow("timeout");
    expect(spentOf(dead).output).toBe(2400);
    expect(spentOf(dead).input).toBeGreaterThan(ask[0]!.content.length);
  });
});

describe("no crowd in the line", () => {
  const held = () => {
    let calls = 0;
    const waiting: (() => void)[] = [];
    const fake = (async () => {
      calls++;
      await new Promise<void>((go) => waiting.push(go));
      return Response.json({ stop_reason: "end_turn", content: [] });
    }) as unknown as typeof fetch;
    const drain = async (all: Promise<unknown>) => {
      let done = false;
      all.then(() => { done = true; });
      while (!done) { waiting.splice(0).forEach((go) => go()); await Bun.sleep(1); }
    };
    return { fake, drain, calls: () => calls };
  };

  test("12 brain calls at once, the 13th is Busy, and the places come back", async () => {
    const h = held();
    const gate = openGateway({ claude: "http://c.test" }, "v", h.fake);
    const all = Promise.allSettled(Array.from({ length: 13 }, () => gate.chat!([])));
    await h.drain(all);
    expect((await all).filter((o) => o.status === "rejected" && o.reason instanceof Busy)).toHaveLength(1);
    expect(h.calls()).toBe(12);
    const again = gate.chat!([]);
    await h.drain(again);
    expect(h.calls()).toBe(13);
  });

  test("3 voice calls go, 20 wait, the next is Busy at once", async () => {
    const h = held();
    const gate = openGateway({ eleven: "http://e.test" }, "v", h.fake, { waitMs: 5000 });
    const all = Promise.allSettled(Array.from({ length: 23 }, (_, i) => gate.speak!(`${i}`)));
    await expect(gate.speak!("one more")).rejects.toBeInstanceOf(Busy);
    await h.drain(all);
    expect((await all).every((o) => o.status === "fulfilled")).toBe(true);
    expect(h.calls()).toBe(23);
  });
});

describe("one address cannot drain everybody", () => {
  const from = (a: ReturnType<typeof openAddresses>, ip: string | null, now = NOON) => a.from(new Headers(ip ? { "fly-client-ip": ip } : {}), now);

  test.each([null, "", "nonsense", "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.0.1", "100.64.0.1",
    "0.0.0.0", "::", "::1", "fdaa:0:1::3", "fc00::1", "fe80::1", "::ffff:10.0.0.1", "1.2.3.4, 5.6.7.8"])("%s counts for nobody", (ip) => {
    expect(from(openAddresses(), ip)).toBeNull();
  });
  test("public addresses, IPv6 by its /64", () => {
    const a = openAddresses();
    const key = from(a, "2001:db8:1:2::1")!;
    expect(from(a, "2001:0DB8:0001:0002:ffff:ffff:ffff:ffff")).toBe(key);
    expect(from(a, "2001:db8:1:3::1")).not.toBe(key);
    expect(from(a, "172.32.0.1")).not.toBeNull();
    expect(from(a, "::ffff:8.8.8.8")).toBe(from(a, "8.8.8.8"));
    expect(key).not.toContain("2001");
  });
  test("the salt changes with the day, and with the server", () => {
    const a = openAddresses();
    const today = from(a, "8.8.8.8");
    expect(from(openAddresses(), "8.8.8.8")).not.toBe(today);
    expect(from(a, "8.8.8.8", NOON + DAY)).not.toBe(today);
  });

  const all = (a: ReturnType<typeof openAddresses>, key: string | null, what: "turns" | "thoughts" | "firsts" | "counters", now = NOON) => {
    let n = 0;
    while (n < 5000 && a.take(key, what, now)) n++;
    return n;
  };
  test("a third of the day, 25 newcomers and 200 counters an hour", () => {
    const a = openAddresses();
    const key = from(a, "8.8.8.8");
    expect([all(a, key, "turns"), all(a, key, "thoughts"), all(a, key, "firsts"), all(a, key, "counters")]).toEqual([333, 1666, 25, 200]);
    expect(a.room(key, "turns", NOON)).toBe(false);
    expect(a.take(from(a, "9.9.9.9"), "turns", NOON)).toBe(true);
    expect([all(a, key, "turns", NOON + 3600_000), all(a, key, "firsts", NOON + 3600_000), all(a, key, "counters", NOON + 3600_000)]).toEqual([0, 25, 200]);
    expect(all(a, from(a, "8.8.8.8", NOON + DAY), "turns", NOON + DAY)).toBe(333);
  });
  test("a third of the voice, by slips settled once", () => {
    const a = openAddresses();
    const key = from(a, "8.8.8.8");
    const slip = a.spend(key, 900, NOON)!;
    expect(a.spend(key, 200, NOON)).toBeNull();
    expect(a.room(key, "credits", NOON, 100)).toBe(true);
    a.settle(slip, 100);
    a.settle(slip, 0);
    expect(a.spend(key, 900, NOON)).not.toBeNull();
    expect(a.spend(key, 1, NOON)).toBeNull();
  });
  test("the thirds follow the day's limits handed in", () => {
    const a = openAddresses({ credits: 9000 });
    expect(a.spend(from(a, "8.8.8.8"), 3000, NOON)).not.toBeNull();
  });
  test("nobody's address is never refused", () => {
    const a = openAddresses();
    expect(all(a, null, "firsts")).toBe(5000);
    expect(a.spend(null, 1e9, NOON)).not.toBeNull();
  });
  test("the map is bounded", () => {
    const a = openAddresses({ most: 50 });
    for (let i = 0; i < 500; i++) a.take(from(a, `8.8.${i >> 8}.${i & 255}`), "turns", NOON);
    expect(a.size()).toBe(50);
  });
  test("nothing on disk, nothing in a log", () => {
    expect(readFileSync(join(import.meta.dir, "../lib/address.ts"), "utf8")).not.toMatch(/console\.|writeFile|Bun\.write|bun:sqlite|node:fs/);
  });
});

describe("phones", () => {
  const sub = (n: number, keys = "k"): Sub => ({ endpoint: `https://web.push.apple.com/d${n}`, p256dh: `p-${keys}`, auth: `a-${keys}`, origin: "https://b.test" });
  const setup = () => {
    const store = openStore(":memory:");
    for (const id of ["old", "new"]) store.create(NOON, id);
    store.keepPhone("old", JSON.stringify({ from: "23:00", subs: [sub(1), sub(2)] }));
    const subs = (id: string) => JSON.parse(store.phone(id)!).subs.map((s: Sub) => s.endpoint.slice(-2));
    return { store, subs };
  };

  test("both keys match: it leaves the old counter, and only it", () => {
    const { store, subs } = setup();
    expect(claimEndpoint(store.db, "new", sub(1))).toBe(true);
    expect(subs("old")).toEqual(["d2"]);
    expect(JSON.parse(store.phone("old")!).from).toBe("23:00");
  });
  test.each([{ p256dh: "other" }, { auth: "other" }])("one key off (%o): the old one stays untouched", (off) => {
    const { store } = setup();
    const before = store.phone("old");
    expect(claimEndpoint(store.db, "new", { ...sub(1), ...off })).toBe(false);
    expect(store.phone("old")).toBe(before);
  });
  test("an address nobody else has is free, and your own is yours", () => {
    const { store } = setup();
    const before = store.phone("old");
    expect(claimEndpoint(store.db, "new", sub(9))).toBe(true);
    expect(claimEndpoint(store.db, "old", sub(1, "rotated"))).toBe(true);
    expect(store.phone("old")).toBe(before);
  });
  test("still registered, or not", () => {
    const { store } = setup();
    expect(registered(store.db, "old", sub(1))).toBe(true);
    expect(registered(store.db, "old", sub(1, "other"))).toBe(false);
    expect(registered(store.db, "new", sub(1))).toBe(false);
    claimEndpoint(store.db, "new", sub(1));
    expect(registered(store.db, "old", sub(1))).toBe(false);
  });
});
