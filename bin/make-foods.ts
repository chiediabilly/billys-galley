// Turns the USDA survey file (FoodData Central, FNDDS, public domain) into data/foods.json.
//   bun bin/make-foods.ts path/to/surveyDownload.json
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Entry } from "../lib/foods";

const NUTRIENTS = { kcal: "208", protein: "203", carbs: "205", fat: "204" } as const;
const FIBER = "291"; // taken where the survey gives it; a food is never dropped for lacking it
const UNITS: Record<string, string> = {
  slice: "slice", piece: "piece", tablespoon: "tbsp", teaspoon: "tsp", cup: "cup", glass: "glass", bowl: "bowl", plate: "plate",
  handful: "handful", serving: "serving",
};
const SIZES = ["extra small", "extra large", "small", "medium", "large", "regular", "thin", "thick", "miniature", "mini", "jumbo"];
const UNSPECIFIED = /,?\s*\b(?:nfs|ns as to [^,]*|not specified[^,]*|no added [^,]*)\b/gi;

// «1 medium slice» is a slice; «1 egg» and «1 medium» are pieces. A plain or middle one beats a thin or a big one.
function portions(list: any[], name: string): Record<string, number> {
  const best: Record<string, { rank: number; grams: number }> = {};
  const keep = (unit: string, rank: number, grams: number) => {
    if (!best[unit] || rank < best[unit]!.rank) best[unit] = { rank, grams };
  };
  for (const p of list ?? []) {
    const said = String(p?.portionDescription ?? "").toLowerCase();
    const grams = Number(p?.gramWeight);
    if (!(grams > 0)) continue;
    if (said.startsWith("quantity not specified")) { keep("serving", 0, grams); continue; }
    let rest = said.match(/^1\s+(.+)$/)?.[1];
    if (!rest) continue;
    const size = SIZES.find((s) => rest!.startsWith(s));
    if (size) rest = rest.slice(size.length).replace(/^[\s,]+/, "");
    const rank = !size || size === "medium" || size === "regular" ? 1 : 2;
    const word = rest.match(/^[a-z]+/)?.[0] ?? "";
    const extra = rest.length > word.length ? 0.5 : 0; // «1 cup» before «1 cup, diced»
    if (Object.hasOwn(UNITS, word)) keep(UNITS[word]!, rank + extra, grams);
    else if (!word || name.includes(word.replace(/s$/, ""))) keep("piece", rank + extra, grams);
  }
  return Object.fromEntries(Object.entries(best).map(([unit, b]) => [unit, b.grams]));
}

export function makeFoods(survey: { SurveyFoods: any[] }): Entry[] {
  const made = survey.SurveyFoods.flatMap((food) => {
    const full = String(food?.description ?? "").toLowerCase().trim();
    const per = Object.fromEntries(Object.entries(NUTRIENTS).map(([key, number]) =>
      [key, Number(food?.foodNutrients?.find((n: any) => String(n?.nutrient?.number) === number)?.amount)]));
    if (!full || !Object.values(per).every(Number.isFinite)) return [];
    const fiber = Number(food?.foodNutrients?.find((n: any) => String(n?.nutrient?.number) === FIBER)?.amount);
    if (Number.isFinite(fiber)) per.fiber = fiber;
    const name = full.replace(UNSPECIFIED, "").replace(/^[\s,]+|[\s,]+$/g, "");
    const generic = name !== full || !full.includes(",");
    // «cheese, cheddar» is also asked for as «cheddar cheese».
    const [head, ...tail] = name.split(", ");
    const also = tail.length === 1 ? [`${tail[0]} ${head}`] : [];
    return [{ generic, entry: { name, also, per100: per as Entry["per100"], portions: portions(food.foodPortions, full) } }];
  });
  // Generic first, then the shortest names.
  return made.sort((a, b) => Number(b.generic) - Number(a.generic) || a.entry.name.length - b.entry.name.length).map((m) => m.entry);
}

if (import.meta.main) {
  const from = process.argv[2];
  if (!from) throw new Error("usage: bun bin/make-foods.ts <survey.json>");
  const table = makeFoods(await Bun.file(from).json());
  const folder = join(import.meta.dir, "..", "data");
  mkdirSync(folder, { recursive: true });
  await Bun.write(join(folder, "foods.json"), JSON.stringify(table));
  console.log(`${table.length} foods in data/foods.json`);
}
