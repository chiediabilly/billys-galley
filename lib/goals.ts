// What he is here for, per grown-up: make me eat, slow me down, bit of both, or just write it down.
// Everything here is decided in code, the floor above all: the model is never asked and never told.
import type { Goal, Person, Visit } from "./store";

export const GOALS: Goal[] = ["feed", "slow", "both", "write"];
export const TONIGHT = "Eat now or you'll clean out the icebox at ten.";
export const LEAN_NOTE = "Somethin' green on it, one good helping.";

// ---- said out loud ----
const SAID: [Goal, RegExp][] = [
  ["write", /\b(?:just write it (?:all )?down|(?:don'?t|do not|stop) slow(?:ing)? me down)\b/i],
  ["both", /\b(?:(?:a )?(?:little )?bit of both|nothing all day(?: and|,)? (?:and )?(?:then )?everything at night)\b/i],
  ["slow", /(?<!(?:don'?t|not) )\b(?:(?:i (?:want|need|would like|'?d like|'?m trying|am trying)|help me) (?:to )?(?:eat less(?=$|[.,!?]| (?:please|billy|now|lately|at night|from now on))(?!,? and less)|slow down(?: on (?:the )?(?:food|eating))?)|slow me down|i (?:keep |always )?overeat(?:ing)?|i eat too much(?!\s+\w))/i],
  ["feed", /\b(?:make me eat|remind me to eat|i (?:keep |always )?forget(?:ting)? to eat(?!\s+\w))/i],
];

// The goal they spoke, and the rest of the sentence: food in it still goes on the check.
export function goalSaid(said: string): { goal: Goal; rest: string } | null {
  for (const [goal, re] of SAID) {
    const m = said.match(re);
    if (m) return { goal, rest: said.replace(m[0], "").replace(/^[\s,.;:!-]+/, ", ").trim() };
  }
  return null;
}

// ---- whose ----
export const selfName = (visit: Visit) => visit.profile?.name || "you";
const seatOf = (visit: Visit, who: string): Person | undefined => {
  const p = visit.profile;
  return p?.table.find((x) => (x.kind === "me" ? p.name || x.name : x.name) === who);
};
const isSelf = (visit: Visit, who: string) => who === selfName(visit);

export const isKid = (visit: Visit, who: string) => seatOf(visit, who)?.kind === "kid";
/** What they chose or said, and nothing made up. */
export const chosenGoal = (visit: Visit, who = selfName(visit)): Goal | undefined =>
  seatOf(visit, who)?.goal ?? (isSelf(visit, who) ? visit.goal : undefined);
/** At a table of theirs nothing chosen means «make me eat». */
export const goalOf = (visit: Visit, who = selfName(visit)): Goal | undefined =>
  chosenGoal(visit, who) ?? (seatOf(visit, who)?.kind === "me" ? "feed" : undefined);

export function setGoal(visit: Visit, who: string, goal: Goal) {
  const seat = seatOf(visit, who);
  if (seat) {
    if (seat.kind !== "kid") seat.goal = goal;
  } else if (isSelf(visit, who)) visit.goal = goal;
}

// Lines from before there was a table are «you»: still theirs once they have a name.
const linesOf = (visit: Visit, who: string) => visit.lines.filter((l) => l.who === who || (l.who === "you" && isSelf(visit, who)));

// ---- the floor: a missed meal, or very little for the hour, and he feeds ----
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
// Never shown to anybody: under this by that hour is too little to slow anybody down.
const LITTLE: [number, number][] = [[21, 1000], [18, 800], [14, 500], [11, 200]];

const PROPER = 800;

export function isShort(visit: Visit, who: string, minutes: number): boolean {
  if (visit.moves.missed || visit.moves.trouble) return true;
  const mine = linesOf(visit, who);
  const noLunch = minutes >= 14 * 60 && !mine.some((l) => minutesOf(l.at) >= 10 * 60 && minutesOf(l.at) < 15 * 60);
  const least = LITTLE.find(([hour]) => minutes >= hour * 60)?.[1] ?? 0;
  const eaten = mine.reduce((sum, l) => sum + (l.kcal ?? 0), 0);
  // A lunch written down late is still a lunch: a proper amount on the check settles it.
  return (noLunch && eaten < PROPER) || eaten < least;
}

// «Bit of both»: he feeds by day, and from five o'clock, once they have eaten, he slows.
const EVENING = 17 * 60;
export const slowing = (visit: Visit, who: string, minutes: number) =>
  (goalOf(visit, who) === "slow" || (goalOf(visit, who) === "both" && minutes >= EVENING)) && !isKid(visit, who) && !isShort(visit, who, minutes);

// ---- what they ask him ----
export const asksTotal = (said: string) => /\bhow (?:am i|'?m i|i'?m) doin['g]?\s*(?:\?|$|today|so far)|\bwhat'?s my total\b/i.test(said);
export const wantsToSkip = (said: string) =>
  /\b(?:help me|want to|wanna|trying to|gonna|going to)\s+skip\s+(?:a meal|breakfast|lunch|dinner|supper|eating)\b/i.test(said);
export const eitherWay = (said: string) =>
  /^(?:(?:um|uh|oh|well|yeah|nah|i'?m|just|a bit of)[\s,]+)*(?:standing(?: here| around)?|hungry|bored|both|neither|yes|no)[.!]*$/i.test(said.trim());

export function total(visit: Visit, who: string): { kcal: number; counted: boolean; all: boolean } {
  const mine = linesOf(visit, who);
  const known = mine.filter((l) => l.kcal !== null);
  return { kcal: known.reduce((n, l) => n + l.kcal!, 0), counted: known.length > 0, all: known.length === mine.length };
}

// ---- the moves: one at a time ----
export const asksSeconds = (said: string) =>
  /(?:\b(?:for|having|get|getting|want|grabbing|have) seconds\b|^\s*seconds\b|\b(?:another|one more) (?:plate|bowl|helping)\b|\bgoing back for more\b)/i.test(said);
export const picking = (said: string) => /\b(?:snack(?:ing)?|nibbl(?:e|ing)|picking at|grazing|standing here)\b/i.test(said);
export const alreadyAte = (said: string) => /\b(?:had|ate|finished|was|did)\b/i.test(said);
export const MEAL_SIZE = 400;
