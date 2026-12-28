// Dinner and the calls: what is due, what goes on the table, what he remembers.
import { VARIANTS, isSafe, labelled, pick, unknownAllergies, words } from "./billy";
import { hadLunch } from "./nudge";
import { LEAN_NOTE, TONIGHT, goalOf, selfName, slowing } from "./goals";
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
  const unknown = unknownAllergies(visit.profile);
  return unknown.length ? `${because} Check the label for ${unknown.join(", ")}.` : because;
}

export function makeDinner(plate: string, visit: Visit, crossed: string | null = null, why?: string, lean = false): Dinner {
  const n = visit.lines.length;
  const because = why ?? (n === 0 ? "Your check's blank. The pencil's insulted." : `${n} on your check today. Time for somethin' with a plate.`);
  return {
    plate, for: visit.profile?.table.length || 1, pull: pullFor(plate, visit), crossed,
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
  const liked = visit.profile?.plates.length ? visit.profile.plates : HOUSE_PLATES;
  const fine = liked.filter((p) => isSafe(p, visit.profile));
  return fine.length ? fine : STAND_INS.filter((p) => isSafe(p, visit.profile));
}

export function chooseDinner(visit: Visit, minutes: number): Dinner | null {
  const plates = platesFor(visit);
  if (!plates.length) return null;
  // Slowing somebody down leans to the plates with something green, when there are any.
  const lean = slowing(visit, selfName(visit), minutes);
  const green = lean ? plates.filter((p) => GREEN.test(p)) : [];
  const from = green.length ? green : plates;
  let plate = from[Number(visit.day.replaceAll("-", "")) % from.length]!;
  let crossed: string | null = null;
  let why: string | undefined;

  const kinds = kindsOfDay(visit, minutes);
  const kept = visit.nahs.filter((n) => n.day !== visit.day && isSafe(n.wanted, visit.profile));
  for (const kind of kinds) {
    const nah = kept.find((n) => n.kinds.includes(kind));
    if (!nah) continue;
    // If the turn of the plates already landed on what he wanted, the pick to cross out is the old one.
    const own = same(plate, nah.wanted) && isSafe(nah.refused, visit.profile) ? nah.refused : plate;
    plate = nah.wanted;
    crossed = same(own, plate) ? null : own;
    why = `${LAST_TIME[kind] ?? `Last ${kind}`}, you said nah to ${nah.refused.toLowerCase()} and wanted ${nah.wanted.toLowerCase()}.`;
    break;
  }
  if (kinds.includes("missed lunch")) {
    why = `${why ? `${why} ` : ""}No lunch on your check, so it's a big one. I saved room.`;
  }
  if (goalOf(visit) === "both" && kinds.includes("missed lunch")) why = `${why} ${TONIGHT}`;
  return makeDinner(plate, visit, crossed, why, lean);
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

// ---- when he speaks first ----
function hungryFor(visit: Visit, minutes: number) {
  const last = Math.max(WAKING[0], ...visit.lines.map((l) => minutesOf(l.at)));
  return minutes - last >= (visit.profile?.checkAfterHours ?? 4) * 60;
}

export function dueCall(visit: Visit, minutes: number): "missed" | "dinner" | null {
  if (!visit.profile || minutes < WAKING[0] || minutes > WAKING[1]) return null;
  // No lunch brings dinner an hour forward.
  const early = kindsOfDay(visit, minutes).includes("missed lunch") ? 60 : 0;
  if (!visit.rang.dinner && minutes >= minutesOf(visit.profile.dinnerAt) - early) return "dinner";
  if (!visit.rang.missed && hungryFor(visit, minutes)) return "missed";
  return null;
}

// Picks the dinner if there is none, marks the call as made and returns what he says.
export function ring(kind: "missed" | "dinner", visit: Visit, minutes: number): { say: string; mood: Mood } {
  const name = visit.profile?.name || "pal";
  const fill = (line: string, plate = "", pull = "") =>
    line.replace("NAME", () => name).replace("PLATE", () => plate).replace("PULL", () => pull)
      .replace(/(^|[.!?] )([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
  visit.rang[kind] = true;
  if (kind === "missed") {
    visit.moves.missed = true; // a missed meal: nobody gets slowed down today
    return { say: fill(pick(goalOf(visit) === "both" ? VARIANTS.both : VARIANTS.missed, visit)), mood: "worried" };
  }

  if (hungryFor(visit, minutes)) visit.rang.missed = true; // this call covers the empty hours too
  visit.dinner ??= chooseDinner(visit, minutes);
  const d = visit.dinner;
  if (d?.lean && !slowing(visit, selfName(visit), minutes)) unlean(d);
  if (!d) return { say: `${name}, your table's got me stumped. Tell me what you can eat.`, mood: "worried" };
  const lines = d.lean ? VARIANTS.lean
    : !kindsOfDay(visit, minutes).includes("missed lunch") ? VARIANTS.dinner
    : minutes < minutesOf(visit.profile?.dinnerAt ?? "16:00") ? VARIANTS.early : VARIANTS.hungry;
  return { say: labelled(fill(pick(lines, visit), d.plate, d.pull), visit.profile), mood: "fired" };
}
