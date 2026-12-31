// One address cannot drain everybody. Memory only, under a random salt that changes with the day:
// no address is written to disk or to a log, and yesterday's counts are gone.
import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { DAY_CREDITS, PER_DAY, THOUGHTS_A_DAY } from "./caps";

const SHARE = 1 / 3; // of the day's turns, thoughts and voice credits
const FIRSTS_AN_HOUR = 25; // newcomers' first turns
const COUNTERS_AN_HOUR = 200; // new counters
const MOST = 10_000; // addresses remembered

export type Counted = "turns" | "thoughts" | "firsts" | "counters";
export type AddressSlip = { key: string | null; day: string; credits: number; done?: boolean };
type Tally = { turns: number; thoughts: number; credits: number; hour: string; firsts: number; counters: number };

// The part that names one household: all of an IPv4, the first 64 bits of an IPv6. Null when private.
function network(raw: string): string | null {
  const ip = raw.trim().toLowerCase();
  const v4 = (a: string) => {
    const [x, y] = a.split(".").map(Number) as [number, number];
    const inside = x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y < 128) || (x === 169 && y === 254)
      || (x === 172 && y >= 16 && y < 32) || (x === 192 && y === 168);
    return inside ? null : a;
  };
  if (isIP(ip) === 4) return v4(ip);
  if (isIP(ip) !== 6 || ip.includes("%")) return null;
  // Written out in full: a tail in dots is two groups, and «::» is as many zeros as are missing.
  const dotted = ip.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  const hex = (a: string, b: string) => ((Number(a) << 8) | Number(b)).toString(16);
  const plain = dotted ? ip.slice(0, -dotted[0].length) + `${hex(dotted[1]!, dotted[2]!)}:${hex(dotted[3]!, dotted[4]!)}` : ip;
  const [head, tail] = plain.split("::").map((s) => (s ? s.split(":").map((g) => parseInt(g, 16)) : []));
  const groups = tail ? [...head!, ...Array(8 - head!.length - tail.length).fill(0), ...tail] : head!;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return v4([groups[6]! >> 8, groups[6]! & 255, groups[7]! >> 8, groups[7]! & 255].join("."));
  }
  // Only 2000::/3 is the public internet: loopback, fc00::/7, fe80::/10 and multicast all fall outside.
  if ((groups[0]! & 0xe000) !== 0x2000) return null;
  return groups.slice(0, 4).map((g) => g.toString(16)).join(":");
}

export function openAddresses(limits: { turns?: number; thoughts?: number; credits?: number; most?: number } = {}) {
  const { turns = PER_DAY, thoughts = THOUGHTS_A_DAY, credits = DAY_CREDITS, most = MOST } = limits;
  const max = {
    turns: Math.floor(turns * SHARE), thoughts: Math.floor(thoughts * SHARE), credits: credits * SHARE,
    firsts: FIRSTS_AN_HOUR, counters: COUNTERS_AN_HOUR,
  };
  const seen = new Map<string, Tally>(); // the least recently heard from is first, and goes first
  // Who sent a lying file today. Apart from `seen`, so a crowd of addresses cannot push one out.
  // Each entry took a paid hearing, so the day's credits bound it.
  const liars = new Set<string>();
  let day = "", salt = randomBytes(32);
  const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
  function turnOver(now: number) {
    if (dayOf(now) === day) return;
    day = dayOf(now);
    salt = randomBytes(32);
    seen.clear();
    liars.clear();
  }
  function tally(key: string, now: number): Tally {
    turnOver(now);
    const hour = new Date(now).toISOString().slice(0, 13);
    let t = seen.get(key);
    if (t) seen.delete(key);
    else {
      t = { turns: 0, thoughts: 0, credits: 0, hour, firsts: 0, counters: 0 };
      if (seen.size >= most) seen.delete(seen.keys().next().value!);
    }
    if (t.hour !== hour) Object.assign(t, { hour, firsts: 0, counters: 0 });
    seen.set(key, t);
    return t;
  }
  // A null key is an address we cannot tell: it is held by everybody's limits only.
  const room = (key: string | null, what: Counted | "credits", now: number, n = 1) => !key || tally(key, now)[what] + n <= max[what];
  return {
    /** The key this request counts under today, or null. Only `fly-client-ip`, which Fly writes itself. */
    from(headers: Headers, now: number): string | null {
      const who = network(headers.get("fly-client-ip") ?? "");
      if (!who) return null;
      turnOver(now);
      return createHash("sha256").update(salt).update(who).digest("base64url");
    },
    room,
    take(key: string | null, what: Counted, now: number): boolean {
      if (!room(key, what, now)) return false;
      if (key) tally(key, now)[what]++;
      return true;
    },
    spend(key: string | null, amount: number, now: number): AddressSlip | null {
      if (!room(key, "credits", now, amount)) return null;
      if (key) tally(key, now).credits += amount;
      return { key, day: dayOf(now), credits: amount };
    },
    settle(slip: AddressSlip, actual: number) {
      if (slip.done || !(actual >= 0)) return;
      slip.done = true;
      const t = slip.key && slip.day === day ? seen.get(slip.key) : undefined;
      if (t) t.credits += actual - slip.credits;
    },
    /** Whether this address still has ears today. One we cannot tell always has. */
    heard(key: string | null, now: number): boolean {
      turnOver(now);
      return !key || !liars.has(key);
    },
    /** A file lied. True if it counts toward everybody's limit: an address does that once, however many cookies. */
    lied(key: string | null, now: number): boolean {
      turnOver(now);
      if (!key) return true;
      if (liars.has(key)) return false;
      liars.add(key);
      return true;
    },
    size: () => seen.size,
  };
}
export type Addresses = ReturnType<typeof openAddresses>;
