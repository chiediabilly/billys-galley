import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { mergeHow, openFoods, type How } from "./lib/foods";
import { BOOK_MS, aloneKey, askBook, join as joinBook, plainlyAte, saidByItself, type Book, type Joined } from "./lib/book";
import { asksIfGood, asksThere, atFridge, coldPlate, emptyFridge, givesUp, looksFood, mentioned, noAnswer, placeOf, plateCut, thingsSeen, wholePlate, withoutPlace, type Cut } from "./lib/fridge";
import { Busy, openGateway } from "./lib/ai";
import { openAddresses, type AddressSlip } from "./lib/address";
import { realAllergy, plainOnly } from "./lib/allergens";
import { balance } from "./lib/balance";
import { BITES, appetite, biteNamed, closed, covered, dinnerServed, easing, goesOn, lightBite, measured, nextBite, shut, standingBite, type Bite } from "./lib/bites";
import { hourSaid, rightMeal, saysHour } from "./lib/clock";
import { amountOf, helping, listed } from "./lib/measures";
import { asksLeft, biteNow, owed, progress, standing } from "./lib/progress";
import { isEating, ownLines, portioned, tally } from "./lib/tally";
import {
  LINES, VARIANTS, ateTonight, brokenRule, cannedAnswer, counted, excerpt, foodName, inTrouble, labelled, onYourList, stumped, onlyPortion, parseAnswer, pick, plainPlate, saidAlone, prompt, quantity, roundFood, tokens, urgent, dinnerTalk, vague, voiceLine, words, eatenAgain, offAPlate, namesAllergen, vetSay, asksOfFood, aboutFood, ordinaryLine, namedOnList, pointsAsking, question,
  type Answer, type Rule,
} from "./lib/billy";
import { ALLERGY, SPOKEN_ROOM, TAMPA, asksAboutChest, bodyAche, dropBanned, dropCheckup, dropQuiz, factFor, isLow, leaks, namedFood, noNumbers, plainFood, soften, ORDERS, QUIPS, jokeOf, quipKind } from "./lib/character";
import {
  BRAIN_DOLLARS_A_DAY, DAY_CREDITS, LIE_SECONDS, MAX_BYTES, MAX_SECONDS, MONTH_CREDITS, VISITOR_CREDITS, hearCredits, openCaps, speechCredits, type Slip,
} from "./lib/caps";
import { recordingSeconds } from "./lib/length";
import { JUDGE, READY, SAID } from "./public/judge.js";
import { NUDGE, answer as answerCall, callback, called, isOff, moveOn, nudgeSaid, shown as nudgeShown, standing as openCall, waiting, type Answered } from "./lib/nudge";
import { answerFrom, barred, cardFor, figures, judge, judgeDinner, matchRecipe, recipeNamed, recipeQuestion, type Verdict } from "./lib/recipes";
import { becauseNow, callAgain, chooseDinner, dinnerNamed, dueCall, eatsAlone, fillCall, howMuch, keepBig, keepNah, makeDinner, plateSize, platesFor, ring, seedMemory, unlean, vet } from "./lib/dinner";
import {
  GOALS, LEAN_NOTE, MEAL_SIZE, alreadyAte, asksSeconds, asksTotal, chosenGoal, eitherWay, goalOf, goalSaid, isKid, picking, selfName, setGoal, slowing, wantsToSkip,
} from "./lib/goals";
import { HHMM, MOST_DEVICES, blankPhone, claimEndpoint, deliver, registered, dueMessage, openVapid, readSub, unfilled, words as messageWords, type Phone } from "./lib/push";
import { LINE_CHARS, CHECK_CHARS, NEW_ROWS_AN_HOUR, PURGE_BATCH, VISITOR_DAYS, blankVisit, fitting, openStore, type Goal, type Line, type Mood, type Person, type Profile, type Visit, type Dinner } from "./lib/store";

type Options = {
  env?: Record<string, string | undefined>;
  db?: string;
  now?: () => number;
  fetch?: typeof fetch;
  push?: typeof fetch; // the wire to the phones' push services
  bookMs?: number; // how long his words may wait for the book
};

const PUBLIC = resolve(import.meta.dir, "public");
// The table every number comes from. Until the real one is made, the small one the tests use.
const TABLE = join(import.meta.dir, "data", "foods.json");
const SMALL_TABLE = join(import.meta.dir, "test", "foods.fixture.json");
// Our everyday foods and portions, laid over the real table.
const HOUSE = join(import.meta.dir, "data", "house.json");
const COOKIE = "billy";
// The guided path: its own cookie, so it never touches the visitor's own check.
const SEAT = "billy-judge";
// The phone is the visitor's, not the seat's: messages stay on their own row on the tour too.
const NOT_FOR_THE_SEAT = ["/api/push"];
// Their own table and its wipe are not part of the tour: asked for from it, nothing is done.
const SHUT_ON_TOUR = ["POST /api/profile", "POST /api/reset"];
const SERVICE = 14 * 60; // just after the lunch rush
const EVENING = 16 * 60;
const NOTHING = /^(?:(?:um|uh|oh)[\s,.]+)*(?:nothing|nothin['’]?|not a thing|zilch|nada|i (?:didn['’]?t|did not) eat(?: anything)?|i haven['’]?t (?:eaten|had) anything)(?:[\s,]+(?:billy|chef|at all|yet|today))*[.!]*$/i;
const CHEST_AFTER_DAYS = 7;
const KEPT_DAYS = 400;
// Longer than anything sayable: what is checked for allergies is never cut short.
const HEARD = 1000;
const RULE_CHARS = 300;
// Past these it is refused, never cut: a dropped allergy is worse than an error, and more would stall the kitchen.
const MOST = { people: 12, rules: 60, ruleChars: 3000, plates: 40, things: 12 };

// Yesterday again, said by itself: anything more is food, and goes to the kitchen.
const NO_RECIPE = "No recipe of mine for that one. Say nah and name another.";
const USUAL = /^(?:(?:oh|um|uh|hey|billy|just|gimme|give me|i'?ll (?:have|take)|i'?m (?:having|eating)|i had)[\s,]+)*(?:(?:the )?same(?: thing)? (?:as )?(?:i (?:had|ate) )?yesterday|yesterday'?s again|(?:the|my) usual)(?:[\s,]+(?:please|billy|again|today))*[.!]*$/i;

// How long a voice waits to be fetched, and how many may wait at once.
const TICKET_MS = 2 * 60_000;
const MOST_TICKETS = 500;

// What the phone says it waited: which button, to the words, then to the sound. Anything else is dropped.
const TOOK = /^(type|hold|fridge|fridge-asked),(\d{1,9}),(\d{0,9})$/;
const LONGEST_MS = 600_000;

// The recorder stops itself under 15 s; a second of slack for a slow one.
const TOO_LONG = MAX_SECONDS + 1;

// Lines in the code with nothing to fill in: the only voice lines visitors may share.
const FIXED = new Set([...Object.values(LINES), ...Object.values(VARIANTS).flat()].filter((s) => !/NAME|PLATE|PULL|WHAT|KCAL/.test(s)));

const FULL_HOUSE = "Full house, pal. Every stool's taken. Come back in a bit.";
const CHECK_FULL = "Check's full for today, pal. Eat what you want, I'm just outta paper.";
const BROKE = "Somethin' broke in the back.";
const SWEEP_MS = 600_000; // how often a request clears out what is old
// The only routes a POST can make a counter for.
const POSTS = new Set(["judge", "talk", "copy", "undo", "claim", "line", "chest/seen", "bell", "nudge", "push", "reset", "profile"].map((r) => `/api/${r}`));
// Our own files and nothing else; nobody frames him.
const HEADERS = {
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "microphone=(self), camera=(), geolocation=(), payment=(), usb=()",
};

// Another site's page asking in the visitor's name. A bare script sends neither header and is let through.
function otherSite(req: Request, url: URL): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "cross-site" || site === "same-site";
  const origin = req.headers.get("origin");
  if (origin === null) return false;
  try { return new URL(origin).host !== url.host; } catch { return true; } // behind Fly the scheme may differ
}

class Refusal extends Error {
  constructor(public status: number, public code: string, public say: string) { super(code); }
}

const tooMuch = () => new Refusal(400, "too much", LINES.tooMuch);
// Words from the customer, whole or not at all.
const whole = (words: string) => {
  if (words.length > HEARD) throw tooMuch();
  return words;
};

const ITALY = new Set(["Europe/Rome", "Europe/San_Marino", "Europe/Vatican"]);
const inItaly = (visit: { profile?: { tz?: string } | null; zone: string }) => ITALY.has(visit.profile?.tz || visit.zone);

// A time zone Intl knows, or nothing.
function knownZone(name: string | null): string {
  if (!name || name.length >= 60) return "";
  try { new Intl.DateTimeFormat("en", { timeZone: name }); } catch { return ""; }
  return name;
}

export function createApp(options: Options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const fake = env.BILLY_FAKE === "1";
  const path = options.db ?? env.BILLY_DB ?? join(import.meta.dir, "billy.db");
  const store = openStore(path);
  // The tour's seat has no table of its own: what it is read with is not saved on it either.
  const keepRow = store.save, loadRow = store.load;
  const borrowed = new WeakSet<Profile>();
  // Somebody only looking has a visit in memory for the length of the request: no row, nothing kept.
  const blanks = new Map<string, Visit>();
  store.load = (id) => { const blank = blanks.get(id); return blank ? structuredClone(blank) : loadRow(id); };
  store.save = (id, visit) => {
    const kept = visit.profile && borrowed.has(visit.profile) ? { ...visit, profile: null } : visit;
    if (blanks.has(id)) blanks.set(id, structuredClone(kept));
    else keepRow(id, kept);
  };
  const newRows = Number(env.BILLY_NEW_ROWS ?? NEW_ROWS_AN_HOUR);
  const vapid = openVapid(path);
  const dayCredits = Number(env.BILLY_DAY_CREDITS ?? DAY_CREDITS);
  const limits = openCaps(store, Number(env.BILLY_VOICE_CREDITS ?? MONTH_CREDITS), Number(env.BILLY_VISITOR_CREDITS ?? VISITOR_CREDITS), dayCredits,
    Number(env.BILLY_BRAIN_DOLLARS ?? BRAIN_DOLLARS_A_DAY));
  // One address cannot drain everybody. Which one a request comes from travels with it, in memory only.
  const addresses = openAddresses({ credits: dayCredits });
  const net = new AsyncLocalStorage<string | null>();
  const from = () => net.getStore() ?? null;
  // The guided path's seat spends out of its visitor's own day.
  const payer = (id: string) => store.load(id)?.judge?.by ?? id;
  type Held = { slip: Slip; address: AddressSlip | null };
  const caps = {
    open: (id: string, now: number) => addresses.room(from(), "turns", now) && limits.open(payer(id), now),
    earsOpen: (id: string, now: number) => addresses.heard(from(), now) && limits.earsOpen(payer(id), now),
    voiceOpen: (id: string, now: number) => addresses.room(from(), "credits", now) && limits.voiceOpen(payer(id), now),
    lied: (id: string, now: number) => limits.lied(payer(id), now, addresses.lied(from(), now)),
    think(id: string, now: number): boolean {
      if (!addresses.room(from(), "thoughts", now) || !limits.think(payer(id), now)) return false;
      addresses.take(from(), "thoughts", now);
      return true;
    },
    take(id: string, now: number): boolean {
      const who = payer(id), at = from();
      const first = !limits.known(who);
      if (!addresses.room(at, "turns", now) || (first && !addresses.room(at, "firsts", now)) || !limits.take(who, now)) return false;
      addresses.take(at, "turns", now);
      if (first) addresses.take(at, "firsts", now);
      return true;
    },
    // A line with nobody to charge (the emergency one) is held to everybody's limits only.
    reserve(credits: number, now: number, id?: string): Held | null {
      const address = id ? addresses.spend(from(), credits, now) : null;
      if (id && !address) return null;
      const slip = limits.reserve(credits, now, id && payer(id));
      if (slip) return { slip, address };
      if (address) addresses.settle(address, 0);
      return null;
    },
    settle({ slip, address }: Held, actual: number) {
      limits.settle(slip, actual);
      if (address) addresses.settle(address, actual);
    },
  };
  const table = env.BILLY_FOODS || (existsSync(TABLE) ? TABLE : SMALL_TABLE);
  if (!env.BILLY_FOODS && table === SMALL_TABLE && !fake) console.warn("no data/foods.json: counting from the small test table");
  const foods = openFoods(JSON.parse(readFileSync(table, "utf8")), table === TABLE ? JSON.parse(readFileSync(HOUSE, "utf8")) : undefined);
  // Each side can be there without the other. The voice is an ElevenLabs voice id.
  const gateway = !fake && (env.BILLY_CLAUDE || env.BILLY_ELEVEN)
    ? openGateway({ claude: env.BILLY_CLAUDE, eleven: env.BILLY_ELEVEN }, env.BILLY_VOICE || "ZSWSO3mSuEXk4sBLKioG", options.fetch ?? fetch, { meter: limits.brainMeter(now) })
    : null;
  if (!fake && !gateway) throw new Error("Set BILLY_CLAUDE and BILLY_ELEVEN (one is enough), or BILLY_FAKE=1.");
  const deaf = gateway !== null && !gateway.hear;

  // ---- the allergy gate ----
  const allergic = (profile: Profile | null) => !!profile?.allergies.some(realAllergy);
  // What an answer was made from. Changed while he was thinking, and the answer is thrown out.
  const rulesOf = (v: Visit) => JSON.stringify([v.profile?.allergies ?? [], v.profile?.nevers ?? [], v.profile?.table.flatMap((p) => p.nevers) ?? []]);
  const tableMoved = (id: string, made: string) => rulesOf(load(id, false)) !== made;
  function changed(id: string) {
    const visit = load(id);
    return { say: ALLERGY.changed as string, speech: null, mood: "suspicious" as Mood, state: stateOf(id, visit) };
  }
  // The ticket just dropped for being one nobody can vouch for.
  const unvouched = (had: Dinner | null | undefined, visit: Visit) => !!had && !visit.dinner && !!judgeDinner(had, visit.profile).unsure;
  // What he says of a plate he cannot vouch for: with a word he does not know, he asks about that word.
  const noVouch = (visit: Visit) => stumped(visit.profile) ?? ALLERGY.vouch;
  // A recipe of ours that passed is code's to decide: his words never refuse it. A plain plate goes only if he says
  // the allergen is or may be in it; any other plate, at any mention.
  function sawIn(brain: string, plate: string, profile: Profile | null): boolean {
    if (!brain || !profile || !allergic(profile)) return false;
    if (matchRecipe(plate, profile)) return false;
    if (plainOnly(plate)) return namesAllergen(brain, profile);
    return !!brokenRule(brain, { ...profile, allergies: profile.allergies.filter(realAllergy), nevers: [], table: [] });
  }

  // ---- time, in the visitor's zone ----
  function local(visit: Visit, ms = now()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: visit.profile?.tz || visit.zone || "UTC", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(ms).map((p) => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
  }

  const minutesNow = (visit: Visit) => visit.jump
    ? Math.min(1439, visit.jump.minutes + Math.floor((now() - visit.jump.ms) / 60_000))
    : local(visit).minutes;

  function clockOf(visit: Visit) {
    const minutes = minutesNow(visit);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }

  // A finished check is put away for «yesterday» and the chest.
  function putAway(visit: Visit) {
    if (!visit.day || !visit.lines.length) return;
    const same = visit.past.find((d) => d.date === visit.day);
    if (same) same.lines.push(...fitting(same.lines, visit.lines));
    else visit.past = [...visit.past, { date: visit.day, lines: visit.lines }]
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-KEPT_DAYS);
  }

  // Loads the visitor, starting a clean check if the day has turned. The Sprite's clock is not a visit.
  function load(id: string, visiting = true): Visit {
    const visit = store.load(id) ?? blankVisit();
    const { day } = local(visit);
    let changed = false;
    // A row from before days were counted has been here once.
    if (!visit.visited && visit.day) {
      Object.assign(visit, { visited: visit.day, first: visit.day, days: 1 });
      changed = true;
    }
    if (visit.day !== day) {
      putAway(visit);
      if (visit.day) Object.assign(visit, { lines: [], dinner: null, jump: null, mood: "opening", rang: {}, fridge: false, off: 0, undo: null, moves: {} });
      if (visit.day && visit.judge) visit.judge.beat = 0; // yesterday's path starts over
      visit.day = day;
      changed = true;
    }
    if (visiting && day > visit.visited) {
      Object.assign(visit, { visited: day, first: visit.first || day, days: visit.days + 1 });
      changed = true;
    }
    if (changed) store.save(id, visit);
    if (visit.judge) visit.profile = seatTable(visit) ?? visit.profile;
    // A ticket nobody can vouch for at this table comes off the rail.
    if (visit.dinner && !dinnerServed(visit) && judgeDinner(visit.dinner, visit.profile).unsure) {
      visit.dinner = null;
      if (visit.nudge?.open?.kind === "dinner") delete visit.nudge.open;
      store.save(id, visit);
    }
    return visit;
  }

  // Only the allergy words of whoever is taking the tour, read from their own row and never written to it.
  function seatTable(visit: Visit): Profile | null {
    const allergies = store.load(visit.judge!.by)?.profile?.allergies ?? [];
    if (!allergies.length) return null;
    const table: Profile = { name: "", table: [], plates: [], allergies, nevers: [], loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: visit.zone };
    borrowed.add(table);
    return table;
  }

  // A new zone renames today's date and moves nothing: the check is neither dropped nor doubled.
  function rezone(id: string, zone: string) {
    let visit = store.load(id) ?? blankVisit();
    if (visit.zone === zone) return;
    if (visit.day) visit = load(id, false); // a day already over is put away first
    visit.zone = zone;
    if (visit.day) {
      const { day } = local(visit);
      if (visit.visited === visit.day) visit.visited = day;
      if (visit.nudge?.day === visit.day) visit.nudge.day = day;
      visit.day = day;
    }
    store.save(id, visit);
  }

  // The recipe for the plates he names: a big one is bought and cooked as a big one.
  const cardOf = (visit: Visit, d: Dinner) => cardFor(d, visit.profile, helping(d.plate, plateSize(visit, minutesNow(visit))));
  // Tonight's ticket, with its recipe for the people at the table when there is one.
  function carded(visit: Visit) {
    const d = visit.dinner;
    if (!d || dinnerServed(visit) || barred(judgeDinner(d, visit.profile))) return null; // eaten: off the rail
    const card = cardOf(visit, d);
    return card ? { ...d, card } : d;
  }

  // «What do I need?», «how do I make it?»: answered from the recipe, no brain asked.
  function fromRecipe(id: string, heard: string) {
    const asked = recipeQuestion(heard);
    const had = asked ? store.load(id)?.dinner : null;
    const visit = asked ? load(id) : null;
    if (visit && unvouched(had, visit)) return { heard, ...reply(id, visit, noVouch(visit), "worried") };
    if (!visit?.dinner) return null;
    const verdict = judgeDinner(visit.dinner, visit.profile);
    if (verdict.unsure && !verdict.rule) return null;
    if (verdict.rule) return { heard, ...reply(id, visit, refusal(visit.dinner.plate, verdict, visit), "worried") };
    const card = cardOf(visit, visit.dinner);
    const say = card ? labelled(answerFrom(card, asked!), visit.profile) : NO_RECIPE;
    return { heard, ...reply(id, visit, say, "taking", card ? { open: "recipe" } : {}) };
  }

  // A line as the page gets it: words only. The count stays in the database.
  const onPage = (l: Line) => ({
    id: l.id, at: l.at, who: l.who, what: l.what,
    ...(l.table ? { table: l.table } : {}), ...(l.plate ? { plate: true } : {}),
    ...(l.kcal === null ? { unknown: true } : {}),
    ...(l.wasWhat ? { wasWhat: l.wasWhat } : {}), ...(l.rev ? { rev: l.rev } : {}),
  });
  const pageDay = (d: Visit["past"][number]) => ({ date: d.date, lines: d.lines.map(onPage) });
  const dayBefore = (visit: Visit) => new Date(Date.parse(`${visit.day}T12:00:00Z`) - 86400_000).toISOString().slice(0, 10);

  // The one pencil line, once he has told them to eat something today: the first of what is owed.
  const pencil = (visit: Visit): Bite | null =>
    visit.offer?.day === visit.day && !isOff(visit) ? biteNow(visit, minutesNow(visit))?.bite ?? null : null;
  function missing(visit: Visit): string | null {
    return pencil(visit) && (owed(visit, minutesNow(visit))[0] ?? null);
  }
  // A bite with how much of it. What is on the check already keeps the amount he said.
  function sayOf(bite: Bite, visit: Visit): string {
    const on = visit.offer;
    return on?.day === visit.day && on.name === bite.name && on.says && standingBite(visit, minutesNow(visit)) ? on.says : measured(bite, visit, minutesNow(visit));
  }

  // ---- the hour and how far along: first thing, after an hour, and at least every third answer ----
  const overdue = (visit: Visit) => {
    const t = visit.told;
    return !t || t.day !== visit.day || Math.abs(minutesNow(visit) - t.minutes) >= 60 || now() - t.ms >= 3600_000 || t.n >= 2;
  };
  // Theirs alone, and not for somebody who only wants a pencil, threw him out, or is having a bad day.
  const lead = (visit: Visit, who = selfName(visit)): string | null =>
    who === selfName(visit) && goalOf(visit) !== "write" && !isOff(visit) && visit.low !== visit.day && overdue(visit) ? standing(visit, minutesNow(visit)) : null;
  // An answer without it leaves it owed.
  const noted = (visit: Visit, stamped: boolean) => {
    visit.told = { day: visit.day, minutes: minutesNow(visit), ms: now(), n: stamped ? 0 : overdue(visit) ? 2 : visit.told!.n + 1 };
  };
  const ROOM = 140; // past this a spoken line is cut from its end
  const roomFor = (visit: Visit) => ROOM - (labelled("", visit.profile) ? 17 : 0);
  // In front of what he says; talk gives up its middle for it. Null when there is no room.
  function led(visit: Visit, front: string, say: string, talk: boolean): string | null {
    const parts = sentencesOf(say);
    const ways = [say, ...(talk ? [[parts[0], parts.at(-1)].join(" "), parts.at(-1)!, parts[0]!] : [])];
    const fits = ways.find((w) => front.length + 2 + w.length <= ROOM);
    return fits === undefined ? null : `${front}. ${fits}`;
  }

  // His call that still waits for an answer, said as things stand now; none once there is nothing to call about.
  function nudgeNow(visit: Visit) {
    const shown = nudgeShown(visit);
    const open = openCall(visit);
    if (!shown || !open || isOff(visit) || visit.judge) return shown;
    const say = callAgain(visit, minutesNow(visit), open);
    if (say === null) return undefined;
    return "say" in shown ? { ...shown, say: open.led ? withHour(visit, say) ?? say : say } : shown;
  }
  // The hour behind a call, when there is room for it.
  const withHour = (visit: Visit, say: string, front: string | null = standing(visit, minutesNow(visit))) =>
    front && say.length + front.length + 2 <= ROOM ? voiceLine(`${say} ${front}.`, "taking").shown : null;

  // Whether the hour made it into what he says: it gives way when there is no room.
  const timed = (say: string | null, front: string | null) => !!front && !!say?.includes(front.split(", ")[0]!);
  // The brain said the hour too: ours comes off the front, and how far along the day is stays.
  function hourOnce(say: string, front: string, minutes: number): string {
    const hour = `${front.split(", ")[0]}, `;
    const at = say.indexOf(hour);
    const rest = say.slice(at + hour.length);
    return at < 0 || !saysHour(`${say.slice(0, at)}| ${rest}`, minutes) ? say : `${say.slice(0, at)}${capital(rest)}`;
  }

  function stateOf(id: string, visit: Visit) {
    const yesterday = visit.past.find((d) => d.date === dayBefore(visit));
    const shownDinner = carded(visit);
    const { rough: _, ...dinner } = shownDinner ? { ...shownDinner, because: becauseNow(shownDinner, visit) } : ({} as Dinner);
    const nudge = nudgeNow(visit);
    return {
      profile: visit.profile && borrowed.has(visit.profile) ? null : visit.profile, clock: clockOf(visit), mood: visit.mood,
      check: { lines: visit.lines.map(onPage) }, dinner: shownDinner ? (dinner as Dinner) : null,
      tally: tally(visit, minutesNow(visit)), missing: missing(visit), progress: progress(visit, minutesNow(visit)),
      canTalk: !deaf && caps.open(id, now()) && caps.voiceOpen(id, now()) && caps.earsOpen(id, now()),
      days: visit.days,
      ...(nudge ? { nudge } : {}),
      // The tour has its own clock, and no way out of it but the tour's.
      ...(visit.jump && !visit.judge ? { skipped: true } : {}),
      ...(goalOf(visit) ? { goal: goalOf(visit) } : {}),
      ...(visit.judge ? { judge: { beat: visit.judge.beat } } : {}),
      fridge: visit.fridge,
      // What he says at the fridge today in place of his usual line: only on a covered day.
      ...(fedLine(visit) ? { fridgeLine: fedLine(visit)! } : {}),
      canUndo: !!visit.undo,
      yesterday: yesterday ? pageDay(yesterday) : null,
      chest: null as null | { days: ReturnType<typeof pageDay>[] },
    };
  }

  // A week or more after the first visit, and not yet seen by them.
  const chestDue = (visit: Visit) => !visit.chestOpened && visit.past.length > 0
    && (Date.parse(visit.day) - Date.parse(visit.first)) / 86400_000 >= CHEST_AFTER_DAYS;

  // The chest is offered on every look at the counter until the browser says it was seen.
  function counter(id: string, visit: Visit) {
    const state = stateOf(id, visit);
    if (chestDue(visit)) state.chest = { days: visit.past.map(pageDay) };
    return state;
  }

  // Wiped while we were busy: the old id has no row, and nothing of theirs is written back.
  function still(id: string) {
    if (!store.load(id)) throw new Refusal(409, "wiped", "Wiped. That one never happened.");
  }

  // What was put on since `old` and does not fit comes off again, and is handed back. A correction may
  // run a little over, so a full check can still be put right.
  function spill(visit: Visit, old: Line[]): Line[] {
    const was = new Map(old.map((l) => [l.id, l]));
    const spilled: Line[] = [];
    let chars = visit.lines.reduce((n, l) => n + (was.has(l.id) ? l.what.length : 0), 0);
    const stayed = visit.lines.filter((l) => was.has(l.id)).map((l) => {
      const before = was.get(l.id)!;
      const grew = l.what.length - before.what.length;
      if (grew <= 0 || (l.what.length <= LINE_CHARS && chars <= CHECK_CHARS + LINE_CHARS)) return l;
      spilled.push(l);
      chars -= grew;
      return before;
    });
    const added = visit.lines.filter((l) => !was.has(l.id));
    const taken = new Set(fitting(stayed, added));
    spilled.push(...added.filter((l) => !taken.has(l)));
    let next = 0;
    visit.lines = visit.lines.flatMap((l) => (was.has(l.id) ? [stayed[next++]!] : taken.has(l) ? [l] : []));
    return spilled;
  }

  // ---- messages to the phone ----
  const phoneOf = (id: string): Phone => ({ ...blankPhone(), ...JSON.parse(store.phone(id) ?? "{}") });
  // Only a visitor who asked for messages has a row to change.
  function onPhone(id: string, change: (phone: Phone) => void) {
    store.locked(() => {
      if (!store.phone(id)) return;
      const phone = phoneOf(id);
      change(phone);
      store.keepPhone(id, JSON.stringify(phone));
    });
  }
  const answered = (id: string) => onPhone(id, (p) => { p.unanswered = 0; p.pending = null; });
  const calledNow = (id: string) => onPhone(id, (p) => { p.atAt = now(); });
  const phoneState = (id: string) => {
    const p = phoneOf(id);
    return { key: vapid.publicKey, on: p.subs.length > 0, devices: p.subs.length, from: p.from, to: p.to };
  };

  // They are looking at him: the message they got becomes his call, with the three answers under it.
  function opened(id: string) {
    const pending = store.phone(id) ? phoneOf(id).pending : null;
    answered(id);
    const visit = load(id);
    if (!pending || pending.day !== visit.day || pending.mark !== visit.nextId || isOff(visit)) return { state: stateOf(id, visit) };
    const say = pending.kind === "dinner" || covered(visit, minutesNow(visit)) ? callAgain(visit, minutesNow(visit), pending) : pending.say;
    if (say === null) return { state: stateOf(id, visit) };
    visit.rang[pending.kind] = true;
    if (pending.kind === "missed") visit.moves.missed = true;
    called(visit, pending.kind, say, pending.again, pending.line);
    remember(visit, say);
    return { ...reply(id, visit, say, pending.kind === "missed" ? "worried" : "fired"), ask: true };
  }

  async function push(req: Request, id: string) {
    const tooBig = () => new Refusal(413, "too big", LINES.badRequest);
    if (Number(req.headers.get("content-length") ?? 0) > 4096) throw tooBig();
    const raw = await req.text().catch(() => "");
    if (raw.length > 4096) throw tooBig();
    let body: { do?: unknown; sub?: unknown; endpoint?: unknown; from?: unknown; to?: unknown } | null = null;
    try { body = JSON.parse(raw); } catch {}
    const bad = () => new Refusal(400, "bad change", LINES.badRequest);
    still(id);
    if (body?.do === "seen") return opened(id);
    if (body?.do === "on") {
      // The phones' services want to know who is sending: this app's own address, nobody's mailbox.
      const sub = await readSub(body.sub, `https://${new URL(req.url).host}`);
      if (!sub) throw bad();
      still(id);
      store.locked(() => {
        // One phone, one counter: it moves over only when both its keys are the ones we hold.
        if (!claimEndpoint(store.db, id, sub)) return;
        const phone = phoneOf(id);
        if (!phone.subs.length) Object.assign(phone, { since: now(), unanswered: 0 });
        phone.subs = [...phone.subs.filter((s) => s.endpoint !== sub.endpoint), sub].slice(-MOST_DEVICES);
        store.keepPhone(id, JSON.stringify(phone));
      });
    } else if (body?.do === "off") {
      onPhone(id, (p) => {
        p.subs = typeof body.endpoint === "string" ? p.subs.filter((s) => s.endpoint !== body.endpoint) : [];
        p.pending = null;
      });
    } else if (body?.do === "quiet") {
      const { from, to } = body;
      if (typeof from !== "string" || typeof to !== "string" || !HHMM.test(from) || !HHMM.test(to)) throw bad();
      store.locked(() => store.keepPhone(id, JSON.stringify({ ...phoneOf(id), from, to })));
    } else throw bad();
    return phoneState(id);
  }

  // What is owed by message, decided and marked in one step so it is never sent twice; then sent. No brain, no voice.
  async function send() {
    let sent = 0;
    for (const id of store.phones()) {
      try {
        const job = store.locked(() => {
          if (!store.load(id) || store.stale(id, now())) return null;
          const visit = load(id, false);
          vet(visit);
          const phone = phoneOf(id);
          const here = local(visit);
          const at = (ms: number) => local(visit, ms);
          const due = dueMessage(visit, phone, { ...here, visit: minutesNow(visit), at });
          if (!due) return null;
          if (phone.day !== here.day) Object.assign(phone, { day: here.day, meals: 0, dinner: false });
          if (due.again) phone.back = `${here.day}:${visit.nudge!.open!.mark}`;
          if (due.kind === "dinner" && !due.again) phone.dinner = true;
          else phone.meals++;
          const line = unfilled(due, visit, phone.said, minutesNow(visit));
          const say = messageWords(due, visit, phone.said++, minutesNow(visit));
          phone.atAt = now();
          phone.unanswered++;
          phone.pending = { day: visit.day, kind: due.kind, say, line, mark: visit.nextId, again: due.again };
          store.keepPhone(id, JSON.stringify(phone));
          return { say, subs: phone.subs };
        });
        if (!job) continue;
        const results = await Promise.all(job.subs.map((s) => registered(store.db, id, s) ? deliver(s, { title: "Billy", body: job.say }, vapid, now(), options.push ?? fetch) : "failed" as const));
        const gone = new Set(job.subs.filter((_, i) => results[i] === "gone").map((s) => s.endpoint));
        onPhone(id, (p) => {
          p.subs = p.subs.filter((s) => !gone.has(s.endpoint));
          if (!results.includes("sent")) p.unanswered = Math.max(0, p.unanswered - 1); // nobody got it to leave it unanswered
        });
        if (results.includes("sent")) sent++;
      } catch (error) {
        console.error(`push: skipped one visitor (${(error as Error).name})`);
      }
    }
    return { sent };
  }

  // ---- voice ----
  // `owner` is who may hear it again («» anybody); `payer` is whose day it comes out of.
  const buying = new Map<string, Promise<string | null>>(); // the same line asked twice at once is bought once
  async function speech(spoken: string, owner: string, payer?: string): Promise<string | null> {
    if (!gateway?.speakBilled) return null;
    const key = `${gateway.voice}\n${spoken}`;
    const kept = store.voice(owner, key);
    if (kept) return kept;
    if (payer && blanks.has(payer)) return null; // nothing is bought for somebody only looking
    const flight = `${owner}\n${key}`;
    const going = buying.get(flight);
    if (going) return going;
    const held = caps.reserve(speechCredits(spoken.length), now(), payer);
    if (!held) return null;
    const bought = (async () => {
      try {
        const { mp3, credits } = await gateway.speakBilled!(spoken);
        if (credits !== null) caps.settle(held, credits);
        store.keepVoice(owner, key, now(), mp3);
        return mp3;
      } catch (error) {
        console.error(error);
        if (error instanceof Busy) caps.settle(held, 0);
        return null;
      } finally {
        buying.delete(flight);
      }
    })();
    buying.set(flight, bought);
    return bought;
  }

  function refusal(plate: string, { rule, within }: Verdict, visit: Visit): string {
    const offers = platesFor(visit);
    const offer = offers.find((p) => p !== visit.dinner?.plate) ?? offers[0];
    const word = excerpt(rule!.word, visit.profile);
    const why = rule!.kind === "allergy" ? `${word} allergy at this table` : `${rule!.who ?? "somebody"} never eats ${word}`;
    const next = offer ? `How about ${offer.toLowerCase()}?` : "What can you eat?";
    const found = within ? `, and it's in the ${within}` : "";
    return labelled(`No ${excerpt(plate, visit.profile)}: ${why}${found}. ${next}`, visit.profile);
  }

  // Said to the brain only, in its instructions: the customer never hears about any of this.
  const AGAIN = "Your last reply could not be used. Reply with the one JSON object only. In say, talk only about them and the food, never about how you answer. The customer never hears about this.";
  const AS_FOOD = "They named something they are eating: act «eat», with a line for it.";

  // The best that can be made of an answer that still is not right: the food stays, the bad words go.
  function repair(answer: Answer, named: string | null, visit: Visit): Answer {
    const say = !leaks(answer.say) ? answer.say : answer.act === "chat" && !named ? pick(VARIANTS.chat, visit) : LINES.gotIt;
    if (!named || answer.act !== "chat") return { ...answer, say };
    const food = counted({ who: "you", what: named, how: { food: named, amount: null, unit: null, size: null } }, foods);
    return { ...answer, act: "eat", lines: [food], say };
  }

  async function think(text: string, visit: Visit, fact: string | null, low: boolean, table: string | null = null, seat: string | null = null, bite: string | null = null): Promise<Answer> {
    if (!gateway?.chat) return cannedAnswer(text, visit, foods);
    const story = !low && !fact && visit.said.length > 0 && visit.tampaDay !== visit.day && visit.tampa < TAMPA.length;
    const fed = doneFor(visit) ? "They have had enough for today: offer no food, ask about none, and no hook back to food.\n" : "";
    const system = fed + prompt(visit, clockOf(visit), fact, low, story, table, seat, bite);
    const plain = plainFood(text);
    const food = plain ?? namedFood(text);
    let first: Answer | null = null;
    let missed: string | null = null; // a food they named, that he only talked about
    let reminder = "";
    for (let attempt = 0; ; attempt++) {
      // A retry starts clean: the same turn, with no bad reply and no scolding in it.
      const messages = [{ role: "system", content: reminder + system }, { role: "user", content: text }];
      let raw: string;
      try {
        raw = (await gateway.chat(messages)).text;
      } catch (error) {
        // The brain is down: he still writes, from the same table.
        console.error(error);
        return first ? repair(first, missed, visit) : cannedAnswer(text, visit, foods);
      }
      let answer: Answer;
      try {
        answer = parseAnswer(raw, foods);
      } catch (error) {
        if (!attempt) { reminder = `${AGAIN}\n`; continue; }
        console.error(error);
        return first ? repair(first, missed, visit) : byTable(text, visit, food);
      }
      const talkedOnly = answer.act === "chat" && food !== null
        && (plain !== null || words(food).some((w) => words(answer.say).includes(w)));
      if (attempt) return repair(answer, missed ?? (talkedOnly ? food : null), visit);
      if (!talkedOnly && !leaks(answer.say)) return answer;
      first = answer;
      missed = talkedOnly ? food : null;
      reminder = `${AGAIN}${talkedOnly ? ` ${AS_FOOD}` : ""}\n`;
    }
  }

  // What he should be told to eat once this is on the check: read here first, so the brain is asked only once.
  function biteAfter(text: string, visit: Visit, who: string): string | null {
    if (!volunteers(visit, who)) return null;
    const guess = cannedAnswer(text, visit, foods);
    if (guess.act === "fix") return null; // a correction is not something eaten
    const pencilled = guess.act === "eat" ? null : pencil(visit);
    if (pencilled) return sayOf(pencilled, visit);
    const eaten = guess.act !== "eat" ? [] : guess.lines.map((l) => ({ ...roundFood(l), id: 0, at: clockOf(visit), was: null }));
    const then = { ...visit, lines: [...visit.lines, ...eaten] };
    const bite = nextBite(then, minutesNow(visit));
    return bite && measured(bite, then, minutesNow(visit));
  }

  // The brain twice unreadable: the food still goes on the check, and talk that is no food stays talk.
  function byTable(text: string, visit: Visit, food: string | null): Answer {
    const answer = cannedAnswer(text, visit, foods);
    if (answer.act !== "eat" || answer.lines.every((l) => l.kcal !== null)) return answer;
    if (!food) return { ...answer, act: "chat", lines: [], say: pick(VARIANTS.chat, visit) };
    return { ...answer, say: LINES.gotIt, lines: [counted({ who: "you", what: food, how: { food, amount: null, unit: null, size: null, kind: "other" } }, foods)] };
  }

  // The same words, the same number: plain food is read by code, amounts said win, and what only the brain could
  // read is kept the way it was read the first time. A correction is left alone and teaches nothing.
  function steady(id: string, heard: string, answer: Answer, visit: Visit): Answer {
    // What they ate off somebody else's plate is theirs, and goes on the check.
    const off = offAPlate(heard, visit.profile, foods);
    if (off) return { ...answer, act: "eat", id: null, factor: null, plate: null, lines: off, say: answer.act === "eat" ? answer.say : LINES.gotIt };
    // A food the table knows, said by itself, is a line, whatever the brain made of it.
    const alone = saidAlone(heard, foods);
    // A fix is left alone when what they named is on the check, or the words change an amount.
    const onCheck = () => alone!.some((a) => visit.lines.some((l) => words(a.what).some((w) => words(l.what).includes(w))));
    const repeat = !!alone && (answer.act === "fix" || (answer.act === "eat" && answer.id !== null)) && eatenAgain(heard, alone, visit.lines);
    if (alone && (repeat || answer.act === "chat" || answer.act === "dinner" || (answer.act === "fix" && !onCheck() && !/\b(?:half|twice|double)\b/i.test(heard)))) {
      return { ...answer, act: "eat", id: null, factor: null, plate: null, lines: alone, say: LINES.gotIt };
    }
    if (!foods.house || (answer.act !== "eat" && !(answer.act === "fix" && !visit.lines.length))) return answer;
    if (answer.id !== null && visit.lines.length) return answer;
    const plate = plainPlate(heard, foods) ?? alone;
    if (plate) return { ...answer, act: "eat", id: null, factor: null, lines: plate };
    if (answer.act !== "eat") return answer;
    const said = tokens(heard);
    const named = new Set(answer.lines.flatMap((l) => tokens(l.what)));
    // Words beyond the food itself (a story, an instruction) are never learned from.
    const clean = said.every((w) => named.has(w));
    const lines = answer.lines.map((line) => {
      const phrase = answer.lines.length === 1 ? said : tokens(line.what);
      const lasting = phrase.length > 0 && !vague(answer.lines.length === 1 ? heard : line.what);
      const key = lasting ? new Bun.CryptoHasher("sha256").update(phrase.join(" ")).digest("hex") : null;
      const kept = key ? store.reading(id, key) : null;
      let how = kept ? (JSON.parse(kept) as How) : line.how;
      if (!how) return line;
      const q = quantity(line.what);
      if (q.amount !== null) how = { ...how, amount: q.amount, unit: q.unit, size: q.size ?? how.size };
      const next = counted({ who: line.who, what: line.what, how }, foods);
      if (next.kcal === null) return line;
      const keep = key && !kept && clean && answer.model ? foods.plainly(how) : null;
      if (keep) store.keepReading(id, key!, JSON.stringify(keep), now());
      return next;
    });
    return { ...answer, lines };
  }

  // The figure for food named in their own words: the brain reads it, the table counts it; «?» when either cannot.
  type Figure = { kcal: number | null; protein: number; carbs: number; fat: number; fiber?: number; how?: How; counted?: string };
  // With `ask`, the book counts beside him: new words on a line's sheet are new food.
  async function figure(what: string, visit: Visit, thinks: boolean, ask: string | null = null): Promise<Figure> {
    const booked = ask && thinks && gateway?.chat && caps.think(ask, now())
      ? askBook(gateway.chat, { check: [], before: [], now: what, where: inItaly(visit) ? "Italy" : "not Italy" }, options.bookMs ?? BOOK_MS, foods) : null;
    const clean = { ...visit, lines: [], dinner: null, said: [], off: 0 };
    let answer: Answer | null = null;
    try {
      answer = thinks ? await think(`I'm eating ${what}`, clean, null, false) : cannedAnswer(what, clean, foods);
    } catch (error) {
      console.error(error);
    }
    const today = answer?.act === "eat" ? (plainPlate(what, foods) ?? answer.lines) : [];
    const book = await booked;
    const lines = (book?.add.length ? joinBook(book, today, what, [], foods, [], inItaly(visit))?.add.map(roundFood) : null) ?? today;
    // The keys are always there, so an old count never stays on a line that was counted again.
    const none = { kcal: null, protein: 0, carbs: 0, fat: 0, fiber: 0, how: undefined, counted: undefined };
    if (!lines.length || lines.some((l) => l.kcal === null)) return none;
    const sum = lines.reduce((a, l) => ({ kcal: a.kcal + l.kcal!, protein: a.protein + l.protein, carbs: a.carbs + l.carbs, fat: a.fat + l.fat, fiber: a.fiber + (l.fiber ?? 0) }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
    const how: How | undefined = lines.length === 1 ? lines[0]!.how
      : { food: what, amount: null, unit: null, size: null, parts: lines.flatMap((l) => l.how?.parts ?? (l.how ? [l.how] : [])) };
    // Several lines made one: the book's figures are kept as their sum, or a later half would forget them.
    if (how && lines.length > 1 && lines.some((l) => l.how?.figured)) {
      const grams = lines.reduce((n, l) => n + Number(l.counted?.match(/about (\d+) g$/)?.[1] ?? 0), 0);
      how.figured = { ...sum, grams, per: 1 };
    }
    const { who: _, what: __, ...rounded } = roundFood({ who: "", what: "", ...sum, how, counted: lines.map((l) => l.counted).join("; ") });
    return { ...none, ...rounded };
  }

  // A corrected line says what it now is, and keeps the old words to be struck.
  function rewrite(line: Line, what: string) {
    if (what !== line.what) line.wasWhat = line.what;
    delete line.base; delete line.share;
    Object.assign(line, { what, rev: (line.rev ?? 0) + 1 });
  }

  // Half of it, twice it: the count is scaled as it always was, and the words follow.
  function scale(line: Line, f: number) {
    const share = (line.share ?? 1) * f;
    const base = line.base ?? line.what;
    const fiber = line.fiber === undefined ? {} : { fiber: line.fiber * f };
    const next = { ...line, ...fiber, kcal: line.kcal! * f, protein: line.protein * f, carbs: line.carbs * f, fat: line.fat * f };
    const how = line.how ? { ...line.how, amount: (line.how.amount ?? 1) * f } : undefined;
    const { who: _, what: __, how: ___, counted: ____, ...figures } = roundFood(next);
    rewrite(line, portioned(base, share));
    Object.assign(line, figures, { base, share, how, counted: how ? foods.count(how)?.counted : undefined, was: line.kcal });
  }

  // The name after a correction: theirs if it names a food, else the old one with the new amount in it.
  // A count they gave earlier is never lost to a restatement («thick slices of salame» is still three).
  const CORRECTION_TALK = /^(they|it|that|those|these|more like|no|nah|actually|about|around)\b/i;
  const SAID_AMOUNT = /^(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/i;
  const A_COUNT = /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/i;
  const SIZE_WORDS = words("thick thin big large small huge little");
  function renamed(old: Line, said: string, how: How | undefined): string {
    const had = old.what.match(A_COUNT)?.[0];
    const before = words(old.what);
    if (had && said && !A_COUNT.test(said) && words(said).every((w) => before.includes(w) || SIZE_WORDS.includes(w))) {
      if (how?.amount && how.amount !== old.how?.amount) return old.what.replace(had, String(how.amount));
      // «thick slices of salame» takes the count in front; anything less stays as it was.
      return SIZE_WORDS.includes(words(said)[0]!) && /\b(slices|pieces)\b/i.test(said) ? `${had} ${said}` : old.what;
    }
    if (said && !onlyPortion(said) && !CORRECTION_TALK.test(said)) return said;
    return how?.amount && how.amount !== old.how?.amount && how.unit === old.how?.unit
      ? old.what.replace(SAID_AMOUNT, String(how.amount)) : old.what;
  }

  // The fridge: the words are written here from what they named; the brain only guesses the figure.
  type Turn = { say: string; mood: Mood; amounts?: string; line?: Omit<Line, "id" | "at" | "was" | "who">; waiting: boolean; fed?: boolean };
  // One plate of what is there: how much of each, and the count of just that.
  const NEAR = /^(?:jar|can|tin|bottle|tub|pot|box|pack|packet|bag|carton|loaf|bowl|plate|piece|bit|bite|cup|mug|glass|handful|serving|portion|chunk|hunk|slab|scoop|spoonful|spoon)$/;
  async function plated(things: string[], visit: Visit, who: string, thinks: boolean): Promise<{ amounts: (width: number) => string; number: Figure }> {
    const minutes = minutesNow(visit);
    const share = [1, 1, 1, 0.85, 0.7][things.length] ?? 0.7;
    const times = share * (isKid(visit, who) ? 0.6 : who === selfName(visit) ? appetite(visit, minutes) : 1);
    const all = things.map((thing, i) => {
      const q = quantity(thing);
      const food = q.rest || thing;
      // The capital of a sentence is not the food's own.
      const as = i ? food : food.replace(/^[A-Z](?=[a-z])(?!reek|wiss|rench)/, (c) => c.toLowerCase());
      // «two eggs», «a slice of pizza»: all there is. A jar of something is not one of it.
      const most = q.amount !== null && !(q.unit && NEAR.test(q.unit)) ? q.amount : undefined;
      const much = { times, most, kind: foods.whole(food)?.kind };
      return { food, ...amountOf(food, much), short: (width: number) => amountOf(food, { ...much, as: excerpt(as, visit.profile, width) }).say };
    });
    // As anybody says it: what is counted first.
    const amounts = (width: number) => capital(listed([...all.filter((a) => a.counted), ...all.filter((a) => !a.counted)].map((a) => a.short(width))));
    const how: How = { food: things.join(", "), amount: null, unit: null, size: null, parts: all.map((a) => ({ food: a.food, amount: a.grams, unit: "g", size: null })) };
    const got = all.every((a) => foods.whole(a.food)) ? foods.count(how) : null;
    if (!got) return { amounts, number: await figure(things.join(", "), visit, thinks) };
    const { who: _, what: __, ...number } = roundFood({ who: "", what: "", ...got, how });
    return { amounts, number };
  }

  const isFood = (name: string) => !!foods.whole(quantity(name).rest || name);
  function fedAtFridge(visit: Visit): string {
    const light = lightBite(visit, minutesNow(visit));
    return labelled(`${LINES.fedFridge} ${light ? `Then ${measured(light, visit, minutesNow(visit))}.` : LINES.holler}`, visit.profile);
  }
  const fedLine = (visit: Visit) => (!visit.judge && covered(visit, minutesNow(visit)) ? fedAtFridge(visit) : null);
  async function fridge(heard: string, visit: Visit, thinks: boolean, who = selfName(visit)): Promise<Turn | null> {
    const arrived = atFridge(heard);
    if (!arrived && !visit.fridge) return null;
    const seen = arrived ? arrived.seen : heard;
    if (arrived && who === selfName(visit) && covered(visit, minutesNow(visit)) && !asksThere(seen) && (!seen || emptyFridge(seen))) return { say: fedAtFridge(visit), mood: "taking", waiting: true, fed: true };
    if (arrived && !seen) return { say: LINES.whatsInThere, mood: "taking", waiting: true };
    if (givesUp(seen)) return { say: LINES.emptyFridge, mood: "worried", waiting: false };
    if (emptyFridge(seen)) return { say: LINES.nothingThere, mood: "worried", waiting: true };
    if (noAnswer(seen)) return { say: LINES.nameOne, mood: "taking", waiting: true };
    // A question is no food. Whether it is still good nobody can say from here; the rest is the brain's to answer.
    if (asksThere(seen)) return asksIfGood(seen) ? { say: LINES.smellIt, mood: "worried", waiting: true } : thinks ? null : { say: LINES.notFromHere, mood: "taking", waiting: true };
    const things = thingsSeen(seen, isFood);
    if (!things) return null;
    if (who === selfName(visit) && covered(visit, minutesNow(visit))) return { say: fedAtFridge(visit), mood: "taking", waiting: false, fed: true };
    if (things.length > MOST.things) throw tooMuch();
    const unsure = stumped(visit.profile);
    if (unsure) return { say: unsure, mood: "worried", waiting: false };
    const { on: all, out } = coldPlate(things, visit.profile);
    // Slowing down: two things are a plate.
    const on = goalOf(visit, who) === "slow" || slowing(visit, who, minutesNow(visit)) ? all.slice(0, 2) : all;
    const left = out.length ? ` Left off: ${out.map((t) => excerpt(t, visit.profile)).join(", ")}.` : "";
    if (!on.length) return { say: `Nothin' there goes on a plate at this table.${left} Name me somethin' else.`, mood: "worried", waiting: true };
    const what = on.join(", ");
    const { amounts, number } = await plated(on, visit, who, thinks);
    // What was left off goes first: a long line is cut from its end. No amount is, so the rest gives way.
    const few = out.length ? ` Left off: ${excerpt(out[0]!, visit.profile, 20)}${out.length > 1 ? " and more" : ""}.` : "";
    const plate = amounts(24);
    const ways = [`${left} ${plate}. That's a plate. Go.`, `${left} ${plate}. Go.`, `${few} ${plate}. Go.`, `${few} ${amounts(16)}.`, `${few} ${amounts(10)}.`].map((s) => s.trim());
    const say = ways.find((s) => s.length <= roomFor(visit)) ?? ways.at(-1)!;
    return { say: labelled(say, visit.profile), mood: "taking", amounts: plate, line: { what, table: "Refrigerator Room", plate: true, ...number }, waiting: false };
  }

  // Things taken off a plate: the line is made again from what is left, and he says what the check shows.
  type Remade = Cut & { number: Awaited<ReturnType<typeof figure>> };
  // The plate as he measured it, without what went; a plate he did not measure is counted again.
  async function countLeft(cut: Cut, visit: Visit, thinks: boolean): Promise<Figure> {
    const line = visit.lines.find((l) => l.id === cut.id);
    const items = [...cut.gone, ...cut.left];
    const parts = line?.how?.parts ?? [];
    const kept = parts.filter((p) => cut.left.some((t) => (quantity(t).rest || t) === p.food));
    const how: How = { food: cut.left.join(", "), amount: line?.how?.amount ?? null, unit: null, size: null, parts: kept };
    const got = parts.length === items.length && kept.length === cut.left.length ? foods.count(how) : null;
    if (!got) return figure(cut.left.join(", "), visit, thinks);
    const { who: _, what: __, ...number } = roundFood({ who: "", what: "", ...got, how });
    return number;
  }
  const remake = async (cut: Cut, visit: Visit, thinks: boolean): Promise<Remade> =>
    ({ ...cut, number: cut.left.length ? await countLeft(cut, visit, thinks) : { kcal: null, protein: 0, carbs: 0, fat: 0, fiber: 0 } });

  function takeOff(visit: Visit, cut: Remade): string {
    const line = visit.lines.find((l) => l.id === cut.id);
    if (!line) return LINES.whichOne;
    if (!cut.left.length) {
      visit.lines.splice(visit.lines.indexOf(line), 1);
      return LINES.takenOff;
    }
    const named = (items: string[]) => items.map((t) => excerpt(t, visit.profile)).join(", ");
    const what = cut.left.join(", ");
    rewrite(line, what);
    Object.assign(line, cut.number, { was: line.kcal });
    return labelled(`${capital(named(cut.gone))}'s off. ${capital(named(cut.left))}.`, visit.profile);
  }

  // ---- the next thing to eat ----
  const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
  const FILLER_WORDS = words("a an the some couple few handful bunch piece slice of with and on");
  const names = (say: string, bite: Bite) => {
    const said = words(say);
    return words(bite.name).filter((w) => !FILLER_WORDS.includes(w)).every((w) => said.includes(w));
  };
  // Every food he could push: in the brain's half, one they did not have is an order in disguise.
  const PUSHED = new Set([...BITES.flatMap((b) => b.of.map(([food]) => words(food).at(-1)!)), "salad", "soup", "vegetable", "fruit", "snack"]
    .filter((w) => !["oil", "date", "leftover", "mix"].includes(w)));
  // In a way that fits the thing, never the way of the last line, in `room` sentences.
  function orderFor(bite: Bite, visit: Visit, after: Line[] = [], room = 2, most = Infinity): string {
    const says = sayOf(bite, visit);
    const list = after.length === 1 && goesOn(bite, after[0]!.what) ? ORDERS.topping
      : /\b(glass|smoothie|kefir)\b/.test(bite.name) ? ORDERS.drink : bite.min >= 3 ? ORDERS.plate : ORDERS.small;
    const turn = list.map((_, i) => list[(visit.turns + i) % list.length]!).filter((o) => sentencesOf(o).length <= room);
    if (most < Infinity) turn.sort((a, b) => Number(a.length + says.length - 4 > most) - Number(b.length + says.length - 4 > most));
    const last = (visit.said.at(-1) ?? "").toLowerCase();
    const said = (o: string) => o.toLowerCase().split("food").every((part) => last.includes(part));
    return (turn.find((o) => !said(o)) ?? turn[0]!).replace("FOOD", () => says);
  }
  function offer(visit: Visit, bite: Bite, turn: number, refused: string[] = []) {
    visit.offer = { day: visit.day, name: bite.name, at: minutesNow(visit), turn, refused, says: sayOf(bite, visit) };
    visit.bites = [...(visit.bites ?? []).filter((n) => n !== bite.name), bite.name].slice(-5);
    const today = visit.picked?.day === visit.day ? visit.picked.names : [];
    visit.picked = { day: visit.day, names: [...today.filter((n) => n !== bite.name), bite.name] };
  }
  // Volunteered only to the customer, and not to somebody who only wants it written down.
  const volunteers = (visit: Visit, who: string) => who === selfName(visit) && goalOf(visit) !== "write" && !isKid(visit, who) && !isOff(visit);

  // Something of theirs went on the check: the brain's joke about it, then what to eat next, in code's words.
  function orderNext(visit: Visit, added: Line[], say: string, turn: number, heard = "", full: string | null = null, note: string | null = null): string | null {
    let front = full;
    const self = selfName(visit);
    const mine = added.filter((l) => l.who === self || l.who === "you");
    if (!mine.length || !volunteers(visit, self)) return null;
    const minutes = minutesNow(visit);
    const bite = nextBite(visit, minutes);
    delete visit.offer; // they ate: the next amount is for the day as it now is
    const own = new Set(words([heard, ...visit.lines.flatMap((l) => [l.what, l.how?.food ?? ""])].join(" ")));
    const joke = note ? [note] : jokeOf(say, own, PUSHED);
    // The shelf's own line, one that leaves room when there is one; none rather than half an order.
    const quip = (room: number) => {
      const shelf = QUIPS[quipKind(mine.map((l) => l.what).join(" "), heard, mine.some(isEating))].map((q) => rightMeal(q, heard, minutes));
      const short = shelf.filter((q) => q.length <= room);
      return short.length ? pick(short, visit) : front ? "" : pick(shelf, visit);
    };
    const room = (front ? 140 : 130) - (labelled("", visit.profile) ? (front ? 17 : 8) : 0);
    // The joke, as much of it as leaves the whole answer short; a quip from the shelf when none is left.
    const after = (end: string, order = false): string => {
      const tail = !front ? end : order ? `${front}: ${end[0]!.toLowerCase()}${end.slice(1)}` : `${front}. ${end}`;
      // An allergy is said before anything else, and the hour gives way to it.
      if (note) return front && `${note} ${tail}`.length > room ? `${note} ${end}` : `${note} ${tail}`;
      const kept: string[] = [];
      for (const s of joke.slice(0, 2)) {
        if ([...kept, s, tail].join(" ").length > room || sentencesOf([...kept, s, tail].join(" ")).length > 3) break;
        kept.push(s);
      }
      return `${kept.join(" ") || quip(room - tail.length - 1)} ${tail}`.trim();
    };
    const unsure = stumped(visit.profile);
    if (unsure) return after(unsure);
    if (!bite) {
      const end = nothingMore(visit);
      return end ? labelled(after(end), visit.profile) : null;
    }
    offer(visit, bite, turn);
    // A way of saying it that leaves room for the joke, when there is one.
    const tight = front && joke[0] && joke[0].length + 1 + front.length + 2 + sayOf(bite, visit).length + 12 > room;
    if (tight) front = front!.replace("day's food is in", "day's in");
    const most = front ? room - front.length - 2 - (joke[0] ? joke[0].length + 1 : 0) : Infinity;
    const short = orderFor(bite, visit, mine, 1, most);
    const line = after(short, true);
    if (note) return labelled(line, visit.profile);
    // Room left for the longer way of saying it.
    const head = line.slice(0, line.length - short.length);
    const long = orderFor(bite, visit, mine, Math.max(1, 3 - sentencesOf(head.slice(0, head.length - (front ? front.length + 2 : 0))).length), most);
    const longer = `${head}${front ? long[0]!.toLowerCase() + long.slice(1) : long}`;
    return labelled(front && longer.length > room ? line : longer, visit.profile);
  }
  // What he says when there is no bite to name; null when there should have been one.
  function nothingMore(visit: Visit): string | null {
    const minutes = minutesNow(visit);
    const { short, full } = balance(visit, minutes);
    if (full) return LINES.covered;
    if (shut(visit, minutes)) return covered(visit, minutes) ? LINES.closed : LINES.shut;
    if (easing(visit, minutes)) return LINES.eased;
    return closed(visit, minutes) || !short.length ? LINES.goodForNow : null;
  }

  // Talk of the brain's that sends them to a food: code's food and code's amount, or none of it.
  const SENT = /^(?:(?:now|so|then|and|but|next|just|please|go)[\s,]+)*(?:eat|have|grab|get|make|try|take|fix|pour|drink|go|start with)\b/i;
  function measuredTalk(say: string, visit: Visit): { say: string; bite: Bite | null } {
    const parts = sentencesOf(say);
    const pushes = (s: string) => !s.includes("?") && SENT.test(s) && words(s).some((w) => PUSHED.has(w));
    if (!parts.some(pushes)) return { say, bite: null };
    const bite = pencil(visit) ?? nextBite(visit, minutesNow(visit));
    const says = bite && sayOf(bite, visit);
    let done = false;
    const kept = parts.flatMap((s) => {
      if (!pushes(s)) return [s];
      if (!says || done) return [];
      done = true;
      return [s.includes(says) ? s : `Now ${says}.`];
    });
    return { say: labelled(kept.join(" ") || pick(VARIANTS.chat, visit), visit.profile), bite };
  }

  // Said to somebody fed: a question about food, a push towards it, or a food they did not name goes.
  const EATS = /\b(?:eat(?:s|in|ing)?|ate|havin|having|hungry|food|fridge|icebox|refrigerator|freezer|dinner|lunch|breakfast|supper|dessert|snacks?|bites?|plate|seconds|leftovers?)\b/i;
  const ROOM_FOR = /\b(?:room for|save room|(?:saved?|kept|keepin['’]?|keeping) (?:you|ya)|(?:for|of|your) (?:dinner|supper|seconds)|dessert|still hungry|next up|wash (?:it|that) down|top (?:it|that) off|what['’]s next|come back for|(?:fridge|icebox|refrigerator)(?:['’]s| is| has|\b))/i;
  const WHICH = /^(?:which (?:one|line|bit)|(?:nice dishware\. )?what was in|a handful of what)\b/i; // about the check, not more food
  function offersNone(say: string, visit: Visit, heard: string, act: Answer["act"]): string {
    const own = new Set(words([heard, ...visit.lines.map((l) => l.what)].join(" ")));
    const heardWords = new Set(words(heard).filter((w) => w.length > 3 && !["what", "that", "this", "your", "with", "about", "have"].includes(w)));
    const kept = sentencesOf(say).filter((s) => {
      if (WHICH.test(s)) return true;
      const said = words(s);
      // «Boats?»: their own word given back is no offer; any other question is, or may be.
      if (s.includes("?")) return !EATS.test(s) && !isFood(s.replace(/[?.!]/g, "")) && said.some((w) => heardWords.has(w)) && !said.some((w) => PUSHED.has(w));
      return !SENT.test(s) && !ROOM_FOR.test(s) && !said.some((w) => PUSHED.has(w) && !own.has(w));
    });
    return kept.join(" ") || (act === "chat" ? LINES.fedTalk : LINES.gotIt);
  }

  const doneFor = (visit: Visit) => covered(visit, minutesNow(visit)) || easing(visit, minutesNow(visit));

  const REFUSED = /^(?:(?:nah|no|nope|um|uh|sorry|billy)[\s,.]+)*(?:i )?(?:(?:don['’]?t|do not|ain['’]?t) (?:have|got)(?: (?:that|any|it|those|them|one))?(?: (?:here|either|today))?|(?:am |['’]m )?(?:all )?out of (?:that|those|it|them))[.!]*$/i;
  const BARE_NO = /^(?:nah|no|nope)(?:[\s,]+(?:thanks|billy))?[.!]*$/i;
  const WHAT_NEXT = /^(?:(?:hey|billy|ok|okay|so|and|um)[\s,]+)*(?:what(?:['’]s| am i| else am i)? missing|what (?:should|do|can) i (?:eat|have|grab)(?: (?:now|next))?|what(?:['’]s| is)? next|what now|feed me|(?:what|anything) (?:can|could|should|do) (?:i|we) (?:snack|munch|nibble|chew) on|what (?:can|could|should) (?:i|we) (?:eat|have|grab|make|get)(?: (?:here|from (?:here|this|it)|for a snack|to eat))?|what(?:['’]s| is) good(?: (?:here|in here|to eat|for a snack))?|what (?:do|would) you (?:recommend|suggest|say)|what (?:is|['’]s) there to eat|(?:che )?cosa (?:posso|potrei|devo) (?:mangiare|prendere|sgranocchiare)|(?:che )?cosa (?:mangio|prendo)|che (?:mangio|prendo)|cosa mi (?:consigli|dai))(?:[\s,]+(?:billy|now|right now|please|adesso|ora))*[?.!\s]*$/i;
  const STILL_HUNGRY = /^(?:(?:hey|billy|yeah|yes|but|ok|okay|and|well|nah|no)[\s,.]+)*(?:(?:i['’]?m|i am|we['’]?re) )?(?:still |really |so |kinda )*hungry(?: again| still| now| though)?(?:[\s,]+billy)?[.!]*$|^(?:ho )?(?:ancora |sempre )?(?:ho )?(?:ancora )?fame[.!]*$/i;
  const NUMBERS_ASKED = /\bhow (?:many|much) (?:calories|cals|kcal|protein|carbs|fat|fib(?:er|re)|grams)\b|\b(?:what(?:['’]?s| is| are)|tell me|gimme) (?:my |the )?(?:calories|macros|protein|count)\b|^\W*(?:calories|macros)\??$/i;
  type Own = { say: string; mood: Mood; bite?: Bite; refused?: string[]; fridge?: boolean; stamped?: boolean };

  // «What do I still have to eat?»: the hour, how far along, what is owed, and the one for now.
  function whatIsLeft(visit: Visit): Own {
    const minutes = minutesNow(visit);
    const front = `${standing(visit, minutes)}.`;
    const out = (say: string, bite?: Bite): Own => ({ say: labelled(`${front} ${say}`, visit.profile), mood: "taking", stamped: true, ...(bite ? { bite } : {}) });
    if (stumped(visit.profile)) return out(stumped(visit.profile)!);
    if (shut(visit, minutes)) return out(nothingMore(visit)!);
    const left = owed(visit, minutes);
    if (!left.length) return out(nothingMore(visit) ?? LINES.goodForNow);
    const now = biteNow(visit, minutes);
    const bite = now && now.says === left[0] ? now.bite : undefined;
    // The first is for now. As many of the others as there is room for, and the front gives up a word for them.
    const more = left.slice(1);
    const picks = [more, ...more.map((m) => [m]), []];
    for (const rest of picks) for (const f of [front, front.replace("day's food is in", "day's in")]) for (const lead of ["Still owed: ", ""]) {
      const line = `${lead ? `${lead}${left[0]} now` : `Now ${left[0]}`}${rest.length ? `, then ${listed(rest)}` : ""}.`;
      if (f.length + 1 + line.length <= roomFor(visit)) return { ...out(line, bite), say: labelled(`${f} ${line}`, visit.profile) };
    }
    return out(`Now ${left[0]}.`, bite);
  }

  // «I don't have that», «what should I eat?», «how many calories?»: his own to answer, no brain.
  function biteWord(heard: string, visit: Visit, who: string): Own | null {
    const minutes = minutesNow(visit);
    const offered = visit.offer?.day === visit.day ? visit.offer : null;
    if (STILL_HUNGRY.test(heard) && who === selfName(visit) && closed(visit, minutes)) {
      const light = lightBite(visit, minutes);
      return { say: labelled(light ? `Fine. ${capital(measured(light, visit, minutes))}. Go.` : LINES.whatHaveYou, visit.profile), mood: "taking", fridge: !light };
    }
    if (offered && (REFUSED.test(heard) || (offered.turn === visit.turns && BARE_NO.test(heard)))) {
      // Already fed: offered once, and then he lets it go.
      if (covered(visit, minutes)) return { say: LINES.closed, mood: "taking" };
      if (/^Fed/.test(tally(visit, minutes).word ?? "")) return { say: LINES.goodForNow, mood: "taking" };
      const refused = [...new Set([...offered.refused, offered.name, pencil(visit)?.name ?? offered.name])];
      const bite = refused.length < 3 ? nextBite(visit, minutes, { refused }) : null;
      return bite ? { say: labelled(`Fine. ${orderFor(bite, visit)}`, visit.profile), mood: "taking", bite, refused }
        : { say: LINES.whatHaveYou, mood: "taking", fridge: true };
    }
    const numbers = NUMBERS_ASKED.test(heard);
    const left = !numbers && (asksLeft(heard) || asksTotal(heard));
    if (!numbers && !left && !WHAT_NEXT.test(heard)) return null;
    const mine = who === selfName(visit);
    if (left) return mine ? whatIsLeft(visit) : { say: isKid(visit, who) ? LINES.kidGoal : LINES.askFood, mood: "taking" };
    // What is already pencilled on the check is the answer: two answers to one question help nobody.
    const pencilled = pencil(visit);
    const fed = !pencilled && /^Fed/.test(tally(visit, minutes).word ?? "") && visit.picked?.day === visit.day;
    const bite = mine && !isKid(visit, who) && !fed ? pencilled ?? nextBite(visit, minutes) : null;
    const next = bite ? orderFor(bite, visit) : mine && stumped(visit.profile) ? stumped(visit.profile)! : mine && fed && !balance(visit, minutes).full ? nothingMore(visit) ?? LINES.goodForNow : nothingMore(visit) ?? "";
    const front = !numbers ? [] : [LINES.noNumbers, mine ? `${standing(visit, minutes)}.` : LINES.nothingYet];
    const say = [...front, next].filter(Boolean).join(" ") || LINES.askFood;
    return { say: labelled(say, visit.profile), mood: "taking", stamped: numbers && mine, ...(bite ? { bite } : {}) };
  }

  // ---- what an answer does to the check ----
  // His words match what the check did: no question or denial over a change, no claim over none.
  const CLAIMS = /\b(?:fixed|got it|wrote|written|writin['’]?|on the check|penciled|scratched|crossed|struck|changed|updated|noted|logged|added|copied)\b/i;
  const DENIES = /\?|\bain['’]?t no\b|\bnothin['’g]? (?:to )?chang|\bnot on (?:this|the|your) check\b|\bwrote nothin/i;
  function squared(say: string, visit: Visit, heard: string, was: Answer["act"], done: { added: boolean; fixed: boolean }): string {
    if (done.added || done.fixed) {
      const wrong = DENIES.test(say) || (!done.fixed && /\bfixed\b/i.test(say));
      return wrong ? (done.added ? LINES.gotIt : LINES.fixed) : say;
    }
    if (/\byesterday\b/i.test(heard) && !yesterdayOf(visit).length) return LINES.noYesterday;
    return was === "eat" || was === "fix" || CLAIMS.test(say) ? pick(VARIANTS.chat, visit) : say;
  }

  type Booked = Answer & { book?: Joined & { was: Answer["act"] } };
  function apply(visit: Visit, answer: Booked, heard: string, low: boolean, seat: string | null = null, brain = ""): { say: string; mood: Mood; listed?: boolean } {
    const at = clockOf(visit);
    // The customer is always «you», whatever the model calls them; anybody else keeps their name.
    const self = visit.profile?.name || "you";
    // At a placemat, food that is nobody else's by name is theirs.
    const eater = (who: string) => {
      // A name nobody said and nobody at the table has is the model's own guess: it was the customer.
      const invented = /^[A-Z]/.test(who) && !people(visit.profile).includes(who) && !words(heard).some((w) => words(who).includes(w));
      const unnamed = invented || /^(the )?(customer|user|speaker|you|me|i)$/i.test(who);
      if (seat && (unnamed || (who === self && !words(heard).some((w) => words(self).includes(w))))) return seat;
      return unnamed ? self : who;
    };
    const clean = (food: Answer["lines"][number]) => roundFood({
      ...food, what: withoutPlace(foodName(food.what, heard)), who: eater(food.who),
    });
    const table = placeOf(heard);
    let { say, mood } = answer;
    const careful = allergic(visit.profile);
    // At an allergy table only what may be said of his words is shown, spoken or remembered.
    // An eat, a fix and a dinner get code's own words there, whatever he wrote.
    if (answer.model && careful) {
      const kept = answer.act === "chat" ? vetSay(say, heard, visit) : null;
      say = kept ?? (answer.act !== "dinner" && asksOfFood(heard, visit.profile) ? ALLERGY.ask : answer.act !== "chat" ? LINES.gotIt
        : aboutFood(heard, visit.profile) ? pick(VARIANTS.chat, visit) : ordinaryLine(heard, visit));
    }
    // A chat that was nothing but an order wrote nothing: it must not claim it did.
    say = dropBanned(noNumbers(say)) || (answer.act === "chat" ? pick(VARIANTS.chat, visit) : LINES.gotIt);
    // An ache gets no advice from a cook, and nobody is sent to get it checked.
    const sore = bodyAche(heard) && !inTrouble(heard);
    if (sore) say = dropCheckup(say) || LINES.sore;
    // Food is logged: how much, how big and what was in it are the kitchen's business, not a question.
    if (answer.act === "eat" || answer.act === "fix") say = dropQuiz(say) || LINES.gotIt;
    if (answer.act === "eat") say = rightMeal(say, heard, minutesNow(visit));

    const book = answer.book;
    if (book) {
      let fixed = false, added = false;
      for (const id of book.remove) {
        const at = visit.lines.findIndex((l) => l.id === id);
        if (at >= 0) { visit.lines.splice(at, 1); fixed = true; }
      }
      for (const { id, ...food } of book.set) {
        const line = visit.lines.find((l) => l.id === id);
        const { what, who, ...figures } = clean(food);
        if (!line || !what) continue;
        rewrite(line, what);
        Object.assign(line, figures, { was: line.kcal }, people(visit.profile).includes(who) && who !== self ? { who } : {});
        fixed = true;
      }
      for (const food of book.add) {
        const next = clean(food);
        if (!next.what) continue;
        visit.lines.push({ id: visit.nextId++, at, was: null, ...next, ...(table ? { table } : {}) });
        added = true;
      }
      say = squared(say, visit, heard, book.was, { added, fixed });
    }
    // A correction first, so "the last line" means the one already there.
    else if (answer.act === "fix" || (answer.act === "eat" && answer.id !== null && answer.factor !== null)) {
      const line: Line | undefined = answer.id !== null ? visit.lines.find((l) => l.id === answer.id)
        : visit.lines.findLast((l) => !seat || l.who === seat) ?? visit.lines.at(-1);
      const f = answer.factor;
      if (!line) {
        if (answer.id !== null) { say = LINES.whichOne; mood = "suspicious"; }
      } else if (f === 0) visit.lines.splice(visit.lines.indexOf(line), 1);
      else if (f === null) {
        const next = answer.lines[0]!;
        // What they did not change is kept, and the table counts it again.
        const how = next.how ? mergeHow(line.how, next.how) : line.how;
        const said = next.what ? clean(next).what : "";
        const figures = counted({ who: line.who, what: renamed(line, said, how), how }, foods);
        const who = said && !onlyPortion(said) ? eater(next.who) : line.who;
        const { what, ...rest } = roundFood({ ...figures, who });
        rewrite(line, what);
        Object.assign(line, { how: undefined, counted: undefined }, rest, { was: line.kcal });
      }
      else if (line.kcal === null) say = LINES.stillNoNumber;
      else scale(line, f);
    }
    if (answer.act === "eat" && !book) {
      for (const food of answer.lines) {
        const next = clean(food);
        if (!next.what) continue; // where they are is not a food
        visit.lines.push({ id: visit.nextId++, at, was: null, ...next, ...(table ? { table } : {}) });
      }
    }
    if (answer.act === "dinner") {
      const plate = answer.plate!;
      const verdict = judge(plate, visit.profile);
      const saw = !barred(verdict) && sawIn(brain, plate, visit.profile);
      if (barred(verdict) || saw) {
        const standing = visit.dinner;
        if (standing && (barred(judgeDinner(standing, visit.profile)) || (saw && words(standing.plate).join(" ") === words(plate).join(" ")))) visit.dinner = null;
        // A plate they never said, that breaks an allergy, is not named back.
        const theirs = words(plate).every((w) => words(heard).includes(w));
        // They named something on the list and it is not this plate by their words: the allergen is said by name.
        const listed = answer.model && !(verdict.rule && theirs) ? listedSay(heard, visit) : null;
        if (listed) say = listed;
        else if (verdict.rule) say = verdict.rule.kind === "allergy" && answer.model && !theirs ? ALLERGY.saw : refusal(plate, verdict, visit);
        else if (saw) say = ALLERGY.saw;
        else if (stumped(visit.profile)) say = stumped(visit.profile)!;
        else {
          const offers = platesFor(visit);
          const offer = visit.dinner?.plate ?? offers[0];
          say = offer ? ALLERGY.vouchOffer.replace("PLATE", () => offer.toLowerCase()) : ALLERGY.vouch;
        }
        mood = "worried";
      } else {
        const old = visit.dinner?.plate ?? null;
        if (old) keepNah(visit, minutesNow(visit), old, plate);
        const same = !!old && old.toLowerCase() === plate.toLowerCase();
        // The bigger plate after a missed lunch goes over to the new dinner.
        const { big } = visit.dinner ?? {};
        visit.dinner = keepBig({ ...makeDinner(plate, visit, same ? visit.dinner!.crossed : old), ...(big ? { big } : {}) }, visit, minutesNow(visit));
        const much = ` Make it ${howMuch(visit.dinner.plate, visit, minutesNow(visit))}.`;
        const room = roomFor(visit) - much.length;
        const own = `So ordered: ${visit.dinner.plate}.`;
        const announced = careful ? (own.length <= room ? own : "So ordered.")
          : say.length <= room ? say : sentencesOf(say)[0]!.length <= room ? sentencesOf(say)[0] : "So ordered.";
        say = labelled(`${announced}${much}`, visit.profile);
      }
    }
    // They name something on the list: code says so itself, and the rail stays.
    const listed = answer.act === "chat" ? listedSay(heard, visit) : null;
    if (listed) return { say: listed, mood: "worried", listed: true };
    // Asked about the plate on the rail, and he named the allergen: it comes off.
    const onRail = aboutFood(heard, visit.profile) || pointsAsking(heard) || /\b(dinner|supper|ticket|rail|plate|cooking|eating|menu)\b/i.test(heard);
    if (answer.act === "chat" && onRail && visit.dinner && !dinnerServed(visit) && sawIn(brain, visit.dinner.plate, visit.profile)) {
      visit.dinner = null;
      return { say: ALLERGY.saw, mood: "worried" };
    }
    // Talk that wanders: the same way back is not used twice running, and by the third he just asks.
    if (answer.model && answer.act === "chat" && !low && say !== ALLERGY.ask) say = steer(say, visit);
    // And then back to food.
    if (sore && answer.model && answer.act === "chat" && !low && !/\b(eat|eating|ate|had|food|hungry|plate|snack|bite|fridge|icebox|dinner|lunch|breakfast)\b/i.test(say)) say = `${say} ${LINES.askFood}`;
    // Tired or low: softly. Dinner and its label warning, and the fixed lines, are left whole.
    if (low && answer.act !== "dinner" && say !== ALLERGY.ask && !Object.values(LINES).includes(say)) {
      say = soften(say, null);
      mood = "soft";
    }
    return { say, mood };
  }

  // «Tacos tonight», «make it tacos for dinner»: a recipe of ours that passes, ordered in so many words.
  function orderedDinner(heard: string, visit: Visit): string | null {
    const said = heard.trim().replace(/[.!\s]+$/, "");
    if (question(said) && !/^(?:make|let)/i.test(said)) return null;
    const m = said.match(/^(?:(?:ok|okay|billy|so|hey)[\s,]+)*(make it |let['’]?s (?:do|have) )?(.+?)( for (?:dinner|supper))?( tonight)?$/i);
    const plate = m && (m[1] || m[3] || m[4]) ? m[2]! : null;
    if (!plate || /\b(no|not|ate|had|eating|skip)\b/i.test(plate)) return null;
    return matchRecipe(plate, visit.profile) && !barred(judge(plate, visit.profile)) ? plate : null;
  }

  // «Peanuts are on your list.» for a food they named, never one they say they ate.
  function listedSay(heard: string, visit: Visit): string | null {
    const note = namedOnList(heard, visit.profile);
    return note && labelled(`${note} ${ALLERGY.listed}`, visit.profile);
  }

  const sentencesOf = (say: string) => say.match(/(?:[^.!?]|\.(?=\d))+[.!?]*["»”']?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  function steer(say: string, visit: Visit): string {
    const parts = sentencesOf(say);
    const hook = (s: string) => words(s).join(" ");
    // Anywhere in his last line: a bit of the story may have been tacked on after the hook.
    const last = sentencesOf(visit.said.at(-1) ?? "").map(hook);
    if (parts.length > 1 && last.includes(hook(parts.at(-1)!))) parts.pop();
    const asks = parts.some((s) => /\?/.test(s) && /\b(eat|eating|ate|had|fridge|icebox|dinner|lunch|breakfast)\b/i.test(s));
    return visit.off >= 2 && !asks ? `${parts[0] ?? ""} ${LINES.askFood}`.trim() : parts.join(" ");
  }

  const goalAck: Record<Goal, string> = { feed: LINES.goalFeed, slow: LINES.goalSlow, both: LINES.goalBoth, write: LINES.goalWrite };

  // What he answers by himself about what he is here for: no brain, nothing on the check.
  function ownWord(heard: string, visit: Visit, who: string): Own | null {
    const spoke = goalSaid(heard);
    if (spoke) {
      if (namedFood(spoke.rest) || plainFood(spoke.rest)) return null; // the food goes the usual way
      if (isKid(visit, who)) return { say: LINES.kidGoal, mood: "soft" };
      const short = spoke.goal === "slow" && (visit.moves.missed || visit.moves.trouble);
      return { say: short ? LINES.goalLater : goalAck[spoke.goal], mood: "taking" };
    }
    const goal = goalOf(visit, who);
    if (visit.moves.asked && eitherWay(heard)) return { say: LINES.eitherFine, mood: "soft" };
    if ((goal === "slow" || goal === "both") && wantsToSkip(heard)) return { say: LINES.noSkip, mood: "worried" };
    // «I'm at the fridge, what can I eat?»
    const there = atFridge(heard)?.seen;
    if (!there || !WHAT_NEXT.test(there)) return biteWord(heard, visit, who);
    const word = biteWord(there, visit, who);
    return word && { fridge: true, ...word };
  }

  // Slow me down, one move at a time, each once a day. What they ate is already written, untouched.
  function move(visit: Visit, heard: string, who: string, added: Line[], waiting: boolean, say: string): string | null {
    const done = visit.moves;
    if (!done.seconds && asksSeconds(heard)) {
      done.seconds = true;
      return LINES.tenMinutes;
    }
    if (!done.hungry && (waiting || picking(heard))) {
      done.hungry = done.asked = true;
      return waiting ? `${say} ${LINES.hungryOr}` : LINES.hungryOr;
    }
    const mine = added.filter((l) => l.who === who);
    const kcal = mine.reduce((n, l) => n + (l.kcal ?? 0), 0);
    if (!done.half && !alreadyAte(heard) && kcal >= MEAL_SIZE) {
      done.half = true;
      return LINES.halfNow;
    }
    return null;
  }

  // The next sentence of the story, tacked on where it fits and nobody is having a bad time.
  function tampa(visit: Visit, say: string, mood: Mood, act: Answer["act"]): string {
    const next = TAMPA[visit.tampa];
    if (!next || !visit.said.length || visit.tampaDay === visit.day || visit.low === visit.day) return say;
    if (act === "dinner" || say.includes("?") || mood === "worried" || mood === "soft" || Object.values(LINES).includes(say)) return say;
    const both = `${say} ${next}`;
    if (both.length > SPOKEN_ROOM) return say;
    visit.tampa++;
    visit.tampaDay = visit.day;
    return both;
  }

  const remember = (visit: Visit, say: string, stamped = false) => {
    visit.said = [...visit.said, say].slice(-6);
    noted(visit, stamped);
  };

  // ---- routes ----
  async function readTalk(req: Request): Promise<({ text: string } | { audio: File }) & { who?: unknown; fridge?: boolean }> {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) throw new Refusal(413, "too big", LINES.tooBig);
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      const audio = form?.get("audio");
      if (!(audio instanceof File) || !audio.size) throw new Refusal(400, "no audio", LINES.empty);
      if (audio.size > MAX_BYTES) throw new Refusal(413, "too big", LINES.tooBig);
      return { audio, who: form?.get("who"), fridge: form?.get("fridge") === "1" };
    }
    const body = (await req.json().catch(() => null)) as { text?: unknown; who?: unknown; fridge?: unknown } | null;
    const text = typeof body?.text === "string" ? whole(body.text.trim()) : "";
    if (!text) throw new Refusal(400, "nothing said", LINES.empty);
    return { text, who: body?.who, fridge: body?.fridge === true };
  }

  // Ate already, Ten minutes, 86 Billy, and letting him back in: no brain, one fixed line.
  async function nudged(id: string, what: Answered, apart = false) {
    const visit = load(id);
    const say = answerCall(what, visit, minutesNow(visit));
    if (say === null) return { say: "", speech: null, mood: visit.mood, state: stateOf(id, visit) };
    answered(id);
    if (what === "ate") calledNow(id); // their word: the stretch starts again
    if (visit.judge?.beat === 4) visit.judge.beat = 5;
    const mood: Mood = what === "off" ? "soft" : "taking";
    remember(visit, say);
    const out = reply(id, visit, say, mood, what === "ate" ? { ask: true } : {});
    const voice = await voiced(apart, voiceLine(say, mood).spoken, "", id);
    still(id);
    return { ...out, ...voice };
  }

  async function nudge(req: Request, id: string) {
    const body = (await req.json().catch(() => null)) as { do?: unknown } | null;
    if (!["ate", "later", "off", "back"].includes(body?.do as string)) throw new Refusal(400, "bad change", LINES.badRequest);
    still(id);
    return nudged(id, body!.do as Answered);
  }

  // Said or typed: only what there is something to answer with; the rest goes to the kitchen.
  function answers(id: string, heard: string): Answered | null {
    const what = nudgeSaid(heard);
    if (!what) return null;
    const visit = load(id);
    return answerCall(what, visit, minutesNow(visit)) === null ? null : what; // a trial on a copy, nothing saved
  }

  const yesterdayOf = (visit: Visit) => visit.past.find((d) => d.date === dayBefore(visit))?.lines ?? [];

  // What a tap or a fixed line answers with: nothing is bought for it.
  function reply(id: string, visit: Visit, say: string, mood: Mood, more: object = {}) {
    Object.assign(visit, { mood });
    store.save(id, visit);
    return { say, speech: null, mood, state: stateOf(id, visit), ...more };
  }

  // The allergy first, then as much of the rest as there is room for.
  function noting(note: string | null, say: string, visit: Visit): string {
    if (!note || say.includes(note)) return say;
    const parts = sentencesOf(say);
    while (parts.length && [note, ...parts].join(" ").length > roomFor(visit)) parts.pop();
    return [note, ...parts].join(" ");
  }

  function usual(id: string, heard: string) {
    const visit = load(id);
    return yesterdayOf(visit).length
      ? { heard, ...reply(id, visit, LINES.usual, "taking", { open: "copy" }) }
      : { heard, ...reply(id, visit, LINES.noYesterday, "suspicious") };
  }

  // The check as it stands, kept for one undo.
  const keepUndo = (visit: Visit) => { visit.undo = visit.lines.map((l) => ({ ...l })); };

  async function copy(req: Request, id: string) {
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    // Asked for by name, any line; else only what was eaten by this hour yesterday.
    const ids = Array.isArray(body?.ids) ? body.ids : null;
    still(id);
    const visit = load(id);
    const old = yesterdayOf(visit);
    if (!old.length) return reply(id, visit, LINES.noYesterday, "suspicious");
    const date = visit.past.find((d) => d.lines === old)?.date ?? "";
    // Each line once, however often the button is tapped.
    const there = new Set(visit.lines.map((l) => l.copyOf));
    const fresh = old.filter((l) => (ids ? ids.includes(l.id) : l.at <= clockOf(visit)) && !there.has(`${date}:${l.id}`));
    if (!fresh.length) return reply(id, visit, LINES.nothingPicked, "suspicious");
    keepUndo(visit);
    const had = new Set(visit.lines.map((l) => l.id));
    for (const { table: _, wasWhat: __, rev: ___, ...l } of fresh) {
      visit.lines.push({ ...l, id: visit.nextId++, at: clockOf(visit), was: null, copyOf: `${date}:${l.id}` });
    }
    spill(visit, visit.undo!);
    const added = visit.lines.filter((l) => !had.has(l.id));
    if (!added.length) return reply(id, visit, CHECK_FULL, "taking");
    const front = lead(visit);
    const note = onYourList(added, visit.profile);
    const say = orderNext(visit, added, LINES.copied, visit.turns, "", front, note);
    noted(visit, timed(say, front));
    return reply(id, visit, say ?? noting(note, LINES.copied, visit), "taking");
  }

  function undo(id: string) {
    const visit = load(id);
    if (!visit.undo) return reply(id, visit, LINES.nothingToUndo, "suspicious");
    visit.lines = visit.undo;
    visit.undo = null;
    return reply(id, visit, LINES.undone, "taking");
  }

  // Everybody who can have eaten something: «me» goes by the name on the profile.
  const people = (profile: Profile | null) =>
    (profile?.table ?? []).map((x) => (x.kind === "me" ? profile!.name || x.name : x.name));

  // A tap on a line. Only new words cost anything: they are thought out again.
  async function edit(req: Request, id: string) {
    const body = (await req.json().catch(() => null)) as { id?: unknown; factor?: unknown; text?: unknown; who?: unknown; remove?: unknown } | null;
    const bad = () => new Refusal(400, "bad change", LINES.badRequest);
    still(id);
    let visit = load(id);
    const find = () => visit.lines.find((l) => l.id === body?.id);
    let line = find();
    if (!body || !line) return reply(id, visit, LINES.whichOne, "suspicious");
    const text = typeof body.text === "string" ? whole(body.text.trim()) : "";
    if (body.remove === true) {
      keepUndo(visit);
      visit.lines = visit.lines.filter((l) => l !== line);
      return reply(id, visit, LINES.takenOff, "taking");
    }
    if (typeof body.who === "string") {
      if (!people(visit.profile).includes(body.who)) throw bad();
      keepUndo(visit);
      line.who = body.who;
      return reply(id, visit, LINES.moved, "taking");
    }
    if (body.factor !== undefined) {
      const f = body.factor;
      if (typeof f !== "number" || !(f > 0 && f <= 10)) throw bad();
      if (line.kcal === null) return reply(id, visit, LINES.stillNoNumber, "suspicious");
      keepUndo(visit);
      scale(line, f);
      return reply(id, visit, spill(visit, visit.undo!).length ? CHECK_FULL : LINES.fixed, "taking");
    }
    if (!text) throw bad();
    if (urgent(text, foods, visit.profile)) return alarm(id);
    if (inTrouble(text)) {
      visit.low = visit.day;
      visit.moves.trouble = true;
      if (visit.dinner) unlean(visit.dinner);
      return reply(id, visit, LINES.starving, "soft");
    }
    const what = onlyPortion(text) ? `${line.what}, ${text}` : withoutPlace(text) || line.what;
    const made = rulesOf(visit);
    const paid = caps.take(id, now());
    const number = await figure(what, visit, caps.think(id, now()), id);
    // Loaded again after the waiting.
    still(id);
    visit = load(id);
    if (rulesOf(visit) !== made) return changed(id);
    line = find();
    if (!line) return reply(id, visit, LINES.whichOne, "suspicious");
    keepUndo(visit);
    rewrite(line, what);
    Object.assign(line, number, { was: line.kcal });
    const full = spill(visit, visit.undo!).length > 0;
    const say = noting(onYourList([line], visit.profile), full ? CHECK_FULL : number.kcal === null ? LINES.stillNoNumber : LINES.fixed, visit);
    const { shown, spoken } = voiceLine(say, "taking");
    const out = reply(id, visit, shown, "taking");
    const mp3 = paid ? await speech(spoken, FIXED.has(shown) ? "" : id, id) : null;
    still(id);
    if (tableMoved(id, made)) return changed(id);
    return { ...out, speech: mp3 };
  }

  // Tonight's special, for whoever is eating it: one line each, with one rough figure asked for once.
  // One plate as big as the one he named tonight.
  const served = <T extends { kcal: number | null; protein: number; carbs: number; fat: number; fiber?: number }>(rough: T, plate: string, visit: Visit, plates = 1): T => {
    const times = plates * helping(plate, plateSize(visit, minutesNow(visit)));
    if (times === 1) return rough;
    const { who: _, what: __, ...figured } = roundFood({ who: "", what: "", kcal: rough.kcal === null ? null : rough.kcal * times,
      protein: rough.protein * times, carbs: rough.carbs * times, fat: rough.fat * times, ...(rough.fiber === undefined ? {} : { fiber: rough.fiber * times }) });
    return { ...rough, ...figured };
  };
  function ownPlate(recipe: NonNullable<ReturnType<typeof recipeNamed>>) {
    const { kcal, protein, carbs, fat, fiber } = figures(recipe);
    const { who: _, what: __, ...rounded } = roundFood({ who: "", what: "", kcal, protein, carbs, fat, fiber });
    return rounded;
  }

  async function claim(req: Request, id: string) {
    const body = (await req.json().catch(() => null)) as { who?: unknown } | null;
    still(id);
    const had = store.load(id)?.dinner;
    let visit = load(id);
    if (unvouched(had, visit)) return reply(id, visit, noVouch(visit), "worried");
    const table = people(visit.profile);
    const self = visit.profile?.name || "you";
    const who = table.length < 2 ? [self] : [...new Set(Array.isArray(body?.who) ? body.who : [])] as string[];
    if (who.length > MOST.people || (table.length > 1 && who.some((name) => !table.includes(name))))
      throw new Refusal(400, "bad change", LINES.badRequest);
    // Checked again after any waiting: the dinner or the allergies may have changed.
    const stopped = () => {
      const plate = visit.dinner?.plate;
      if (!plate) return reply(id, visit, LINES.noDinner, "suspicious");
      const verdict = judgeDinner(visit.dinner!, visit.profile);
      if (barred(verdict)) return reply(id, visit, verdict.rule ? refusal(plate, verdict, visit) : noVouch(visit), "worried");
      if (!who.length) return reply(id, visit, LINES.nobodyEating, "suspicious");
      const on = new Set(visit.lines.filter((l) => l.copyOf === `tonight:${plate}`).map((l) => l.who));
      return who.every((name) => on.has(name)) ? reply(id, visit, LINES.alreadyOn, "suspicious") : null;
    };
    const first = stopped();
    if (first) return first;
    const plate = visit.dinner!.plate;
    const made = rulesOf(visit);
    // A recipe's plate is counted from the table: nothing to ask the brain.
    const own = visit.dinner!.recipe ? recipeNamed(visit.dinner!.recipe) : null;
    let rough = own ? ownPlate(own) : visit.dinner!.rough;
    let paid = !!own && caps.take(id, now());
    if (!rough) {
      paid = caps.take(id, now());
      const thinks = caps.think(id, now());
      rough = await figure(plate, visit, thinks);
      still(id);
      visit = load(id);
      if (rulesOf(visit) !== made) return changed(id);
      const late = stopped();
      if (late) return late;
      if (visit.dinner!.plate !== plate) return reply(id, visit, LINES.noDinner, "suspicious");
      // With no turn to spend it was not really asked: ask again another time.
      if (thinks || rough.kcal !== null) visit.dinner!.rough = rough;
    }
    const tag = `tonight:${plate}`;
    keepUndo(visit);
    const before = new Set(visit.lines.map((l) => l.id));
    const portion = served(rough, plate, visit); // before any of it is on the check
    for (const name of who) {
      if (visit.lines.some((l) => l.copyOf === tag && l.who === name)) continue;
      visit.lines.push({ id: visit.nextId++, at: clockOf(visit), who: name, what: plate, was: null, copyOf: tag, tapped: true, ...portion });
    }
    spill(visit, visit.undo!);
    const added = visit.lines.filter((l) => !before.has(l.id));
    if (!added.length) return reply(id, visit, CHECK_FULL, "taking");
    const front = lead(visit);
    const ordered = orderNext(visit, added, LINES.claimed, visit.turns, "", front);
    const say = ordered ?? labelled(LINES.claimed, visit.profile);
    const { shown, spoken } = voiceLine(say, "taking");
    noted(visit, !!ordered && !!front);
    const out = reply(id, visit, shown, "taking");
    const mp3 = paid ? await speech(spoken, FIXED.has(shown) ? "" : id, id) : null;
    still(id);
    if (tableMoved(id, made)) return changed(id);
    return { ...out, speech: mp3 };
  }

  // Tonight's plate said as eaten: written from the recipe, with whatever else they named. No brain.
  async function ateIt(id: string, heard: string, who: string, apart: boolean) {
    let visit = load(id);
    const ticket = visit.dinner;
    if (!ticket || barred(judgeDinner(ticket, visit.profile))) return null;
    const said = ateTonight(heard, ticket.plate);
    if (!said) return null;
    const plate = ticket.plate;
    const own = ticket.recipe ? recipeNamed(ticket.recipe) : null;
    let rough = own ? ownPlate(own) : ticket.rough;
    const made = rulesOf(visit);
    const paid = caps.take(id, now());
    if (!rough) {
      rough = await figure(plate, visit, caps.think(id, now()));
      still(id);
      visit = load(id);
      if (rulesOf(visit) !== made) return changed(id);
      if (visit.dinner?.plate !== plate) return null;
    }
    const tag = `tonight:${plate}`;
    const before = new Set(visit.lines.map((l) => l.id));
    const extra = said.rest ? cannedAnswer(said.rest, visit, foods) : null;
    const others = extra?.act === "eat" ? extra.lines.filter((l) => l.kcal !== null) : [];
    // Named again well after it was said: a second plate. «It», a second breath or a tap already made is the same one.
    const last = visit.lines.findLast((l) => l.copyOf === tag && l.who === who);
    const named = words(heard).includes(words(plate).at(-1)!);
    const [h, m] = clockOf(visit).split(":").map(Number);
    const since = last ? h! * 60 + m! - (Number(last.at.slice(0, 2)) * 60 + Number(last.at.slice(3, 5))) : 0;
    const again = !!last && !(named && !last.tapped && since >= 20);
    if (again && !others.length) return reply(id, visit, LINES.alreadyOn, "suspicious");
    keepUndo(visit);
    const at = clockOf(visit);
    if (!again) {
      const figured = served(rough, plate, visit, said.plates);
      const what = said.plates > 1 ? `${["two", "three", "four"][said.plates - 2]} plates of ${plate.toLowerCase()}` : plate;
      visit.lines.push({ id: visit.nextId++, at, who, what, was: null, copyOf: tag, ...figured } as Line);
    }
    for (const line of others) visit.lines.push({ id: visit.nextId++, at, was: null, ...roundFood({ ...line, who }) });
    visit.turns++;
    spill(visit, visit.undo!);
    const added = visit.lines.filter((l) => !before.has(l.id));
    const note = onYourList(others, visit.profile);
    if (!added.length) return reply(id, visit, noting(note, CHECK_FULL, visit), "taking");
    const front = lead(visit, who);
    const ordered = orderNext(visit, added, LINES.claimed, visit.turns, "", front, note);
    const say = ordered ?? labelled(noting(note, LINES.claimed, visit), visit.profile);
    const { shown, spoken } = voiceLine(say, "taking");
    remember(visit, shown, timed(ordered, front));
    const out = reply(id, visit, shown, "taking");
    const voice = paid ? await voiced(apart, spoken, FIXED.has(shown) ? "" : id, id) : { speech: null };
    still(id);
    if (tableMoved(id, made)) return changed(id);
    return { ...out, ...voice };
  }

  // A real emergency: the one plain line, spoken plain, whatever the caps say. No model, nothing on the check.
  async function alarm(id: string) {
    const visit = load(id);
    Object.assign(visit, { low: visit.day, fridge: false });
    visit.moves.trouble = true;
    remember(visit, LINES.emergency);
    const out = reply(id, visit, LINES.emergency, "soft");
    // Bought once, then from the file. The words never wait long for it.
    const mp3 = await Promise.race([speech(LINES.emergency, ""), Bun.sleep(1500).then(() => null)]);
    still(id);
    return { ...out, speech: mp3 };
  }

  // ---- words before voice ----
  // A ticket holds a voice already being bought. Its visitor's alone, and only for a little while.
  const tickets = new Map<string, { id: string; at: number; made: string; mp3: Promise<string | null> }>();
  async function voiced(apart: boolean, spoken: string, owner: string, id: string): Promise<{ speech: string | null; voice?: string }> {
    if (!apart || !gateway?.speak) return { speech: await speech(spoken, owner, id) };
    for (const [t, kept] of tickets) {
      if (now() - kept.at <= TICKET_MS && tickets.size < MOST_TICKETS) break; // oldest first
      tickets.delete(t);
    }
    const voice = crypto.randomUUID();
    tickets.set(voice, { id, at: now(), made: rulesOf(load(id, false)), mp3: speech(spoken, owner, id) }); // bought from now, not from when it is asked for
    return { speech: null, voice };
  }

  async function ticketed(req: Request, id: string) {
    const kept = tickets.get(new URL(req.url).searchParams.get("t") ?? "");
    if (!kept || kept.id !== id || now() - kept.at > TICKET_MS) throw new Refusal(404, "no such voice", LINES.notHere);
    const mp3 = await kept.mp3;
    still(id);
    return { speech: tableMoved(id, kept.made) ? null : mp3 };
  }

  // The fridge line ahead of time, so the button can answer from the phone. No turn: nothing was said yet.
  async function fridgeLine(id: string) {
    const fed = fedLine(load(id));
    const { shown, spoken } = voiceLine(fed ?? LINES.whatsInThere, "taking");
    const made = rulesOf(load(id));
    const mp3 = await speech(spoken, fed ? id : "", id);
    still(id);
    if (tableMoved(id, made)) return changed(id);
    return { say: shown, mood: "taking", speech: mp3 };
  }

  // The phone already said it: the fridge is opened as that turn would have, before their words are read.
  function openFridge(id: string) {
    const visit = load(id);
    moveOn(visit);
    visit.moves.asked = false;
    Object.assign(visit, { fridge: true, mood: "taking", off: 0, turns: visit.turns + 1 });
    remember(visit, fedLine(visit) ?? LINES.whatsInThere);
    store.save(id, visit);
  }

  // The last things each said, for the book. In memory only: never written down.
  // Today's only, and gone with a Wipe.
  const past = new Map<string, { day: string; said: string[] }>();
  function saidBefore(id: string, heard: string): string[] {
    const { day } = local(load(id));
    const kept = past.get(id);
    const before = kept?.day === day ? kept.said : [];
    past.delete(id);
    past.set(id, { day, said: [...before, heard].slice(-3) });
    if (past.size > 500) past.delete(past.keys().next().value!);
    return before;
  }

  // One recording at a time each: the next waits its turn, and nothing is bought for it.
  const hearing = new Set<string>();
  async function talk(req: Request, id: string) {
    const input = await readTalk(req);
    still(id);
    answered(id);
    const apart = req.headers.get("x-voice") === "apart";
    const begin = () => {
      if (input.fridge) openFridge(id);
      return turn(input, id, apart);
    };
    if (!("audio" in input)) return begin();
    if (hearing.has(id)) {
      const visit = load(id);
      return { heard: "", say: LINES.busy, speech: null, mood: visit.mood, state: stateOf(id, visit) };
    }
    hearing.add(id);
    try {
      return await begin();
    } finally {
      hearing.delete(id);
    }
  }

  async function turn(input: Awaited<ReturnType<typeof readTalk>>, id: string, apart: boolean) {
    // Whose placemat was tapped before talking.
    const seat = typeof input.who === "string" && input.who ? input.who : null;
    if (seat && !people(load(id).profile).includes(seat)) throw new Refusal(400, "bad seat", LINES.badRequest);
    if ("text" in input && urgent(input.text, foods, load(id).profile)) return { heard: input.text, ...(await alarm(id)) };
    if ("text" in input && USUAL.test(input.text)) return usual(id, input.text);
    const recipeAsked = "text" in input ? fromRecipe(id, input.text) : null;
    if (recipeAsked) return recipeAsked;
    const typed = "text" in input ? answers(id, input.text) : null;
    if (typed) return { heard: (input as { text: string }).text, ...(await nudged(id, typed, apart)) };
    const typeIt = (say: string = LINES.typeIt) => {
      still(id);
      const visit = load(id);
      return { heard: "", say, speech: null, mood: visit.mood, state: stateOf(id, visit) };
    };
    if ("audio" in input && (deaf || !caps.earsOpen(id, now()))) return typeIt(); // no ears, and no turn spent
    let measured = 0;
    if ("audio" in input) {
      // Read from the file, before anybody is paid to hear it.
      const seconds = recordingSeconds(new Uint8Array(await input.audio.arrayBuffer()));
      if (seconds === null) throw new Refusal(400, "unreadable", LINES.garbled);
      if (seconds > TOO_LONG) throw new Refusal(413, "too long", LINES.tooBig);
      measured = seconds;
      still(id);
    }
    const paid = caps.take(id, now());
    let heard: string;
    let held: Held | null = null;
    if ("text" in input) heard = input.text;
    else if (!paid || (gateway && !(held = caps.reserve(hearCredits(), now(), id)))) return typeIt();
    else if (!gateway) heard = "I'm having a bagel";
    else {
      let out;
      try {
        out = await gateway.hear!(input.audio);
      } catch (error) {
        // Refused or out of credit: typing still works. The reservation stays counted, unless nothing was taken on.
        console.error(error);
        if (!(error instanceof Busy)) return typeIt();
        caps.settle(held!, 0);
        return typeIt(LINES.busy);
      }
      caps.settle(held!, hearCredits(out.seconds));
      if (Number.isFinite(out.seconds) && out.seconds > measured + LIE_SECONDS) caps.lied(id, now());
      if (out.seconds > TOO_LONG) throw new Refusal(413, "too long", LINES.tooBig);
      if (!out.text) throw new Refusal(400, "nothing heard", LINES.empty);
      heard = whole(out.text);
    }
    still(id);

    if (urgent(heard, foods, load(id).profile)) return { heard, ...(await alarm(id)) };
    // Kept for the book only once it is neither an emergency nor trouble.
    const before3 = inTrouble(heard) ? [] : saidBefore(id, heard);
    if (USUAL.test(heard)) return usual(id, heard);
    if (load(id).judge?.beat === 1 && NOTHING.test(heard)) {
      const visit = load(id);
      const written = ateNothing(id, visit);
      if (written) {
        const { say, mood } = written;
        const out = reply(id, visit, say, mood);
        const made = rulesOf(visit);
        const mp3 = await speech(voiceLine(say, mood).spoken, "", id);
        still(id);
        if (tableMoved(id, made)) return { heard, ...changed(id) };
        return { heard, ...out, speech: mp3 };
      }
    }
    const eaten = inTrouble(heard) ? null : await ateIt(id, heard, seat ?? selfName(load(id)), apart);
    if (eaten) return { heard, ...eaten };
    const cooked = fromRecipe(id, heard);
    if (cooked) return cooked;
    const spokenAnswer = answers(id, heard);
    if (spokenAnswer) return { heard, ...(await nudged(id, spokenAnswer, apart)) };

    // «Can't breathe, ate so much» is a joke about dinner: the kitchen is given the dinner.
    const said = dinnerTalk(heard, foods, load(id).profile);

    // Trouble never goes to the model and never goes on the check.
    const trouble = inTrouble(heard);
    const earlier = load(id);
    const low = trouble || isLow(heard) || earlier.low === earlier.day;
    // Only the real brain can use a fact; his ready lines carry none.
    // The judges' ready answers have their lines written: no brain, so they come at once.
    const step = earlier.judge?.beat;
    const plain = (t: string) => t.toLowerCase().replace(/[.!?\s]+$/, "");
    const ready = trouble ? undefined : [step === 1 ? READY[1]![0]! : step === 3 ? READY[3]![0]! : ""].find((r) => r && plain(r) === plain(heard) && mayBeSaid(SAID[r]!, earlier.profile));
    const thinks = !trouble && !ready && caps.think(id, now());
    const fact = low || !gateway?.chat || !thinks ? null : factFor(earlier);
    const who = seat ?? selfName(earlier);
    const own = trouble ? null : ownWord(heard, earlier, who);
    const napkins: Answer = { act: "chat", lines: [], factor: null, id: null, plate: null, mood: "suspicious", say: LINES.chest };
    const asked = trouble || own ? null : plateCut(heard, earlier.lines, seat);
    let cut = asked ? await remake(asked, earlier, thinks) : null;
    let unsure = false;
    const cold = trouble || own || cut ? null : await fridge(heard, earlier, thinks, who);
    // At the open fridge only food is written: a question or a remark is answered and that is all.
    const there = atFridge(heard)?.seen ?? (earlier.fridge ? heard : "");
    const asksHere = !!there && !trouble && !own && !cut && !cold && asksThere(there);
    // The book is asked at the same moment as he is, about their own lines. Never on a written path.
    const speaker = seat ?? selfName(earlier);
    const booking = thinks && !!gateway?.chat && !own && !cut && !cold && !there && !earlier.judge && !asksAboutChest(heard);
    const key = booking ? aloneKey(said) : null;
    const known = key ? store.reading(id, key) : null;
    const booked: Promise<Book | null> = known ? Promise.resolve({ add: [JSON.parse(known)], set: [], remove: [] })
      : booking && caps.think(id, now()) ? askBook(gateway!.chat!, {
        check: earlier.lines.filter((l) => l.who === speaker || l.who === "you").slice(-30)
          .map((l) => ({ id: l.id, what: l.what, grams: Number(l.counted?.match(/about (\d+) g$/)?.[1]) || null, kcal: l.kcal })),
        before: before3, now: said,
        where: inItaly(earlier) ? "Italy" : "not Italy",
      }, options.bookMs ?? BOOK_MS, foods) : Promise.resolve(null);
    let answer: Booked | null = trouble ? null : own ? napkins : cut ? { ...napkins } : cold ? { ...napkins, mood: cold.mood, say: cold.say }
      : asksAboutChest(heard) ? napkins
      : thinks ? await think(said, earlier, fact, low, placeOf(heard), seat, low ? null : biteAfter(said, earlier, who)) : cannedAnswer(said, earlier, foods);
    // His own words, before code rewrites any of them.
    const brain = answer?.model ? answer.say : "";

    if (answer && !own && !cut && !cold && answer !== napkins) answer = steady(id, said, answer, earlier);
    if (there && answer && answer !== napkins && !own && !cut && !cold && answer.act !== "dinner") {
      const lines = asksHere ? [] : answer.lines.filter((l) => l.kcal !== null || looksFood(l.what, isFood));
      if (asksHere ? answer.act !== "chat" : answer.act === "eat" && !lines.length) answer = { ...napkins, mood: "taking", say: LINES.notFromHere };
      else if (answer.act === "eat") answer = { ...answer, lines };
    }
    // Another dinner named while one is on the rail: the ticket changes, whatever the brain made of it.
    const wanted = answer && answer !== napkins && !own && !cut && !cold ? dinnerNamed(said, earlier, foods) : null;
    if (wanted) {
      const heardIt = answer!.act === "dinner" && words(answer!.plate!).join(" ") === words(wanted).join(" ");
      const fits = !answer!.say.includes("?") && words(answer!.say).includes(words(wanted).at(-1)!);
      answer = { ...answer!, act: "dinner", lines: [], id: null, factor: null, plate: wanted,
        say: heardIt || (fits && answer!.act === "chat") ? answer!.say : `${capital(wanted)}. Fine.` };
    }

    // At an allergy table a plain dinner order of a recipe of ours is code's, whatever he made of it.
    const ordering = answer && answer !== napkins && !own && !cut && !cold && (answer.act === "chat" || answer.act === "dinner")
      && allergic(earlier.profile) ? orderedDinner(said, earlier) : null;
    if (ordering) answer = { ...answer!, act: "dinner", lines: [], id: null, factor: null, plate: ordering };
    // The plate already on the rail, «ordered» again over talk that never named it: that is talk.
    const rail = earlier.dinner?.plate;
    if (answer && answer.act === "dinner" && !ordering && rail && allergic(earlier.profile)
      && words(answer.plate!).join(" ") === words(rail).join(" ") && !words(rail).some((w) => words(said).includes(w))
      && !aboutFood(said, earlier.profile)) answer = { ...answer, act: "chat", plate: null };
    // Asked or wished for something on the list: nothing is written as eaten, code answers.
    if (answer && answer !== napkins && answer.act === "eat" && !own && !cut && !cold && question(said) && namedOnList(said, earlier.profile)) answer = { ...answer, act: "chat", lines: [], id: null, factor: null };

    const read = answer?.act === "eat" ? answer.lines : [];
    // The book decides what is on the check; a dinner call, and a fix to somebody else's line, are his.
    const book = await booked;
    const theirs = answer?.act === "fix" && earlier.lines.some((l) => l.id === answer!.id && l.who !== speaker && l.who !== "you");
    // An empty book over food plainly eaten: today's lines stand.
    const missed = !!book && !book.add.length && !book.set.length && !book.remove.length
      && answer?.act === "eat" && answer.id === null && answer.lines.length > 0 && plainlyAte(said);
    const wished = question(said) && !!namedOnList(said, earlier.profile);
    if (book && answer && answer !== napkins && answer.act !== "dinner" && !theirs && !missed && !wished) {
      const others = people(earlier.profile).filter((n) => n !== speaker && n !== selfName(earlier));
      const joined = joinBook(book, answer.lines, said, others, foods, earlier.lines, inItaly(earlier));
      if (joined) {
        const act = joined.add.length ? "eat" : joined.set.length || joined.remove.length ? "fix" : "chat";
        answer = { ...answer, act, lines: [], id: null, factor: null, book: { ...joined, was: answer.act } };
      }
    }

    // The model may not throw a whole plate away over one thing on it.
    if (!cut && answer && answer.factor === 0 && (answer.act === "fix" || (answer.act === "eat" && answer.id !== null)) && !wholePlate(heard)) {
      const target = answer.id !== null ? earlier.lines.find((l) => l.id === answer!.id)
        : earlier.lines.findLast((l) => !seat || l.who === seat) ?? earlier.lines.at(-1);
      const named = target ? mentioned(heard, target) : null;
      if (named && named.left.length) {
        if (named.gone.length) cut = await remake(named, earlier, thinks);
        else unsure = true;
        answer = { ...answer, id: null, factor: null };
      }
    }

    // Loaded again after the waiting, so a turn that finished meanwhile is kept.
    still(id);
    const visit = load(id);
    const made = rulesOf(earlier);
    if (rulesOf(visit) !== made) return { heard, ...changed(id) };
    const had = JSON.stringify(visit.lines);
    // Decided on the check as it stood before this turn: the floor comes first.
    const slow = !low && !own && slowing(visit, who, minutesNow(visit));
    const before = new Set(visit.lines.map((l) => l.id));
    visit.moves.asked = false;
    const spoke = trouble ? null : goalSaid(heard);
    if (spoke && !isKid(visit, who)) setGoal(visit, who, spoke.goal);
    if (trouble) {
      visit.moves.trouble = true;
      if (visit.dinner) unlean(visit.dinner);
    }
    // A correction taken over by code is not applied a second time; new food in the same breath still is.
    const fixedHere = (!!cut || unsure) && answer?.act !== "eat";
    let result: { say: string; mood: Mood; listed?: boolean } = own ?? cold ?? (!answer ? { say: LINES.starving, mood: "soft" }
      : fixedHere ? { say: LINES.whichBit, mood: "suspicious" } : apply(visit, answer, heard, low, seat, brain));
    const listed = result.listed ? result.say : null;
    if (cut) {
      const off = takeOff(visit, cut);
      result = fixedHere ? { say: off, mood: low ? "soft" : "taking" } : { ...result, say: `${off} ${result.say}` };
    } else if (unsure && !fixedHere) result = { ...result, say: `${LINES.whichBit} ${result.say}` };
    if (cold?.line) visit.lines.push({ id: visit.nextId++, at: clockOf(visit), was: null, who: seat ?? (visit.profile?.name || "you"), ...cold.line });
    const spilled = spill(visit, JSON.parse(had));
    visit.fridge = own ? own.fridge ?? visit.fridge : cold?.waiting ?? (asksHere || (!!there && answer?.say === LINES.notFromHere));
    if (own?.bite) offer(visit, own.bite, visit.turns + 1, own.refused);
    // Nobody else sits on the guided path's seat: whatever goes on it, they ate it.
    if (visit.judge) for (const line of visit.lines) if (!before.has(line.id)) line.who = selfName(visit);
    if (answer?.model && answer.act === "chat" && !low && !own && !cold && !cut && answer !== napkins && volunteers(visit, who)) {
      const talk = measuredTalk(result.say, visit);
      if (talk.bite) offer(visit, talk.bite, visit.turns + 1);
      result = { ...result, say: talk.say };
    }
    // A covered day: no more food is offered, whoever wrote the line and whatever they want him for.
    const fixedOwn = own && !own.bite && !own.stamped && !own.fridge && Object.values(LINES).includes(own.say);
    if (answer && !low && !cold && (!own || fixedOwn) && answer.act !== "dinner" && who === selfName(visit) && doneFor(visit))
      result = { ...result, say: offersNone(result.say, visit, heard, answer.act) };
    const brains = result.say; // before anything of code's is put in front of it
    // A goal said along with food: acknowledged first.
    if (spoke && !own) result = { ...result, say: `${isKid(visit, who) ? LINES.kidGoal : goalAck[spoke.goal]} ${result.say}` };
    if (spilled.length) result = { say: CHECK_FULL, mood: "taking" };
    // What they ate that is on the allergy list is written, and said at once.
    const wrote = visit.lines.filter((l) => !before.has(l.id) || ((answer?.act === "fix" || !!answer?.book) && l.rev !== earlier.lines.find((o) => o.id === l.id)?.rev));
    // The book's name may be shorter than theirs: what his own call read is checked against the list too.
    const listedNote = trouble || cold ? null : onYourList(spilled.length ? [...wrote, ...spilled] : answer?.book && wrote.length ? [...wrote, ...read] : wrote, visit.profile);
    // An allergen only his own words saw in what they ate is still said.
    const note = listedNote ?? (!trouble && !cold && wrote.length && answer?.act === "eat" && namesAllergen(brain, visit.profile)
      ? onYourList([{ what: brain }], visit.profile) : null);
    const moved = slow && !spilled.length && !note && !cut && !unsure && !cold?.line && (answer?.act === "eat" || answer?.act === "chat" || !!cold)
      ? move(visit, heard, who, visit.lines.filter((l) => !before.has(l.id)), !!cold?.waiting && !cold.fed, result.say) : null;
    if (moved) result = { ...result, say: moved };
    // Something of theirs went on: the next thing to eat is the answer. Not to somebody tired or low.
    const logged = !spilled.length && !low && !own && !cold && !cut && !unsure && !moved && answer?.act === "eat";
    const added = logged ? visit.lines.filter((l) => !before.has(l.id)) : [];
    const front = low || bodyAche(heard) ? null : lead(visit, who); // nobody is told the time while it hurts
    const ordered = added.length ? orderNext(visit, added, answer!.model ? brains : "", visit.turns + 1, heard, front, note) : null;
    if (ordered) {
      const fumes = minutesNow(visit) >= 15 * 60 && tally(visit, minutesNow(visit)).word === "Runnin' on fumes";
      result = { say: ordered, mood: fumes ? "worried" : result.mood };
      if (spoke) result.say = `${isKid(visit, who) ? LINES.kidGoal : goalAck[spoke.goal]} ${result.say}`;
    }
    if (note) result = { ...result, say: noting(note, result.say, visit) };
    const fixed = ready && !note ? scripted(ready, visit, cold?.amounts) : null;
    if (fixed) result = { ...result, say: labelled(fixed, visit.profile) };
    let stamped = !!own?.stamped || timed(ordered, front);
    // A plate refused for an allergy is said by itself.
    if (!spilled.length && !trouble && !fixed && !stamped && front && !(answer?.act === "dinner" && result.mood === "worried")) {
      const say = led(visit, front, result.say, answer?.act === "chat" && !own && !cold && !cut);
      if (say) [result, stamped] = [{ ...result, say }, true];
    }
    if (front && stamped) result = { ...result, say: hourOnce(result.say, front, minutesNow(visit)) };
    // Something new on the check: an undo from before it would take that away too.
    // A turn the book wrote can be taken back whole.
    if (JSON.stringify(visit.lines) !== had) visit.undo = answer?.book ? JSON.parse(had) : null;
    // That warning is said by itself: no hour, hook or next bite around it.
    if (listed && !note) result = { say: listed, mood: "worried" };
    moveOn(visit);
    // On the path, something written moves it along; until then the fridge stays open.
    const beat = visit.judge?.beat;
    if ((beat === 1 || beat === 3) && (visit.lines.some((l) => !before.has(l.id)) || (beat === 3 && cold?.fed))) reach(visit, beat + 1);
    else if (beat === 3) visit.fridge = true;
    visit.mood = result.mood;
    visit.turns++;
    visit.off = answer?.act === "chat" && answer !== napkins && !own ? visit.off + 1 : 0;
    if (low) visit.low = visit.day;
    let line = voiceLine(result.say, result.mood);
    // A turn that carried a fact carries no story.
    if (!spilled.length && answer && !stamped && !fixed && !own && !moved && !ordered && !cold && !cut && !unsure && !fact && !bodyAche(heard)) line = voiceLine(tampa(visit, line.shown, result.mood, answer.act), result.mood);
    // The trouble line is said whole: it is fixed, and the part about trusting somebody must not be cut.
    const shown = trouble ? LINES.starving : line.shown;
    remember(visit, shown, stamped && !fixed);
    store.save(id, visit);
    // A food said by itself is kept as it was counted. A correction teaches nothing.
    if (key && !known && book && !book.bad && book.add.length === 1 && !book.set.length && !book.remove.length && saidByItself(said, book.add[0]!))
      store.keepReading(id, key, JSON.stringify(book.add[0]), now());
    // Anything the brain wrote is theirs alone, and so is anything not word for word in the code.
    // The fridge's words are the code's own, never the brain's.
    const written = thinks && (!!cut || (answer !== null && answer !== napkins && !cold));
    const voice = paid ? await voiced(apart, line.spoken, !!fixed || (!written && FIXED.has(shown)) ? "" : id, id) : { speech: null };
    still(id);
    if (tableMoved(id, made)) return { heard, ...changed(id) };
    return { heard, say: shown, ...voice, mood: result.mood, state: stateOf(id, visit) };
  }

  // ---- the judges' 90 seconds, on its own seat ----
  const PATH_SAYS: Record<number, [string, Mood]> = {
    1: [JUDGE.start, "opening"], 3: [JUDGE.fridge, "taking"], 4: [JUDGE.rid, "suspicious"],
  };

  // Getting somewhere on the path, whether a beat was played or skipped.
  function reach(visit: Visit, beat: number) {
    visit.judge!.beat = beat;
    if (beat === 3) Object.assign(visit, { fridge: true, jump: { minutes: EVENING, ms: now() } });
    // He is standing there waiting: the three answers are the real ones.
    if (beat === 4) {
      delete visit.nudge;
      called(visit, "missed", JUDGE.rid);
    }
  }

  function freshPath(visit: Visit): Visit {
    const { day } = local(visit);
    return { ...blankVisit(), zone: visit.zone, day, first: day, visited: day, days: 1,
      judge: { beat: 1, by: visit.judge!.by }, jump: { minutes: SERVICE, ms: now() } };
  }

  // A written line is said only where nothing in it is off this table, and every allergy word is known.
  const mayBeSaid = (line: string, profile: Profile | null) => !stumped(profile) && !judge(line, profile).rule;

  // A ready answer's line, with the bite the check shows; null when there is none to name.
  function scripted(ready: string, visit: Visit, amounts?: string): string | null {
    const bite = visit.offer?.day === visit.day ? visit.offer.says ?? visit.offer.name : null;
    // At the fridge the plate is said with how much of it, in place of its name.
    const line = amounts ? SAID[ready]!.replace(/^[^.]+/, () => amounts) : SAID[ready]!;
    if (!bite && /BITE|EAT/.test(line)) return null;
    const verb = /\b(glass|smoothie|kefir)\b/.test(bite ?? "") ? "Drink" : "Eat";
    const said = line.replace("BITE", () => capital(bite!)).replace("EAT", () => `${verb} ${bite}`);
    return mayBeSaid(said, visit.profile) ? said : null;
  }

  // «Nothing»: there is no line to write, so he goes straight to what to eat. Null when his written line may not
  // be said at this table: then the normal path answers, and nothing here has been kept.
  function ateNothing(id: string, visit: Visit) {
    const bite = nextBite(visit, minutesNow(visit));
    if (bite) offer(visit, bite, visit.turns + 1);
    const line = scripted(READY[1]![1]!, visit);
    if (!line) return null;
    caps.take(id, now());
    visit.turns++;
    reach(visit, 2);
    const say = labelled(line, visit.profile);
    remember(visit, say);
    return { say, mood: "worried" as Mood };
  }

  // What he says on the path: the same words every time, so the voice is bought once and kept for everybody.
  async function onPath(id: string, visit: Visit, say: string, mood: Mood, more: object = {}) {
    remember(visit, say);
    const out = reply(id, visit, say, mood, more);
    const mp3 = await speech(voiceLine(say, mood).spoken, "", id);
    still(id);
    return { ...out, speech: mp3 };
  }

  async function guided(req: Request, id: string) {
    const body = (await req.json().catch(() => null)) as { do?: unknown } | null;
    still(id);
    let visit = load(id);
    const what = body?.do;
    if (what === "again" || (what === "open" && !visit.judge!.beat)) {
      visit = freshPath(visit);
      return onPath(id, visit, JUDGE.start, "opening");
    }
    const beat = visit.judge!.beat;
    if (what === "open") {
      const [say, mood] = PATH_SAYS[beat] ?? ["", visit.mood];
      return say ? onPath(id, visit, say, mood) : reply(id, visit, "", visit.mood);
    }
    if (what === "four" && beat === 2) {
      reach(visit, 3);
      const message = messageWords({ kind: "missed", again: false }, visit, 3, minutesNow(visit)); // line 3 stays true with food on the check
      return onPath(id, visit, JUDGE.four, "fired", { picture: { title: "Billy", body: message } });
    }
    if (what === "skip" && beat >= 1 && beat <= 4) {
      reach(visit, beat + 1);
      const next = PATH_SAYS[beat + 1];
      return next ? onPath(id, visit, ...next) : reply(id, visit, "", visit.mood);
    }
    // A second tap, or one that arrived late: where things stand.
    return reply(id, visit, "", visit.mood);
  }

  async function bell(req: Request, id: string) {
    const body = (await req.json().catch(() => ({}))) as { at?: unknown } | null;
    const at = body?.at;
    still(id);
    const visit = load(id);
    if (at === "now") return backToNow(id, visit);
    if (at !== undefined) {
      const m = typeof at === "string" ? at.match(/^([01]\d|2[0-3]):([0-5]\d)$/) : null;
      if (!m) throw new Refusal(400, "bad time", LINES.badRequest);
      visit.jump = { minutes: Number(m[1]) * 60 + Number(m[2]), ms: now(),
        kept: visit.jump?.kept ?? { rang: { ...visit.rang }, missed: visit.moves.missed, dinner: visit.dinner && { ...visit.dinner }, had: visit.had } };
    }
    if (isOff(visit)) return quiet(id, visit);
    return call(id, visit, clockOf(visit) < "15:30" ? "missed" : "dinner");
  }

  // The skipped clock ends: the day and the check stay, what was called on it was never called, and nobody is called now.
  function backToNow(id: string, visit: Visit) {
    if (visit.judge) return reply(id, visit, "", visit.mood); // the tour runs on its own hour
    if (visit.jump) {
      const { kept } = visit.jump;
      if (kept) {
        visit.rang = kept.rang;
        visit.moves.missed = kept.missed;
        // The ticket as it was before the skip, or none. One that was eaten stays off the rail.
        if (!dinnerServed(visit)) Object.assign(visit, { dinner: kept.dinner, had: kept.had });
      }
      visit.jump = null;
      if (visit.nudge?.open) delete visit.nudge.open;
    }
    if (isOff(visit)) return quiet(id, visit);
    const say = `Back to now. ${capital(hourSaid(minutesNow(visit)))}.`;
    remember(visit, say);
    return reply(id, visit, say, "taking");
  }

  // 86'd: the clock may move, but he says nothing.
  function quiet(id: string, visit: Visit) {
    store.save(id, visit);
    return { quiet: true, speech: null, mood: visit.mood, state: stateOf(id, visit) };
  }

  // What is owed now: the call they put off, else the one the clock brings. Nothing under 86.
  function dueNow(visit: Visit): { kind: "missed" | "dinner"; again: boolean } | null {
    const minutes = minutesNow(visit);
    if (isOff(visit) || visit.judge) return null;
    const due = dueCall(visit, minutes);
    const promised = callback(visit, minutes);
    if (due === "dinner") return { kind: due, again: false };
    if (promised && callAgain(visit, minutes, openCall(visit)!) === null) return null;
    if (promised) return { kind: promised, again: true };
    return due && !waiting(visit) ? { kind: due, again: false } : null;
  }

  async function call(id: string, visit: Visit, kind: "missed" | "dinner", again = false) {
    const back = kind === "missed" ? NUDGE.backMissed : NUDGE.backDinner;
    const out: ReturnType<typeof ring> = again
      ? { say: fillCall(back, visit, minutesNow(visit)), mood: kind === "missed" ? "worried" : "fired", line: back }
      : ring(kind, visit, minutesNow(visit));
    visit.mood = out.mood;
    const front = again ? null : lead(visit);
    const said = withHour(visit, out.say, front);
    const line = voiceLine(said ?? out.say, out.mood);
    remember(visit, line.shown, !!said);
    // On a covered day a button rings and asks nothing.
    if (kind === "missed" && covered(visit, minutesNow(visit))) delete visit.nudge?.open;
    else called(visit, kind, line.shown, again, out.line, !!said);
    calledNow(id); // said on the page: no message on top of it
    store.save(id, visit); // marked as made before any waiting, so it is not made twice
    const made = rulesOf(visit);
    const paid = caps.take(id, now());
    const mp3 = paid ? await speech(line.spoken, FIXED.has(line.shown) || line.shown === NUDGE.backMissed ? "" : id, id) : null;
    still(id);
    const after = store.load(id)!;
    if (isOff(after) || tableMoved(id, made)) return quiet(id, load(id)); // 86'd while he was still clearing his throat
    return { kind, say: line.shown, speech: mp3, mood: out.mood, state: stateOf(id, visit) };
  }

  // What the Sprite's clock runs: dinner is picked before anyone asks. Nothing is bought.
  function tick() {
    while (store.purge(now()) >= PURGE_BATCH);
    let dinner = 0;
    for (const id of store.ids()) {
      try {
        const visit = load(id, false);
        vet(visit);
        if (visit.judge || visit.dinner || isOff(visit) || dueCall(visit, minutesNow(visit)) !== "dinner") continue;
        visit.dinner = chooseDinner(visit, minutesNow(visit));
        if (!visit.dinner) continue;
        store.save(id, visit);
        dinner++;
      } catch (error) {
        // The error's kind only: its message can quote the record.
        console.error(`tick: skipped one visitor (${(error as Error).name})`);
      }
    }
    return { dinner };
  }

  function cleanProfile(input: unknown, zone: string): Profile {
    const bad = () => new Refusal(400, "bad profile", LINES.badProfile);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw bad();
    const p = input as Record<string, any>;
    // Counted before anything is read or cut.
    const given = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
    const table: any[] = Array.isArray(p.table) ? p.table : [];
    if (table.length > MOST.people) throw tooMuch();
    const rules = [p.allergies, p.nevers, ...table.map((x) => x?.nevers)].flatMap(given);
    const plates = given(p.plates);
    if (rules.length > MOST.rules || plates.length > MOST.plates) throw tooMuch();
    if ([...rules, ...plates].some((x) => x.length > RULE_CHARS)) throw tooMuch();
    if (rules.reduce((n, x) => n + x.length, 0) > MOST.ruleChars) throw tooMuch();
    const text = (v: unknown, max = 60) => (typeof v === "string" ? v.replace(/[\x00-\x1f\[\]]/g, " ").trim().slice(0, max) : "");
    const list = (v: unknown) => given(v).map((x) => text(x, RULE_CHARS)).filter(Boolean);
    const name = text(p.name, 30) || "pal";
    const people: Person[] = table.map((x: any) => ({
      name: text(x?.name, 30) || "somebody",
      kind: x?.kind === "me" || x?.kind === "kid" ? x.kind : "adult",
      nevers: list(x?.nevers),
      ...(x?.kind !== "kid" && GOALS.includes(x?.goal) ? { goal: x.goal as Goal } : {}),
    }));
    const me = people.find((x) => x.kind === "me") ?? { name, kind: "me" as const, nevers: [] };
    const others = people.filter((x) => x !== me).map((x) => (x.kind === "me" ? { ...x, kind: "adult" as const } : x));
    const tz = knownZone(text(p.tz)) || zone || "UTC";
    const hours = Number(p.checkAfterHours);
    return {
      name, table: [me, ...others], plates: list(p.plates), allergies: list(p.allergies), nevers: list(p.nevers),
      loud: ["easy", "loud", "newyork"].includes(p.loud) ? p.loud : "loud",
      checkAfterHours: hours >= 1 && hours <= 12 ? hours : 4,
      dinnerAt: /^([01]\d|2[0-3]):[0-5]\d$/.test(p.dinnerAt) ? p.dinnerAt : "16:00",
      tz,
    };
  }

  async function api(req: Request, path: string, id: string, ticket: { next?: string }): Promise<unknown> {
    const route = `${req.method} ${path}`;
    if (route === "POST /api/judge" && store.load(id)?.judge) return guided(req, id);
    if (route === "GET /api/state") {
      // The page opened: the next answer is the first of a visit.
      const visit = load(id);
      if (visit.told) {
        delete visit.told;
        store.save(id, visit);
      }
      return counter(id, visit);
    }
    if (route === "POST /api/talk") return talk(req, id);
    if (route === "GET /api/voice") return ticketed(req, id);
    if (route === "GET /api/fridge") return fridgeLine(id);
    if (route === "POST /api/copy") return copy(req, id);
    if (route === "POST /api/undo") return undo(id);
    if (route === "POST /api/claim") return claim(req, id);
    if (route === "POST /api/line") return edit(req, id);
    if (route === "POST /api/chest/seen") {
      const visit = load(id);
      if (chestDue(visit)) {
        visit.chestOpened = true;
        store.save(id, visit);
      }
      return stateOf(id, visit);
    }
    if (route === "POST /api/bell") return bell(req, id);
    if (route === "POST /api/nudge") return nudge(req, id);
    if (route === "GET /api/push") return phoneState(id);
    if (route === "POST /api/push") return push(req, id);
    if (route === "GET /api/bell") {
      if (blanks.has(id)) return null; // nothing is owed to somebody who never said a thing
      const visit = load(id);
      const due = dueNow(visit);
      return due ? call(id, visit, due.kind, due.again) : null;
    }
    if (route === "POST /api/reset") {
      const blank = { ...blankVisit(), zone: store.load(id)?.zone ?? "" };
      const { day } = local(blank);
      // Their seat on the guided path is theirs too: the store takes it with them.
      const seat = store.seatOf(id);
      if (seat) past.delete(seat);
      ticket.next = store.wipe(id);
      limits.moved(id, ticket.next);
      past.delete(id);
      return stateOf(ticket.next, { ...blank, day, visited: day, first: day, days: 1 });
    }
    if (route === "POST /api/profile") {
      const body = (await req.json().catch(() => null)) as { profile?: unknown } | null;
      still(id);
      const visit = load(id);
      const profile = cleanProfile(body?.profile, visit.zone);
      // A table that says nothing about them keeps what they chose or said before.
      const chosen = chosenGoal(visit);
      if (chosen) profile.table[0]!.goal ??= chosen;
      delete visit.goal;
      visit.profile = profile;
      visit.day = local(visit).day;
      visit.visited = visit.day; // a new time zone is not a new visit
      const seeded = visit.nahs.some((n) => n.seeded);
      seedMemory(visit);
      const d = visit.dinner;
      if (d) {
        // A memory that belonged to the demo family goes with it.
        const stale = seeded && !visit.nahs.some((n) => n.seeded);
        // Neither what was crossed out nor the reason may still name a plate that now breaks a rule.
        const off = (p: string) => barred(judge(p, profile));
        const why = d.because.split(" Check the label")[0]!.replace(` ${LEAN_NOTE}`, "");
        const named = why.match(/nah to (.+?) and wanted/)?.[1];
        const drop = stale || off(why) || (!!named && off(named)) || (!!d.crossed && off(d.crossed));
        visit.dinner = barred(judgeDinner(d, profile)) ? null
          : keepBig(makeDinner(d.plate, visit, drop ? null : d.crossed, drop ? undefined : why,
            !!d.lean && slowing(visit, selfName(visit), minutesNow(visit))), visit, minutesNow(visit));
      }
      store.save(id, visit);
      return stateOf(id, visit);
    }
    throw new Refusal(404, "no such route", LINES.notHere);
  }

  // Any path that is not one of our files is not found, however odd it is.
  async function file(path: string): Promise<Response> {
    try {
      const name = decodeURIComponent(path);
      const full = resolve(PUBLIC, "." + (name === "/" ? "/index.html" : name));
      const found = !name.includes("\0") && full.startsWith(PUBLIC + sep) && (await Bun.file(full).exists());
      if (found) return new Response(Bun.file(full));
    } catch {}
    return new Response("Not found", { status: 404 });
  }

  const cookieOf = (req: Request, name: string) =>
    req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([0-9a-f-]{36})`))?.[1];

  const spent = new Map<string, number>(); // the last turn's time here, until the phone reports on it

  let swept = -Infinity;
  function sweep() {
    if (now() - swept < SWEEP_MS) return;
    swept = now();
    store.purge(now()); // one batch
  }

  // The emergency line answers a full house too. Typed words only: hearing is paid for.
  async function cries(req: Request, path: string) {
    if (path !== "/api/talk" || !req.headers.get("content-type")?.includes("json") || Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return false;
    const body = (await req.clone().json().catch(() => null)) as { text?: unknown } | null;
    return typeof body?.text === "string" && body.text.length <= HEARD && !!urgent(body.text.trim(), foods, null);
  }

  async function route(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return file(url.pathname);
    // Before any row is made or touched.
    const no = (status: number, error: string, say: string) => Response.json({ error, say }, { status });
    if (otherSite(req, url)) return no(403, "other site", LINES.notHere);
    if (req.headers.get("x-seat") === "judge" && SHUT_ON_TOUR.includes(`${req.method} ${url.pathname}`))
      return no(409, "on tour", "Tour's on. Your own table waits till we're done.");
    const post = req.method === "POST";
    if (post && !POSTS.has(url.pathname)) return no(404, "no such route", LINES.notHere);
    sweep();
    const looking: string[] = []; // blank visits, gone with the request
    const made: string[] = []; // rows made for it, gone if it is refused
    const blank = (over: Partial<Visit> = {}) => {
      const id = crypto.randomUUID();
      blanks.set(id, { ...blankVisit(), ...over });
      looking.push(id);
      return id;
    };
    try {
      return await net.run(addresses.from(req.headers, now()), () => counterFor(req, url, post, blank, made));
    } finally {
      for (const id of looking) blanks.delete(id);
    }
  }

  async function counterFor(req: Request, url: URL, post: boolean, blank: (over?: Partial<Visit>) => string, made: string[]): Promise<Response> {
    const door = (id: string) => { if (store.stale(id, now())) store.drop(id); };
    const sent = cookieOf(req, COOKIE);
    if (sent) door(sent);
    // After a Wipe the new id has turns counted and no row yet. A seat's id is nobody's counter.
    const row = sent ? store.load(sent) : null;
    const known = sent && !row?.judge && (row || store.counted(sent)) ? sent : null;
    let own: string;
    if (known) {
      own = known;
      if (!row) store.create(now(), known);
    } else if (post && addresses.room(from(), "counters", now()) && store.admit(now(), newRows)) {
      addresses.take(from(), "counters", now());
      own = store.create(now());
      made.push(own);
    } else if (post && !(await cries(req, url.pathname))) {
      return Response.json({ error: "full house", say: FULL_HOUSE }, { status: 429 });
    } else own = blank();
    if (!blanks.has(own)) store.touch(own, now());
    // On the guided path every call is about the seat; the visitor's own row only pays.
    const onSeat = req.headers.get("x-seat") === "judge" && !NOT_FOR_THE_SEAT.includes(url.pathname);
    let id = own;
    if (onSeat) {
      const seat = cookieOf(req, SEAT);
      if (seat) door(seat);
      const had = seat && store.load(seat)?.judge?.by === own ? seat : blanks.has(own) ? null : store.seatOf(own);
      const kept = had ? store.load(had) : null;
      if (kept) {
        id = had!;
        if (!kept.judge) store.save(id, { ...kept, judge: { beat: 0, by: own } });
        store.seat(id, own);
        store.touch(id, now());
      } else if (post && !blanks.has(own)) {
        id = store.create(now());
        made.push(id);
        store.save(id, { ...blankVisit(), judge: { beat: 0, by: own } });
        store.seat(id, own);
      } else id = blank({ judge: { beat: 0, by: own } });
    }
    const zone = knownZone(req.headers.get("x-zone"));
    if (zone) rezone(id, zone);
    // The phone's figures for its last turn, with what that turn took here. No words, no food.
    const took = onSeat ? null : req.headers.get("x-took")?.match(TOOK);
    if (took) {
      const ms = (n: string) => (n ? Math.min(LONGEST_MS, Number(n)) : null);
      const server = took[1] === "fridge" ? null : spent.get(own) ?? null; // the phone answered that one itself
      spent.delete(own);
      store.keepTiming(now(), own, took[1]!, ms(took[2]!), ms(took[3]!), server);
    }
    const began = performance.now();
    let response: Response;
    const ticket: { next?: string } = {};
    try {
      response = Response.json(await api(req, url.pathname, id, ticket));
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error);
      const r = error instanceof Refusal ? error : new Refusal(502, "kitchen failed", LINES.broken);
      response = Response.json({ error: r.code, say: r.say }, { status: r.status });
    }
    // A refused first action leaves nothing.
    if (!response.ok && made.length) {
      for (const one of made) store.drop(one);
      if (made.includes(own)) store.unadmit(now());
    }
    const has = (one: string) => !blanks.has(one) && !!store.load(one);
    if (!onSeat && post && url.pathname === "/api/talk" && has(own)) {
      if (spent.size >= MOST_TICKETS) spent.clear();
      spent.set(own, Math.round(performance.now() - began));
    }
    // Sent every time, so the cookie lasts as long as the row does.
    const secure = url.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
    // A reply that lands after a Wipe must not hand the old id back.
    const bake = (name: string, value: string) =>
      response.headers.append("set-cookie", `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${VISITOR_DAYS * 86400}${secure ? "; Secure" : ""}`);
    const keep = ticket.next ?? (has(own) ? own : null);
    if (keep) bake(COOKIE, keep);
    if (onSeat && has(id)) bake(SEAT, id);
    response.headers.set("cache-control", "no-store");
    return response;
  }

  // Every answer goes out through here: no server page, ever, and the same headers on all of them.
  async function handle(req: Request): Promise<Response> {
    let response: Response;
    try {
      response = await route(req);
    } catch (error) {
      console.error(error);
      response = new Response(BROKE, { status: 500 });
    }
    for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
    let secure = false;
    try { secure = req.url.startsWith("https:") || req.headers.get("x-forwarded-proto") === "https"; } catch {}
    if (secure) response.headers.set("strict-transport-security", "max-age=31536000");
    return response;
  }

  // Not a route: what is kept for one visitor, for whoever runs the kitchen in the same process.
  return { handle, tick, send, peek: (id: string) => store.load(id) };
}

if (import.meta.main) {
  const app = createApp();
  const server = Bun.serve({
    port: Number(process.env.PORT ?? 8080),
    maxRequestBodySize: MAX_BYTES + 100_000,
    // Bun hangs up after some 12 quiet seconds unless told: the next tap, or an answer he thinks about for longer, died there.
    idleTimeout: 255,
    fetch: app.handle,
    development: false,
    error(error) {
      console.error(error);
      return new Response(BROKE, { status: 500 });
    },
  });
  console.log(`Billy's Galley on http://localhost:${server.port}`);
}
