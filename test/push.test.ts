// He messages you: real web push, when you have not eaten, with the page closed.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server";
import { b64u, encrypt, knownEndpoint, MESSAGES, unb64u } from "../lib/push";
import { visitor, NOON, FIGURES } from "./helpers";

const text = (s: string) => new TextEncoder().encode(s);
const HOUR = 3600_000, DAY = 24 * HOUR;

// RFC 8291, section 5 and appendix A: every value fixed, so the body must come out byte for byte.
const RFC = {
  plain: "When I grow up, I want to be a watermelon",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const jwk = (pub: string, d?: string) => {
  const p = unb64u(pub);
  return { kty: "EC", crv: "P-256", x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), ...(d ? { d } : {}), ext: true };
};

test("the encryption is the RFC 8291 example, byte for byte", async () => {
  const body = await encrypt(text(RFC.plain), { p256dh: RFC.uaPublic, auth: RFC.auth },
    { salt: unb64u(RFC.salt), keys: jwk(RFC.asPublic, RFC.asPrivate) });
  expect(b64u(body)).toBe(RFC.body);
});

// ---- a phone and a push service, on this machine ----
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
async function phone() {
  const pair = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
  async function open(body: Uint8Array) {
    const salt = body.slice(0, 16), idlen = body[20]!, theirs = body.slice(21, 21 + idlen), sealed = body.slice(21 + idlen);
    const secret = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, EC, false, []) }, pair.privateKey, 256));
    const ikm = await hkdf(auth, secret, Buffer.concat([text("WebPush: info\0"), pub, theirs]), 32);
    const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12) }, key, sealed));
    expect(plain.at(-1)).toBe(2);
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
  }
  return { p256dh: b64u(pub), auth: b64u(auth), open };
}

type Got = { path: string; headers: Headers; body: Uint8Array };
const got: Got[] = [];
let answer = 201;
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    got.push({ path: new URL(req.url).pathname, headers: req.headers, body: new Uint8Array(await req.arrayBuffer()) });
    return new Response(null, { status: answer });
  },
});
afterAll(() => server.stop(true));
// The address stays Apple's to the code; only the wire is turned to the stand-in.
const wire = ((url: any, init: any) => fetch(`http://127.0.0.1:${server.port}${new URL(String(url)).pathname}`, init)) as typeof fetch;
let serial = 0;
const address = () => `https://web.push.apple.com/device-${++serial}`;

const file = () => join(mkdtempSync(join(tmpdir(), "billy-push-")), "billy.db");
function galley(db = ":memory:", clock = { ms: NOON }) {
  const app = createApp({ env: { BILLY_FAKE: "1" }, db, now: () => clock.ms, push: wire });
  return { app, clock };
}
const at = (hhmm: string, days = 0) => Date.parse(`2026-12-28T${hhmm}:00Z`) + days * DAY;

async function subscribed(k = galley(), v = visitor(k.app)) {
  const device = await phone();
  const endpoint = address();
  const sub = { endpoint, keys: { p256dh: device.p256dh, auth: device.auth } };
  const out = await v.post("/api/push", { do: "on", sub });
  const path = new URL(endpoint).pathname;
  const mine = () => got.filter((g) => g.path === path);
  const read = () => Promise.all(mine().map((g) => device.open(g.body)));
  const tick = async (hhmm: string, days = 0) => { k.clock.ms = at(hhmm, days); await run(k.app); return mine().length; };
  return { ...k, v, device, sub, out, mine, read, tick };
}
const run = async (app: ReturnType<typeof createApp>) => { app.tick(); await app.send(); };
const profile = (over: object = {}) => ({ name: "Sam", plates: ["burgers"], tz: "UTC", ...over });

describe("turning it on", () => {
  test("one request, no setup, and the server's public half only", async () => {
    const s = await subscribed();
    expect(s.out.status).toBe(200);
    expect(s.out.body).toMatchObject({ on: true, devices: 1, from: "22:00", to: "08:00" });
    const info = (await s.v.send("/api/push")).body;
    expect(unb64u(info.key)).toHaveLength(65);
    expect(JSON.stringify(info)).not.toContain('"d"');
  });

  test.each([
    "http://web.push.apple.com/x", "https://evil.example/x", "https://web.push.apple.com.evil.example/x",
    "https://127.0.0.1/x", "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "nonsense",
  ])("%s is refused", async (endpoint) => {
    expect(knownEndpoint(endpoint)).toBe(false);
    const k = galley(), v = visitor(k.app), d = await phone();
    const r = await v.post("/api/push", { do: "on", sub: { endpoint, keys: { p256dh: d.p256dh, auth: d.auth } } });
    expect(r.status).toBe(400);
  });

  test.each([
    "https://web.push.apple.com/x", "https://fcm.googleapis.com/fcm/send/x",
    "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x",
  ])("%s is taken", (endpoint) => expect(knownEndpoint(endpoint)).toBe(true));

  test("keys that are no keys are refused", async () => {
    const v = visitor(galley().app);
    for (const keys of [{}, { p256dh: "AAAA", auth: "AAAA" }, { p256dh: b64u(new Uint8Array(65).fill(4)), auth: b64u(new Uint8Array(16)) }])
      expect((await v.post("/api/push", { do: "on", sub: { endpoint: address(), keys } })).status).toBe(400);
  });

  test("three devices each at most; the same one twice is one", async () => {
    const k = galley(), v = visitor(k.app);
    const first = await subscribed(k, v);
    await v.post("/api/push", { do: "on", sub: first.sub });
    expect((await v.send("/api/push")).body.devices).toBe(1);
    for (let i = 0; i < 4; i++) await subscribed(k, v);
    expect((await v.send("/api/push")).body.devices).toBe(3);
  });

  test("off removes it, and so does Wipe", async () => {
    const s = await subscribed();
    await s.v.post("/api/push", { do: "off" });
    expect((await s.v.send("/api/push")).body).toMatchObject({ on: false, devices: 0 });
    expect(await s.tick("17:00")).toBe(0);

    const w = await subscribed();
    await w.v.post("/api/reset", {});
    expect(await w.tick("17:00")).toBe(0);
  });

  test("the server's own pair sits beside the database, closed to others, and stays", async () => {
    const db = file();
    const key = async () => (await visitor(galley(db).app).send("/api/push")).body.key;
    const first = await key();
    expect(statSync(`${db}.vapid.json`).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(`${db}.vapid.json`, "utf8")).d).toBeString();
    expect(await key()).toBe(first);
  });
});

describe("what goes over the wire", () => {
  test("a sealed message the phone can open, signed with the server's key", async () => {
    const s = await subscribed();
    expect(await s.tick("15:50")).toBe(0);
    expect(await s.tick("16:00")).toBe(1);
    const [g] = s.mine();
    expect(g!.headers.get("content-encoding")).toBe("aes128gcm");
    expect(Number(g!.headers.get("ttl"))).toBeGreaterThan(0);
    const [, t, k] = g!.headers.get("authorization")!.match(/^vapid t=([^,]+), k=(.+)$/)!;
    const [head, claims, sig] = t!.split(".");
    const pub = await crypto.subtle.importKey("raw", unb64u(k!), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, unb64u(sig!), text(`${head}.${claims}`))).toBe(true);
    const c = JSON.parse(new TextDecoder().decode(unb64u(claims!)));
    expect(c.aud).toBe("https://web.push.apple.com");
    expect(c.exp).toBeGreaterThan(s.clock.ms / 1000);
    expect(c.exp).toBeLessThanOrEqual(s.clock.ms / 1000 + 86400);
    expect(c.sub).toStartWith("https://");
    const [message] = await s.read();
    expect(message.title).toBe("Billy");
    expect(message.body.length).toBeGreaterThan(10);
  });

  test.each([404, 410])("%i takes the device off", async (status) => {
    const s = await subscribed();
    answer = status;
    await s.tick("16:00");
    answer = 201;
    expect((await s.v.send("/api/push")).body).toMatchObject({ on: false, devices: 0 });
  });

  test("another fault leaves it on", async () => {
    const s = await subscribed();
    answer = 500;
    await s.tick("16:00");
    answer = 201;
    expect((await s.v.send("/api/push")).body.devices).toBe(1);
  });
});

describe("when he calls", () => {
  test("every stretch with nothing said, and the second unanswered is the last until they open him", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    expect(await s.tick("11:59")).toBe(0);
    expect(await s.tick("12:00")).toBe(1);
    expect(await s.tick("12:10")).toBe(1);
    expect(await s.tick("16:00")).toBe(2);
    expect(await s.tick("20:30")).toBe(2);
    expect(await s.tick("13:00", 1)).toBe(2);
    await s.v.post("/api/push", { do: "seen" });
    expect(await s.tick("13:10", 1)).toBe(3);
  });

  test("three meal messages a day at most", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.v.post("/api/profile", { profile: profile({ checkAfterHours: 2, dinnerAt: "23:30" }) });
    for (const t of ["10:00", "12:00", "14:00", "16:00", "18:00", "20:00"]) {
      await s.tick(t);
      s.clock.ms += 60_000;
      await s.v.post("/api/push", { do: "seen" });
    }
    expect(s.mine()).toHaveLength(3);
  });

  test("food on the check starts the stretch again", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    s.clock.ms = at("11:00");
    await s.v.say("a bagel");
    expect(await s.tick("14:50")).toBe(0);
    expect(await s.tick("15:00")).toBe(1);
  });

  test("Ate already counts as eating", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.tick("12:00");
    s.clock.ms = at("13:00");
    await s.v.post("/api/push", { do: "seen" });
    await s.v.post("/api/nudge", { do: "ate" });
    expect(await s.tick("16:50")).toBe(1);
    expect(await s.tick("17:00")).toBe(2);
  });

  test("quiet at night, by their own zone", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("06:00") }));
    await s.v.send("/api/state", { headers: { "x-zone": "Asia/Tokyo" } }); // 15:00 there
    expect(await s.tick("12:00")).toBe(1); // 21:00 there, nothing since on at 15:00
    await s.v.post("/api/push", { do: "seen" });
    expect(await s.tick("16:00")).toBe(1); // 01:00 there
    expect(await s.tick("22:00")).toBe(1); // 07:00
    expect(await s.tick("03:00", 1)).toBe(2); // 12:00, four hours from eight
  });

  test("quiet hours they chose", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    const r = await s.v.post("/api/push", { do: "quiet", from: "11:00", to: "14:00" });
    expect(r.body).toMatchObject({ from: "11:00", to: "14:00" });
    expect(await s.tick("12:00")).toBe(0);
    expect(await s.tick("14:00")).toBe(0);
    expect(await s.tick("18:00")).toBe(1);
    expect((await s.v.post("/api/push", { do: "quiet", from: "25:00", to: "x" })).status).toBe(400);
  });

  test("dinner once, and never for a table with no allergies asked", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("12:00") }));
    await s.v.post("/api/profile", { profile: profile({ checkAfterHours: 12 }) });
    expect(await s.tick("16:00")).toBe(1);
    await s.v.post("/api/push", { do: "seen" });
    expect(await s.tick("16:10")).toBe(1);
    expect((await s.read())[0].body.toLowerCase()).toContain("burgers");

    const stranger = await subscribed(galley(":memory:", { ms: at("15:00") }));
    expect(await stranger.tick("16:30")).toBe(0);
  });

  test("Ten minutes calls back once", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.tick("12:00");
    s.clock.ms = at("12:01");
    await s.v.post("/api/push", { do: "seen" });
    await s.v.post("/api/nudge", { do: "later" });
    expect(await s.tick("12:05")).toBe(1);
    expect(await s.tick("12:11")).toBe(2);
    expect(await s.tick("12:21")).toBe(2);
  });

  test("86 is silence", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.tick("12:00");
    s.clock.ms = at("12:01");
    await s.v.post("/api/push", { do: "seen" });
    await s.v.post("/api/nudge", { do: "off" });
    for (const t of ["16:10", "20:30"]) expect(await s.tick(t)).toBe(1);
  });

  test("the page calling him counts: no message on top of it", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.v.post("/api/profile", { profile: profile({ dinnerAt: "21:00" }) });
    s.clock.ms = at("12:00");
    expect((await s.v.send("/api/bell")).body.kind).toBe("missed");
    expect(await s.tick("12:05")).toBe(0);
  });

  test("two ticks at once and a restart in between send it once", async () => {
    const db = file(), clock = { ms: at("08:00") };
    const s = await subscribed(galley(db, clock));
    clock.ms = at("12:00");
    await Promise.all([run(s.app), run(galley(db, clock).app), run(s.app)]);
    await run(galley(db, clock).app);
    expect(s.mine()).toHaveLength(1);
  });

  test("the tick buys no voice and asks no brain", async () => {
    const calls: string[] = [];
    const clock = { ms: at("08:00") };
    const app = createApp({ env: { BILLY_CLAUDE: "http://claude.test", BILLY_ELEVEN: "http://eleven.test" }, db: ":memory:", now: () => clock.ms,
      fetch: (async (u: any) => { calls.push(String(u)); return new Response("no", { status: 500 }); }) as typeof fetch, push: wire });
    const s = await subscribed({ app, clock });
    expect(await s.tick("16:00")).toBe(1);
    expect(calls).toEqual([]);
  });
});

describe("what he says", () => {
  test("his own words, different each time, no number, a thing to grab", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    for (let day = 0; day < 4; day++) {
      await s.tick("12:00", day);
      await s.tick("16:00", day);
      await s.v.post("/api/push", { do: "seen" });
    }
    const bodies = (await s.read()).map((m) => m.body);
    expect(bodies.length).toBeGreaterThan(6);
    expect(new Set(bodies).size).toBe(bodies.length);
    for (const b of bodies) expect(b).not.toMatch(FIGURES);
    for (const list of Object.values(MESSAGES)) for (const line of list) expect(line).not.toMatch(/\d/);
  });

  test("never an allergy or a never", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.v.post("/api/profile", { profile: profile({ allergies: ["eggs", "dairy", "nuts"], nevers: ["banana"], dinnerAt: "23:00" }) });
    for (let day = 0; day < 6; day++) {
      await s.tick("12:00", day);
      await s.tick("16:00", day);
      await s.v.post("/api/push", { do: "seen" });
    }
    const all = (await s.read()).map((m) => m.body).join(" ").toLowerCase();
    expect(all).not.toMatch(/\begg|cheese|yogurt|\bnuts?\b|banana|peanut/);
  });
});

describe("tapping it opens him asking", () => {
  test("his words and the three answers, once", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.tick("12:00");
    s.clock.ms = at("12:03");
    const out = (await s.v.post("/api/push", { do: "seen" })).body;
    expect(out.say).toBe((await s.read())[0].body);
    expect(out.state.nudge.buttons).toEqual(["ate", "later", "off"]);
    expect((await s.v.post("/api/push", { do: "seen" })).body.say).toBeUndefined();
    expect((await s.v.send("/api/bell")).body).toBeNull();
  });

  test("not once food has been written since", async () => {
    const s = await subscribed(galley(":memory:", { ms: at("08:00") }));
    await s.tick("12:00");
    s.clock.ms = at("12:03");
    await s.v.say("a bagel");
    expect((await s.v.post("/api/push", { do: "seen" })).body.say).toBeUndefined();
  });
});

describe("what a phone hands over is checked before it is decoded", () => {
  test("padded keys and a huge body are refused", async () => {
    const { readSub } = await import("../lib/push");
    const d = await phone();
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(await readSub({ endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, "https://billy.test")).not.toBeNull();
    expect(await readSub({ endpoint, keys: { p256dh: d.p256dh + "!".repeat(100), auth: d.auth } }, "https://billy.test")).toBeNull();
    expect(await readSub({ endpoint, keys: { p256dh: d.p256dh, auth: d.auth + " ".repeat(100) } }, "https://billy.test")).toBeNull();
    const app = createApp({ env: { BILLY_FAKE: "1" }, db: ":memory:" });
    const res = await visitor(app).post("/api/push", { do: "on", sub: { endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, pad: "x".repeat(5000) });
    expect(res.status).toBe(413);
  });
});
