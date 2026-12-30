// The arithmetic. The model only says what was eaten and how much; every number comes from the table here.
import { words } from "./words";

export type Size = "small" | "normal" | "large";
// Food the tables do not know is counted as a normal plate of its kind.
export const KINDS = ["pasta", "rice dish", "soup", "sandwich", "meat", "fish", "vegetables", "salad", "fruit", "bread", "sweet", "snack", "drink", "cheese", "egg dish", "other"] as const;
export type Kind = (typeof KINDS)[number];
// `told`: the parts came from their own correction, so they beat the name of a set dish.
// `with`: what was put in or on it, weighed in grams; `per`: once for each one of the main thing.
// The counter's figures for this reading (lib/counter.ts): for `per` of the amount, scaled from there.
export type Figured = { grams: number; kcal: number; protein: number; carbs: number; fat: number };
export type How = { figured?: Figured & { fiber: number; per: number }; food: string; amount: number | null; unit: string | null; size: Size | null; parts?: How[]; kind?: Kind; told?: true; with?: How[]; per?: boolean };
export type Entry = {
  name: string; also?: string[];
  per100: { kcal: number; protein: number; carbs: number; fat: number; fiber?: number };
  portions: Record<string, number>; // grams in one of them
  house?: true; dish?: boolean; kind?: string;
};
// Our own layer over the survey: the names people say, the portions they mean, the numbers from the survey or a named source.
export type HouseEntry = { name: string; also?: string[]; usda?: string; per100?: Entry["per100"]; source?: string; portions: Record<string, number>; dish?: boolean; kind?: string };
export type House = { foods: HouseEntry[]; kinds: Record<string, HouseEntry> };
export type Count = { kcal: number; protein: number; carbs: number; fat: number; fiber: number; counted: string };

export const MOST_PARTS = 6;
const MOST_GRAMS = 5000;
const SIZES: Record<Size, number> = { small: 0.7, normal: 1, large: 1.4 };
// Grams in a slice of something known only by its kind.
const SLICE: Partial<Record<Kind, number>> = { bread: 40, sweet: 60, meat: 25, cheese: 20 };
// What a mouthful of anything weighs: never a plate of it, whatever the food.
const SMALL_GRAMS: Record<string, number> = { forkful: 20, mouthful: 25, sip: 20, nibble: 10, splash: 30, drizzle: 10, dollop: 30, crumb: 2 };
const MEASURES = new Set(["piece", "slice", "scoop", "bite", "bit", "serving", "glass", "bowl", "plate", "cup", "tbsp", "tsp", "handful", "bar", ...Object.keys(SMALL_GRAMS)]);
// What one container holds when the food does not say.
const CONTAINERS: Record<string, number> = { bottle: 500, can: 330, pint: 473, shot: 40, jar: 350, tub: 400, pot: 400, box: 300, pack: 150, bag: 150, carton: 500, loaf: 400, bucket: 800 };
// A name nobody has still says what sort of thing it is by its last word: never a whole plate of it.
const LAST_WORD: [string, string[]][] = [
  ["drink", words("juice tea coffee soda drink water cocktail wine beer smoothie latte lemonade cider punch tonic cola nectar brew")],
  ["sauce", words("sauce dip dressing spread gravy syrup relish chutney vinaigrette aioli mayo glaze")],
  ["fruit", words("berry fruit melon plum fig date guava lychee")],
  ["vegetables", words("greens vegetable veggie sprout squash pepper bean radish turnip chard")],
];
const DRINK_NAMES = words("coffee latte espresso tea juice drink soda cola beer wine milk smoothie shake water lemonade kefir cocktail");
const WEIGHTS: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, ml: 1, l: 1000 };
const UNITS: Record<string, string> = {
  tin: "can", packet: "pack", package: "pack", loave: "loaf", square: "piece", slab: "piece", hunk: "piece", chunk: "piece",
  gram: "g", gr: "g", kilo: "kg", kilogram: "kg", ounce: "oz", pound: "lb", milliliter: "ml", millilitre: "ml", liter: "l", litre: "l",
  tablespoon: "tbsp", teaspoon: "tsp", spoon: "tbsp", spoonful: "tbsp", portion: "serving", helping: "serving",
  mug: "cup", pc: "piece", whole: "piece", item: "piece", fette: "slice", fetta: "slice",
};

// Italian names, and what the table may call them. The first that is there wins.
const ITALIAN: [string, string[]][] = [
  ["prosciutto crudo", ["prosciutto", "ham prosciutto"]], ["prosciutto cotto", ["ham"]], ["salame", ["salami"]],
  ["mortadella", ["mortadella", "bologna"]], ["bresaola", ["bresaola", "beef dried"]], ["coppa", ["coppa", "salami"]],
  ["piadina", ["piadina", "flatbread", "tortilla"]], ["gelato", ["gelato", "ice cream"]], ["focaccia", ["focaccia", "bread focaccia"]],
  ["grissini", ["grissini", "breadsticks"]], ["ragu", ["ragu", "meat sauce", "spaghetti sauce with meat"]],
  ["parmigiano reggiano", ["parmesan cheese", "cheese parmesan"]], ["parmigiano", ["parmesan cheese", "cheese parmesan"]],
  ["grana", ["parmesan cheese", "cheese parmesan"]], ["pane", ["bread"]], ["latte", ["latte", "milk"]], ["uova", ["egg"]], ["uovo", ["egg"]],
];
// Words that dress a food up without making it another one.
const DRESSING = words("a an the of some my fresh sliced smoked grilled roasted toasted cooked plain regular homemade italian cold hot little piece thick thin big small large whole leftover");

// What makes a name two foods, or says what comes beside the first one.
const JOINED = /[,&+]|\b(?:and|plus|with|con)\b/i;
const BESIDE = /[,&+]|\b(?:and|plus|with|con|of|in|on)\b/i;
const AS_WELL = words("raw cooked plain whole fresh regular"); // the only extra words in a survey name that change nothing
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const key = (list: string[]) => [...list].sort().join(" ");
const unitOf = (unit: string | null) => {
  if (!unit) return null;
  const one = words(unit)[0] ?? "";
  return Object.hasOwn(UNITS, one) ? UNITS[one]! : one || null;
};

// «Stracchino cheese» is the stracchino: a food of ours said with the general word for its kind behind it.
// The kind it has to be, and the ones that would be something else said that way («grape fruit», «butter sauce»).
const GENERAL: Record<string, { kind: string; not?: string[]; only?: string[] }> = {
  cheese: { kind: "cheese", not: ["yogurt"] },
  fish: { kind: "fish", not: ["sushi", "onigiri", "poke", "crab cake"] },
  bread: { kind: "bread", not: ["cereal", "granola", "oatmeal", "pancake", "waffle", "crepe", "french toast", "avocado toast", "rice cake", "cracker", "biscuit and gravy"] },
  pasta: { kind: "pasta" }, soup: { kind: "soup" }, meat: { kind: "meat" }, salad: { kind: "salad" },
  rice: { kind: "rice dish", not: ["dal"] },
  sauce: { kind: "sauce", not: ["butter", "cream", "lemon"] },
  egg: { kind: "egg dish" },
  fruit: { kind: "fruit", not: ["grapes"] },
  sandwich: { kind: "sandwich", not: ["pizza", "margherita pizza", "pepperoni pizza"] },
  // Most sweet things make a cake that is not them («honey cake»): only the ones that are cakes.
  cake: { kind: "sweet", only: ["pandoro", "panettone", "colomba", "tiramisu", "brownie", "cupcake"] },
  wine: { kind: "drink", only: ["red wine", "white wine"] },
};

export const GENERAL_WORDS: string[] = [...Object.keys(GENERAL), ...KINDS];

export function openFoods(table: Entry[], house?: House) {
  const byName = new Map<string, Entry>(); // the first of a name wins: generic entries come first
  const named = table.map((entry) => {
    const names = [entry.name, ...(entry.also ?? [])].map((n) => words(plain(n)));
    return { entry, names, head: words(plain(entry.name.split(",")[0]!)) };
  });
  for (const { entry, names } of named) for (const n of names) if (n.length && !byName.has(key(n))) byName.set(key(n), entry);

  const exact = (said: string[]) => byName.get(key(said));

  const survey = new Map(table.map((e) => [e.name, e]).reverse());
  const own = (h: HouseEntry): Entry => {
    const per100 = h.per100 ?? survey.get(h.usda ?? "")?.per100;
    if (!per100) throw new Error(`house.json: «${h.name}» points to «${h.usda}», which the table does not have`);
    return { name: h.name, also: h.also, per100, portions: h.portions, house: true, dish: h.dish, kind: h.kind };
  };
  const ours = new Map<string, Entry>();
  const aliases: { entry: Entry; said: string[] }[] = [];
  for (const h of house?.foods ?? []) {
    const entry = own(h);
    for (const said of [h.name, ...(h.also ?? [])].map((n) => words(plain(n)))) {
      if (!ours.has(key(said))) ours.set(key(said), entry);
      aliases.push({ entry, said });
    }
  }
  const plates = new Map(Object.entries(house?.kinds ?? {}).map(([kind, h]) => [kind, own(h)]));

  // Ours named before the general word; with `loose`, words in front of the name are let by («local stracchino cheese»).
  function kinded(said: string[], loose = false): Entry | null {
    const word = said.at(-1) ?? "";
    if (!Object.hasOwn(GENERAL, word) || said.length < 2) return null;
    const { kind, not, only } = GENERAL[word]!;
    for (let from = 0; from < (loose ? said.length - 1 : 1); from++) {
      const found = ours.get(key(said.slice(from, -1)));
      if (found && found.kind === kind && found !== ours.get(word) && !not?.includes(found.name) && (only?.includes(found.name) ?? true)) return found;
    }
    return null;
  }

  // The survey by its words: every word they said is in the name, and the name adds nothing that changes the food.
  function byWords(said: string[]): Entry | null {
    for (const { entry, names, head } of named) {
      const all = names[0]!;
      if (!head.length || !head.every((w) => said.includes(w)) || !said.every((w) => all.includes(w))) continue;
      if (all.every((w) => said.includes(w) || AS_WELL.includes(w))) return entry;
    }
    return null;
  }

  // The nearest thing of ours: a name inside theirs that holds its main word («lamb kebab» is kebab, «apple turnover» is not apple).
  function neighbor(food: string, known: boolean): Entry | null {
    // Two foods are never taken for one of them, unless the model says it is one dish.
    if (JOINED.test(food) && !known) return null;
    const main = plain(food).replace(/^.*?\b(?:plate|bowl|cup|piece|bit|slice|glass|portion)s? of\b/i, "").split(BESIDE)[0]!;
    const said = words(main).filter((w) => !DRESSING.includes(w));
    const head = said.at(-1);
    if (!head) return null;
    const own = kinded(said, true);
    if (own) return own;
    const fits = aliases.filter((a) => a.said.includes(head) && a.said.every((w) => said.includes(w)));
    return fits.sort((a, b) => b.said.length - a.said.length)[0]?.entry ?? null;
  }

  // Ours, the survey's own name, or the Italian one: no guessing by words.
  function strict(said: string[]): Entry | null {
    if (!said.length) return null;
    const bare = said.filter((w) => !DRESSING.includes(w));
    const hit = ours.get(key(said)) ?? exact(said) ?? (bare.length ? ours.get(key(bare)) ?? exact(bare) : undefined);
    if (hit) return hit;
    for (const [italian, names] of ITALIAN) {
      const own = words(italian);
      if (!own.every((w) => bare.includes(w)) || bare.some((w) => !own.includes(w))) continue;
      for (const n of names) {
        const found = exact(words(n));
        if (found) return found;
      }
    }
    return null;
  }
  const lookup = (said: string[]): Entry | null => {
    const bare = said.filter((w) => !DRESSING.includes(w));
    // The whole name as ours first, then the food in front of a general word, before the survey's nearest.
    if (!said.length) return null; // one name of ours is in no alphabet `words` reads: nothing said is not it
    return ours.get(key(said)) ?? (bare.length ? ours.get(key(bare)) : undefined) ?? kinded(said) ?? kinded(bare) ?? strict(said) ?? (house && bare.length ? byWords(bare) : null);
  };
  const named_ = (food: string) => strict(words(plain(food)));
  const whole = (food: string) => lookup(words(plain(food))); // that name itself, never a neighbor
  const find = (food: string, known = false) => whole(food) ?? neighbor(food, known);

  // Grams in one of this unit; null when the table gives no way to tell.
  function weigh(entry: Entry, unit: string | null, counted: boolean, food: string): [string, number] | null {
    const p = entry.portions;
    const has = (u: string) => (Object.hasOwn(p, u) ? ([u, p[u]!] as [string, number]) : null);
    const first = (...list: string[]) => list.reduce<[string, number] | null>((found, u) => found ?? has(u), null);
    // «two eggs»: the unit is the food itself.
    const self = unit !== null && words(plain(food)).includes(unit);
    if (unit !== null && Object.hasOwn(CONTAINERS, unit)) return [unit, has(unit)?.[1] ?? CONTAINERS[unit]!];
    if (unit === null || self) return counted || self ? first("piece", "slice", "serving") : first("serving", "piece", "slice", "cup", "bowl");
    const own = has(unit);
    if (own) return own;
    // A splash of oil or dressing is a spoonful of it, not a glass.
    if (Object.hasOwn(SMALL_GRAMS, unit)) return [unit, unit === "splash" && entry.per100.fat > 20 ? 10 : SMALL_GRAMS[unit]!];
    const cup = p.cup;
    if (unit === "piece") return first("slice", "serving");
    if (unit === "slice") return first("piece");
    if (unit === "scoop") return first("serving");
    if (unit === "bite") return ["bite", 20];
    if (unit === "bit") return p.serving ? ["bit", p.serving * 0.35] : null;
    if (unit === "serving") return first("piece", "bowl", "plate", "cup", "slice");
    if (unit === "glass" && cup) return ["glass", cup];
    if (unit === "bowl") return cup ? ["bowl", cup * 1.5] : p.serving ? ["bowl", p.serving] : null;
    if (unit === "plate") return p.serving ? ["plate", p.serving] : cup ? ["plate", cup * 2] : null;
    if (unit === "cup") return has("glass") ? ["cup", p.glass!] : null;
    if (unit === "tbsp") return cup ? ["tbsp", cup / 16] : null;
    if (unit === "tsp") return p.tbsp ? ["tsp", p.tbsp / 3] : cup ? ["tsp", cup / 48] : null;
    if (unit === "handful") return ["handful", 30];
    return null;
  }

  // The survey's own portions can be a chain's largest cup or slab: never what one person means unasked.
  function capped(entry: Entry, weighed: [string, number] | null): [string, number] | null {
    if (!weighed || entry.house || Object.hasOwn(CONTAINERS, weighed[0])) return weighed;
    const drink = words(entry.name).some((w) => DRINK_NAMES.includes(w));
    const most = weighed[0] === "slice" ? 150 : drink && ["piece", "serving", "glass", "cup"].includes(weighed[0]) ? 330 : weighed[0] === "piece" ? 300 : Infinity;
    return [weighed[0], Math.min(weighed[1], most)];
  }

  const fmt = (n: number) => String(Math.round(n * 100) / 100);
  const plural = (unit: string, n: number) => (n === 1 || /^(tbsp|tsp|oz|lb|kg|g|ml|l)$/.test(unit) ? unit : `${unit}${/(s|ss)$/.test(unit) ? "es" : "s"}`);

  // One thing with no parts: its grams, and how that was worked out. A kind stands in for a name nobody has.
  function one(how: How): { entry: Entry; grams: number; measure: string } | null {
    const last = words(plain(how.food)).at(-1) ?? "";
    const kind: string | undefined = !how.kind || how.kind === "other" ? LAST_WORD.find(([, list]) => list.includes(last))?.[0] ?? how.kind : how.kind;
    const known = find(how.food, !!how.kind);
    const entry = known ?? (kind ? plates.get(kind) : undefined);
    if (!entry) return null;
    let unit = unitOf(how.unit);
    let amount = how.amount ?? 1;
    let sized = SIZES[how.size ?? "normal"];
    const size = how.size && how.size !== "normal" ? `${how.size} ` : "";
    const done = (grams: number, measure: string) => (grams > 0 && grams <= MOST_GRAMS ? { entry, grams, measure } : null);
    if (unit && Object.hasOwn(WEIGHTS, unit)) return done(amount * WEIGHTS[unit]!, unit === "g" ? "" : `${fmt(amount)} ${unit}`);
    if (!known) {
      if (unit && Object.hasOwn(SMALL_GRAMS, unit)) return done(amount * SMALL_GRAMS[unit]! * sized, `${fmt(amount)} ${plural(unit, amount)}`);
      // A measure nobody can weigh is never that many plates.
      if (unit && !MEASURES.has(unit) && !Object.hasOwn(CONTAINERS, unit)) amount = Math.min(amount, 1);
      // A slice is a slice, however little is known about what was sliced.
      if (unit === "slice") return done(amount * (SLICE[kind as Kind] ?? 30) * sized, `counted as ${fmt(amount)} ${size}${plural("slice", amount)}`);
      // Three or more of something are small ones; one or two are plates.
      if (unit && Object.hasOwn(CONTAINERS, unit)) return done(amount * CONTAINERS[unit]! * sized, `${fmt(amount)} ${size}${plural(unit, amount)}`);
      const each = unit === "bit" || unit === "bite" ? weigh(entry, unit, true, "")![1]
        : amount >= 3 && (!unit || unit === "piece") ? entry.portions.piece! : entry.portions.serving!;
      return done(amount * each * sized, `counted as an ordinary ${kind === "other" ? "plate" : kind}`);
    }
    let weighed = capped(entry, weigh(entry, unit, how.amount !== null, how.food));
    // A measure we have no weight for is a serving of it: food is never left without a number.
    if (!weighed && (entry.house || how.kind)) {
      let each = entry.portions.serving ?? entry.portions.piece ?? Object.values(entry.portions)[0] ?? plates.get(kind ?? "other")?.portions.serving;
      // A measure nobody knows («a sleeve», «a tray») is never one serving of something small.
      if (each && unit && !MEASURES.has(unit)) each = Math.max(each, 100);
      weighed = each ? ["serving", each] : null;
      // With a measure we cannot weigh, the number never multiplies plates.
      if (unit) amount = Math.min(amount, 1);
      unit = null;
    }
    if (!weighed) return null;
    let [found, each] = weighed;
    // «the big can»: where the big one has its own size, that is it.
    if (how.size === "large" && entry.portions.large && found !== "g") [each, sized] = [entry.portions.large, 1];
    // What they called it, unless they only named the food.
    unit = unit && !words(plain(how.food)).includes(unit) ? unit : found;
    return done(amount * each * sized, `${fmt(amount)} ${size}${plural(unit, amount)}`);
  }

  function count(how: How): Count | null {
    if (how.figured) {
      const { grams, per, ...sum } = how.figured;
      const times = (how.amount ?? 1) / per;
      if (!(grams * times <= MOST_GRAMS)) return null;
      const unit = how.unit && !Object.hasOwn(WEIGHTS, unitOf(how.unit) ?? "") ? unitOf(how.unit) : null;
      const measure = how.amount && unit ? `${fmt(how.amount)} ${plural(unit, how.amount)}` : how.amount && how.amount !== 1 && !how.unit ? fmt(how.amount) : "";
      return {
        kcal: sum.kcal * times, protein: sum.protein * times, carbs: sum.carbs * times, fat: sum.fat * times, fiber: sum.fiber * times,
        counted: [measure, `about ${Math.round(grams * times)} g`].filter(Boolean).join(", "),
      };
    }
    // A set dish is counted as itself: the same words give the same number, whatever parts the model made of it.
    const set = !how.told && !!lookup(words(plain(how.food)))?.dish;
    // More than he can count is never cut down to what he can.
    if (!set && (how.parts?.length ?? 0) > MOST_PARTS) return null;
    let pieces = !set && how.parts?.length ? how.parts.map((p) => ({ name: p.food, got: one(p) })) : null;
    let times = 1;
    // The count said on the dish and again on the thing counted («10 nuggets», «half a bagel») is one count.
    const named = words(plain(how.food));
    const held = how.amount !== null && how.amount !== 1 && !!how.parts?.some((p) => p.amount === how.amount
      && (!p.unit || unitOf(p.unit) === "piece") && words(plain(p.food)).some((w) => named.includes(w)));
    if (pieces?.every((p) => p.got)) times = (held ? 1 : how.amount ?? 1) * SIZES[how.size ?? "normal"];
    else pieces = null; // never the known half of a dish: the dish itself, or nothing
    const list = pieces ? pieces.map((p) => ({ name: p.name, ...p.got! })) : [];
    if (!pieces) {
      const got = one(how);
      if (!got) return null;
      list.push({ name: how.food, ...got });
    }
    const sum = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    let grams = 0;
    for (const item of list) {
      const g = item.grams * times;
      grams += g;
      for (const k of ["kcal", "protein", "carbs", "fat", "fiber"] as const) sum[k] += ((item.entry.per100[k] ?? 0) * g) / 100;
    }
    // What was put in or on it, weighed on its own and on the same line.
    const main = how.unit && Object.hasOwn(WEIGHTS, unitOf(how.unit) ?? "") ? 1 : how.amount ?? 1;
    const extras: string[] = [];
    for (const extra of how.with ?? []) {
      const got = one(extra);
      if (!got) continue;
      const g = got.grams * (extra.per ? main : Math.min(main, 1));
      grams += g;
      extras.push(`${extra.food} ${Math.round(g)} g`);
      for (const k of ["kcal", "protein", "carbs", "fat", "fiber"] as const) sum[k] += ((got.entry.per100[k] ?? 0) * g) / 100;
    }
    if (!(grams <= MOST_GRAMS)) return null;
    const measures = pieces ? list.map((i) => `${i.name} ${i.measure || `${Math.round(i.grams)} g`}`).join(", ") : list[0]!.measure;
    const whole = pieces && how.amount && how.amount !== 1 ? `${fmt(how.amount)} × (${measures})` : measures;
    return { ...sum, counted: [whole, ...extras, `about ${Math.round(grams)} g`].filter(Boolean).join(", ") };
  }

  // A reading fit to be kept: table names, known units and numbers, none of their words. Null if that would change it.
  function plainly(how: How): How | null {
    const entry = find(how.food, !!how.kind);
    let unit = unitOf(how.unit);
    let amount = how.amount;
    if (unit && words(plain(how.food)).includes(unit)) [unit, amount] = ["piece", amount ?? 1];
    if (unit && !Object.hasOwn(WEIGHTS, unit) && !MEASURES.has(unit) && !Object.hasOwn(CONTAINERS, unit) && !Object.hasOwn(entry?.portions ?? {}, unit)) [unit, amount] = [null, amount && Math.min(amount, 1)];
    const parts = how.parts?.slice(0, MOST_PARTS);
    let kept: (How | null)[] | undefined;
    if (parts?.length && parts.every((p) => one(p))) kept = parts.map((p) => (find(p.food, !!p.kind) ? plainly(p) : null));
    if (kept?.some((p) => !p)) return null;
    const out: How = {
      food: entry?.name ?? "", amount, unit, size: how.size,
      ...(kept ? { parts: kept as How[] } : {}), ...(how.kind ? { kind: how.kind } : {}), ...(how.told ? { told: true } : {}),
      ...(how.with ? { with: how.with } : {}),
    };
    const was = count(how), is = count(out);
    return was && is && (["kcal", "protein", "carbs", "fat"] as const).every((k) => Math.abs(was[k] - is[k]) < 0.001) ? out : null;
  }

  return { find, whole, count, plainly, named: named_, house: !!house };
}
export type Foods = ReturnType<typeof openFoods>;

// What the model said about one food, with anything odd left out. A figure of its own is never read.
export function readHow(o: any, what: string, deep = true): How {
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const amount = typeof o?.amount === "number" && o.amount > 0 && o.amount <= MOST_GRAMS ? o.amount : null;
  const size = ["small", "normal", "large"].includes(o?.size) ? (o.size as Size) : null;
  const how: How = { food: text(o?.food, 60) ?? what.slice(0, 60), amount, unit: text(o?.unit, 20), size };
  if (KINDS.includes(o?.kind)) how.kind = o.kind;
  if (deep && Array.isArray(o?.parts)) {
    const parts = o.parts.slice(0, MOST_PARTS).filter((p: any) => text(p?.food, 60)).map((p: any) => readHow(p, "", false));
    if (parts.length) how.parts = parts;
  }
  return how;
}

// A correction changes what it names and keeps the rest.
export function mergeHow(old: How | undefined, next: How): How {
  if (!old) return next;
  const { figured, ...before } = old;
  old = before;
  const other = !!next.food && key(words(plain(next.food))) !== key(words(plain(old.food)));
  const parts = next.parts ?? (other ? undefined : old.parts);
  const kind = next.kind ?? old.kind;
  const told = next.parts ? true : parts ? old.told : undefined;
  const added = next.with ?? (other || next.parts ? undefined : old.with);
  // The counter's figure is for that food in that measure: how many of it may change.
  const measure = (u: string | null) => (unitOf(u) === "piece" || unitOf(u) === "serving" ? null : unitOf(u));
  const stays = !other && !next.parts && !next.with && (!next.size || next.size === "normal" || next.size === old.size)
    && (!next.unit || measure(next.unit) === measure(old.unit));
  if (figured && stays) return { ...old, amount: next.amount ?? old.amount, figured };
  return {
    food: next.food || old.food, amount: next.amount ?? old.amount, unit: next.unit ?? old.unit, size: next.size ?? old.size,
    ...(parts ? { parts } : {}), ...(kind ? { kind } : {}), ...(told ? { told } : {}), ...(added ? { with: added } : {}),
  };
}
