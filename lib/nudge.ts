// Three answers when he yells: Ate already, Ten minutes, 86 Billy today. Read in code, never by the brain.
import type { Visit } from "./store";

// Fixed lines: each voice is bought once and kept for everybody.
export const NUDGE = {
  ate: "Good. What was it?",
  later: "Ten minutes. Clock's tickin'.",
  off: "Aye, Chef.",
  back: "Back on the grill. What're you havin'?",
  backMissed: "Ten minutes is up. Same question: what're you eatin'?",
  backDinner: "Ten minutes is up. DISH, still on the rail. Move it.",
};

export type Answered = "ate" | "later" | "off" | "back";
const WAIT = 10;

// The whole thing said or nothing: a sentence with more in it goes to the kitchen.
const LEAD = String.raw`^(?:(?:yeah|yes|yep|oh|um|uh|hey|no|nah|relax|billy)[\s,.!]+)*`;
const TAIL = String.raw`(?:[\s,]+(?:billy|chef|thanks|please))*[\s.!]*$`;
const said = (core: string) => new RegExp(`${LEAD}(?:${core})${TAIL}`, "i");
const SAID: [Answered, RegExp][] = [
  ["ate", said(String.raw`(?:(?:i(?:['’]ve| have)? )?(?:already )?(?:ate|eaten)|i(?:['’]ve)? (?:already )?had (?:it|lunch|dinner|breakfast))(?: already)?|already had (?:it|lunch|dinner|breakfast)`)],
  ["later", said(String.raw`(?:just )?(?:gimme|give me) (?:ten|10)(?: more)?(?: min(?:ute)?s?)?|(?:ten|10)(?: more)? min(?:ute)?s?`)],
  ["off", said(String.raw`(?:86|eighty[\s-]?six)[\s,]+billy(?: today| for today)?|leave me alone (?:today|for today|for the day)`)],
  ["back", said(String.raw`let (?:him|billy) back in`)],
];
export const nudgeSaid = (text: string): Answered | null => SAID.find(([, re]) => re.test(text.trim()))?.[0] ?? null;

const today = (visit: Visit) => (visit.nudge && visit.nudge.day === visit.day ? visit.nudge : null);
export const isOff = (visit: Visit) => !!today(visit)?.off;
export const hadLunch = (visit: Visit) => !!today(visit)?.lunch;

// A call still waiting for an answer: anything written on the check since answers it.
export const standing = (visit: Visit) => {
  const open = today(visit)?.open;
  return open && visit.nextId === open.mark ? open : null;
};

export function called(visit: Visit, kind: "missed" | "dinner", say: string, again = false, line?: string, led = false) {
  visit.nudge = { ...today(visit), day: visit.day, open: { kind, say, mark: visit.nextId, ...(again ? { last: true } : {}), ...(line ? { line } : {}), ...(led ? { led } : {}) } };
}

// The promised call, once its time has come.
export function callback(visit: Visit, minutes: number): "missed" | "dinner" | null {
  const open = standing(visit);
  return open?.back !== undefined && minutes >= open.back ? open.kind : null;
}
export const waiting = (visit: Visit) => standing(visit)?.back !== undefined;

// Does it, and returns what he says; null when there is nothing it can answer.
export function answer(what: Answered, visit: Visit, minutes: number): string | null {
  const now = today(visit) ?? { day: visit.day };
  const open = standing(visit);
  if (what === "off") {
    visit.nudge = { day: now.day, lunch: now.lunch, off: true };
    return NUDGE.off;
  }
  if (what === "back") {
    if (!now.off) return null;
    visit.nudge = { day: now.day, lunch: now.lunch };
    return NUDGE.back;
  }
  if (!open) return null;
  if (what === "ate") {
    // Their word is enough: that meal is not asked about again today.
    visit.rang.missed = true;
    visit.nudge = { day: now.day, lunch: now.lunch || minutes >= 11 * 60 };
    return NUDGE.ate;
  }
  if (open.last || open.back !== undefined) return null;
  open.back = Math.min(1439, minutes + WAIT);
  return NUDGE.later;
}

// Something else said after the callback: that was the last of it.
export function moveOn(visit: Visit) {
  if (standing(visit)?.last) delete visit.nudge!.open;
}

// What stands on the screen: the buttons and his words, the time pencilled in, or the stamp.
export function shown(visit: Visit) {
  if (isOff(visit)) return { off: true };
  const open = standing(visit);
  if (!open) return undefined;
  if (open.back !== undefined) {
    const two = (n: number) => String(n).padStart(2, "0");
    return { back: `${two(Math.floor(open.back / 60))}:${two(open.back % 60)}` };
  }
  return { buttons: open.last ? ["ate", "off"] : ["ate", "later", "off"], say: open.say };
}
