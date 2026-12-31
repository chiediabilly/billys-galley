// Refrigerator dining: where they are standing, and one cold plate out of what they see.
import { contentKnown, realAllergy } from "./allergens";
import { brokenRule, words } from "./billy";
import { barred, hasRecipe, judge } from "./recipes";
import type { Line, Profile } from "./store";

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
const AT_FRIDGE = /^(?:(?:hey|ok|okay|billy|so|um)[\s,]+)*(?:(?:i'?m|i am|i’m) )?(?:(?:standing |staring )?(?:at|in front of|by|into|looking in(?:to)?) )?(?:the|my) (?:open )?(?:fridge|refrigerator|icebox)(?: (?:with the door open|right now))?(?:$|\s*[.!?…,:;]+\s*|\s+and\s+(?=(?:there['’]?s|there is|i(?:['’]ve)? (?:got|see|have))\b))/i;

// «the fridge is empty» is an arrival with nothing in it.
const BARE = /^(?:(?:ugh|um|uh|oh|well|billy)[\s,]+)*(?:(?:my|the) (?:fridge|refrigerator|icebox)(?:['’]s| is)? (?:completely |totally |basically )?(?:empty|bare)|(?:there['’]?s |there is |i(?:['’]ve)? (?:got |have )?)?(?:got )?nothing in (?:my|the) (?:fridge|refrigerator|icebox))[.!]*$/i;

export function atFridge(said: string): { seen: string } | null {
  if (BARE.test(said.trim())) return { seen: "nothing" };
  const m = said.trim().match(AT_FRIDGE);
  return m ? { seen: said.trim().slice(m[0].length).trim() } : null;
}

export const emptyFridge = (said: string) =>
  /^(?:(?:um|uh|oh|well|and|but)[\s,]+)*(?:(?:there['’]?s|there is|(?:i|we)(?: have|['’]ve)? (?:see|got|have)|got) )?(?:(?:absolutely|literally|basically|pretty much) )?(?:nothing|nada|zip|not much|no food|it['’]?s empty|it is empty|empty)(?: (?:in there|in it|here|at all|to eat|left))*[.!]*$/i.test(said.trim()) ||
  /^(?:(?:um|uh|oh|well|and|but)[\s,]+)*(?:there['’]?s not|there (?:is|are)n['’]?t|(?:i|we) (?:don['’]?t|do not) (?:see|have|got)|(?:i|we) haven['’]?t got) (?:anything|a thing|any food|much)(?: (?:in there|in it|here|at all|to eat|left))*[.!]*$/i.test(said.trim());

export const givesUp = (said: string) => /^(?:never ?mind|forget it)[.!]*$/i.test(said.trim());

// Talk about something else: an order, a correction, a question.
const OTHER = /\?|^(?:nah|no|nope|actually|half(?! an? )|take|remove|scratch)\b|\bhalf of\b|\b(?:i'?m|i’m|i am) (?:having|eating|gonna|going)\b|\bi (?:had|ate|just ate)\b/i;

// ---- what is said there and is no food ----
// Talk: a name with one of these in it is a sentence, unless the table knows it.
const TALK = new Set(("i im ive id ill you your youre he she we they it its is are was were be been am do does did dont doesnt didnt cant couldnt could should would will wont "
  + "what whats which who how where when why know think guess see look looks looking want need have has had got get eat eating eaten ate snack hungry bored help sure unsure dunno idk idea clue "
  + "maybe whatever anything something everything nothing none not no yes yeah yep ok okay please thanks thank sorry hi hello hey bye well wait "
  + "hm hmm hmmm um umm uh uhh er erm meh wow ugh smell smells smelly weird tell question beats "
  + "boh mah so lo saprei che cosa posso mangio mangiare forse niente nulla qualcosa ho fame sono credo vediamo").split(" "));
// What may stand beside those in an answer that says nothing.
const SMALL = new Set("a an the some of in there here to and or me my much many lot lots just really good let that this ne un non stuff thing things food foods light lightbulb air broken".split(" "));
const tokensOf = (s: string) => s.toLowerCase().replace(/['’]/g, "").match(/[a-zà-ÿ]+/g) ?? [];
const HEM = /^(?:(?:h+m+|u+m+|u+h+|e+r+m*|oh|well|so|ok|okay|and|hey|billy|maybe|perhaps|probably|i (?:think|guess)|forse)[\s,.]+)+/i;

/** Whether these words can be the name of something to eat. `known` is the food table. */
export const looksFood = (name: string, known: (food: string) => boolean): boolean => {
  if (known(name)) return true;
  const said = tokensOf(name);
  return said.length > 0 && !said.some((w) => TALK.has(w)) && !said.every((w) => SMALL.has(w));
};
/** «I don't know», «hmm», «stuff»: words, and nothing in them. */
export const noAnswer = (said: string) => { const all = tokensOf(said); return all.length > 0 && all.every((w) => TALK.has(w) || SMALL.has(w)) && !ASKS.test(said.replace(HEM, "")); };
const ASKS = /^(?:(?:what|which|who|how|where|when|why)(?:['’]?s)?\b(?! about\b)|(?:is|are|does|did|should|would|will|could|can|do|has|am|was|were) (?:i|you|we|it|this|that|these|those|the|my|there|he|she|they|any|an?)\b|(?:cosa|che|come|quanto|quale|perch[eé]|posso|si può)\b|.*(?:^|\s)(?:è|sono|e['’]) (?:ancora|già|sempre)(?:\s|$))/i;
/** A question asked in front of the fridge. Only its words say so: a voice goes up at the end of a list too. */
export const asksThere = (said: string) => ASKS.test(said.trim().replace(HEM, ""));
/** Whether something is still good: nobody can say that from behind a counter. */
export const asksIfGood = (said: string) => asksThere(said) && /\b(?:still|old|expired|rotten|moldy?|spoiled|gone (?:bad|off)|buon[oaie]|scadut[oaie]|vecchi[oa])\b|\b(?:is|are)\b.*\b(?:ok|okay|good|fine|safe|bad|off)\b|\bhow long\b.*\b(?:keeps?|last|good)\b/i.test(said);

// The things they named, in their own words; null when this is not a list of things.
export function thingsSeen(said: string, known: (food: string) => boolean = () => false): string[] | null {
  said = said.trim().replace(/[\s?]+$/, "").replace(HEM, "").replace(/^(?:what|how) about\s+/i, "");
  if (OTHER.test(said)) return null;
  const things = said.replace(/[.!]+$/, "")
    .split(/\s*(?:[,;.]|\band\b|\bplus\b|&)\s*/i)
    .map((s) => s
      .replace(/^(?:(?:um|uh|oh|well|ok|okay|and|also|then|maybe|perhaps|probably|i think|i guess|i can see|i see|i got|i have|i(?:'|’)ve got|got|there'?s|there is|there are|we have|we got)\s+)+/i, "")
      .replace(/^(?:(?:a|an|the|some|that|this|these|those|my|one)\s+)+/i, "")
      .trim())
    .filter((s) => /[a-z]/i.test(s) && !emptyFridge(s) && looksFood(s, known)); // «nothing» is not on the menu
  return things.length ? things : null;
}

// Allergies and nevers are filtered here, never left to the model. Four things make a plate.
// At an allergy table a thing nobody can know the inside of is left off with the others.
export function coldPlate(things: string[], profile: Profile | null) {
  const strict = !!profile?.allergies.some(realAllergy);
  const known = (t: string) => contentKnown(t) || (hasRecipe(t) && !barred(judge(t, profile)));
  const out = things.filter((t) => brokenRule(t, profile) || (strict && !known(t)));
  return { on: things.filter((t) => !out.includes(t)).slice(0, 4), out };
}

// ---- taking things off a plate ----
export type Cut = { id: number; gone: string[]; left: string[] };

const LEAD = /^(?:(?:oh|um|uh|nah|no(?=[,.!])|nope|actually|wait|sorry|hey|billy|and|also|please|can you|could you|just)[\s,.!]+)*/i;
const TAIL = /(?:[\s,]+(?:please|billy|though|thanks|(?:from|off|on) (?:the|that|my) (?:plate|check|line)|from (?:it|that)))+$/i;
// Each catches the things to go, and nothing else.
const CUTS = [
  /^(?:i )?(?:take|took|pull|leave|left) (?:off|out) (.+)$/i,
  /^(?:i )?(?:take|took|pull|leave|left) (.+?) (?:off|out)$/i,
  /^(?:remove|lose|drop|scratch|skip|hold|ditch|minus|without|no|not) (.+)$/i,
  /^i (?:didn['’]?t|did not|never) (?:eat|have|ate|had|use) (.+)$/i,
  /^(?:there['’]?s|there is|there was|there wasn['’]?t|there isn['’]?t) (?:no|any) (.+)$/i,
  /^(.+) off$/i,
];
// Worked out on use: this file and billy.ts import each other.
const core = (s: string) => {
  const small = words("a an the that this some of my half quarter");
  return words(s).filter((w) => !small.includes(w));
};
const itemsOf = (line: Line) => line.what.split(", ");

// The one item these words mean: said whole, or the only one that has all of them.
function itemMeant(piece: string, items: string[]): string | null {
  const said = core(piece);
  if (!said.length) return null;
  const exact = items.find((i) => core(i).join(" ") === said.join(" "));
  if (exact) return exact;
  const part = items.filter((i) => said.every((w) => core(i).includes(w)));
  return part.length === 1 ? part[0]! : null;
}

// «take the ham off», read in code: every thing named has to be on one plate, or it is not this.
export function plateCut(said: string, lines: Line[], seat: string | null = null): Cut | null {
  const text = said.trim().replace(/[.!]+$/, "").replace(LEAD, "").replace(TAIL, "");
  const object = CUTS.map((re) => text.match(re)?.[1]).find(Boolean);
  if (!object) return null;
  const pieces = object.replace(TAIL, "").split(/\s*(?:,|\band\b|\bor\b|&)\s*/i).filter((p) => core(p).length);
  if (!pieces.length) return null;
  const newest = [...lines].reverse();
  for (const line of seat ? [...newest.filter((l) => l.who === seat), ...newest.filter((l) => l.who !== seat)] : newest) {
    if (!line.plate) {
      // Something newer goes by that name: that is the one they mean.
      if (pieces.every((p) => core(p).every((w) => core(line.what).includes(w)))) return null;
      continue;
    }
    const items = itemsOf(line);
    const gone = pieces.map((p) => itemMeant(p, items));
    if (gone.every(Boolean)) return { id: line.id, gone: items.filter((i) => gone.includes(i)), left: items.filter((i) => !gone.includes(i)) };
  }
  return null;
}

// They said the whole of it goes.
export const wholePlate = (said: string) =>
  /\b(it|everything|all of (it|that|them)|them all|(the|that|this|my) (whole |last |fridge |cold )?(plate|thing|lot|line|one)|whole (plate|thing))\b|\b(that|this)( off| out)?( please)?\s*[.!]*$/i.test(said);

// A plate of several things, and which of them their words name anywhere.
export function mentioned(said: string, line: Line): Cut | null {
  const items = itemsOf(line);
  if (!line.plate || items.length < 2) return null;
  const heard = words(said);
  const gone = items.filter((i) => core(i).length && core(i).every((w) => heard.includes(w)));
  return { id: line.id, gone, left: items.filter((i) => !gone.includes(i)) };
}
