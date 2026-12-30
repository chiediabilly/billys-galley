// What the day is short of, against an ordinary adult's day for this hour. Hidden: nothing here is ever shown.
// EU reference intakes (Reg. 1169/2011 annex XIII): 2000 kcal, protein 50 g, carbs 260 g, fat 70 g. EFSA fiber: 25 g.
import { dayGone, isEating, ownLines } from "./tally";
import type { Line, Visit } from "./store";

export type Nutrient = "protein" | "fiber" | "green" | "fat" | "carbs" | "energy";

export const GREEN_FOOD = /\b(salad|vegetables?|veggies?|greens|spinach|broccoli|tomato(es)?|carrots?|peppers?|zucchini|cucumber|lettuce|kale|peas|avocado|apples?|bananas?|oranges?|pears?|peach(es)?|grapes|melon|fruit|berr(y|ies)|strawberr(y|ies)|blueberr(y|ies)|kiwis?|mandarins?|plums?|minestrone)\b/i;

const green = (l: Line) =>
  ["vegetables", "salad", "fruit"].includes(l.how?.kind ?? "")
  || [l.what, l.how?.food ?? "", ...(l.how?.parts ?? []).map((p) => p.food), ...(l.how?.with ?? []).map((p) => p.food)].some((s) => GREEN_FOOD.test(s));

export function balance(visit: Visit, minutes: number): { short: Nutrient[]; full: boolean; empty?: boolean; low?: boolean } {
  const lines = ownLines(visit);
  const sum = (k: "kcal" | "protein" | "carbs" | "fat" | "fiber") => lines.reduce((n, l) => n + (l[k] ?? 0), 0);
  const day = dayGone(minutes);
  // In this order when two are as short as each other: what fills them first.
  const have: [Nutrient, number][] = [
    ["protein", sum("protein") / (50 * day)], ["energy", sum("kcal") / (2000 * day)],
    ["green", lines.filter(green).length / 2], ["fiber", sum("fiber") / (25 * day)],
    ["carbs", sum("carbs") / (260 * day)], ["fat", sum("fat") / (70 * day)],
  ];
  const short = have.filter(([, got]) => got < 0.8).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const full = sum("kcal") >= 2000;
  // Running empty: protein and something to run on come before anything green.
  const low = sum("kcal") < 2000 * day * 0.35; // on fumes, as the tally says it: dinner has to be a real one
  if (sum("kcal") >= 2000 * day * 0.3) return { short, full, ...(low ? { low } : {}) };
  const first = (["protein", "energy"] as const).filter((n) => short.includes(n));
  return { short: [...first, ...short.filter((n) => n !== "protein" && n !== "energy")], full, ...(low ? { low } : {}), empty: true };
}

const UNCOUNTED = 300; // something eaten that the table does not know: still not nothing
const eatenOf = (visit: Visit) => ownLines(visit).reduce((n, l) => n + (l.kcal ?? (isEating(l) ? UNCOUNTED : 0)), 0);
/** In tenths, one only when the day is full: how much more he orders goes by this. Never said, never shown. */
export function tenthsOf(visit: Visit, minutes: number): number {
  if (balance(visit, minutes).full) return 1;
  return Math.min(0.9, Math.round((eatenOf(visit) / 2000) * 10) / 10); // done is when the day is full, not nearly
}

// The shares that can be said, and what the pot is filled to.
const SHARES = [0, 1 / 6, 0.2, 0.25, 1 / 3, 0.4, 0.5, 0.6, 2 / 3, 0.75, 0.8, 0.9];
const ABOUT = 50; // as far over the count as «about» goes
/** How much of an ordinary day is in, as it is said and shown: never a bigger share than was eaten. */
export function partOf(visit: Visit, minutes: number): number {
  if (balance(visit, minutes).full) return 1;
  const eaten = eatenOf(visit);
  return SHARES.findLast((share) => share * 2000 <= eaten + ABOUT)!;
}
