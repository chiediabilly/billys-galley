// How much, in what anybody has on them: a count for what comes in pieces, a hand or the kitchen drawer for the
// rest. Worked out from grams, never by the model. The grams themselves are never said.

type Unit = "piece" | "slice" | "can" | "pot" | "square" // counted, said as figures
  | "fist" | "palm" | "handful" | "thumb" | "cupped hand" | "spoonful" | "glass" | "mug"; // said in words
type Rule = {
  unit: Unit;
  one: number; // grams in one
  usual: number; // how many of them somebody eats
  min: number; max: number; step: number;
};
const FIGURES: Unit[] = ["piece", "slice", "can", "pot", "square"];
const HALVES: Unit[] = ["fist", "palm", "handful", "glass", "mug"];
const rule = (unit: Unit, one: number, usual: number, min: number, max: number, step = HALVES.includes(unit) ? 0.5 : 1): Rule =>
  ({ unit, one, usual, min, max, step });

// Looked up by the end of the name first («peanut butter crackers» are crackers), then anywhere in it.
const RULES: [string, Rule][] = [
  ["string cheese", rule("piece", 28, 1, 1, 2)],
  ["cottage cheese|ricotta|cream cheese", rule("fist", 150, 1, 0.5, 1.5)],
  ["mozzarella|burrata|feta", rule("fist", 80, 1, 0.5, 1.5)],
  ["cheese|cheddar|parmigiano|parmesan|pecorino|gorgonzola|brie|gouda|swiss|provolone|asiago|fontina|emmental", rule("fist", 70, 0.5, 0.5, 1)],
  ["rice cakes?", rule("piece", 10, 2, 1, 3)],
  ["crackers?|crisps?bread|taralli", rule("piece", 3, 10, 4, 14, 2)],
  ["grissini|breadsticks?", rule("piece", 7, 4, 2, 6)],
  ["pretzels?|chips|popcorn|nachos|crisps", rule("handful", 30, 1, 0.5, 2)],
  ["peanut butter|almond butter|nut butter|tahini", rule("thumb", 28, 1, 1, 2)],
  ["butter", rule("thumb", 12, 1, 1, 1)],
  ["chia seeds?|chia", rule("spoonful", 15, 1, 1, 2)],
  ["nutella|jam|jelly|marmalade|honey|syrup|pesto|mayo|mayonnaise|ketchup|mustard|dressing|sauce|salsa|sour cream|olive oil|oil|vinegar|relish|gravy", rule("spoonful", 15, 1, 1, 2)],
  ["hummus|guacamole|tzatziki", rule("spoonful", 20, 3, 2, 5)],
  ["eggs?", rule("piece", 50, 2, 1, 3)],
  ["omelette|omelet|frittata", rule("palm", 120, 1, 0.5, 1.5)],
  ["burgers?|hamburgers?|cheeseburgers?|sandwich|sandwiches|wraps?|burritos?|hot dogs?|subs?|paninos?|calzone|kebabs?|bagels?|croissants?|muffins?|donuts?|doughnuts?|piadinas?|pitas?|buns?|rolls?|naan", rule("piece", 150, 1, 0.5, 1, 0.5)],
  ["quesadillas?", rule("piece", 100, 1, 0.5, 1, 0.5)],
  ["tacos?|pancakes?|waffles?|crepes?|tortillas?|empanadas?", rule("piece", 60, 2, 1, 3)],
  ["meatballs?", rule("piece", 40, 4, 2, 6)],
  ["dumplings?|sushi|nuggets?|falafels?|ravioli|pierogi", rule("piece", 28, 6, 3, 8)],
  ["sausages?|franks?|wings?", rule("piece", 70, 2, 1, 3)],
  ["pizza", rule("slice", 110, 2, 1, 3)],
  ["lasagna|lasagne|moussaka|parmigiana", rule("fist", 200, 1, 0.5, 2)],
  ["cake|pie|panettone|pandoro|tart|cheesecake|quiche|banana bread", rule("slice", 90, 1, 1, 1)],
  ["toast|bread|focaccia|baguette|ciabatta|loaf", rule("slice", 32, 2, 1, 3)],
  ["smoked salmon", rule("slice", 20, 3, 2, 4)],
  ["bacon|pancetta", rule("slice", 10, 3, 2, 5)],
  ["salami|salame|prosciutto|speck|coppa|bresaola|pepperoni", rule("slice", 11, 4, 2, 6)],
  ["ham|mortadella|bologna|sliced turkey|roast beef|cold cuts|deli meat|pastrami", rule("slice", 20, 3, 2, 5)],
  ["tuna", rule("can", 100, 1, 1, 1)],
  ["sardines?|anchov(?:y|ies)", rule("piece", 25, 3, 2, 5)],
  ["yogh?o?urts?|skyr|puddings?", rule("pot", 150, 1, 1, 2)],
  ["avocados?", rule("piece", 140, 0.5, 0.5, 1, 0.5)],
  ["cherry tomatoes|cherry tomato|grape tomatoes", rule("piece", 15, 10, 6, 14, 2)],
  ["tomato(?:es)?", rule("piece", 120, 1, 1, 2)],
  ["apples?|pears?|oranges?|peach(?:es)?|nectarines?|mangos?|mangoes|bananas?|grapefruits?", rule("piece", 150, 1, 1, 1)],
  ["kiwis?|plums?|mandarins?|tangerines?|clementines?|figs?", rule("piece", 80, 2, 1, 3)],
  ["melon|watermelon|cantaloupe|pineapple", rule("slice", 100, 2, 1, 3)],
  ["grapes|berries|strawberr(?:y|ies)|blueberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies)|cherr(?:y|ies)|fruit", rule("cupped hand", 90, 1, 1, 2)],
  ["dried apricots?|prunes?", rule("piece", 8, 5, 3, 7)],
  ["dates?", rule("piece", 13, 3, 2, 4)],
  ["pickles?|gherkins?", rule("piece", 60, 1, 1, 2)],
  ["bell peppers?|bell pepper strips", rule("piece", 150, 1, 1, 1)],
  ["baked potato(?:es)?|potato(?:es)?", rule("piece", 180, 1, 1, 2)],
  ["fries|olives|granola|nuts|almonds?|walnuts?|cashews?|pistachios?|peanuts?|hazelnuts?|pecans?|seeds?|trail mix|raisins|candy|gummies|m&ms", rule("handful", 30, 1, 0.5, 2)],
  ["cookies|cookie|biscuits?|brownies?", rule("piece", 20, 2, 1, 3)],
  ["chocolate", rule("square", 10, 2, 1, 4)],
  ["ice cream|gelato|sorbet", rule("fist", 130, 1, 0.5, 1)],
  ["spinach|arugula|lettuce", rule("fist", 40, 2, 1, 3)],
  ["salad|slaw|coleslaw", rule("fist", 110, 2, 1, 3)],
  ["oats|oatmeal|porridge", rule("fist", 200, 1, 0.5, 1.5)],
  ["cereal|muesli|corn ?flakes", rule("fist", 40, 1, 0.5, 2)],
  ["soup|minestrone|broth|ramen|stew|chili|chowder", rule("mug", 270, 1, 0.5, 2)],
  ["milk|kefir|juice|smoothies?|shakes?|milkshakes?|water|soda|coke|cola|lemonade|beers?|wine", rule("glass", 240, 1, 0.5, 1)],
  ["coffee|tea|cappuccino|latte|cocoa", rule("mug", 240, 1, 1, 1)],
  ["chicken|turkey|beef|steaks?|pork|pork chops?|lamb|veal|fish|salmon|cod|shrimps?|prawns?|tofu|tempeh|meat|meatloaf|ribs|duck", rule("palm", 100, 1, 0.5, 2)],
  ["rice|pasta|spaghetti|penne|macaroni|noodles?|gnocchi|risotto|couscous|quinoa|polenta|beans|lentils|chickpeas|curry|leftovers|mac and cheese|stir.?fry|tortellini|lasagnette", rule("fist", 150, 1, 0.5, 2)],
  ["edamame|peas|broccoli|carrots?|carrot sticks|cucumbers?|cucumber slices|zucchini|cauliflower|cabbage|kale|celery|green beans|asparagus|eggplant|mushrooms?|corn|vegetables?|veggies|greens|peppers?", rule("fist", 120, 1, 0.5, 2)],
];
const LOOKS = RULES.map(([s, r]) => ({ end: new RegExp(`\\b(?:${s})$`, "i"), any: new RegExp(`\\b(?:${s})\\b`, "i"), r }));
// Known only by its sort, or not at all.
const BY_KIND: Record<string, Rule> = {
  meat: rule("palm", 100, 1, 0.5, 2), fish: rule("palm", 100, 1, 0.5, 2), cheese: rule("fist", 70, 0.5, 0.5, 1),
  sandwich: rule("piece", 150, 1, 0.5, 1, 0.5), bread: rule("slice", 40, 2, 1, 3), snack: rule("handful", 30, 1, 0.5, 2),
  sweet: rule("fist", 100, 0.5, 0.5, 1), drink: rule("glass", 240, 1, 0.5, 1), soup: rule("mug", 270, 1, 0.5, 2),
  sauce: rule("spoonful", 15, 1, 1, 2), fruit: rule("cupped hand", 90, 1, 1, 2), salad: rule("fist", 110, 2, 1, 3),
};
const ANYTHING = rule("fist", 150, 1, 0.5, 2);

function ruleFor(name: string, kind?: string): Rule {
  const main = name.toLowerCase().split(/\s+(?:with|in|on|from)\s+/)[0]!.trim();
  // The longest name that fits the end is the food: «cherry tomatoes» before «tomatoes».
  const best = (key: "end" | "any") => LOOKS
    .flatMap(({ r, ...l }) => { const m = main.match(l[key]); return m ? [{ r, n: m[0].length }] : []; })
    .sort((a, b) => b.n - a.n)[0]?.r;
  return best("end") ?? best("any") ?? BY_KIND[kind ?? ""] ?? ANYTHING;
}

const singular = (s: string) => s
  .replace(/\b(cook|brown|smooth|p)ies$/i, "$1ie").replace(/ies$/i, "y")
  .replace(/(ch|sh|ss|x|tomato|potato|mango)es$/i, "$1").replace(/([^sui])s$/i, "$1");
const plural = (s: string) => {
  const one = singular(s);
  if (/(sushi|sashimi|ravioli|falafel|grissini|taralli|string cheese|naan)$/i.test(one)) return one;
  return /[^aeiou]y$/i.test(one) ? one.replace(/y$/i, "ies") : /(ch|sh|ss|x|tomato|potato|mango)$/i.test(one) ? `${one}es` : `${one}s`;
};
const an = (s: string) => (/^[aeiou]/i.test(s) ? "an" : "a");
const COUNT = ["no", "one", "two", "three", "four", "five"];

function said(n: number, unit: Unit, food: string): string {
  if (unit === "piece") return n === 0.5 ? `half ${an(singular(food))} ${singular(food)}` : `${n} ${n === 1 ? singular(food) : plural(food)}`;
  if (unit === "slice") food = food.replace(/^sliced /i, "");
  if (FIGURES.includes(unit)) return `${n} ${unit}${n === 1 ? "" : "s"} of ${food}`;
  const whole = Math.floor(n);
  if (n === 0.5) return `half a ${unit} of ${food}`;
  if (n === 1.5) return `a ${unit} and a half of ${food}`;
  return `${whole === 1 ? "a" : COUNT[whole]} ${unit}${whole === 1 ? "" : "s"} of ${food}`;
}

export type Amount = { say: string; grams: number; counted: boolean };
/** So much of this food, as anybody would measure it. `grams` when the table gave them, else what is usual;
 *  `times` more or less of it; `most` is all there is, in pieces;
 *  `as` is the name to say when the food's own is too long. */
export function amountOf(food: string, { grams, times = 1, most, kind, as = food }: { grams?: number; times?: number; most?: number; kind?: string; as?: string } = {}): Amount {
  const r = ruleFor(food, kind);
  const want = (grams === undefined ? r.usual : grams / r.one) * times;
  // Too little cheese for half a fist is a thumb of it.
  if (r.unit === "fist" && r.one <= 80 && want < 0.35) return { say: said(1, "thumb", as), grams: 20, counted: false };
  let n = Math.min(r.max, Math.max(r.min, Math.round(want / r.step) * r.step));
  if (most !== undefined && most > 0 && FIGURES.includes(r.unit) && most < n) n = most < 1 ? 0.5 : Math.floor(most);
  return { say: said(n, r.unit, as), grams: Math.round(n * r.one), counted: FIGURES.includes(r.unit) };
}

export const listed = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

// ---- a dinner plate, for one of them ----
const PIECES: [RegExp, [number, number, number], string][] = [
  [/\btacos?\b/i, [2, 3, 4], ""], [/\bpancakes?\b/i, [2, 3, 4], ""], [/\bpita pizza\b/i, [1, 1, 2], ""],
  [/\bpizza\b/i, [2, 3, 4], " slices"], [/\bquesadillas?\b/i, [1, 1, 2], ""], [/\b(?:hot dogs?|franks)\b/i, [1, 2, 3], ""],
  [/\b(?:burgers?|hamburgers?|burritos?|wraps?|pitas?|sandwich(?:es)?|panin[io]|bagels?)\b/i, [1, 1, 2], ""],
];
const ON_THE_PLATE = /^(?:[a-z-]+ )?(chicken|shrimp|fish|salmon|pork chops?|steak|beef|tofu|sausage|turkey|roast chicken|chicken thighs)\b/i;
/** Small, usual or big, and for how many: «two fists each». */
export function plateful(plate: string, size: "small" | "usual" | "big", people: number): string {
  const i = { small: 0, usual: 1, big: 2 }[size];
  const each = people > 1 ? " each" : "";
  const piece = PIECES.find(([re]) => re.test(plate));
  if (piece) return `${piece[1][i]}${piece[1][i] === 1 ? piece[2].replace(/s$/, "") : piece[2]}${each || (piece[2] ? "" : " for you")}`;
  if (/\bmeatballs?\b/i.test(plate)) return `${[3, 4, 6][i]} meatballs and ${i === 2 ? "two fists" : "a fist"} of the rest${each}`;
  if (/\bsoup and grilled cheese\b/i.test(plate)) return `${i === 2 ? "two mugs and 2 sandwiches" : "a mug and 1 sandwich"}${each}`;
  if (/\beggs?\b.*\btoast\b/i.test(plate)) return `${[1, 2, 3][i]} egg${i ? "s" : ""} and ${[1, 2, 3][i]} slice${i ? "s" : ""}${each}`;
  if (/\b(?:soup|ramen|broth|stew|minestrone)\b/i.test(plate)) return `${["a mug", "two mugs", "two mugs"][i]}${each}`;
  const fists = ["a fist and a half", "two fists", "three fists"][i]!;
  const meat = !/pasta|salad|curry|chili|stir|taco|noodle/i.test(plate) && plate.match(ON_THE_PLATE);
  if (!meat) return `${fists}${each}`;
  const palm = i === 2 ? "a palm and a half" : "a palm";
  return /\b(?:and|with)\b/i.test(plate) ? `${palm} of ${meat[1]!.toLowerCase()} and ${i === 2 ? "two fists" : "a fist"} of the rest${each}` : `${palm}${each}`;
}
/** The same plate as a share of the usual one, which is what a recipe makes for each: what he says and what is bought agree. */
export function helping(plate: string, size: "small" | "usual" | "big"): number {
  const i = { small: 0, usual: 1, big: 2 }[size];
  const share = (n: [number, number, number]) => n[i]! / n[1];
  const piece = PIECES.find(([re]) => re.test(plate));
  if (piece) return share(piece[1]);
  if (/\bmeatballs?\b/i.test(plate)) return share([3, 4, 6]);
  if (/\bsoup and grilled cheese\b/i.test(plate)) return share([1, 1, 2]);
  if (/\beggs?\b.*\btoast\b/i.test(plate)) return share([1, 2, 3]);
  if (/\b(?:soup|ramen|broth|stew|minestrone)\b/i.test(plate)) return share([1, 2, 2]);
  // By hand: a palm stays a palm on a small plate, the fists go down.
  return /^two fists/.test(plateful(plate, "usual", 1)) ? share([1.5, 2, 3]) : share([2, 2, 3]);
}

const IN_HAND: Partial<Record<Unit, number>> = { palm: 100, fist: 150, thumb: 20, "cupped hand": 90 };
/** Grams in a palm, a fist, a thumb or a cupped hand of this food; null for any other unit. */
export function inHand(food: string, unit: string | null): number | null {
  const said = (unit ?? "").toLowerCase().replace(/^cupped hand(?:ful)?s?$/, "cupped hand").replace(/s$/, "") as Unit;
  if (!Object.hasOwn(IN_HAND, said)) return null;
  const r = ruleFor(food);
  return r.unit === said ? r.one : IN_HAND[said]!;
}
