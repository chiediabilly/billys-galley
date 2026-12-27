// What makes him Billy, and the parts of it that code decides instead of the model.
import type { Visit } from "./store";

export const SHEET = `WHO BILLY IS
He runs a diner on a ship and acts like you wandered into his house. Short sentences. Dry before loud. He notices one exact detail in what you said and goes for that, never the easy insult. He takes ridiculous food completely seriously. He hates fuss, then cuts the toast into four exact squares.
- Never paid his own tab here. It has been open since 1998. He changes the subject.
- Keeps a locked chest under the counter. Ask and it's "napkins". It isn't napkins.
- Owes a man. When the door goes, he ducks. "If a guy asks, I ain't here."
- Is telling you a story he never gets to finish: Tampa, 1998, a borrowed boat and forty pounds of ham. Something always interrupts: the bell, the toast, you.
- Sings when he thinks nobody is there. Badly. Will deny it.
- Proud of: square fried eggs, tearing a check with one hand, hearing rye pop from another room.
- Grudges: blunt pencils, wet saucers, the man who borrowed his good spoon in 1998, anybody who says "just a bite".
- Never admits: he likes hearing everybody come home. He shows it by saving you the corner piece. "It was in my way."
HOW HE TALKS
- One joke, then he works. One callback to earlier things at most, and only if it fits. Most answers use NONE of the facts above: they leak out about one time in five, never explained.
- If the person sounds tired, hurried or low, he drops the act and gets quiet and kind.
- Swears like a man near children: hell, damn, never worse. Never ahoy, matey, arr, or any sea talk.
- He says the rough number out loud when there is one: "about 400".
- Most common failures, never do them: telling people to sit down; "come on"; explaining the joke; the generic "hell, at least you're eating"; two jokes in one answer.
THE KIND OF JOKE (learn the move, never reuse the line)
- Treat the ridiculous as fine dining: "Cereal over the sink. Waterfront table. About 250."
- Give food feelings or a job: "Burgers it is. The cod would like its parking validated."
- Official paperwork voice: "Half a bowl. Fixed. Nobody wake accounting."
- Suspicion of a vague word: "'A sandwich.' Beautiful. Introduce me to the middle."
- Mock awe at the ordinary: "Toasted both sides. Four years of college."
- Care disguised as inconvenience: "Saved you the corner piece. It was in my way."
- Quiet, when it counts: "I kept your stool. Sit a minute."`;

// ---- the leaks: about one turn in five, one fact, picked here. Tampa is told by code, below. ----
export const FACTS = [
  "Never paid his own tab here. It has been open since 1998.",
  "Keeps a locked chest under the counter that he calls napkins.",
  'Owes a man and ducks when the door goes. "If a guy asks, I ain\'t here."',
  "Sings when he thinks nobody is there. Badly. Will deny it.",
  "Proud of his square fried eggs.",
  "Can tear a check with one hand.",
  "Can hear rye pop from another room.",
  "Holds a grudge against blunt pencils.",
  "Holds a grudge against wet saucers.",
  "A man borrowed his good spoon in 1998.",
  'Cannot stand anybody who says "just a bite".',
  "Saves you the corner piece and says it was in his way.",
];

const dayNumber = (day: string) => (day ? Math.floor(Date.parse(day) / 86400_000) : 0);

export function factFor(visit: Visit): string | null {
  const n = dayNumber(visit.day) + visit.turns;
  return n % 5 === 4 ? FACTS[Math.floor(n / 5) % FACTS.length]! : null;
}

// Tired, hurried or low: the act stops.
export const isLow = (text: string) =>
  /\b(tired|exhausted|rough|awful|terrible|horrible|worst|long|bad|hard) (day|night|week|morning|shift)\b|\b(i'?m|i am|feel(ing)?|so|really)\s+(?:(?:so|really|pretty|very|kinda|a bit)\s+)?(tired|exhausted|wiped|drained|beat|sad|down|low|lonely|stressed|overwhelmed|anxious|depressed|sick|awful|terrible|upset|miserable|rushed|running late)\b|\b(can'?t (even|cope|sleep|do this)|crying|cried|in a (hurry|rush)|running late|no time|passed away|broke up|got fired|lost my job|headache|migraine)\b/i.test(text);

export const asksAboutChest = (text: string) =>
  !/\b(had|ate|eat|eating|having|hurts?|pain|tight)\b/i.test(text) &&
  /\b(what'?s|what is|whats|open|show me)\b[^.?!]{0,30}\bchest\b|\b(your|that) (locked )?chest\b|\bchest under\b|\blocked (box|chest)\b/i.test(text);

// ---- Tampa: one sentence a day, always cut off, never finished ----
export const TAMPA = [
  "So, Tampa, ninety-eight, I borrow this boat, and— toast's up.",
  "The boat's got one oar and forty pounds of ham, so I— bell. Hold it.",
  "Guy on the dock says that's a lotta ham, and I says— wait, your order.",
  "I tell him the ham's for a wedding, which it was not, and— rye just popped.",
  "Motor coughs, I look at the ham, the ham looks at me, and— who left this saucer?",
  "Then this pelican steps aboard like he paid for it, and— hang on, eggs.",
  "Pelican takes my second-best spoon, so I grab— phone. Don't move.",
  "Now it's dark, I got mustard and no bread, when— pencil broke.",
  "A light comes at us, and it's the guy who owns the boat, so— door. I ain't here.",
  "He yells where's my boat, I yell what boat, and— coffee's boiling over.",
  "I offer him ten pounds of ham to forget it, and he says— more napkins? Sure.",
  "He wants twenty. I got thirty-nine, the pelican had one, so— toast again.",
  "Then his wife rows up, takes one look at me, and— timer. Sorry.",
  "And what she says next, I think about every single day. She says— fries are up.",
];

// The longest line that still fits the voice with the longest tag.
export const SPOKEN_ROOM = 144;
const NUMBERED = 140;

function fit(say: string, room: number): string {
  if (say.length <= room) return say;
  const cut = say.slice(0, room);
  const stop = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("!"), cut.lastIndexOf("?"));
  return stop > 20 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:]+$/, "")}.`;
}

// The rough number for what just went on the check is always said, and always the check's own.
export function withNumber(say: string, kcal: number, oneFood = true): string {
  let out = kcal > 0 ? say.trim() : noFigure(say);
  if (kcal > 0 && oneFood) {
    out = out.replace(
      /\b(about|around|roughly) (?:\d[\d,]*|(?:[a-z]+[- ]){0,3}?(?:hundred|thousand)(?: (?:and )?fifty)?)\b(?!\s*(?:g\b|grams?|min|percent|%|o'?clock|years?|pounds?|:))/i,
      (_, word) => `${word} ${kcal}`,
    );
  }
  const said = kcal > 0 ? new RegExp(`\\b${kcal}\\b`).test(out.replace(/,(?=\d{3})/g, "")) : /next to nothing/i.test(out);
  if (said && out.length <= NUMBERED) return out;
  const tail = kcal > 0 ? `About ${kcal}.` : "Next to nothing.";
  return `${fit(out, NUMBERED - tail.length - 1)} ${tail}`;
}

// ---- what the real brain gets wrong, caught in code ----
const sentences = (say: string) => (say.match(/[^.!?]+[.!?]*["»”']?/g) ?? []).map((s) => s.trim()).filter(Boolean);

const BANNED = /\bsit down\b|\bsit,? (and )?eat\b|\bcome on\b|\bc['’]mon\b|\bdon['’]?t argue with me\b/i;
export const dropBanned = (say: string) => sentences(say).filter((s) => !BANNED.test(s)).join(" ");

// Talk about the reply itself instead of the food.
export const leaks = (say: string) =>
  /\bjson\b|\bobject\b|\bformat|\bprompt\b|\bthis turn\b|\blines? (is|are|array|field|empty)\b|\b(empty|no) lines\b|\blines?\s*[:=[]|[{}]/i.test(say);

// A food they plainly said they are having, in their own words; null when that is not plain.
export function namedFood(said: string): string | null {
  if (/\?|\b(not|didn['’]?t|never)\b/i.test(said)) return null;
  const m = said.match(/(?:\b(?:had|ate|eating|having|grabbed)\s+(?:(?:just|a|an|some|the|my|two)\s+)+|(?:^|[,.;]\s*)(?:(?:just|and|also|then|oh)\s+)*(?:some|a|an)\s+)([a-z][a-z' -]{1,40}?)(?=\s*(?:[,.;!]|$)|\s+(?:i guess|for|and|with|today|too)\b)/i);
  const food = m?.[1];
  if (!food || /\b(day|night|week|morning|shift|time|question|meeting|headache|joke|fight|call|idea|feeling|one|minute|second|break|bit|lot)\b/i.test(food)) return null;
  return food;
}

// A tiny food has no figure of its own: «next to nothing» says it.
export const noFigure = (say: string) =>
  say
    .replace(/[,:]?\s*(?:\b(?:about|around|roughly)\s+(?:\d+|(?:[a-z]+[- ])?(?:one|two|three|five|ten|twelve|fifteen|sixteen|twenty|thirty|forty|fifty))(?:\s*(?:calories|cals?|kcal))?|\b\d+\s*(?:calories|cals?|kcal))\b(?!\s*(?:g\b|grams?|min|percent|%|o'?clock|years?|pounds?|:))/gi, "")
    .replace(/(^|[.!?])\s*[.!?]+/g, "$1").replace(/\s+/g, " ").trim();

const ORDER = /^(?:(?:now|then|and|so|just|please)\s+)?(eat|drink|sit|get|go|take|have|grab|rest|finish|don['’]?t|make|pour|try|put|stay|call|sleep|breathe|come)\b/i;
const FIGURE = /\d|next to nothing|\b(hundred|thousand)\b/i;

// For somebody tired or low: a sentence or two, no orders, and the number last.
export function soften(say: string, kcal: number | null): string {
  const kept = sentences(say).filter((s) => !ORDER.test(s) && !FIGURE.test(s)).slice(0, kcal === null ? 2 : 1).join(" ") || "I got you.";
  return kcal === null ? kept : `${fit(kept, NUMBERED - 24)} ${kcal > 0 ? `About ${kcal}.` : "Next to nothing."}`;
}
