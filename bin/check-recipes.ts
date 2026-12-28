// Every recipe: its foods in the table, its plate inside 400 to 950 kcal, its temperatures.
import { checkRecipes, figures, RECIPES } from "../lib/recipes";

if (process.argv.includes("--plates")) {
  for (const r of RECIPES) {
    const f = figures(r);
    console.log(`${r.name} | ${r.minutes} min | ${Math.round(f.kcal)} kcal | protein ${Math.round(f.protein)} | green ${Math.round(f.green)} g`);
  }
}
const problems = checkRecipes();
for (const p of problems) console.error(p);
console.log(`${RECIPES.length} recipes, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
