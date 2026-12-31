// Dinner and the calls: what is due, what goes on the table, what he remembers.
import { VARIANTS, byNameOnly, isSafe, labelled, onlyPortion, pick, quantity, stumped, unknownAllergies, words } from "./billy";
import type { Foods } from "./foods";
import { looksFood } from "./fridge";
import { hadLunch } from "./nudge";
import { balance, barred, figures, greenPlate, hasRecipe, judge, judgeDinner, matchRecipe, RECIPES, score, whyFor, type Recipe } from "./recipes";
import { plateful } from "./measures";
import { LEAN_NOTE, TONIGHT, goalOf, selfName, slowing } from "./goals";
import { covered, dinnerServed, easing } from "./bites";
import { isEating, ownLines, tally } from "./tally";
import type { Dinner, Mood, Nah, Visit } from "./store";

const WAKING = [8 * 60, 22 * 60] as const;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

// ---- the kind of day, from what is on the check ----
export function kindsOfDay(visit: Visit, minutes: number): string[] {
  const eaten = visit.lines.map((l) => minutesOf(l.at));
  const between = (from: number, to: number) => eaten.some((m) => m >= from * 60 && m < to * 60);
  const afternoon = minutes >= 15 * 60;
  const kcal = visit.lines.reduce((sum, l) => sum + l.kcal, 0);
  const special =
    !between(11, 14) && between(14, 16) ? "late lunch"
    : afternoon && !between(11, 15) && !hadLunch(visit) ? "missed lunch"
    : visit.lines.length >= 4 || kcal >= 2000 ? "big day"
    : afternoon && visit.lines.length <= 1 ? "quiet day"
    : null;
  return [...(special ? [special] : []), weekday(visit.day)];
}

const LAST_TIME: Record<string, string> = {
  "late lunch": "Last late lunch", "missed lunch": "Last time lunch got away from you",
  "big day": "Last busy day", "quiet day": "Last quiet day",
};

// ---- the freezer: only what the plate's own name says ----
const PULLS: [string, string][] = [
  ["meatball", "the meatballs"], ["chicken", "the chicken"], ["shrimp", "the shrimp"], ["salmon", "the salmon"],
  ["fish", "the fish"], ["burger", "the patties"], ["pizza", "the dough"], ["taco", "the tortillas"],
  ["burrito", "the tortillas"], ["dog", "the buns"], ["pancake", "the pancake batter"], ["soup", "the soup tub"],
  ["mac", "the cheese sauce"], ["curry", "the curry tub"], ["ramen", "the broth"], ["stir", "the stir-fry bag"],
  ["toast", "the bread"], ["spaghetti", "the sauce"], ["pasta", "the sauce"], ["rice", "the cooked rice"],
];
const NEUTRAL_PULL = "what you froze for it";

function pullFor(plate: string, visit: Visit): string {
  const said = words(plate);
  const pull = PULLS.find(([word]) => said.includes(words(word)[0]!))?.[1];
  return pull && isSafe(pull, visit.profile) ? pull : NEUTRAL_PULL;
}

function label(because: string, visit: Visit): string {
  const unknown = byNameOnly(visit.profile);
  return unknown.length ? `${because} Check the label for ${unknown.join(", ")}.` : because;
}

const countSaid = (n: number) => (n === 0 ? "Your check's blank. The pencil's insulted." : `${n} on your check today. Time for somethin' with a plate.`);
const COUNT_SAID = /^(?:Your check's blank\. The pencil's insulted\.|\d+ on your check today\. Time for somethin' with a plate\.)/;
/** Why this plate, with the check as it is now and not as it was when he picked it. */
export const becauseNow = (d: Dinner, visit: Visit) => d.because.replace(COUNT_SAID, countSaid(visit.lines.length));

export function makeDinner(plate: string, visit: Visit, crossed: string | null = null, why?: string, lean = false): Dinner {
  const because = why ?? countSaid(visit.lines.length);
  const recipe = matchRecipe(plate, visit.profile);
  // Made on pita, it is not let pass for any other pizza.
  const shown = recipe?.name === "Pita pizza" ? recipe.name : plate;
  visit.had = [...visit.had.filter((h) => h.day !== visit.day), { day: visit.day, plate }].slice(-6);
  return {
    plate: shown, for: visit.profile?.table.length || 1, crossed, ...(recipe ? { recipe: recipe.name } : {}),
    pull: !recipe ? pullFor(plate, visit) : recipe.pull && isSafe(recipe.pull, visit.profile) ? recipe.pull : NEUTRAL_PULL,
    because: label(lean ? `${because} ${LEAN_NOTE}` : because, visit), ...(lean ? { lean } : {}),
  };
}

// Trouble, or a meal missed since it was picked: the lean comes off the ticket.
export function unlean(d: Dinner) {
  d.because = d.because.replace(` ${LEAN_NOTE}`, "");
  delete d.lean;
}
const GREEN = /salad|veg|stir.?fry|soup|greens|broccoli|curry|bean/i;

const HOUSE_PLATES = ["burgers", "chicken and rice", "tomato pasta", "tacos", "bean soup"];
const STAND_INS = ["rice and roasted vegetables", "baked potatoes and beans", "fruit and rice"];
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Liked plates everybody at the table can have, else plain stand-ins that pass the same filter.
export function platesFor(visit: Visit): string[] {
  if (unknownAllergies(visit.profile).length) return [];
  const liked = visit.profile?.plates.length ? visit.profile.plates : HOUSE_PLATES;
  const fine = liked.filter((p) => fits(p, visit));
  return fine.length ? fine : STAND_INS.filter((p) => fits(p, visit));
}

// A plate he may name on his own: fine by its name, by every ingredient when there is a recipe for it, and at an
// allergy table only one he can vouch for.
const fits = (plate: string, visit: Visit) => !barred(judge(plate, visit.profile));

// A ticket picked before a rule changed comes off the rail.
export function vet(visit: Visit) {
  if (visit.dinner && (unknownAllergies(visit.profile).length || barred(judgeDinner(visit.dinner, visit.profile)))) visit.dinner = null;
}

// What they like, else every recipe, else the stand-ins.
function candidates(visit: Visit): string[] {
  if (unknownAllergies(visit.profile).length) return [];
  const liked = (visit.profile?.plates ?? []).filter((p) => fits(p, visit));
  if (liked.length) return liked;
  const all = RECIPES.map((r) => r.name).filter((p) => fits(p, visit));
  return all.length ? all : platesFor(visit);
}

// Not one of the last five; when everything was, the one longest ago.
function unhad(plates: string[], visit: Visit): string[] {
  const recent = visit.had.filter((h) => h.day !== visit.day).slice(-5).map((h) => h.plate.toLowerCase());
  const fresh = plates.filter((p) => !recent.includes(p.toLowerCase()));
  if (fresh.length || !plates.length) return fresh;
  return [...plates].sort((a, b) => recent.lastIndexOf(a.toLowerCase()) - recent.lastIndexOf(b.toLowerCase())).slice(0, 1);
}

// On fumes, only real protein on a big plate stands; a table that has none takes the nearest there is.
const HEARTY = [{ protein: 30, kcal: 550 }, { protein: 25, kcal: 500 }];
function heartyOf(plates: string[], visit: Visit): string[] {
  // Only their own plates, none of them ours: nothing is known about those, so they keep them.
  if (!plates.some((p) => matchRecipe(p, visit.profile))) return plates;
  const all = [...plates, ...RECIPES.map((r) => r.name).filter((p) => fits(p, visit))];
  for (const least of HEARTY) {
    const big = (plate: string) => {
      const recipe = matchRecipe(plate, visit.profile);
      if (!recipe) return false;
      const f = figures(recipe);
      return f.protein >= least.protein && f.kcal >= least.kcal;
    };
    // What they like first; else any recipe that fills.
    const found = plates.some(big) ? plates.filter(big) : all.filter(big);
    if (found.length) return found;
  }
  return plates;
}

// The ones that best fill what the day is short of. A liked plate with no recipe takes its turn among them.
function best(plates: string[], visit: Visit, day: ReturnType<typeof balance>): string[] {
  const scored = plates.map((plate) => ({ plate, recipe: matchRecipe(plate, visit.profile) }))
    .map((c) => ({ ...c, score: c.recipe ? score(c.recipe as Recipe, day) : null }));
  const known = scored.flatMap((c) => (c.score === null ? [] : [c.score]));
  const top = Math.max(...known);
  return scored.filter((c) => c.score === null || c.score >= top - Math.abs(top) * 0.15).map((c) => c.plate);
}

export function chooseDinner(visit: Visit, minutes: number): Dinner | null {
  const plates = candidates(visit);
  if (!plates.length) return null;
  // Slowing somebody down leans to the plates with something green, when there are any.
  const lean = slowing(visit, selfName(visit), minutes);
  const green = lean ? plates.filter((p) => {
    const recipe = matchRecipe(p, visit.profile);
    return recipe ? greenPlate(recipe) : GREEN.test(p);
  }) : [];
  const fumes = tally(visit, minutes).word === "Runnin' on fumes";
  let pool = green.length ? green : plates;
  let day = balance(visit, minutes);
  if (fumes) {
    pool = heartyOf(pool, visit);
    // They all fill: the greens decide between them.
    const leafy = day.short.includes("green") ? pool.filter((p) => { const r = matchRecipe(p, visit.profile); return r && greenPlate(r); }) : [];
    if (leafy.length) pool = leafy;
    day = { ...day, low: false };
  }
  const from = best(unhad(pool, visit), visit, day);
  let plate = from[Number(visit.day.replaceAll("-", "")) % from.length]!;
  let crossed: string | null = null;
  let why: string | undefined;

  const kinds = kindsOfDay(visit, minutes);
  const kept = visit.nahs.filter((n) => n.day !== visit.day && fits(n.wanted, visit));
  for (const kind of kinds) {
    const nah = kept.find((n) => n.kinds.includes(kind));
    if (!nah) continue;
    // If the pick already landed on what he wanted, the one to cross out is the old one.
    const refused = fits(nah.refused, visit); // one that now breaks a rule is not named again
    const own = same(plate, nah.wanted) && refused ? nah.refused : plate;
    plate = nah.wanted;
    crossed = same(own, plate) || !fits(own, visit) ? null : own;
    why = `${LAST_TIME[kind] ?? `Last ${kind}`}, you ${refused ? `said nah to ${nah.refused.toLowerCase()} and ` : ""}wanted ${nah.wanted.toLowerCase()}.`;
    break;
  }
  const recipe = matchRecipe(plate, visit.profile);
  if (!why && recipe && visit.lines.length) why = whyFor(recipe, day) ?? undefined;
  if (kinds.includes("missed lunch")) {
    why = `${why ? `${why} ` : ""}No lunch on your check, so it's a big one. I saved room.`;
  }
  if (goalOf(visit) === "both" && kinds.includes("missed lunch")) why = `${why} ${TONIGHT}`;
  return keepBig(makeDinner(plate, visit, crossed, why, lean), visit, minutes);
}
/** Named once as the big plate, it stays that: the meat is out of the freezer by then. */
export const keepBig = (d: Dinner, visit: Visit, minutes: number): Dinner =>
  plateSize(visit, minutes) === "big" ? Object.assign(d, { big: true as const }) : d;

/** How much of tonight's plate, for each at the table: more when lunch got away, less when the day is covered or slowing. */
export const howMuch = (plate: string, visit: Visit, minutes: number): string =>
  plateful(plate, plateSize(visit, minutes), visit.profile?.table.length || 1);

/** The size of tonight's plates: one answer for what he says, the ticket and the recipe. */
export function plateSize(visit: Visit, minutes: number): "small" | "usual" | "big" {
  const day = balance(visit, minutes);
  const others = covered(visit, minutes) && !eatsAlone(visit); // they are fed, the table is not
  return others ? "usual" : day.full || slowing(visit, selfName(visit), minutes) ? "small"
    : visit.dinner?.big || (day.low && kindsOfDay(visit, minutes).includes("missed lunch")) ? "big" : "usual";
}

// ---- what he remembers ----
export function keepNah(visit: Visit, minutes: number, refused: string, wanted: string) {
  if (same(refused, wanted)) return;
  const nah: Nah = { day: visit.day, kinds: kindsOfDay(visit, minutes), refused, wanted };
  visit.nahs = [nah, ...visit.nahs.filter((n) => n.kinds[0] !== nah.kinds[0])].slice(0, 10);
}

// The made-up family setup offers comes with one «nah» from a week ago, so there is something to remember.
const DEMO_TABLE = "Sam,Robin,Pip,Dot";
export function seedMemory(visit: Visit) {
  if (visit.profile?.table.map((p) => p.name).join() !== DEMO_TABLE) {
    visit.nahs = visit.nahs.filter((n) => !n.seeded);
  } else if (!visit.nahs.length) {
    const day = new Date(Date.parse(`${visit.day}T12:00:00Z`) - 7 * 86400_000).toISOString().slice(0, 10);
    visit.nahs = [{ day, kinds: ["missed lunch", weekday(day)], refused: "Chicken and rice", wanted: "Burgers", seeded: true }];
  }
}

// ---- «nah, burgers»: another dinner named ----
const PUT_IT = "(?:(?:just |maybe |can we |could we |let['’]?s |we['’]?ll )?(?:make (?:it|that)|change (?:it|that|dinner) to|switch (?:(?:it|that|dinner) )?to|swap (?:it|that) for))";
const SOFTER = "(?:let['’]?s (?:do|have|make|go with|eat)|(?:can|could) (?:we|i) (?:do|have|get)|(?:how|what) about|(?:i|we)(?:['’]d)? (?:want|rather have|prefer|feel like)|gimme|give me|rather)";
const NAY = /^(?:nah|naw|no|nope)\b[\s,.!]*/i;
const FIRST = /^(?:(?:hey|billy|chef|ok|okay|um|uh|actually|hm+|oh|well|wait)\b[\s,.!]*)+/i;
const LAST = /(?:[\s,]+(?:billy|chef|please|tonight|for dinner|for tonight|then|today))+$/i;
const NO_DINNER = new Set(["drink", "snack", "sweet", "fruit"]);
/** The dinner they name in place of the one on the rail; null when the sentence is not that, or cannot be told from
 *  a correction of the check. Read here, so it never hangs on the brain. */
export function dinnerNamed(heard: string, visit: Visit, foods: Foods): string | null {
  if (!visit.dinner || dinnerServed(visit)) return null;
  let rest = heard.trim().replace(/[\s.!?]+$/, "").replace(FIRST, "").replace(LAST, "");
  const nay = NAY.test(rest);
  rest = rest.replace(NAY, "").replace(FIRST, "");
  const put = rest.match(new RegExp(`^${PUT_IT}\\s+`, "i"));
  const soft = put ? null : rest.match(new RegExp(`^${SOFTER}\\s+`, "i"));
  rest = rest.slice((put ?? soft)?.[0].length ?? 0);
  const instead = /[\s,]+instead(?:\s+of\s+.+)?$/i.test(rest);
  rest = rest.replace(/[\s,]+instead(?:\s+of\s+.+)?$/i, "").replace(LAST, "").replace(/^(?:an?|the|some)\s+/i, "").trim();
  if (!rest || !(nay || put || soft || instead) || /[,.;:!?]/.test(rest)) return null;
  const theirs = visit.profile?.plates.find((p) => same(p, rest));
  if (theirs || hasRecipe(rest)) return theirs ?? rest;
  const q = quantity(rest);
  if (q.amount !== null || q.unit || onlyPortion(rest)) return null;
  // Just told to eat something, or a food like one on the check: it may be about that, and the brain tells them apart.
  const on = words(visit.lines.map((l) => l.what).join(" "));
  if (visit.offer?.day === visit.day && visit.offer.turn === visit.turns || words(rest).some((w) => on.includes(w))) return null;
  const entry = foods.whole(rest) as { kind?: string } | null;
  if (entry) return NO_DINNER.has(entry.kind ?? "") ? null : rest;
  // A name nobody knows has to look like a plate: «shepherd's pie», not «boring».
  return !soft && words(rest).length > 1 && looksFood(rest, () => false) ? rest : null;
}

// ---- when he speaks first ----
function hungryFor(visit: Visit, minutes: number) {
  // A black coffee is written down and nobody has eaten: the clock runs on.
  const last = Math.max(WAKING[0], ...visit.lines.filter(isEating).map((l) => minutesOf(l.at)));
  return minutes - last >= (visit.profile?.checkAfterHours ?? 4) * 60;
}

export const eatsAlone = (visit: Visit) => (visit.profile?.table.length ?? 1) <= 1;

export function dueCall(visit: Visit, minutes: number): "missed" | "dinner" | null {
  if (!visit.profile || minutes < WAKING[0] || minutes > WAKING[1]) return null;
  const fed = covered(visit, minutes);
  // No lunch brings dinner an hour forward.
  const early = kindsOfDay(visit, minutes).includes("missed lunch") ? 60 : 0;
  if (!visit.rang.dinner && !dinnerServed(visit) && !(fed && eatsAlone(visit)) && minutes >= minutesOf(visit.profile.dinnerAt) - early) return "dinner";
  if (!fed && !easing(visit, minutes) && !visit.rang.missed && hungryFor(visit, minutes)) return "missed";
  return null;
}

// NAME, PLATE with how much of it, DISH without, and PULL, as they are now.
export function fillCall(line: string, visit: Visit, minutes: number): string {
  const d = visit.dinner;
  return line.replace("NAME", () => visit.profile?.name || "pal")
    .replace("PLATE", () => (d ? `${d.plate}, ${howMuch(d.plate, visit, minutes)}` : "dinner")).replace("DISH", () => d?.plate ?? "Dinner")
    .replace("PULL", () => d?.pull ?? "somethin'").replace(/(^|[.!?] )([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
}

// The lines that are true at this hour, on this day.
function dinnerLines(visit: Visit, minutes: number): string[] {
  if (covered(visit, minutes)) return eatsAlone(visit) ? VARIANTS.fedAlone : VARIANTS.fedTable;
  return visit.dinner?.lean ? VARIANTS.lean
    : !kindsOfDay(visit, minutes).includes("missed lunch") ? VARIANTS.dinner
    : minutes < minutesOf(visit.profile?.dinnerAt ?? "16:00") ? VARIANTS.early : VARIANTS.hungry;
}
const DINNER_LINES = [VARIANTS.fedAlone, VARIANTS.fedTable, VARIANTS.lean, VARIANTS.dinner, VARIANTS.early, VARIANTS.hungry];

/** A call still standing, said again as things are now: tonight's plate, and no hour that has gone by.
 *  Null when there is nothing left to call about. `line` is what it was made from. */
export function callAgain(visit: Visit, minutes: number, open: { kind: "missed" | "dinner"; say: string; line?: string }): string | null {
  if (open.kind === "missed") return covered(visit, minutes) ? null : open.line ? fillCall(open.line, visit, minutes) : open.say;
  if (dinnerServed(visit) || (covered(visit, minutes) && eatsAlone(visit))) return null;
  if (!visit.dinner) return open.say;
  const list = dinnerLines(visit, minutes);
  const line = open.line ?? list[0]!;
  const from = DINNER_LINES.find((l) => l.includes(line));
  return labelled(fillCall(from && from !== list ? list[from.indexOf(line) % list.length]! : line, visit, minutes), visit.profile);
}

// Picks the dinner if there is none, marks the call as made and returns what he says, and the line it was made from.
export function ring(kind: "missed" | "dinner", visit: Visit, minutes: number): { say: string; mood: Mood; line?: string } {
  const name = visit.profile?.name || "pal";
  visit.rang[kind] = true;
  if (kind === "missed") {
    // Only a button can ring this: the clock never does on a covered day.
    if (covered(visit, minutes)) return { say: fillCall(pick(VARIANTS.fed, visit), visit, minutes), mood: "taking" };
    visit.moves.missed = true; // a missed meal: nobody gets slowed down today
    const lines = goalOf(visit) === "both" ? VARIANTS.both : ownLines(visit).some(isEating) ? VARIANTS.missed.filter((l) => !/check's so clean/.test(l)) : VARIANTS.missed;
    const line = pick(lines, visit);
    return { say: fillCall(line, visit, minutes), mood: "worried", line };
  }

  if (hungryFor(visit, minutes)) visit.rang.missed = true; // this call covers the empty hours too
  vet(visit);
  visit.dinner ??= chooseDinner(visit, minutes);
  const d = visit.dinner;
  if (d?.lean && !slowing(visit, selfName(visit), minutes)) unlean(d);
  if (!d) return { say: stumped(visit.profile) ?? `${name}, your table's got me stumped. Tell me what you can eat.`, mood: "worried" };
  keepBig(d, visit, minutes);
  const line = pick(dinnerLines(visit, minutes), visit);
  return { say: labelled(fillCall(line, visit, minutes), visit.profile), mood: "fired", line };
}
