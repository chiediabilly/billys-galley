// The next thing to eat: real things, five minutes at most, picked in code for what the day lacks.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { blocks } from "./allergens";
import { unknownAllergies, words } from "./billy";
import { balance, GREEN_FOOD, tenthsOf, type Nutrient } from "./balance";
import { openFoods, type Foods } from "./foods";
import { mealAt } from "./clock";
import { goalOf, isShort, selfName } from "./goals";
import { amountOf, listed } from "./measures";
import { recipeRule } from "./recipes";
import { dayGone, ownLines, tally } from "./tally";
import type { Profile, Visit } from "./store";

export type Bite = {
  name: string; // what it is called here; the customer hears it with its amount
  say?: string; // «{0:egg} on {1:toast}»: each food of `of` measured, `*` for all of it, `1+2` for some
  of: [string, number][]; // foods of the table, and grams
  on?: string[]; // what it goes on: «put it on it»
  only?: boolean; // nothing on its own: offered only with what it goes on in their hand
  with?: string[]; // what it goes beside
  is?: string; // what it carries that no name says, for the allergy gate
  hours?: [number, number];
  min: number;
  am?: boolean; // what people eat at breakfast
  late?: boolean; // small and plain, for the end of the day
  keeps: boolean; // out of the cupboard, the freezer, or good for a week
  months?: number[]; // in season only these
};

const DATA = join(import.meta.dir, "..", "data");
const json = (name: string) => JSON.parse(readFileSync(join(DATA, name), "utf8"));
export const BITES = json("bites.json") as Bite[];

let table: Foods | null = null;
export const foods = () => (table ??= openFoods(json("foods.json"), existsSync(join(DATA, "house.json")) ? json("house.json") : undefined));

type Gives = { protein: number; fiber: number; green: number; fat: number; carbs: number; energy: number };
const given = new Map<Bite, Gives>();
function gives(b: Bite): Gives {
  let g = given.get(b);
  if (g) return g;
  g = { protein: 0, fiber: 0, green: 0, fat: 0, carbs: 0, energy: 0 };
  for (const [food, grams] of b.of) {
    const per = foods().named(food)?.per100;
    if (!per) continue;
    g.energy += (per.kcal * grams) / 100;
    g.protein += (per.protein * grams) / 100;
    g.carbs += (per.carbs * grams) / 100;
    g.fat += (per.fat * grams) / 100;
    g.fiber += ((per.fiber ?? 0) * grams) / 100;
    if (GREEN_FOOD.test(food)) g.green += grams;
  }
  given.set(b, g);
  return g;
}
/** More on an empty day, less on a covered one: 1 is what the lists were written with. */
export function appetite(visit: Visit, minutes: number): number {
  const { short, full } = balance(visit, minutes);
  if (full || !short.length) return 0.6;
  const kcal = ownLines(visit).reduce((n, l) => n + (l.kcal ?? 0), 0);
  const most = goalOf(visit) === "slow" ? 0.8 : 1.2;
  return Math.min(most, Math.max(0.6, 1.2 - (0.4 * kcal) / (2000 * dayGone(minutes))));
}

/** The bite with how much of it, for this day: «2 eggs on 2 slices of toast». */
export function measured(b: Bite, visit: Visit, minutes: number): string {
  const times = appetite(visit, minutes);
  const amount = (which: string, name: string) => {
    const of = which === "*" ? b.of : which.split("+").map((i) => b.of[Number(i)]!);
    return amountOf(name, { grams: of.reduce((n, [, g]) => n + g, 0), times }).say;
  };
  if (b.say) return b.say.replace(/\{([\d+*]+):([^}]+)\}/g, (_, which, name) => amount(which, name));
  return listed(b.of.map(([food], i) => amount(String(i), food)));
}

const ENOUGH: Gives = { protein: 15, fiber: 6, green: 80, fat: 15, carbs: 40, energy: 350 };
const LIGHT = 260; // what somebody slowing down is offered

// What the profile's words come to, worked out once: a profile is read fresh for every request.
const READ = new WeakMap<Profile, { unknown: boolean; strict: boolean }>();
function readingOf(profile: Profile) {
  let r = READ.get(profile);
  if (!r) {
    const strict = profile.allergies.some((a) => blocks(a).length) || !!profile.nevers.length || profile.table.some((p) => p.nevers.length);
    READ.set(profile, (r = { unknown: !!unknownAllergies(profile).length, strict }));
  }
  return r;
}

/** Every ingredient, and what it hides, against every allergy and never at the table. */
export function safeBite(b: Bite, profile: Profile | null): boolean {
  if (!profile) return true;
  const { unknown, strict } = readingOf(profile);
  if (unknown) return false; // a word he does not know: nothing is safe
  // Nobody knows what is in leftovers.
  if (strict && /leftover/i.test(b.name)) return false;
  const ingredients = b.of.map(([food, g]) => ({ food, as: `${b.name} ${b.is ?? ""}`, g }));
  return !recipeRule({ name: b.name, minutes: b.min, pull: "", ingredients, steps: [] }, profile);
}

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const head = (s: string) => words(s).at(-1) ?? "";
export const goesOn = (b: Bite, what: string) => !!b.on?.some((w) => words(what).includes(head(w)));

// What a cook puts with what is in their hand, best first.
const PAIRS: Record<string, string> = {
  coffee: "two eggs on toast, scrambled eggs, toast with peanut butter, a bowl of oatmeal, a yogurt",
  tea: "toast with butter, a boiled egg, a yogurt, a banana",
  yogurt: "pumpkin seeds, a handful of walnuts, a banana, honey and oats, sunflower seeds, chia seeds",
  oatmeal: "a banana, pumpkin seeds, a handful of walnuts, peanut butter",
  oats: "a banana, pumpkin seeds, a handful of walnuts, peanut butter",
  cereal: "a banana, a yogurt, a boiled egg",
  soup: "bread and cheese, pumpkin seeds, a piece of parmigiano",
  minestrone: "bread and cheese, a piece of parmigiano, beans on toast",
  salad: "a can of tuna, tuna and beans, a boiled egg, chickpeas with oil and lemon",
  toast: "a fried egg, peanut butter, a can of tuna, half an avocado with salt",
  bread: "a fried egg, a chunk of cheddar, peanut butter, a can of tuna",
  egg: "whole wheat toast, toast with butter, some bacon",
  bacon: "two eggs, two eggs on toast",
  pasta: "a piece of parmigiano, a green salad, a can of tuna",
  spaghetti: "a piece of parmigiano, a green salad, a can of tuna",
  rice: "a fried egg, frozen peas",
  chicken: "a green salad, steamed broccoli, carrot sticks",
  turkey: "a green salad, carrot sticks",
  steak: "a green salad, a baked potato from the microwave",
  beef: "a green salad, a baked potato from the microwave",
  fish: "steamed broccoli, frozen peas",
  salmon: "steamed broccoli, frozen peas",
  meatball: "a green salad, a slice of whole wheat bread with olive oil",
  pizza: "a green salad, carrot sticks",
  burger: "a green salad, carrot sticks",
  sandwich: "an apple, carrot sticks, a yogurt",
  wrap: "an apple, carrot sticks, a yogurt",
  taco: "beans and rice, cherry tomatoes",
  apple: "a chunk of cheddar, a handful of almonds, peanut butter, a yogurt",
  banana: "peanut butter, a yogurt, a glass of milk",
  pear: "a chunk of cheddar, a handful of walnuts",
  orange: "a boiled egg, a yogurt, a handful of almonds",
  cheese: "a few whole grain crackers, an apple, whole wheat toast",
  cheddar: "a few whole grain crackers, an apple, whole wheat toast",
  mozzarella: "cherry tomatoes, a slice of whole wheat bread with olive oil",
  cracker: "a chunk of cheddar, hummus, a can of tuna",
  hummus: "carrot sticks, a few whole grain crackers",
  carrot: "hummus, a boiled egg",
  tomato: "string cheese, a can of tuna",
  tuna: "a few whole grain crackers, a green salad",
  bean: "a fried egg, whole wheat toast",
  lentil: "a fried egg, a slice of whole wheat bread with olive oil",
  potato: "a chunk of cheddar, beans and rice",
  milk: "toast with peanut butter, a banana",
  cookie: "a glass of milk, a yogurt",
  chocolate: "a handful of almonds, a glass of milk",
  chip: "hummus, some sliced turkey",
  ham: "a slice of whole wheat bread with olive oil, a piece of parmigiano",
  salami: "a slice of whole wheat bread with olive oil, an apple",
  avocado: "a fried egg, whole wheat toast",
  beer: "a handful of almonds, a chunk of cheddar, hummus and carrots",
  wine: "a piece of parmigiano, a handful of walnuts",
};
export const PARTNERS = new Map(Object.entries(PAIRS).map(([k, v]) => [head(k), v.split(", ")]));

const BREAKFAST_TO = 10.5 * 60;
const LATE_FROM = 20.5 * 60;
const CLOSING = 21 * 60;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const MIXED: Record<string, string> = { guacamole: "avocado" };
// What follows a hot plate of eggs, bacon and toast.
const FRESH = /^(apple|banana|pear|orange|tangerine|kiwi|peach|melon|grapes|strawberries|blueberries|raspberries)$/;

// The foods a bite is about: what is bought for it, not the slice it sits on.
const mains = (b: Bite) => b.of
  .filter(([food, g], i) => i === 0 || (g >= 50 && !/bread|milk|oil/.test(food)))
  .map(([food]) => MIXED[food] ?? head(food));

export const dinnerEaten = (visit: Visit) => ownLines(visit).some((l) => l.copyOf?.startsWith("tonight:"));

const said = (name: string) => words(name).filter((w) => !["a", "an", "the", "some", "and", "with", "of"].includes(w));
/** Tonight's plate is on the check: from its ticket, or by its name from an hour before dinner on. */
export function dinnerServed(visit: Visit): boolean {
  const plate = visit.dinner?.plate;
  if (!plate) return false;
  const from = Math.min(minutesOf(visit.profile?.dinnerAt ?? "16:00"), 16 * 60) - 60;
  if (visit.lines.some((l) => l.copyOf === `tonight:${plate}`)) return true;
  // «Chicken and rice» may stand there as a chicken and a rice, written in one go.
  const evening = visit.lines.filter((l) => minutesOf(l.at) >= from);
  // Gathered once: a long check is not read again for each of its lines.
  const written = new Map<string, Set<string>>();
  for (const l of evening) {
    const key = `${l.at}\n${l.who}`;
    const together = written.get(key) ?? written.set(key, new Set()).get(key)!;
    for (const w of words(l.what)) together.add(w);
  }
  const wanted = said(plate);
  return [...written.values()].some((together) => wanted.every((w) => together.has(w)));
}

/** Nothing more today: a full day, or fed with dinner eaten or closing time past. */
export const covered = (visit: Visit, minutes: number) =>
  balance(visit, minutes).full || ((dinnerEaten(visit) || minutes >= CLOSING) && /^Fed/.test(tally(visit, minutes).word ?? ""));

/** The kitchen is closed: a covered day, or late and not on fumes. The only time he says so. */
export const shut = (visit: Visit, minutes: number) =>
  covered(visit, minutes) || (minutes >= CLOSING && tally(visit, minutes).word !== "Runnin' on fumes");

/** «Slow me down» with most of the day in: he orders nothing more. Not to somebody who missed a meal today. */
export const easing = (visit: Visit, minutes: number) =>
  goalOf(visit) === "slow" && tenthsOf(visit, minutes) >= 0.8 && !shut(visit, minutes) && !isShort(visit, selfName(visit), minutes);

/** Nothing new to eat: the kitchen is closed, he is easing off, or dinner was eaten and they did not ask to be fed. */
export const closed = (visit: Visit, minutes: number) =>
  shut(visit, minutes) || easing(visit, minutes) || (dinnerEaten(visit) && (goalOf(visit) ?? "feed") !== "feed" && tally(visit, minutes).word !== "Runnin' on fumes");

// Whether what they have had today already is this: its main foods, and toast is bread.
export function hadAlready(b: Bite, visit: Visit): boolean {
  const eaten = new Set(ownLines(visit).flatMap((l) => words(`${l.what} ${l.how?.food ?? ""}`)));
  if (eaten.has("toast") && b.of.some(([food]) => head(food) === "bread")) return true;
  return b.of.some(([food, grams], i) => (i === 0 || grams >= 50) && eaten.has(head(food)));
}

/** Whether this is something to eat at this hour, for this table, and not had today. */
function fitsNow(b: Bite, visit: Visit, minutes: number): boolean {
  const [from, to] = b.hours ?? [0, 24];
  const hour = minutes / 60;
  return hour >= from && hour < to && safeBite(b, visit.profile)
    && (minutes >= BREAKFAST_TO || !!b.am) && ((minutes < LATE_FROM && hour >= 5) || !!b.late)
    && (!b.months || b.months.includes(Number(visit.day.slice(5, 7)))) && !hadAlready(b, visit);
}

/** What he told them to eat, while it is still right: not eaten since, and the same meal. */
export function standingBite(visit: Visit, minutes: number): Bite | null {
  const offer = visit.offer;
  const bite = offer?.day === visit.day ? biteNamed(offer.name) : null;
  if (!bite || closed(visit, minutes) || !balance(visit, minutes).short.length || !safeBite(bite, visit.profile) || hadAlready(bite, visit)) return null;
  return offer!.at === undefined || mealAt(offer!.at) === mealAt(minutes) ? bite : null;
}
const SMALL = 130;
/** One light thing, for somebody fed who is hungry all the same. */
export function lightBite(visit: Visit, minutes: number): Bite | null {
  const light = BITES.filter((b) => b.of.length === 1 && !b.only && gives(b).energy <= SMALL && gives(b).energy >= 40 && fitsNow(b, visit, minutes));
  const score = (b: Bite) => (FRESH.test(b.of[0]![0]) ? 2 : 0) + (b.keeps ? 1 : 0);
  return light.sort((a, b) => score(b) - score(a) || hash(`${visit.day} ${a.name}`) - hash(`${visit.day} ${b.name}`))[0] ?? null;
}

/** The bites that would do, best first. The same day and check give the same order. */
export function ranked(visit: Visit, minutes: number, { refused = [] as string[] } = {}): Bite[] {
  const { short, empty } = balance(visit, minutes);
  if (closed(visit, minutes) || !short.length) return [];
  const mine = ownLines(visit);
  const last = mine.at(-1);
  // Still in their hand: the last thing, not long ago. A refusal is still about it, however late it comes.
  const recent = !!last && (refused.length > 0 || minutes - minutesOf(last.at) <= 90);
  const inHand = recent ? words(`${last!.what} ${last!.how?.food ?? ""}`) : [];
  // «Coffee with milk» is a coffee; a «ham sandwich» is a sandwich.
  // A burger and fries written as two lines are one sitting, and the burger leads it.
  const thing = recent ? mine.filter((l) => l.at === last!.at).flatMap((l) => words(l.what.split(/\b(?:with|and|on)\b/i)[0]!).reverse()) : [];
  const partners = [...thing, ...inHand].map((w) => PARTNERS.get(w)).find(Boolean) ?? [];
  const sitting = recent ? mine.filter((l) => l.at === last!.at).flatMap((l) => words(`${l.what} ${l.how?.food ?? ""}`)) : [];
  const has = (...any: string[]) => any.some((w) => sitting.includes(head(w)));
  const hotPlate = has("egg") && has("bacon") && has("toast", "bread");
  const before = new Set(visit.past.slice(-14).flatMap((d) => d.lines.flatMap((l) => words(l.what))));
  const slow = goalOf(visit) === "slow";
  // No main food twice in one day, nor out of the last five.
  const today = visit.picked?.day === visit.day ? visit.picked.names : [];
  const had = new Set([...today, ...(visit.bites ?? [])].flatMap((n) => { const b = biteNamed(n); return b ? mains(b) : []; }));
  // Past noon on fumes, a sprinkle is not enough: it takes a plate.
  const starved = empty && minutes >= 12 * 60;
  const score = (b: Bite) => {
    const g = gives(b);
    let n = short.reduce((sum, what: Nutrient, i) => sum + Math.min(1, g[what] / ENOUGH[what]) * (4 / (i + 1)), 0);
    if (slow) n += Math.min(1, (g.green + g.fiber * 20) / 100) * 4;
    else if (empty) n += Math.min(1, g.protein / ENOUGH.protein) * 4 + Math.min(1, g.energy / ENOUGH.energy) * 3;
    const fills = short.some((what) => g[what] >= ENOUGH[what] * 0.15);
    const at = partners.indexOf(b.name);
    if (fills && (!starved || g.protein >= 12 || g.energy >= 250)) {
      if (at >= 0) n += 30 - at * 2;
      else if (b.on?.some((w) => inHand.includes(head(w)))) n += 16;
    }
    if (b.with?.some((w) => inHand.includes(head(w)))) n += 1.5;
    if (starved && g.protein >= 12 && g.energy >= 300) n += 5; // a real plate
    if (b.keeps) n += 0.8;
    if (before.has(head(b.of[0]![0]))) n += 0.2;
    return n;
  };
  const may = BITES.filter((b) => fitsNow(b, visit, minutes) && !refused.includes(b.name)
    && (!b.only || !!b.on?.some((w) => inHand.includes(head(w)))) && (!slow || gives(b).energy <= LIGHT));
  const fresh = may.filter((b) => !mains(b).some((m) => had.has(m)));
  // A tight table runs out of new things: better one again than nothing.
  let from = fresh.length ? fresh : may.filter((b) => !(visit.bites ?? []).includes(b.name));
  const only = (keep: (b: Bite) => boolean, of: Bite[]) => { const kept = of.filter(keep); if (kept.length) from = kept; };
  // «I don't have that»: another thing for what is in their hand, not a new meal.
  if (refused.length) only((b) => partners.includes(b.name) || !!b.on?.some((w) => inHand.includes(head(w))), may);
  else if (hotPlate) only((b) => b.of.length === 1 && FRESH.test(b.of[0]![0]), from);
  return from
    .map((b) => ({ b, n: score(b), tie: hash(`${visit.day} ${b.name}`) }))
    .sort((a, b) => b.n - a.n || a.tie - b.tie)
    .map((x) => x.b);
}

export const nextBite = (visit: Visit, minutes: number, options?: { refused?: string[] }) => ranked(visit, minutes, options)[0] ?? null;
export const biteNamed = (name: string) => BITES.find((b) => b.name === name) ?? null;
