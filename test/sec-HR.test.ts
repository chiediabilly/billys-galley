// One address cannot close the ears for everybody.
import { describe, expect, test } from "bun:test";
import { openAddresses } from "../lib/address";
const AT_ONCE = 3; // as lib/ai.ts has it
import { LIES_AN_HOUR } from "../lib/caps";
import { LINES } from "../lib/billy";
import { mp4 } from "./audio";
import { eat, gateway, kitchen, NOON, visitor } from "./helpers";

const LIAR = "203.0.113.7";
const OTHER = "198.51.100.20";

// Every file holds one second. `seconds` is what the ears report, so 9 is a lie and 1 is not.
// `gate()` holds the ears until all the gateway takes at once are in them, and the rest are in line behind.
function ears() {
  const g = gateway({ chat: Array(100).fill(eat()) });
  let seconds = 9, waiting = 0, open = () => {};
  let held: Promise<void> | null = null;
  const fetcher = (async (url: any, init: any) => {
    const stt = String(url).endsWith("speech-to-text");
    if (stt && held) {
      if (--waiting === 0) setTimeout(open, 100);
      await held;
    }
    const res = await g.fake(url, init);
    return stt ? Response.json({ ...(await res.json() as object), words: [{ end: seconds }], audio_duration_secs: seconds }) : res;
  }) as typeof fetch;
  const k = kitchen({ env: g.env, fetch: fetcher });
  const heard = () => g.calls.filter((c) => c.path.endsWith("speech-to-text")).length;
  const gate = () => { waiting = AT_ONCE; held = new Promise<void>((done) => { open = () => { held = null; done(); }; }); };
  return { ...k, heard, gate, honest: () => { seconds = 1; }, lying: () => { seconds = 9; } };
}
type Ears = ReturnType<typeof ears>;

// A visitor who comes from `ip`, or from wherever `from` says next.
function at(e: Ears, ip: string | null) {
  const v = visitor(e.app);
  let here = ip;
  const headers = (): Record<string, string> => (here ? { "fly-client-ip": here } : {});
  const record = () => {
    const form = new FormData();
    form.append("audio", new File([mp4({ size: 1000 })], "a"));
    return v.send("/api/talk", { method: "POST", headers: headers(), body: form });
  };
  const post = (path: string, data: unknown) =>
    v.send(path, { method: "POST", headers: { ...headers(), "content-type": "application/json" }, body: JSON.stringify(data) });
  const canTalk = async () => (await v.send("/api/state", { headers: headers() })).body.canTalk as boolean;
  return { record, post, canTalk, say: (text: string) => post("/api/talk", { text }), from: (next: string | null) => { here = next; } };
}
const seated = async (e: Ears, ip: string | null, n: number) => {
  const all = Array.from({ length: n }, () => at(e, ip));
  for (const v of all) await v.say("a bagel");
  return all;
};
// Is somebody new, over there, still heard?
async function heardFrom(e: Ears, ip: string) {
  e.honest();
  const [v] = await seated(e, ip, 1);
  const before = e.heard();
  const can = await v!.canTalk();
  await v!.record();
  e.lying();
  return can && e.heard() === before + 1;
}

describe("one address, many cookies", () => {
  test("one after another: only the first is heard, and everybody else still is", async () => {
    const e = ears();
    const five = await seated(e, LIAR, LIES_AN_HOUR);
    const said: string[] = [];
    for (const v of five) said.push((await v.record()).body.say);
    expect(e.heard()).toBe(1);
    expect(said.slice(1)).toEqual(Array(4).fill(LINES.typeIt));
    for (const v of five) expect(await v.canTalk()).toBe(false);
    expect(await heardFrom(e, OTHER)).toBe(true);
  });

  test("all at the same moment: the address counts once, and everybody else is still heard", async () => {
    const e = ears();
    const five = await seated(e, LIAR, LIES_AN_HOUR);
    e.gate();
    await Promise.all(five.map((v) => v.record()));
    expect(e.heard()).toBe(5);
    expect(await heardFrom(e, OTHER)).toBe(true);
  });

  test("each of them lied, so none is heard from another address, not even after a wipe", async () => {
    const e = ears();
    const five = await seated(e, LIAR, LIES_AN_HOUR);
    e.gate();
    await Promise.all(five.map((v) => v.record()));
    for (const v of five) {
      v.from(OTHER);
      expect(await v.canTalk()).toBe(false);
      await v.post("/api/reset", {});
      expect(await v.canTalk()).toBe(false);
      expect((await v.record()).body.say).toBe(LINES.typeIt);
    }
    expect(e.heard()).toBe(5);
    e.clock.ms = NOON + 86400_000;
    expect(await five[4]!.canTalk()).toBe(true);
  });

  test("not heard again that day; typing and the emergency line answer; tomorrow the ears are back", async () => {
    const e = ears();
    await (await seated(e, LIAR, 1))[0]!.record();
    const [next] = await seated(e, LIAR, 1);
    e.clock.ms = NOON + 2 * 3600_000;
    expect(await next!.canTalk()).toBe(false);
    expect((await next!.say("a bagel")).status).toBe(200);
    expect((await next!.say("I can't breathe")).body.say).toBe(LINES.emergency);
    e.clock.ms = NOON + 86400_000;
    expect(await next!.canTalk()).toBe(true);
  });
});

describe("what stays as it was", () => {
  test("five different addresses still close hearing for an hour", async () => {
    const e = ears();
    for (let i = 1; i <= LIES_AN_HOUR; i++) await (await seated(e, `203.0.113.${i}`, 1))[0]!.record();
    expect(await heardFrom(e, OTHER)).toBe(false);
    e.clock.ms = NOON + 3600_001;
    expect(await heardFrom(e, OTHER)).toBe(true);
  });

  test("an address nobody can tell counts by the cookie", async () => {
    const e = ears();
    const five = await seated(e, null, LIES_AN_HOUR);
    for (const v of five) await v.record();
    expect(e.heard()).toBe(5);
    expect(await heardFrom(e, OTHER)).toBe(false);
  });
});

test("a full map of addresses does not push a liar out", () => {
  const addresses = openAddresses({ most: 2 });
  const key = (ip: string) => addresses.from(new Headers({ "fly-client-ip": ip }), NOON);
  addresses.lied(key(LIAR), NOON);
  for (let i = 1; i <= 50; i++) addresses.room(key(`198.51.100.${i}`), "turns", NOON);
  expect(addresses.heard(key(LIAR), NOON)).toBe(false);
});
