// Every survey name data/house.json points to must be in data/foods.json: bun bin/check-house.ts
import table from "../data/foods.json";
import house from "../data/house.json";

const names = new Set((table as { name: string }[]).map((e) => e.name));
const all = [...house.foods, ...Object.values(house.kinds)] as { name: string; usda?: string; source?: string }[];
const bad = all.filter((e) => (e.usda ? !names.has(e.usda) : !e.source));
for (const e of bad) console.log(`${e.name}: «${e.usda ?? "no source"}»`);
console.log(`${all.length} entries, ${bad.length} wrong`);
if (bad.length) process.exit(1);
