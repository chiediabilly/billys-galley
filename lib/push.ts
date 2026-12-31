// He messages you with the page closed: real web push (RFC 8030, 8291, 8292), WebCrypto only, no package.
import type { Database } from "bun:sqlite";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, linkSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { labelled, unknownAllergies } from "./billy";
import { BITES, covered, easing, measured, ranked, safeBite } from "./bites";
import { dueCall, eatsAlone, fillCall } from "./dinner";
import { callback, isOff, waiting } from "./nudge";
import { isEating } from "./tally";
import type { Visit } from "./store";

export const b64u = (bytes: Uint8Array | ArrayBuffer) => Buffer.from(bytes as Uint8Array).toString("base64url");
export const unb64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const EC = { name: "ECDH", namedCurve: "P-256" } as const;

// ---- the address and the keys a phone hands over ----
const HOSTS = /^(?:[a-z0-9-]+\.push\.apple\.com|fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function knownEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return endpoint.length <= 1000 && u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

export type Sub = { endpoint: string; p256dh: string; auth: string; origin: string };
export async function readSub(input: unknown, origin: string): Promise<Sub | null> {
  const s = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = s?.endpoint, p256dh = s?.keys?.p256dh, auth = s?.keys?.auth;
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string" || !knownEndpoint(endpoint)) return null;
  // Looked at as written first: decoding skips junk, so a padded key could be megabytes.
  if (!/^[A-Za-z0-9_-]{87}=?$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}(==)?$/.test(auth)) return null;
  if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) return null;
  try { await crypto.subtle.importKey("raw", unb64u(p256dh), EC, false, []); } catch { return null; } // not a point on the curve
  return { endpoint, p256dh: b64u(unb64u(p256dh)), auth: b64u(unb64u(auth)), origin };
}

// ---- whose counter a phone's address is on ----
// The database looks for the address; script never walks every phone.
function holders(db: Database, endpoint: string): { id: string; data: string; sub: Sub }[] {
  const rows = db.query(`SELECT push.visitor AS id, push.data AS data, s.value AS sub FROM push, json_each(push.data, '$.subs') AS s
    WHERE instr(push.data, ?1) AND json_extract(s.value, '$.endpoint') = ?2`)
    .all(JSON.stringify(endpoint).slice(1, -1), endpoint) as { id: string; data: string; sub: string }[];
  return rows.map((r) => ({ id: r.id, data: r.data, sub: JSON.parse(r.sub) as Sub }));
}
const sameKeys = (a: Sub, b: Sub) => a.p256dh === b.p256dh && a.auth === b.auth;

/** Whether `id` may register this phone. With both keys matching it is taken off any other counter; with one
 * off, nothing is touched and the answer is no. Call it inside `store.locked`, then save the phone. */
export function claimEndpoint(db: Database, id: string, sub: Sub): boolean {
  const others = holders(db, sub.endpoint).filter((h) => h.id !== id);
  if (!others.every((h) => sameKeys(h.sub, sub))) return false;
  for (const other of others) {
    const phone = JSON.parse(other.data) as Phone;
    phone.subs = phone.subs.filter((s) => s.endpoint !== sub.endpoint);
    db.run("UPDATE push SET data = ? WHERE visitor = ?", [JSON.stringify(phone), other.id]);
  }
  return true;
}

/** Still on this counter, with these keys: ask just before `deliver`. */
export const registered = (db: Database, id: string, sub: Sub): boolean =>
  holders(db, sub.endpoint).some((h) => h.id === id && sameKeys(h.sub, sub));

// ---- RFC 8291: one aes128gcm record. `fixed` is for the test against the RFC's own example. ----
export async function encrypt(plain: Uint8Array, to: { p256dh: string; auth: string }, fixed?: { salt: Uint8Array; keys: JsonWebKey }) {
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  let privateKey: CryptoKey, ours: Uint8Array;
  if (fixed) {
    privateKey = await crypto.subtle.importKey("jwk", fixed.keys, EC, false, ["deriveBits"]);
    const { d: _, ...half } = fixed.keys;
    ours = new Uint8Array(await crypto.subtle.exportKey("raw", await crypto.subtle.importKey("jwk", half, EC, true, [])));
  } else {
    const pair = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
    privateKey = pair.privateKey;
    ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  }
  const theirs = unb64u(to.p256dh);
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, EC, false, []) }, privateKey, 256);
  const hkdf = async (salt: Uint8Array, ikm: ArrayBuffer | Uint8Array, info: Uint8Array, length: number) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), length * 8));
  const ikm = await hkdf(unb64u(to.auth), secret, Buffer.concat([utf8("WebPush: info\0"), theirs, ours]), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, Buffer.concat([plain, new Uint8Array([2])])));
  return new Uint8Array(Buffer.concat([salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed]));
}

// ---- RFC 8292: the server's own pair, beside the database, made once. The private half never leaves this file. ----
export function openVapid(db: string) {
  const make = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }) as JsonWebKey;
  let jwk: JsonWebKey;
  if (db === ":memory:") jwk = make();
  else {
    const path = `${db}.vapid.json`;
    if (!existsSync(path)) {
      // Written aside and linked into place: whoever is first wins, and nobody reads half a key.
      const aside = `${path}.${crypto.randomUUID()}`;
      writeFileSync(aside, JSON.stringify(make()), { mode: 0o600, flag: "wx" });
      try { linkSync(aside, path); } catch (error) { if ((error as { code?: string }).code !== "EEXIST") throw error; }
      unlinkSync(aside);
    }
    jwk = JSON.parse(readFileSync(path, "utf8"));
  }
  const publicKey = b64u(Buffer.concat([new Uint8Array([4]), unb64u(jwk.x!), unb64u(jwk.y!)]));
  async function header(endpoint: string, subject: string, now: number) {
    const part = (o: object) => b64u(utf8(JSON.stringify(o)));
    const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(body));
    return `vapid t=${body}.${b64u(sig)}, k=${publicKey}`;
  }
  return { publicKey, header };
}

/** Sends one. «gone» means the phone's address is dead and is to be forgotten. */
export async function deliver(sub: Sub, message: object, vapid: ReturnType<typeof openVapid>, now: number, wire: typeof fetch): Promise<"sent" | "gone" | "failed"> {
  try {
    const res = await wire(sub.endpoint, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: await vapid.header(sub.endpoint, sub.origin, now),
        "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "7200", urgency: "normal",
      },
      body: await encrypt(utf8(JSON.stringify(message)), sub),
    });
    if (res.status === 404 || res.status === 410) return "gone";
    if (res.ok) return "sent";
    console.error(`push: the service said ${res.status}`);
  } catch (error) {
    console.error(`push: not sent (${(error as Error).name})`);
  }
  return "failed";
}

// ---- what is kept for each visitor who asked for messages ----
export type Phone = {
  subs: Sub[];
  from: string; to: string; // quiet hours
  since: number; // when they turned it on
  day: string; meals: number; dinner: boolean; // today's count
  atAt: number; // the last time he called, or they said they ate
  unanswered: number;
  said: number; // messages ever: the next line is a different one
  back: string; // the callback already sent
  pending: null | { line?: string;  day: string; kind: "missed" | "dinner"; say: string; mark: number; again: boolean };
};
export const blankPhone = (): Phone =>
  ({ subs: [], from: "22:00", to: "08:00", since: 0, day: "", meals: 0, dinner: false, atAt: 0, unanswered: 0, said: 0, back: "", pending: null });
export const MOST_DEVICES = 3;
const MEALS_A_DAY = 3;
const UNANSWERED = 2;
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export type Clock = {
  day: string; minutes: number; // the real time where they are
  visit: number; // the clock on their check, which a promise to call back was made in
  at: (ms: number) => { day: string; minutes: number };
};
export type Due = { kind: "missed" | "dinner"; again: boolean };

export function dueMessage(visit: Visit, phone: Phone, clock: Clock): Due | null {
  if (!phone.subs.length || phone.unanswered >= UNANSWERED || isOff(visit)) return null;
  const from = minutesOf(phone.from), to = minutesOf(phone.to), now = clock.minutes;
  if (from !== to && (from < to ? now >= from && now < to : now >= from || now < to)) return null;
  const today = phone.day === clock.day;
  // Ten minutes: once, about the same thing.
  // A covered day is not chased: neither a missed meal nor, with nobody else to feed, a dinner.
  const fed = covered(visit, now);
  const again = callback(visit, clock.visit);
  const promised = again && !(fed && (again === "missed" || eatsAlone(visit))) ? again : null;
  const tag = `${clock.day}:${visit.nudge?.open?.mark}`;
  if (promised && phone.back !== tag) return { kind: promised, again: true };
  if (waiting(visit) && phone.back !== tag) return null;
  if (dueCall(visit, now) === "dinner" && !(today && phone.dinner)) return { kind: "dinner", again: false };
  if (fed || easing(visit, now) || (today && phone.meals >= MEALS_A_DAY)) return null;
  const stamp = (ms: number) => { const t = ms ? clock.at(ms) : null; return t?.day === clock.day ? t.minutes : 0; };
  const woke = from !== to && now >= to ? to : 0;
  const last = Math.max(woke, stamp(phone.since), stamp(phone.atAt), ...visit.lines.filter(isEating).map((l) => minutesOf(l.at)));
  return now - last >= (visit.profile?.checkAfterHours ?? 4) * 60 ? { kind: "missed", again: false } : null;
}

// ---- what he says: the food with how much of it, and no other figure. ----
export const MESSAGES = {
  missed: [
    "NAME! Nothin' on your check. Grab FOOD, then tell me.",
    "NAME. The stove's lonely. FOOD. Go. Then report.",
    "You forgot, NAME. I didn't. FOOD, right now, and say so.",
    "NAME! Your stomach's on the other line. FOOD. Pick up.",
    "Hey, NAME. That screen ain't food. FOOD is.",
    "NAME. Pencil's waitin'. Eat FOOD and tell me about it.",
    "Kitchen to NAME: get up, get FOOD, get back here.",
    "NAME! You're runnin' on air. FOOD. Then talk to me.",
    "I got a blank check here, NAME. Start it with FOOD.",
    "NAME. No speeches. FOOD. Then what else you got?",
  ],
  dinner: [
    "NAME. Dinner: PLATE. Pull PULL out now.",
    "Tonight, NAME: PLATE. Get PULL out before you forget me.",
    "NAME! It's PLATE. PULL. Out. Now.",
    "Dinner's on the rail, NAME: PLATE. Move PULL.",
  ],
  // The others at the table get dinner; the one it goes to is fed.
  fedTable: ["NAME, you're fed. The others get PLATE. Pull PULL out now."],
  backDinner: ["Ten minutes is up, NAME. PLATE. Pull PULL out now.", "NAME! You said ten. PLATE. Get PULL out."],
  back: [
    "Ten minutes is up, NAME. FOOD. What're you havin'?",
    "NAME! You said ten. Grab FOOD and tell me.",
    "Time, NAME. FOOD. No more minutes.",
  ],
};
// One thing to grab, from the same list he orders from.
const UNASKED = ["1 banana", "1 apple", "1 pear"]; // nothing known about them: the plainest

function grabs(visit: Visit, minutes: number): string[] {
  const profile = visit.profile;
  if (!profile) return UNASKED;
  if (unknownAllergies(profile).length) return [];
  const best = ranked(visit, minutes).slice(0, 7);
  return (best.length ? best : BITES.filter((b) => safeBite(b, profile)).slice(0, 7)).map((b) => measured(b, visit, minutes));
}

// Said of an empty check only.
const EMPTY = /nothin' on your check|on air|blank check/i;
/** One message with everything in it but tonight's plate, so it can be said again as things stand. */
export function unfilled(due: Due, visit: Visit, n: number, minutes = 12 * 60): string {
  const all = due.kind === "dinner" ? (due.again ? MESSAGES.backDinner : covered(visit, minutes) ? MESSAGES.fedTable : MESSAGES.dinner) : due.again ? MESSAGES.back : MESSAGES.missed;
  const list = visit.lines.length && EMPTY.test(all[n % all.length]!) ? all.filter((l) => !EMPTY.test(l)) : all;
  const profile = visit.profile;
  const safe = grabs(visit, minutes);
  const food = safe[n % safe.length] ?? "somethin' safe for you";
  const d = visit.dinner;
  const name = profile?.name && !/\d/.test(profile.name) ? profile.name : "pal";
  let line = list[n % list.length]!;
  if (due.kind === "dinner" && (!d || /\d/.test(d.plate))) line = "NAME. Dinner time. Come and see what's on.";
  return line.replace("NAME", () => name).replaceAll("FOOD", () => food).replace(/(^|[.!?] )([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
}
/** The words of one message; `n` turns the lines and the food, so no two in a row are alike. */
export const words = (due: Due, visit: Visit, n: number, minutes = 12 * 60): string =>
  labelled(fillCall(unfilled(due, visit, n, minutes), visit, minutes), visit.profile);
