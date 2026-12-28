// data/house.json: every survey name it points to is in data/foods.json, and every usual portion is a sane one for its kind.
// bun bin/check-house.ts
import table from "../data/foods.json";
import house from "../data/house.json";

type Entry = { name: string; kind?: string; usda?: string; source?: string; per100?: { kcal: number }; portions: Record<string, number> };
// Calories in the usual portion (a serving, else a piece), lowest and highest a cook would believe.
export const BOUNDS: Record<string, [number, number]> = {
  pasta: [200, 800], "rice dish": [150, 800], soup: [5, 550], sandwich: [150, 1050], meat: [40, 750], fish: [30, 500],
  vegetables: [5, 450], salad: [20, 650], fruit: [10, 350], bread: [40, 500], sweet: [10, 650], snack: [20, 450],
  drink: [0, 500], cheese: [30, 450], "egg dish": [50, 450], sauce: [0, 300], other: [20, 900],
};

export function wrong(e: Entry, survey: Map<string, number>, kind = e.kind): string | null {
  if (e.usda ? !survey.has(e.usda) : !e.source) return `«${e.usda ?? "no source"}»`;
  const bounds = BOUNDS[kind ?? ""];
  if (!bounds) return `no kind «${kind ?? ""}»`;
  const grams = e.portions.serving ?? e.portions.piece;
  if (grams === undefined) return "no usual portion";
  const kcal = Math.round(((e.per100?.kcal ?? survey.get(e.usda!)!) * grams) / 100);
  return kcal < bounds[0] || kcal > bounds[1] ? `${kcal} a portion, a ${kind} is ${bounds[0]} to ${bounds[1]}` : null;
}

if (import.meta.main) {
  // The first of a name wins, as when the table is read.
  const survey = new Map((table as { name: string; per100: { kcal: number } }[]).map((e) => [e.name, e.per100.kcal] as const).reverse());
  const all: [Entry, string | undefined][] = [
    ...(house.foods as Entry[]).map((e) => [e, e.kind] as [Entry, string | undefined]),
    ...Object.entries(house.kinds as Record<string, Entry>).map(([kind, e]) => [e, kind] as [Entry, string]),
  ];
  let bad = 0;
  for (const [e, kind] of all) {
    const why = wrong(e, survey, kind);
    if (why) { bad++; console.log(`${e.name}: ${why}`); }
  }
  console.log(`${all.length} entries, ${bad} wrong`);
  if (bad) process.exit(1);
}
