// Dinner from real recipes (data/recipes.json): the filter on every ingredient, the figures from the table,
// what the day is short of, and the recipe as it is shown. No figure here is ever said or shown.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { plainOnly, realAllergy, unreadable } from "./allergens";
import { balance, type Nutrient } from "./balance";
import { brokenRule, unknownAllergies, words, type Rule } from "./billy";
import { openFoods, type Foods } from "./foods";
import type { Dinner, Profile, Visit } from "./store";

export type Ingredient = {
  food: string; // its name in the food table
  as: string; // what is bought
  g: number; // grams as bought, for four
  yld?: number; // counted grams per gram bought: rice swells, meat shrinks
  each?: number; one?: string; // sold by the piece
  slice?: number; cup?: number; tbsp?: number; tsp?: number; ml?: boolean;
};
export type Recipe = { name: string; also?: string[]; minutes: number; pull: string; ingredients: Ingredient[]; steps: string[] };
export type Card = { minutes: number; for: number; buy: string[]; steps: string[] };

const SERVES = 4;
const DATA = join(import.meta.dir, "..", "data");
const json = (name: string) => JSON.parse(readFileSync(join(DATA, name), "utf8"));

const file = json("recipes.json") as { pantry: Record<string, Omit<Ingredient, "g">>; recipes: (Omit<Recipe, "ingredients"> & { use: Record<string, number> })[] };
export const RECIPES: Recipe[] = file.recipes.map(({ use, ...r }) => ({
  ...r,
  ingredients: Object.entries(use).map(([key, g]) => {
    const item = file.pantry[key];
    if (!item) throw new Error(`recipes.json: «${r.name}» uses «${key}», which the pantry does not have`);
    return { ...item, g };
  }),
}));

export { balance, type Nutrient };

// ---- which recipe a plate's name means ----
const key = (name: string) => words(name).filter((w) => !["a", "an", "the", "some"].includes(w)).join(" ");
const BY_NAME = new Map<string, Recipe[]>();
for (const r of RECIPES) BY_NAME.set(key(r.name), [r]); // its own name comes first
for (const r of RECIPES) for (const n of r.also ?? []) BY_NAME.set(key(n), [...(BY_NAME.get(key(n)) ?? []), r]);

export const hasRecipe = (plate: string) => BY_NAME.has(key(plate));
export const recipeNamed = (name: string) => RECIPES.find((r) => r.name === name) ?? null;
/** The recipe for this plate that everybody at the table can have. */
export const matchRecipe = (plate: string, profile: Profile | null) =>
  BY_NAME.get(key(plate))?.find((r) => !recipeRule(r, profile)) ?? null;

// ---- allergies and nevers, on every ingredient ----
// What an ingredient hides is lib/allergens.ts's to know.
const carried = (i: Ingredient) => `${i.as} ${i.food}`;

function textRule(text: string, profile: Profile): Rule | null {
  // Somebody who skips olives still cooks in the oil; an allergy does not.
  const oil = !profile.allergies.some((a) => words(a).includes("olive"));
  return brokenRule(oil ? text.replaceAll("olive oil", "oil") : text, profile);
}

export function recipeRule(recipe: Recipe, profile: Profile | null): Rule | null {
  return profile ? textRule(recipe.ingredients.map(carried).join(" "), profile) : null;
}

// ---- the one gate: whether a plate may appear at this table, anywhere ----
// «within» is the ingredient that breaks the rule. «unsure»: there is an allergy at the table and nobody can say
// what is in this plate, for it has no recipe of ours and is not plain food, or an allergy word is not one he
// knows. Either one keeps it off.
export type Verdict = { rule: Rule | null; within: string | null; unsure?: true };
export const barred = (v: Verdict) => !!v.rule || !!v.unsure;
const inIt = (recipe: Recipe, profile: Profile) => {
  const bad = recipe.ingredients.find((i) => textRule(carried(i), profile));
  return bad ? plain(bad) : null;
};

function judgeRecipes(plate: string, list: Recipe[], profile: Profile | null): Verdict {
  if (!profile) return { rule: null, within: null };
  const named = brokenRule(plate, profile);
  const broken = list.length && list.every((r) => recipeRule(r, profile)) ? list[0]! : null;
  const rule = named ?? (broken ? recipeRule(broken, profile) : null);
  // A word he does not know may be in anything: every plate is unsure, recipes and plain ones too.
  const unsure = unknownAllergies(profile).length > 0
    || (!rule && (unreadable(plate) || (!list.length && !plainOnly(plate))) && profile.allergies.some(realAllergy));
  return { rule, within: broken ? inIt(broken, profile) : null, ...(unsure ? { unsure: true as const } : {}) };
}

export const judge = (plate: string, profile: Profile | null) => judgeRecipes(plate, BY_NAME.get(key(plate)) ?? [], profile);

/** Tonight's ticket: its name, and the recipe written on it. */
export function judgeDinner(dinner: Dinner, profile: Profile | null): Verdict {
  const own = dinner.recipe ? recipeNamed(dinner.recipe) : null;
  const named = judge(dinner.plate, profile);
  return barred(named) || !own ? named : judgeRecipes(dinner.plate, [own], profile);
}

// ---- figures per plate, from the table ----
let table: Foods | null = null;
function foods(): Foods {
  return (table ??= openFoods(json("foods.json"), existsSync(join(DATA, "house.json")) ? json("house.json") : undefined));
}
const VEG = /tomato|salsa|onion|carrot|bell pepper|zucchini|eggplant|mushroom|spinach|broccoli|green beans|peas\b|corn kernels|^corn$|cabbage|cauliflower|kale|lettuce|cucumber|avocado/;
const isVeg = (i: Ingredient) => VEG.test(i.food) && !/corn tortillas/.test(i.as);
const ROUGH = /beans|chickpeas|lentils|quinoa|pumpkin seeds|walnuts|sweet potato/; // counts as fiber until the table has it
export type Figures = { kcal: number; protein: number; carbs: number; fat: number; fiber: number; green: number; rough: number };

export function figures(recipe: Recipe): Figures {
  const sum = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, green: 0, rough: 0 };
  for (const i of recipe.ingredients) {
    const entry = foods().named(i.food);
    if (!entry) continue; // checkRecipes refuses it
    const g = (i.g * (i.yld ?? 1)) / SERVES;
    const per = entry.per100 as typeof entry.per100 & { fiber?: number };
    for (const k of ["kcal", "protein", "carbs", "fat"] as const) sum[k] += (per[k] * g) / 100;
    sum.fiber += ((per.fiber ?? 0) * g) / 100;
    if (isVeg(i)) sum.green += g;
    if (ROUGH.test(i.food)) sum.rough += g;
  }
  return sum;
}
const FIGURES = new Map<Recipe, Figures>();
const figured = (r: Recipe) => FIGURES.get(r) ?? (FIGURES.set(r, figures(r)), FIGURES.get(r)!);

// ---- what the day is short of: lib/balance.ts ----
const supplies: Record<Nutrient, (f: Figures) => number> = {
  protein: (f) => f.protein / 35, fiber: (f) => (f.fiber ? f.fiber / 10 : (f.green + f.rough) / 300),
  green: (f) => f.green / 200, fat: (f) => f.fat / 30, carbs: (f) => f.carbs / 80, energy: (f) => f.kcal / 700,
};

/** How well this plate fills what is short, worst first. Past a full day, the lighter one wins. */
export function score(recipe: Recipe, { short, full, low }: ReturnType<typeof balance>): number {
  const f = figured(recipe);
  const fills = short.reduce((n, what, i) => n + Math.min(1, supplies[what](f)) * (4 / (i + 1)), 0);
  // On fumes, dinner has to fill them: meat on it, or beans in quantity.
  const hearty = low ? Math.min(1, f.protein / 40) * 3 + Math.min(1, f.kcal / 700) : 0;
  return full ? fills - f.kcal / 300 : fills + hearty;
}

export const greenPlate = (recipe: Recipe) => figured(recipe).green >= 150;

const PROTEIN = /chicken|beef|turkey|pork|sausage|bacon|salmon|fish|shrimp|tuna|tofu|beans, from|chickpeas|lentils|^egg$/;
const plain = (i: Ingredient) => i.as.split(",")[0]!.replace(/^(frozen|canned|plain|dry|peeled|firm|boneless) /, "");
const top = (r: Recipe, pick: (i: Ingredient) => boolean) =>
  r.ingredients.filter(pick).sort((a, b) => b.g - a.g).slice(0, 2).map(plain);

/** Why this plate, said as food. Null when there is nothing true to say. */
export function whyFor(recipe: Recipe, { short }: ReturnType<typeof balance>): string | null {
  for (const what of short) {
    const [said, names] =
      what === "green" ? ["No greens on you all day", top(recipe, (i) => isVeg(i) && !/onion|salsa/.test(i.food))]
      : what === "fiber" ? ["Nothin' with any fight in it all day", top(recipe, (i) => ROUGH.test(i.food))]
      : what === "protein" ? ["Not much that sticks to your ribs today", top(recipe, (i) => PROTEIN.test(i.food))]
      : what === "energy" ? ["You've been runnin' on fumes", top(recipe, (i) => !isVeg(i) && PROTEIN.test(i.food))]
      : ["", []];
    if (names.length) return `${said}, so there's ${names.join(" and ")} in it.`;
  }
  return null;
}

// ---- the recipe as it is shown ----
const QUARTERS = ["", "¼", "½", "¾"];
function measure(n: number, step: 4 | 2 | 1): string {
  const q = Math.max(1, Math.round(n * step)) * (4 / step);
  return `${Math.floor(q / 4) || ""}${QUARTERS[q % 4]}`;
}
const counted = (n: number, unit: string) => `${n > 1 ? `${unit}s` : unit}`;

export function amount(i: Ingredient, people: number): string {
  const g = (i.g * people) / SERVES;
  if (i.each) {
    const step = i.one === "egg" || i.one === "garlic clove" || /bun|tortilla|pita|hot dog|sausage/.test(i.one!) ? 1 : 2;
    const n = Math.max(step === 1 ? 1 : 0.5, Math.round((g / i.each) * step) / step);
    return `${measure(n, step)} ${n > 1 ? i.as : i.one}`;
  }
  if (i.slice) {
    const n = Math.max(1, Math.round(g / i.slice));
    return `${n} ${counted(n, "slice")} ${i.as}`;
  }
  if (i.tsp) return `${measure(g / i.tsp, 2)} tsp ${i.as}`;
  if (i.tbsp) return `${measure(g / i.tbsp, 2)} tbsp ${i.as}`;
  const step = g < 100 ? 5 : 10;
  const metric = Math.max(5, Math.round(g / step) * step);
  const unit = i.ml ? "ml" : "g";
  const said = metric >= 1000 ? `${Math.round(metric / 100) / 10} ${i.ml ? "l" : "kg"}` : `${metric} ${unit}`;
  const cups = i.cup ? g / i.cup : 0;
  return `${said} ${i.as}${cups >= 0.25 ? ` (${measure(cups, 4)} ${counted(Math.round(cups * 4) / 4, "cup")})` : ""}`;
}

const PEOPLE = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** The steps for so many people: «{One patty|N patties}» is one thing for one, and as many as they are for more. */
export const stepsFor = (recipe: Recipe, people: number) => recipe.steps.map((step) => step
  .replace(/\{([^|}]*)\|([^}]*)\}/g, (_, one: string, many: string) => (people === 1 ? one : many.replace(/\bN\b/, PEOPLE[people] ?? String(people))))
  .replace(/^[a-z]/, (c) => c.toUpperCase()));

/** `share` is how big each plate is beside the usual one: what is bought and the steps go with it. */
export function cardFor(dinner: Dinner, profile: Profile | null, share = 1): Card | null {
  const recipe = dinner.recipe ? recipeNamed(dinner.recipe) : null;
  if (!recipe || recipeRule(recipe, profile)) return null;
  const people = profile?.table.length || 1;
  return { minutes: recipe.minutes, for: people, buy: recipe.ingredients.map((i) => amount(i, people * share)), steps: stepsFor(recipe, Math.max(1, Math.round(people * share))) };
}

// ---- «what do I need?», «how do I make it?» ----
const ASKED = /^(?:(?:hey|ok|okay|so|billy|um|and)[\s,]+)*(?:(what do (?:i|we) need(?: (?:for (?:it|that|this|dinner|tonight)|to (?:buy|make it|make that)))?)|(how do (?:i|we) (?:make|cook) (?:it|that|this|dinner)|(?:what(?:'|’)?s|give me|show me|gimme) the recipe))(?:[\s,]+(?:billy|tonight))?[\s?.!]*$/i;
export function recipeQuestion(text: string): "need" | "how" | null {
  const m = text.trim().match(ASKED);
  return m ? (m[1] ? "need" : "how") : null;
}

/** One line out of the card. The rest is on the rail. */
export function answerFrom(card: Card, asked: "need" | "how"): string {
  if (asked === "how") return `${card.minutes} minutes. First: ${card.steps[0]}`;
  const bought = card.buy.map((b) => b.replace(/ \([^)]*\)$/, ""));
  let n = bought.length;
  const line = () => `For ${card.for}: ${bought.slice(0, n).join(", ")}${n < bought.length ? " and the rest, right here" : ""}.`;
  while (n > 1 && line().length > 140) n--;
  return line();
}

// ---- the check on the file (bin/check-recipes.ts) ----
const TEMPS: [RegExp, string, string][] = [
  [/chicken|turkey/, "165°F", "poultry"], [/ground beef|sausage/, "160°F", "ground meat"],
  [/salmon|\bfish\b|shrimp|pork chop/, "145°F", "fish or a chop"],
];

export function checkRecipes(list: Recipe[] = RECIPES): string[] {
  const out: string[] = [];
  for (const r of list) {
    const bad = (why: string) => out.push(`${r.name}: ${why}`);
    for (const i of r.ingredients) if (!foods().named(i.food)) bad(`«${i.food}» is not in the table`);
    const { kcal } = figures(r);
    if (kcal < 400 || kcal > 950) bad(`${Math.round(kcal)} kcal a plate, outside 400 to 950`);
    if (r.steps.length < 3 || r.steps.length > 6) bad("3 to 6 steps");
    const steps = r.steps.join(" ");
    for (const [re, temp, what] of TEMPS) {
      if (r.ingredients.some((i) => re.test(i.food)) && !steps.includes(temp)) bad(`no ${temp} temperature for the ${what}`);
    }
    if (/(cold|frozen|leftover) rice|rice from/i.test(steps) && !steps.includes("165°F")) bad("no temperature for the reheated rice");
  }
  return out;
}
