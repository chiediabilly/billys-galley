// What he keeps instead of numbers: a stroke for each time they fed themselves, one word for the day,
// and a corrected line said as what it now is. The count under all of it stays in the database.
import { selfName } from "./goals";
import type { Line, Visit } from "./store";

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const ONE_TIME = 20; // minutes: said this close together is one time

// Water, coffee and tea with nothing much in them are written down, but nobody has eaten.
const CUP = /\b(water|coffee|espresso|americano|tea)\b/i;
export function isEating(line: Pick<Line, "what" | "kcal">): boolean {
  if (line.kcal === null) return !CUP.test(line.what);
  return line.kcal > 0 && !(CUP.test(line.what) && line.kcal <= 50);
}

export const ownLines = (visit: Visit) => {
  const self = selfName(visit);
  return visit.lines.filter((l) => l.who === self || l.who === "you");
};

export const DAY_WORDS = ["Runnin' on fumes", "Somethin' in the tank", "Fed", "Fed, and then some"] as const;
export type DayWord = (typeof DAY_WORDS)[number];

// How much of an ordinary day should be in them by now.
export const dayGone = (minutes: number) => Math.min(1, Math.max(0.3, (minutes - 7 * 60) / (13 * 60)));

function dayWord(visit: Visit, minutes: number): DayWord | null {
  const mine = ownLines(visit);
  if (!mine.length && minutes < 11 * 60) return null;
  const kcal = mine.reduce((n, l) => n + (l.kcal ?? 0), 0);
  const ratio = kcal / (2000 * dayGone(minutes));
  if (kcal >= 2500) return DAY_WORDS[3];
  if (kcal < 150 || ratio < 0.35) return DAY_WORDS[0];
  return ratio < 0.8 ? DAY_WORDS[1] : DAY_WORDS[2];
}

export function tally(visit: Visit, minutes: number): { strokes: number; word: DayWord | null } {
  const times = ownLines(visit).filter(isEating).map((l) => minutesOf(l.at)).sort((a, b) => a - b);
  let strokes = 0;
  let began = -Infinity;
  for (const at of times) if (at - began > ONE_TIME) [strokes, began] = [strokes + 1, at];
  return { strokes, word: dayWord(visit, minutes) };
}

// ---- «half of that» ----
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const singular = (w: string) => w.replace(/(?<=(ch|sh|ss|x|to))es$|(?<=[^s])s$/i, "");
const portion = (share: number) =>
  share < 0.29 ? "a quarter of" : share < 0.42 ? "a third of" : share < 0.62 ? "half" : share < 0.95 ? "most of"
  : share < 1.75 ? "extra" : share < 2.5 ? "double" : "a lot of";

export function portioned(what: string, share: number): string {
  if (Math.abs(share - 1) < 0.05) return what;
  const count = what.match(new RegExp(`^(${NUMBERS.slice(2).join("|")}|\\d+)\\s+(\\S+)(.*)$`, "i"));
  if (count) {
    const had = NUMBERS.indexOf(count[1]!.toLowerCase());
    const left = (had > 0 ? had : Number(count[1])) * share;
    if (Number.isInteger(left) && left >= 1 && left <= 12) return `${NUMBERS[left]} ${left === 1 ? singular(count[2]!) : count[2]}${count[3]}`;
  }
  const said = portion(share);
  const one = what.match(/^(an?)\s+(.+)$/i);
  if (share > 1) return `${said} ${one ? one[2] : what}`;
  if (one || count) return `${said} ${what}`;
  return `${said} ${/^(the|my|some)\b/i.test(what) ? "" : "the "}${what}`;
}
