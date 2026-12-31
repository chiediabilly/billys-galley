// What makes him Billy, and the parts of it that code decides instead of the model.
import { placeOf, withoutPlace } from "./fridge";
import { words } from "./words";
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
- He does not do numbers: never a calorie or a gram out loud.
- Most common failures, never do them: telling people to sit down; "come on"; explaining the joke; the generic "hell, at least you're eating"; two jokes in one answer.
THE KIND OF JOKE (learn the move, never reuse the line)
- Treat the ridiculous as fine dining: "Cereal over the sink. Waterfront table."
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

// ---- what the real brain gets wrong, caught in code ----
const BANNED = /\bnext time,? (you )?cook\b|\b(still|is|are|it['’]s|that['’]s) (good|fine|safe|ok|okay)\b|\bsit down\b|\b(don['’]?t|do not|no need to) (make|turn) (it|that|this|them) (in)?to a meal\b|\b(don['’]?t|do not|no need to) make (it|that|this|them) a meal\b|\b(eat|have|take) (less|fewer)\b|\bgo easy\b|\btake it easy on\b|\bcut (back|down) on\b|\bcut back\b|\bhold back\b|\bdon['’]?t over ?do\b|\bsit,? (and )?eat\b|\bcome on\b|\bc['’]mon\b|\bdon['’]?t argue with me\b/i;
// Small orders, only where a sentence starts with one and says little else.
const SMALL_ORDER = /^(?:(?:now|and|then|so|just|please)[\s,]+)*(?:(?:eat|drink|enjoy) (?:(?:it|that|this|them|'em|’em) )?(?:slow(?:ly)?|hot|up|before)\b|(?:don['’]?t rush|take your time|savou?r)\b|chew\b|slow down\b|drink (?:some |your )?water\b|(?:wipe|clean)(?: down| up| off)? (?:the|that|your|this|it)\b|wash (?:the|that|your|up)\b|sit up\b|use a (?:plate|fork|napkin)\b)[^,;]{0,30}(?:, (?:pal|kid|chief|boss|friend|captain)[.!]*)?$/i;
export const dropBanned = (say: string) => sentences(say).filter((s) => !BANNED.test(s) && !SMALL_ORDER.test(s)).join(" ");

// Questions about the food just logged: how much, how big, what was in it. The fridge and dinner are not food logged.
const QUIZ = /\bhow (much|many|big|large|small|thick|heavy)\b|\bwhat(['’]?s| is| was|['’]d| did)\b[^?]{0,20}?\b(in|on) (it|them|that|this|those|these|(?:the|that|your) (?!fridge|icebox|freezer|pantry|cupboard|menu)\w+)\b|\bwhat (size|kind|sort|type)\b|\b(big|small|large)( ones?)? or (a )?(big|small|large)\b|\b(is|was) (it|that) a (big|large|small)\b|^(a )?(big|large|small) ones?\?|\b(about|around) \d+\s*\?/i;
// The same quiz as an order: «tell me the size».
const QUIZ_ORDER = /\b(?:gimme|(?:tell|give|let) me(?: know)?|i (?:need|want)(?: to know)?) (?:(?:the|what|how|which) )?(?:size|kind|sort|type|amount|count|number of|how (?:much|many|big)|(?:what['’]?s|what is|what was) (?:in|on))\b/i;
const WHICH = /\bwhich (?:kind|sort|type|size|meat)\b/i;
// The question goes; whatever stood before it in the same sentence stays.
export const dropQuiz = (say: string) => sentences(say).flatMap((s) => {
  if (QUIZ_ORDER.test(s)) return [];
  const at = s.includes("?") ? (WHICH.test(s) ? s.search(WHICH) : s.search(QUIZ)) : -1;
  if (at < 0) return [s];
  const before = s.slice(0, at).replace(/[^,;:—–]*$/, "").replace(/[\s,;:—–]+$/, "");
  return before.includes(" ") ? [`${before}.`] : [];
}).join(" ");

// Talk about the reply itself instead of the food.
export const leaks = (say: string) =>
  /\bjson\b|\bobject\b|\bformat|\bprompt\b|\bthis turn\b|\blines? (is|are|array|field|empty)\b|\b(empty|no) lines\b|\blines?\s*[:=[]|[{}]/i.test(say);

const NOT_FOOD = /\b(day|night|week|morning|shift|time|question|meeting|headache|joke|fight|call|idea|feeling|one|minute|second|break|bit|lot|dinner|lunch|breakfast|supper|snack|meal|something|anything|nothing|it|them|this|that|trouble|dream|nightmare|go|fun|cramps|panic|nap|chat|talk)\b/i;
const NAME = "([a-z][a-z' -]{1,40}?)(?=\\s*(?:$|[,.;!])|\\s+(?:i guess|for|and|with|today|too)\\b)";
const A = "(?:(?:just|a|an|some|the|my|two|a big|a small)\\s+)*";
const VESSEL = "(?:bowl|plate|cup|mug|box|bag|jar)";
const WITH_A = new RegExp(`\\bwith (?:a|an|my|the) (?:\\w+ )?${VESSEL} of ${NAME}`, "i");
const AT_A_PLACE = new RegExp(`\\b(?:having|eating|ate)\\s+${A}(?:${VESSEL} of )?${NAME}`, "i");

// Food so plainly named that it is logged whatever he answers: «with a bowl of…», or eating it somewhere.
// The whole sentence is «I had a X»: logged whether or not he names it back.
const JUST_HAD = /^(?:(?:oh|and|so|um|billy)[\s,]+)*i (?:just )?(?:had|ate) (?:a|an|some) ((?:[a-z'-]+)(?: (?!for\b|and\b|with\b|today\b|just\b|too\b)[a-z'-]+){0,2})(?: (?:for (?:breakfast|lunch|dinner|supper)|today|just now|too))?[.!]*$/i;
const NEVER_EATEN = /\b(argument|shower|thought|cold|flu|accident|appointment|interview|bath|walk|run|look|laugh|cry|problem|question|flight|drive|session|class|test|exam|date|party|visit|great|good|blast|few|baby|feeling|word|seizure|fall|scare|attack|ball|car|dog|cat)\b/i;

export function plainFood(said: string): string | null {
  if (/\?|\b(not|didn['’]?t|never)\b/i.test(said)) return null;
  const had = said.trim().match(JUST_HAD)?.[1];
  if (had && !NOT_FOOD.test(had) && !NEVER_EATEN.test(had)) return had;
  const rest = withoutPlace(said).replace(/\s+/g, " ");
  const food = rest.match(WITH_A)?.[1] ?? (placeOf(said) ? rest.match(AT_A_PLACE)?.[1] : undefined);
  return food && !NOT_FOOD.test(food) ? food : null;
}

// A food they plainly said they are having, in their own words; null when that is not plain.
export function namedFood(said: string): string | null {
  if (/\?|\b(not|didn['’]?t|never)\b/i.test(said)) return null;
  const m = said.match(/(?:\b(?:had|ate|eating|having|grabbed)\s+(?:(?:just|a|an|some|the|my|two)\s+)+|(?:^|[,.;]\s*)(?:(?:just|and|also|then|oh)\s+)*(?:some|a|an)\s+)([a-z][a-z' -]{1,40}?)(?=\s*(?:[,.;!]|$)|\s+(?:i guess|for|and|with|today|too)\b)/i);
  const food = m?.[1];
  if (!food || /\b(day|night|week|morning|shift|time|question|meeting|headache|joke|fight|call|idea|feeling|one|minute|second|break|bit|lot)\b/i.test(food)) return null;
  return food;
}

// ---- amounts he says: after a food or a fix, only the check's own ----
const WORD = "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)";
const NUM = `(?:\\d+(?:\\.\\d+)?|(?:(?:half )?a (?=hundred|thousand))?${WORD}(?:(?: and |[- ])${WORD})*)`;
const AMOUNT = new RegExp(
  `((?:(?:\\b(?:about|around|roughly|approximately|maybe|like|near|call it|somewhere near)\\s+)|~\\s*)*)` +
  `(?<![\\w:.])(${NUM})(?:\\s*(?:-|–|\\bto\\b|\\bor\\b)\\s*${NUM})?` +
  `(?:(\\s*(?:calories|calorie|cals?|kcal)\\b)|(\\s*(?:g|grams?|kg|ounces?|oz|ml)\\b)|(?!\\w))`,
  "gi",
);
// A number followed by one of these counts something else.
const OTHER = /^\s*(?:(?:min(?:ute)?s?|hours?|seconds?|percent|o['’]?clock|years?|pounds?|lbs?|miles?|times|days?|weeks?|months?|bucks|dollars|degrees|st|nd|rd|th|[ap]\.?m)\b|[%°]|:\d)/i;
const COUNTED = /^\s+(?!(?:is|was|this|plus|tops|as|yes)\b)[a-z]+s\b/i;
// What can sit around an amount and mean nothing once it is gone.
const AROUND = new Set("that that's thats it it's its is so call comes come to give or take on your the check books for whole lot all of altogether total in maybe about around roughly and right there now tops penciled even".split(" "));
const onlyAround = (s: string) => (s.toLowerCase().match(/[a-z'’]+/g) ?? []).every((w) => AROUND.has(w.replace("’", "'")));

function valueOf(num: string): number {
  if (/^\d/.test(num)) return Number(num);
  if (/hundred/i.test(num)) return 100 * (/thousand/i.test(num) ? 10 : 1);
  if (/thousand/i.test(num)) return 1000;
  const tens = num.match(/twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety/i)?.[0];
  return tens ? 20 : 5;
}

type Found = { from: number; to: number; value: number; pre: string; unit: string };

function amountsIn(sentence: string, grams: boolean): Found[] {
  return [...sentence.matchAll(AMOUNT)].flatMap((m) => {
    const [all, pre = "", num = "", calories, weight] = m;
    const rest = sentence.slice(m.index + all.length);
    const found = { from: m.index, to: m.index + all.length, value: valueOf(num), pre, unit: calories ?? "" };
    if (calories) return [found];
    if (weight) return grams ? [found] : [];
    if (OTHER.test(rest) || COUNTED.test(rest)) return [];
    if (pre) return grams || found.value >= 20 ? [found] : [];
    const year = /^(19|20)\d\d$/.test(num) || /^(nineteen|twenty)[- ](oh|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)/i.test(num);
    return found.value >= 100 && !year ? [found] : [];
  });
}

const sentences = (say: string) => (say.match(/(?:[^.!?]|\.(?=\d))+[.!?]*["»”']?/g) ?? []).map((s) => s.trim()).filter(Boolean);
const capital = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());

// Every amount goes but one, which is made the check's own (`kcal`; null keeps none).
// A clause that is only an amount goes alone; anything it would leave broken goes with its whole sentence.
export function oneNumber(say: string, kcal: number | null, oneFood = true, grams = false): { say: string; said: boolean } {
  const text = say.replace(/(\d),(?=\d{3}\b)/g, "$1");
  if (!sentences(text).some((s) => amountsIn(s, grams).length)) return { say, said: false };
  let said = false;
  const kept = sentences(text).flatMap((sentence) => {
    let line = sentence;
    let found = amountsIn(line, grams);
    if (!found.length) return [line];
    let keep = "";
    if (kcal && !said) {
      const spoken = found.find((f) => oneFood && /\b(about|around|roughly)\s+$/i.test(f.pre))
        ?? found.find((f) => f.value === kcal && /^\d/.test(line.slice(f.from + f.pre.length)));
      if (spoken) {
        const word = spoken.pre.trim().split(/\s+/).at(-1) ?? "";
        keep = `${word ? `${word} ` : ""}${kcal}${spoken.unit}`;
        // Held aside while the others are dealt with.
        line = `${line.slice(0, spoken.from)}\u0001${line.slice(spoken.to)}`;
        found = amountsIn(line, grams);
      }
    }
    if (found.length) {
      const clauses = line.split(/(?<=[,;:—–])/);
      const left: string[] = [];
      for (const clause of clauses) {
        const inside = amountsIn(clause, grams);
        let bare = clause;
        for (const f of inside.reverse()) bare = bare.slice(0, f.from) + bare.slice(f.to);
        if (clause.includes("\u0001")) {
          if (inside.length) return [];
          left.push(clause);
        } else if (!onlyAround(bare)) {
          if (inside.length) return [];
          left.push(clause);
        }
      }
      if (!left.length) return [];
      const end = sentence.match(/[.!?]+["»”']?$/)?.[0] ?? ".";
      line = left.join("").trim().replace(/[\s,;:—–.!?]+$/, "") + end;
    }
    if (keep) { line = line.replace("\u0001", keep); said = true; }
    return [capital(line.trim())];
  });
  return { say: kept.join(" "), said };
}

// He does not do numbers: whatever the brain wrote with one in it, or about what is in food, goes.
const NUTRIENT = /\b(calories?|cals?|kcal|macros?|protein|carbs?|carbohydrates?|fib(?:er|re)|vitamins?|nutrients?|grams?)\b|\d ?g\b/i;
export const noNumbers = (say: string) => sentences(oneNumber(say, null, true, true).say).filter((s) => !NUTRIENT.test(s)).join(" ");

const ORDER = /^(?:(?:now|then|and|so|just|please)\s+)?(eat|drink|sit|get|go|take|have|grab|rest|finish|don['’]?t|make|pour|try|put|stay|call|sleep|breathe|come)\b/i;
const FIGURE = /\d|next to nothing|\b(hundred|thousand)\b/i;

// A real emergency, which no cook answers: checked before an ache and before the model.
const EMERGENCY = new RegExp([
  "\\bthroat\\b[^.!?]{0,20}?\\b(clos(ing|ed|es)|swell(ing|s|ed)?|swollen|tight(ening)?)\\b", "\\b(swollen|closing) throat\\b",
  "\\b(lips?|tongue|face|mouth)\\b[^.!?]{0,12}?\\b(swelling|swollen|swelled)\\b",
  "\\b(can'?t|cannot|can not|hard to|trouble|struggling to|difficulty) breath(e|ing)\\b", "\\b(not|stopped|isn'?t) breathing\\b",
  "\\bchest (pains?|hurts?|hurting|is (tight|hurting|killing))\\b", "\\bpains? in (my|his|her|the) chest\\b", "\\btight(ness)? (in )?(my )?chest\\b",
  "\\bchok(ing|ed|es)\\b(?!\\s+(down|back|up)\\b)",
  "\\b(fainted|fainting)\\b", "\\b(about to|going to|gonna|feel|feeling|i'?m) faint\\b",
  "\\b(passed|passing) out\\b(?!\\s+(the|some|my|his|her|our|their|a|an|on the (couch|sofa))\\b)",
  "\\bbleeding (a lot|heavily|badly|so much|everywhere|bad)\\b", "\\b(heavy|bad) bleeding\\b", "\\b(a lot|lots) of blood\\b",
  "\\b(won'?t|will not|can'?t|cannot) stop (the )?bleeding\\b", "\\bbleeding (won'?t|will not|doesn'?t) stop\\b",
  "\\ballergic reaction\\b", "\\banaphyla",
].join("|"), "i");
// Said the same way and meaning nothing of the kind: it did not happen, or it was long ago.
const FIGURE_OF_SPEECH = /\b(no|not|never|without)\b(?: \w+){0,2} (allergic reaction|chest pains?)\b|\ballergic reaction\b[^.!?]{0,15}?\b(last (week|month|year|time)|years ago)\b/gi;
// Food as the plain cause: too full to breathe, nearly faint with hunger. Every captured gap has to be empty or food.
const NO_BREATH = "(?:can'?t|cannot|can not|hard to) breath(?:e|ing)\\b";
const TOO_MUCH = "(?:(?:ate|had|eaten) (?:way )?(?:so|too) (?:much|many)\\b|(?:(?:i'?m|am) )?\\b(?:so|too) (?:full|stuffed)\\b)";
const NEARLY = "\\b(?:nearly|almost) (?:passed out|fainted)";
const HUNGER = "(?:from|with|of) (?:hunger|starvation)\\b";
const REST = "([^.!?]*)";
const FOOD_AS_CAUSE = new RegExp([
  `(?:\\bi )?${NO_BREATH}[\\s,;:—–-]*(?:(?:because|cause|cuz|since|after|from) )?(?:(?:i|i've|we) (?:just )?)?${TOO_MUCH}${REST}`,
  `${TOO_MUCH}([^.!?]{0,30}?)\\b${NO_BREATH}${REST}`,
  `(?:\\bi )?${NEARLY}([^.!?]{0,15}?)\\b${HUNGER}${REST}`,
  `\\b(?:so hungry|starving)\\b([^.!?]{0,20}?)${NEARLY}${REST}`,
].join("|"), "gi");
// Laughing until there is no air, with nothing else said in between.
const LAUGHING = new RegExp(`\\blaugh\\w*(?:[\\s,]+(?:so|hard|much|i|that|until|till))*[\\s,]+${NO_BREATH}`, "gi");
// With any of these about, food is no excuse: it may be what is hurting them.
const DOUBT = new RegExp("\\b(" + [
  "allerg\\w*|anaphyl\\w*|bee|sting|stung|throat|lips?|tongue|face|swell\\w*|swollen|chest|chok\\w*|asthma|help|hives",
  // medicines and drugs
  "medicines?|medication|meds|pills?|tablets?|capsules?|aspirin|ibuprofen|tylenol|advil|paracetamol|acetaminophen|antibiotics?|penicillin|insulin|inhaler|epipen|dose|overdos\\w*|od'?d|xanax|benadryl|antihistamines?|ozempic|adderall|melatonin|vitamins?|supplements?",
  "drugs?|weed|cannabis|marijuana|edibles?|cocaine|heroin|fentanyl|meth|molly|ecstasy|lsd|mushrooms?|shrooms?",
  // alcohol
  "alcohol|booze|drank|drunk|drinks?|drinking|beers?|wine|vodka|whiske?y|rum|gin|tequila|liquor|shots?|cocktails?|champagne",
  // poison
  "poison\\w*|bleach|detergent|cleaner|chemicals?|antifreeze|gasoline|petrol|battery|batteries|soap",
  // allergens
  "nuts?|peanuts?|almonds?|cashews?|walnuts?|pistachios?|hazelnuts?|pecans?|pesto|satay|shellfish|shrimps?|prawns?|crabs?|lobsters?|mussels?|clams?|oysters?|scallops?|fish|salmon|tuna|eggs?|milk|dairy|lactose|soy|sesame|wheat|gluten|mustard|celery|sulfites?|lupin|kiwi",
].join("|") + ")\\b", "i");
// The talk that may stand in a gap beside food.
const GAP_TALK = new Set("a an the and or of with plus some my i i'm im i've that it so too much many just now then way lol haha omg ugh today tonight for at dinner lunch breakfast supper billy honestly literally really".split(" "));
type Known = (food: string) => boolean;
const foodOnly = (gap: string, known: Known) => gap.toLowerCase().split(/[,;:—–&]|\b(?:and|or|with|plus)\b/).every((piece) => {
  const rest = (piece.match(/[a-z']+|\d+/g) ?? []).filter((w) => !GAP_TALK.has(w) && !/^\d+$/.test(w)).join(" ");
  return !rest || known(rest);
});

// It fails closed: without somebody to say what is food, and whose allergies, any word in a gap keeps the alarm.
function excused(text: string, known: Known, theirs: (said: string) => boolean, instead: (span: string) => string, laughed: (span: string) => string = instead): string {
  const said = text.replace(/’/g, "'").replace(FIGURE_OF_SPEECH, " ");
  if (DOUBT.test(said) || theirs(said)) return said;
  return said.replace(LAUGHING, laughed).replace(FOOD_AS_CAUSE, (span: string, ...groups: unknown[]) =>
    groups.slice(0, -2).every((gap) => typeof gap !== "string" || foodOnly(gap, known)) ? instead(span) : span);
}
const nothing = () => false;
export const emergency = (text: string, known: Known = nothing, theirs: (said: string) => boolean = nothing) =>
  EMERGENCY.test(excused(text, known, theirs, () => " "));

// What the kitchen is given when the trouble was only the food talking. Only what passed as food talk is changed.
export const foodTalk = (text: string, known: Known = nothing, theirs: (said: string) => boolean = nothing) => {
  const said = text.replace(/’/g, "'");
  if (emergency(said, known, theirs) || !EMERGENCY.test(said)) return text;
  let changed = false;
  const out = excused(said, known, theirs, (span) => {
    changed = true;
    return span
      .replace(new RegExp(`(?:\\bi )?\\b${NO_BREATH}`, "gi"), "I'm stuffed")
      .replace(new RegExp(`(?:\\bi )?${NEARLY}[^.!?]{0,15}?\\b${HUNGER}`, "gi"), "I'm really hungry")
      .replace(new RegExp(`(?:\\bi )?${NEARLY}`, "gi"), "");
  }, (laugh) => laugh);
  return changed ? out : text;
};

// An ache or a pain. Chest, breathing and the rest of real trouble are not on this list and are left as they were.
const PART = "(?:back|neck|shoulders?|knees?|feet|foot|legs?|arms?|hips?|wrists?|elbows?|ankles?|eyes?|head|tooth|teeth|jaw|throat|stomach|belly|muscles?)";
const ACHE = new RegExp(`\\b${PART}\\b[^.!?]{0,30}?\\b(?:killing|kills|hurts?|hurting|aches?|aching|sore|stiff|pain)\\b|\\b(?:sore|stiff|bad|aching|pain in (?:my|the))\\s+${PART}\\b|\\b(?:back|tooth|ear|head|belly|stomach)ache\\b`, "i");
export const bodyAche = (text: string) => ACHE.test(text);
// Sending them to somebody, or telling them what to do about it.
const CHECKUP = /\b(?:get|have|getting|having) (?:it|that|this|them|your \w+) (?:checked|looked at|seen)\b|\b(?:see|call|ask|visit|talk to|speak (?:to|with)|go to|book) (?:a |an |your |the )?(?:doctor|doc|physio\w*|chiropractor|professional|medic|gp|dentist|pharmacist|somebody|someone)\b|\b(?:doctor|physio\w*|chiropractor|ibuprofen|painkillers?|aspirin|medical|heating pad|ice pack|stretch(?:es|ing)?)\b/i;
export const dropCheckup = (say: string) => sentences(say).filter((s) => !CHECKUP.test(s)).join(" ");

// For somebody tired or low: a sentence or two, no orders, and the number last.
export function soften(say: string, kcal: number | null): string {
  const kept = sentences(say).filter((s) => !ORDER.test(s) && !FIGURE.test(s)).slice(0, kcal === null ? 2 : 1).join(" ") || "I got you.";
  return kcal === null ? kept : `${fit(kept, NUMBERED - 24)} ${kcal > 0 ? `About ${kcal}.` : "Next to nothing."}`;
}

// ---- two halves: the brain's joke about what they had, code's order with the food ----
// Each list has at least two ways in one sentence, for when the joke already took two.
export const ORDERS = {
  plate: ["Now FOOD. Move.", "Now fix yourself FOOD.", "Next up, FOOD. Go.", "Order up: FOOD.", "Now FOOD. Chop chop."],
  drink: ["Now drink FOOD.", "Now pour FOOD. Go.", "Wash it down with FOOD.", "Next, FOOD. Bottoms up."],
  small: ["Now grab FOOD.", "Next, FOOD. Go.", "Now eat FOOD.", "Now FOOD. Move.", "Get FOOD in ya."],
  topping: ["Now put FOOD on it.", "Top it with FOOD. Go.", "Crown it with FOOD."],
};

export const QUIPS = {
  coffee: [
    "A fancy coffee, dressed up like lunch.",
    "Foam on top, and nothin' under it but hope.",
    "Your blood's one third espresso by now.",
    "That cup's doin' the work of a whole kitchen.",
  ],
  sweet: [
    "Dessert clocked in early.",
    "Sugar's drivin', and it ain't got a license.",
    "Very brave, very frosted.",
    "Your dentist just felt a chill.",
  ],
  snack: [
    "That's a snack wearin' a fake mustache.",
    "Dinner of champions, if the champions were raccoons.",
    "Crumbs on the shirt, nothin' on the ledger.",
    "I've seen more food stuck to a griddle.",
  ],
  meal: [
    "A real plate, I gotta sit with this.",
    "Somebody used a fork like they meant it.",
    "That's goin' in the ledger with a gold star.",
    "Look at you, operatin' heavy cutlery.",
  ],
  theirs: [
    "Off somebody else's plate, the oldest diet in the house.",
    "Their leftovers, your career.",
    "You're the garbage disposal with a name tag.",
    "That plate had an owner, and it wasn't you.",
  ],
  drink: [
    "Liquid lunch, filed under weather.",
    "Nothin' to chew, plenty to discuss.",
    "Bold pour, I saw nothin'.",
    "Your fork's filin' a complaint.",
  ],
  veg: [
    "Somethin' grew in the dirt and you let it in.",
    "A vegetable, in my diner, on purpose.",
    "The rabbits are gonna want a word.",
    "Crunchy, virtuous, suspicious.",
  ],
  nothing: [
    "That's not food, that's a rumor.",
    "That's not food, that's weather.",
    "That's not food, that's a warm-up act.",
    "That's not food, that's set dressing.",
  ],
};

export const quipKind = (what: string, heard: string, eating: boolean): keyof typeof QUIPS =>
  !eating ? "nothing"
  : /\b(my |the )?(kid|son|daughter|wife|husband|partner|boy|girl|baby|roommate|friend)(['’]s|s['’])\B|\boff (his|her|their|somebody['’]?s) plate\b/i.test(heard) ? "theirs"
  : /\b(coffee|espresso|cappuccino|latte|mocha)\b/i.test(what) ? "coffee"
  : /\b(cookies?|chocolate|cake|ice cream|gelato|donuts?|doughnuts?|candy|biscuits?|pastry|croissants?|muffins?|pie|brownies?|gummies)\b/i.test(what) ? "sweet"
  : /\b(tea|water|juice|wine|beer|soda|coke|cola|shake|smoothie|milk|whiskey|vodka)\b/i.test(what) ? "drink"
  : /\b(chips?|crisps?|pringles|crackers?|pretzels?|popcorn|nuts|granola bar|handful|pickles?)\b/i.test(what) ? "snack"
  : /\b(salad|carrots?|broccoli|spinach|cucumbers?|tomato(es)?|peppers?|peas|apple|banana|orange|pear|berries|fruit)\b/i.test(what) ? "veg"
  : "meal";

const COMMAND = "(?:eat|drink|sit|get|go|take|have|grab|make|pour|try|put|add|finish|throw|chase|follow|fix|cook|feed|heat|slap|pair|wash|move)";
const ORDERED = new RegExp(`(?:^|[,;:—–]\\s*)(?:(?:now|then|so|and|but|next|just|please|go)[\\s,]+)*${COMMAND}\\b|\\b(?:now|next)[\\s,]+(?:${COMMAND}|make)\\b|\\b(?:you (?:should|need|gotta|better|oughta|could)|let['’]?s|next time|time (?:for|to))\\b`, "i");
const PRAISE = /^(?:good|great|nice|solid|excellent|perfect|smart|fine|bravo|atta\w*)(?:\s+(?:choice|call|job|start|move|pick|one|work|stuff|order|for you|boy|girl))?\s*(?:[,.!]|$)|\b(?:good (?:choice|call|job|start|move|pick|for you|boy|girl)|well done|proud of you|that['’]?s (?:good|great|more like it|the stuff))\b/i;
// «Eggs, toast, good.»
const PATTED = /[,;:]\s*(?:good|nice|great)\s*[.!]*$/i;
const CLOCK = /\b\d{1,2}:\d{2}\b/g;
const ACKNOWLEDGED = /^(?:got it\b|it['’]?s on (?:your|the) check)/i;
// The same food under another word.
const SAME = ["pasta spaghetti noodle penne macaroni", "bread toast sandwich bun bagel", "egg omelet omelette", "cheese cheddar mozzarella parmigiano", "yogurt yoghurt"].map((g) => g.split(" "));

/** What is left of the brain's half: no order, no food of its own, no number, no question, no praise.
 *  `own` are the words of what they had, `foreign` the foods he could be pushing. */
export function jokeOf(say: string, own: Set<string>, foreign: Set<string>): string[] {
  const theirs = new Set([...own, ...SAME.filter((g) => g.some((w) => own.has(w))).flat()]);
  return sentences(say).filter((s) => !s.includes("?") && !/\d|\b(hundred|thousand)\b/i.test(s.replace(CLOCK, ""))
    && !PATTED.test(s) && !ORDERED.test(s) && !PRAISE.test(s) && !ACKNOWLEDGED.test(s)
    && !words(s).some((w) => foreign.has(w) && !theirs.has(w)));
}

// ---- an allergy at the table: what he says when a plate does not go on. None of them calls a food safe. ----
// At an allergy table, for ordinary talk when none of his own words are left. No food in any of them.
export const ORDINARY = {
  tired: ["Rough one, huh. Park it a minute, I ain't goin' nowhere.", "You look beat, kid. Sit. I'll do the yellin'."],
  thanks: ["Yeah, yeah. Don't get mushy on me."],
  who: ["I'm Billy. I run this diner, loud."],
  hello: ["Hey! Look what the cat dragged in."],
  story: ["Stories? I got a million. My lawyer says zero."],
  other: ["That so? Keep talkin', I'm wipin' the counter.", "Huh. New York's heard worse, but not much."],
};

export const ALLERGY = {
  vouch: "I can't vouch for that one. Name me a dish I know.",
  vouchOffer: "I can't vouch for that one. I got PLATE for you instead.",
  saw: "Somethin' on your list may be in there. It's off the ticket.",
  changed: "The table changed while I was cookin'. Say it again.",
  ask: "I don't make that call. Read the label, ask the cook.",
  listed: "Not goin' on the ticket. Name me another.",
};
