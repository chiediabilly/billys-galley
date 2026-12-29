// How far along the day's eating is, what is still owed and what time it is, all in a cook's words.
// The count under it (lib/balance.ts) is never said.
import { balance, GREEN_FOOD } from "./balance";
import { stumped } from "./billy";
import { hourSaid } from "./clock";
import { appetite, foods, hadAlready, measured, nextBite, safeBite, shut, standingBite, type Bite } from "./bites";
import { goalOf } from "./goals";
import { amountOf } from "./measures";
import { isEating, ownLines } from "./tally";
import { words } from "./words";
import type { Visit } from "./store";

const DAY = { kcal: 2000, protein: 50, carbs: 260 }; // the same ordinary day as lib/balance.ts
const UNCOUNTED = 300; // something eaten that the table does not know: still not nothing

// ---- how far along ----
const WORDS = ["barely a bite", "barely a bite", "about a fifth", "about a third", "not quite half", "about half", "a little over half",
  "about two thirds", "most of it", "nearly all of it", "all of it"];

function partOf(visit: Visit, minutes: number): number {
  if (balance(visit, minutes).full) return 1;
  const eaten = ownLines(visit).reduce((n, l) => n + (l.kcal ?? (isEating(l) ? UNCOUNTED : 0)), 0);
  return Math.min(0.9, Math.round((eaten / DAY.kcal) * 10) / 10); // done is when the day is full, not nearly
}

/** The same as a piece of a sentence: «half the day's food is in». */
function farSaid(visit: Visit, part: number): string {
  const mine = ownLines(visit);
  if (!mine.some(isEating)) {
    const cup = mine.map((l) => l.what.match(/\b(coffee|espresso|americano|tea|water)\b/i)?.[1]?.toLowerCase()).findLast(Boolean);
    return !cup ? "nothin' in yet" : `nothin' in since ${cup === "coffee" || cup === "tea" ? cup : `that ${cup}`}`;
  }
  if (part >= 1) return "all the day's food is in";
  if (part >= 0.9) return "you're a bite or two from done";
  if (part >= 0.8) return "most of the day's food is in";
  if (part < 0.2) return "barely a bite in";
  // Shorter than on the page: «half the day's food is in».
  return `${WORDS[Math.round(part * 10)]!.replace("about ", "")} the day's food is in`.replace(/(fifth|thirds?) the/, "$1 of the");
}

/** «Ten past two, half the day's food is in» */
export function standing(visit: Visit, minutes: number): string {
  const hour = hourSaid(minutes);
  return `${hour[0]!.toUpperCase()}${hour.slice(1)}, ${farSaid(visit, partOf(visit, minutes))}`;
}

// ---- what is still owed ----
type Owed = Bite & { measure: string };
const plain = (measure: string, of: Bite["of"], is = ""): Owed => ({ name: measure, measure, of, is, min: 5, keeps: true });
const PROTEIN = [plain("chicken", [["chicken", 100]]), plain("tuna", [["tuna", 100]]), plain("eggs", [["egg", 100]]), plain("beans", [["beans", 150]]),
  plain("lentils", [["lentils", 150]]), plain("cheese", [["cheese", 35]])];
const GREENS = [plain("salad", [["lettuce, raw", 80], ["tomatoes", 80]]), plain("broccoli", [["broccoli", 120]]), plain("carrots", [["carrots", 120]]), plain("peas", [["green peas, cooked", 120]])];
const FRUIT = [plain("apple", [["apple", 180]]), plain("orange", [["orange", 140]]), plain("banana", [["banana", 120]]), plain("pear", [["pear", 170]])];
const STARCH = [plain("rice", [["rice", 150]]), plain("baked potato", [["baked potato", 200]]), plain("bread", [["bread", 64]]), plain("pasta", [["pasta", 150]])];
const LATE = 21 * 60;

const main = (b: Bite) => words(b.of[0]![0].split(",")[0]!).at(-1);

/** The one to eat now: what he already said, while it is right, else the next. */
export function biteNow(visit: Visit, minutes: number): { bite: Bite; says: string } | null {
  const said = standingBite(visit, minutes);
  if (said) return { bite: said, says: visit.offer!.says ?? measured(said, visit, minutes) };
  const next = nextBite(visit, minutes);
  return next && { bite: next, says: measured(next, visit, minutes) };
}

/** The one list, for the page, the pencil and his answer: up to three real foods with their amounts, for what the
 *  whole day lacks, the one to eat now first. */
export function owed(visit: Visit, minutes: number): string[] {
  const part = partOf(visit, minutes);
  if (shut(visit, minutes) || stumped(visit.profile)) return [];
  const first = biteNow(visit, minutes);
  const now = first?.bite;
  const mine = ownLines(visit);
  const sum = (k: "protein" | "carbs") => mine.reduce((n, l) => n + l[k], 0);
  const greens = mine.filter((l) => ["vegetables", "salad", "fruit"].includes(l.how?.kind ?? "") || GREEN_FOOD.test(`${l.what} ${l.how?.food ?? ""}`)).length;
  const taken = new Set(now ? now.of.map(([food]) => words(food.split(",")[0]!).at(-1)) : []);
  // Each once: the first the table may have, not had today and not what he is about to say.
  const pick = (from: Owed[], lack: number, per: "protein" | "carbs" | null): string | null => {
    const may = from.filter((b) => safeBite(b, visit.profile) && !taken.has(main(b)));
    const b = may.find((x) => !hadAlready(x, visit)) ?? may[0];
    if (!b) return null;
    const [food, usual] = b.of[0]!;
    const grams = per ? Math.min(usual * 1.5, Math.max(usual / 2, (lack / (foods().named(food)?.per100[per] || 1)) * 100)) : b.of.reduce((n, [, g]) => n + g, 0);
    return amountOf(b.measure, { grams, times: per ? 1 : appetite(visit, minutes) }).say;
  };
  const protein = DAY.protein - sum("protein"), carbs = DAY.carbs - sum("carbs");
  const out = [
    protein > 8 ? pick(PROTEIN, protein, "protein") : null,
    greens < 2 ? pick(GREENS, 0, null) : null,
    carbs > 100 && part < 0.7 && greens >= 1 ? pick(STARCH, carbs / 2, "carbs") : null,
    greens < 1 || protein <= 8 ? pick(FRUIT, 0, null) : null,
    carbs > 30 ? pick(STARCH, carbs / 2, "carbs") : null,
  ].filter((s): s is string => !!s);
  const most = minutes >= LATE || part >= 0.9 ? 1 : part >= 0.6 || goalOf(visit) === "slow" ? 2 : 3;
  return [...new Set([...(first ? [first.says] : []), ...out])].slice(0, most);
}

export type Progress = { part: number; word: string; left: string[] };
export function progress(visit: Visit, minutes: number): Progress {
  const part = partOf(visit, minutes);
  return { part, word: ownLines(visit).some(isEating) ? WORDS[Math.round(part * 10)]! : "nothin' yet", left: owed(visit, minutes) };
}

// ---- «what do I still have to eat?» ----
// Read by its words, not by its order: a question, a word for what is left, and nothing in it that is not on this list.
// One word more, a food above all, and it is not this question.
const EN = {
  opens: /^(?:what|how|am|do|did|have|is|should|must|anything|whats|hows|tell me (?:what|how)|where (?:am|do))\b/,
  asks: /\b(?:left|still|remain(?:s|ing)?|missing|more|else|enough|far|owe|to go)\b|\b(?:am i|have i|is (?:my|the) day)\b.*\b(?:done|finished|through|short|covered|full|there)\b|^(?:how am i doing|how'?s my day|how (?:much|many) (?:have|did) i (?:eat|eaten|had|have))\b/,
  known: new Set("what whats what's how hows how's much many far along am i i'm im do did does have had has i've ive is it are anything something else more still left remain remains remaining missing need needs got gotta get should must can to eat eaten eating ate food foods today tonight day my me for the a this that now yet and so in on of be done finished through enough owe short covered full go going there doing tell where stand all already down supposed far's day's".split(" ")),
};
const IT = {
  opens: /^(?:che|cosa|cos'|quanto|quanta|quante|quanti|a che punto|ho|sono|come|devo|mi|c'e|basta)/,
  asks: /\b(?:manca|mancano|resta|restano|rimane|rimangono|ancora|altro|abbastanza|finito|punto|andando|messo|messa|basta|quanto ho mangiato)\b/,
  known: new Set("che cosa cos'altro cos'e cos cose quanto quanta quante quanti a punto ho sono come devo mi c'e e basta manca mancano resta restano rimane rimangono ancora altro abbastanza finito andando sto messo messa mangiare mangiato mangio cibo oggi da di per la il giornata adesso ora cosi con piu arrivare fine alla".split(" ")),
};
const LEAD = /^(?:(?:hey|hi|billy|chef|ok|okay|so|and|but|um|uh|well|please|ciao|allora|senti|scusa|ma)[\s,.!]+)+/;
const TAIL = /(?:[\s,]+(?:billy|chef|please|then|per favore|grazie))+$/;
export function asksLeft(heard: string): boolean {
  const said = heard.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").replace(/[?.!…]+\s*$/, "").trim()
    .replace(LEAD, "").replace(TAIL, "").replace(/\bain't\b/g, "is").trim();
  // Two sentences are two things: the kitchen's.
  if (!said || /[.?!;]/.test(said)) return false;
  const list = said.split(/[\s,]+/);
  return [EN, IT].some((l) => l.opens.test(said) && l.asks.test(said) && list.every((w) => l.known.has(w)));
}
