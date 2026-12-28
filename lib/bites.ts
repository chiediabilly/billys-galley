// The next thing to eat: real things, five minutes at most, picked in code for what the day lacks.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unknownAllergies, words } from "./billy";
import { balance, GREEN_FOOD, type Nutrient } from "./balance";
import { openFoods, type Foods } from "./foods";
import { goalOf } from "./goals";
import { recipeRule } from "./recipes";
import { ownLines } from "./tally";
import type { Profile, Visit } from "./store";

export type Bite = {
  name: string; // as he says it, after «now»
  of: [string, number][]; // foods of the table, and grams
  on?: string[]; // what it goes on: «put it on it»
  with?: string[]; // what it goes beside
  is?: string; // what it carries that no name says, for the allergy gate
  hours?: [number, number];
  min: number;
};

const DATA = join(import.meta.dir, "..", "data");
const json = (name: string) => JSON.parse(readFileSync(join(DATA, name), "utf8"));
export const BITES = json("bites.json") as Bite[];

let table: Foods | null = null;
const foods = () => (table ??= openFoods(json("foods.json"), existsSync(join(DATA, "house.json")) ? json("house.json") : undefined));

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
const ENOUGH: Gives = { protein: 15, fiber: 6, green: 80, fat: 15, carbs: 40, energy: 350 };
const LIGHT = 260; // what somebody slowing down is offered

/** Every ingredient, and what it hides, against every allergy and never at the table. */
export function safeBite(b: Bite, profile: Profile | null): boolean {
  if (!profile) return true;
  if (unknownAllergies(profile).length) return false; // a word he does not know: nothing is safe
  // Nobody knows what is in leftovers.
  const strict = profile.allergies.length || profile.nevers.length || profile.table.some((p) => p.nevers.length);
  if (strict && /leftover/i.test(b.name)) return false;
  const ingredients = b.of.map(([food, g]) => ({ food, as: `${b.name} ${b.is ?? ""}`, g }));
  return !recipeRule({ name: b.name, minutes: b.min, pull: "", ingredients, steps: [] }, profile);
}

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const head = (s: string) => words(s).at(-1) ?? "";
export const goesOn = (b: Bite, what: string) => !!b.on?.some((w) => words(what).includes(head(w)));

// Whether what they have had today already is this: its main foods, and toast is bread.
export function hadAlready(b: Bite, visit: Visit): boolean {
  const eaten = new Set(ownLines(visit).flatMap((l) => words(`${l.what} ${l.how?.food ?? ""}`)));
  if (eaten.has("toast") && b.of.some(([food]) => head(food) === "bread")) return true;
  return b.of.some(([food, grams], i) => (i === 0 || grams >= 50) && eaten.has(head(food)));
}

/** The bites that would do, best first. The same day and check give the same order. */
export function ranked(visit: Visit, minutes: number, { refused = [] as string[] } = {}): Bite[] {
  const { short, full } = balance(visit, minutes);
  if (full || !short.length) return [];
  const mine = ownLines(visit);
  const last = mine.at(-1)?.what ?? "";
  const before = new Set(visit.past.slice(-14).flatMap((d) => d.lines.flatMap((l) => words(l.what))));
  const slow = goalOf(visit) === "slow";
  const hour = minutes / 60;
  const score = (b: Bite) => {
    const g = gives(b);
    let n = short.reduce((sum, what: Nutrient, i) => sum + Math.min(1, g[what] / ENOUGH[what]) * (4 / (i + 1)), 0);
    if (slow) n += Math.min(1, (g.green + g.fiber * 20) / 100) * 4;
    if (goesOn(b, last) || b.with?.some((w) => words(last).includes(head(w)))) n += 1.5;
    if (before.has(head(b.of[0]![0]))) n += 0.2;
    return n;
  };
  return BITES
    .filter((b) => {
      const [from, to] = b.hours ?? [0, 24];
      return hour >= from && hour < to && safeBite(b, visit.profile)
        && !hadAlready(b, visit) && !refused.includes(b.name) && !(visit.bites ?? []).includes(b.name)
        && (!slow || gives(b).energy <= LIGHT);
    })
    .map((b) => ({ b, n: score(b), tie: hash(`${visit.day} ${b.name}`) }))
    .sort((a, b) => b.n - a.n || a.tie - b.tie)
    .map((x) => x.b);
}

export const nextBite = (visit: Visit, minutes: number, options?: { refused?: string[] }) => ranked(visit, minutes, options)[0] ?? null;
export const biteNamed = (name: string) => BITES.find((b) => b.name === name) ?? null;
