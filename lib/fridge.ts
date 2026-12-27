// Refrigerator dining: where they are standing, and one cold plate out of what they see.
import { brokenRule } from "./billy";
import type { Profile } from "./store";

const PLACES: [string, RegExp][] = [
  ["Waterfront", /\b(?:standing )?(?:over|at|by|in) (?:the|my) (?:kitchen )?sink\b/i],
  ["Refrigerator Room", /\b(?:(?:standing |staring )?(?:at|in front of|by|into|in) (?:the|my) (?:open )?(?:fridge|refrigerator|icebox)|with the fridge(?: door)? open)\b/i],
  ["Drive-Through", /\b(?:in (?:the|my) (?:car|truck|van)|behind the wheel|(?:in|at) the drive[- ]?(?:thru|through)|while (?:i'?m )?driving)\b/i],
  ["Room Service", /\bin (?:(?:the|my) )?bed\b/i],
  ["The Office", /\b(?:at|on) (?:the|my) (?:desk|computer|keyboard|laptop)\b/i],
  ["The Bar", /\b(?:standing up|(?:(?:standing )?(?:at|on|over) (?:the|my|a) (?:kitchen )?counter))\b/i],
];

export const placeOf = (said: string): string | null => PLACES.find(([, re]) => re.test(said))?.[0] ?? null;

// The words for where they are, taken out of the words for what they are eating.
export const withoutPlace = (text: string) =>
  PLACES.reduce((out, [, re]) => out.replace(re, ""), text)
    .replace(/\s+/g, " ").replace(/^[\s,.;:!-]+|[\s,;:!-]+$/g, "")
    .replace(/^(?:i'?m|i am|(?:(?:the|my) )?(?:kitchen )?(?:sink|fridge|refrigerator|car|bed|desk|counter))$/i, "");

// «I'm at the fridge», with or without what they already see.
const AT_FRIDGE = /^(?:(?:hey|ok|okay|billy|so|um)[\s,]+)*(?:(?:i'?m|i am|i’m) )?(?:(?:standing |staring )?(?:at|in front of|by|into|looking in(?:to)?) )?(?:the|my) (?:open )?(?:fridge|refrigerator|icebox)(?: (?:with the door open|right now))?(?:$|\s*[.!?…,:;]+\s*)/i;

export function atFridge(said: string): { seen: string } | null {
  const m = said.trim().match(AT_FRIDGE);
  return m ? { seen: said.trim().slice(m[0].length).trim() } : null;
}

export const emptyFridge = (said: string) =>
  /^(?:(?:there'?s|i (?:see|got)) )?(?:nothing|nada|not much|it'?s empty|empty|never ?mind|forget it)(?: (?:in there|at all))?[.!]*$/i.test(said.trim());

// Talk about something else: an order, a correction, a question.
const OTHER = /\?|^(?:nah|no|nope|actually|half|take|remove|scratch)\b|\bhalf of\b|\b(?:i'?m|i’m|i am) (?:having|eating|gonna|going)\b|\bi (?:had|ate|just ate)\b/i;

// The things they named, in their own words; null when this is not a list of things.
export function thingsSeen(said: string): string[] | null {
  if (OTHER.test(said)) return null;
  const things = said.replace(/[.!]+$/, "")
    .split(/\s*(?:[,;.]|\band\b|\bplus\b|&)\s*/i)
    .map((s) => s
      .replace(/^(?:(?:um|uh|oh|well|ok|okay|and|also|then|i see|i got|i have|got|there'?s|there is|there are|we have|we got)\s+)+/i, "")
      .replace(/^(?:(?:a|an|the|some|that|this|these|those|my|one)\s+)+/i, "")
      .trim().slice(0, 30))
    .filter((s) => /[a-z]/i.test(s));
  return things.length ? things : null;
}

// Allergies and nevers are filtered here, never left to the model. Four things make a plate.
export function coldPlate(things: string[], profile: Profile | null) {
  const out = things.filter((t) => brokenRule(t, profile));
  return { on: things.filter((t) => !out.includes(t)).slice(0, 4), out };
}
