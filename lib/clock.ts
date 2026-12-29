// The hour in diner talk, and which meal it is.
import { words } from "./words";

// ---- the hour ----
const HOURS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
const FIVES = ["", "five", "ten", "quarter", "twenty", "twenty-five", "half"];
/** «ten past two», to the nearest five minutes. */
export function hourSaid(minutes: number): string {
  const near = (Math.round(minutes / 5) * 5) % 1440;
  const past = near % 60;
  const hour = Math.floor(near / 60);
  const name = (h: number) => (h % 24 === 0 ? "midnight" : h === 12 ? "noon" : HOURS[h % 12]!);
  if (!past) return hour % 12 ? `${name(hour)} o'clock` : name(hour);
  return past <= 30 ? `${FIVES[past / 5]} past ${name(hour)}` : `${FIVES[(60 - past) / 5]} to ${name(hour + 1)}`;
}

const CLOCK_WORD = `(?:${HOURS.join("|")}|noon|midnight|\\d{1,2})`;
const HOUR_TALK = new RegExp([
  "\\b\\d{1,2}:\\d{2}\\b", "\\b\\d{1,2}\\s?[ap]\\.?m\\b", `\\b(?:five|ten|quarter|twenty(?:-five)?|half|\\d{1,2}) (?:past|to|after|till) ${CLOCK_WORD}\\b`,
  `\\b${CLOCK_WORD} o['’]?clock\\b`, `\\b(?:${HOURS.join("|")})[- ](?:oh[- ]\\w+|ten|fifteen|twenty|thirty|forty(?:-five)?|fifty)\\b`,
  `\\b(?:at|past|almost|nearly) (?:${HOURS.join("|")})\\b`, "\\b(?:noon|midnight)\\b",
].join("|"), "gi");
/** Whether these words already say what time it is now; another hour («since noon») is not it. */
export function saysHour(say: string, minutes: number): boolean {
  const hour = Math.floor(minutes / 60);
  const now = [hour, hour + 1].flatMap((h) => [HOURS[h % 12]!, String(h % 12 || 12), String(h % 24), ...(h % 24 ? h === 12 ? ["noon"] : [] : ["midnight"])]);
  return (say.match(HOUR_TALK) ?? []).some((m) => (m.toLowerCase().match(/[a-z]+|\d+/g) ?? []).some((w) => now.includes(String(Number(w) || w))));
}

/** What people call eating at this hour. */
export const mealAt = (minutes: number) =>
  minutes >= 4 * 60 && minutes < 11 * 60 ? "breakfast" : minutes >= 11 * 60 && minutes < 16 * 60 ? "lunch"
  : minutes >= 16 * 60 && minutes < 22 * 60 ? "dinner" : "late supper";
const FITS: Record<string, [number, number][]> = {
  breakfast: [[4, 11]], brunch: [[10, 14]], lunch: [[11, 16.5]], dinner: [[16, 24], [0, 2]], supper: [[16, 24], [0, 2]],
};
const MEAL = /\b(breakfast|brunch|lunch|dinner|supper)\b/gi;
// About another meal than the one in front of them.
const ELSEWHERE = /\b(?:since|after|before|till|until|last|no|skipped|missed|tonight['’]s|tomorrow['’]s|yesterday['’]s)\s+(?:the |your |my )?$/i;
/** The meal he names for what they just ate fits the hour, unless the word was theirs. */
export function rightMeal(say: string, heard: string, minutes: number): string {
  const fits = (meal: string) => FITS[meal.toLowerCase()]!.some(([from, to]) => minutes >= from * 60 && minutes < to * 60);
  return (say.match(/[^.!?]+[.!?]*\s*/g) ?? [say]).map((sentence) => {
    const named = sentence.match(MEAL) ?? [];
    if (named.some(fits) || sentence.includes("?")) return sentence; // «breakfast for dinner»; a question is about the next one
    return sentence.replace(MEAL, (meal, _, at: number) => {
      if (words(heard).includes(words(meal)[0]!) || ELSEWHERE.test(sentence.slice(0, at))) return meal;
      const right = mealAt(minutes);
      return /^[A-Z]/.test(meal) ? right[0]!.toUpperCase() + right.slice(1) : right;
    });
  }).join("");
}
