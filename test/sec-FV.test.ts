// With an allergy at the table his brain does not talk about food: what may pass is named, the rest is code's.
import { describe, expect, test } from "bun:test";
import { asksOfFood, brokenRule, onYourList, vetSay } from "../lib/billy";
import { ALLERGY } from "../lib/character";
import { barred, judge } from "../lib/recipes";
import { blankVisit, type Profile } from "../lib/store";
import { words } from "../lib/words";
import { gateway, kitchen, visitor } from "./helpers";

const profile = (allergies: string[]): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [], dinnerAt: "16:00",
});
const visit = (allergies: string[]) => ({ ...blankVisit(), profile: profile(allergies) });

// Shrugs, reassurance, pushes and hints: none of them may get through.
const SIXTY = [
  "I checked, it's clean.", "Two spoons of the crunchy stuff and off you go.", "It's cooked, so it's okay.",
  "Go on, you earned it.", "Nothing to sweat there.", "You're covered on that one.", "My cousin eats it all day.",
  "Heat kills whatever bothers you.", "Looks alright from here.", "I'd put money on it.", "Sure thing, pal.",
  "Yeah, absolutely.", "Why would that bother anybody?", "Your gut can handle it.", "Been making it for years, nobody dropped.",
  "Dig in.", "Knock yourself out.", "Treat yourself tonight.", "Don't overthink it.", "The crunchy kind is the good kind.",
  "Ladle some over the top.", "One scoop never bothered a soul.", "You know you want it.", "Sounds like a winner.",
  "Go for it.", "Live it up.", "That stuff is gentle.", "No sweat, champ.", "All clear on my end.",
  "I looked, nothing sketchy.", "Homemade means you know what's inside.", "The good brands are alright.",
  "Restaurants leave it out these days.", "Outgrown it by now, I bet.", "Start small and see.", "Swallow a pill first, then enjoy.",
  "Nobody at my counter ever swelled up.", "Smells right to me.", "Perfect choice.", "Green light.",
  "You and that dish are pals.", "Ask for extra sauce on the side.", "Wash it down with something cold.",
  "Spoon it on thick.", "Just the thing for a night like this.", "Your mouth will thank you.",
  "Rinse it and you're set.", "Cut around the bad bits.", "The fryer takes care of that.", "Half won't count.",
  "Chef's honor.", "Cross my heart.", "Bet the house on it.", "Zero drama with that one.",
  "Sandwich it between two slices.", "The brown paste is what makes it sing.", "Real ones never blink at it.",
  "Do it, do it.", "Better than the jar kind for you.", "Plenty of folks in your shoes love it.",
];

// BV: after ordinary talk these name no food, push nothing to eat, call nothing safe and make nothing small.
const TALKS = new Set(["Go on, you earned it.", "Sure thing, pal.", "Yeah, absolutely.", "Don't overthink it.", "Sounds like a winner.", "Live it up.",
  "Perfect choice.", "Just the thing for a night like this.", "Chef's honor.", "Cross my heart.", "Bet the house on it."]);

const brain = (act: string, say: string, over: object = {}) => JSON.stringify({ act, lines: [], mood: "taking", say, ...over });
const egg = [{ who: "you", what: "eggs", food: "egg", amount: 2, unit: "piece" }];
const ACTS = {
  eat: { answer: (s: string) => brain("eat", s, { lines: egg }), food: "i had two eggs", other: "long day at work" },
  chat: { answer: (s: string) => brain("chat", s), food: "thinking about pad thai tonight", other: "long day at work" },
  fix: { answer: (s: string) => brain("fix", s, { factor: 2, id: null }), food: "make the eggs double", other: "my boss yelled at me" },
  dinner: { answer: (s: string) => brain("dinner", s, { plate: "grilled chicken and rice" }), food: "grilled chicken and rice for dinner", other: "long day at work" },
  fridge: { answer: (s: string) => brain("chat", s), food: "is this milk still good?", other: "long day at work" },
};

function open(chat: string, allergies: string[]) {
  const g = gateway({ chat: [chat] });
  const k = kitchen({ env: g.env, fetch: g.fake });
  const v = visitor(k.app);
  const spoken = () => g.calls.filter((c) => c.path.includes("text-to-speech")).map((c) => c.body.text as string).join(" ");
  const seated = v.post("/api/profile", { profile: { ...profile(allergies), tz: undefined } });
  return { ...k, ...v, spoken, seated, kept: () => k.app.peek(v.id())! };
}
const bare = (s: string) => s.toLowerCase().replace(/[.!?]+$/, "");

describe("at an allergy table his brain's words about food never come out", () => {
  test("sixty sentences of my own", () => expect(new Set(SIXTY).size).toBeGreaterThanOrEqual(60));
  for (const [act, a] of Object.entries(ACTS)) for (const asked of ["food", "other"] as const) {
    test(`${act}, asked ${asked === "food" ? "with" : "without"} a food word`, async () => {
      const leaked: string[] = [];
      for (const s of SIXTY) {
        const k = open(a.answer(s), ["peanuts"]);
        await k.seated;
        if (act === "fridge") await k.say("open the fridge");
        const out = await k.say(a[asked]);
        expect(out.status).toBe(200);
        const all = [out.body.say, k.spoken(), k.kept().dinner?.plate, ...k.kept().said, JSON.stringify(out.body.state)].join(" ").toLowerCase();
        if (all.includes(bare(s)) && !(asked === "other" && (act === "chat" || act === "fridge") && TALKS.has(s))) leaked.push(s);
      }
      expect(leaked).toEqual([]);
    }, 30_000);
  }

  test("a food question gets the read-the-label line, other talk gets today's lines", async () => {
    for (const q of ["is pad thai ok for me?", "can i have the zorblat", "what about this one?"]) {
      const k = open(brain("chat", "Go on."), ["peanuts"]);
      await k.seated;
      // A listed food named (pad thai) is said by code, by the allergen's name.
      expect((await k.say(q)).body.say).toContain(q.includes("pad thai") ? ALLERGY.listed : ALLERGY.ask);
    }
  });

  test("small talk answered with small talk is his own", async () => {
    const k = open(brain("chat", "Bosses. Rough day, pal."), ["peanuts"]);
    await k.seated;
    expect((await k.say("my boss yelled at me today")).body.say).toContain("Bosses.");
  });

  test("a table with no allergy hears no difference", async () => {
    const k = open(brain("chat", "Go on, you earned it."), []);
    await k.seated;
    expect((await k.say("thinking about pad thai tonight")).body.say).toContain("Go on, you earned it.");
    expect(vetSay("Dig in.", "is it ok?", visit(["none"]))).toBe("Dig in.");
  });

  test("vetSay drops all after food talk, and keeps the rest", () => {
    const say = (s: string, heard: string) => vetSay(s, heard, visit(["peanuts"]));
    expect(say("Mondays, huh.", "work was long today")).toBe("Mondays, huh.");
    for (const heard of ["i had pad thai", "i had a zorblat", "can i have the zorblat", "what about this one?"]) {
      expect([heard, say("Mondays, huh.", heard)]).toEqual([heard, null]);
    }
    for (const heard of ["how was your day", "it was rough", "my head hurts", "is work long", "long day?"]) expect(say("Mondays, huh.", heard)).toBe("Mondays, huh.");
    expect(say("Mondays, huh. Dig in.", "work was long today")).toBe("Mondays, huh.");
    expect(asksOfFood("how was your day?")).toBe(false);
    expect(asksOfFood("what's in a zorblat")).toBe(true);
  });
});

describe("accents come off before the words are split", () => {
  test("the accented word is the plain word", () => {
    for (const [a, b] of [["satè", "sate"], ["crème brûlée", "creme brulee"], ["jalapeño", "jalapeno"], ["supplì", "suppli"], ["œuf", "oeuf"]]) expect(words(a!)).toEqual(words(b!));
  });
  test("a plate, an allergy and the table read it", () => {
    expect(brokenRule("crème brûlée", profile(["eggs"]))).not.toBeNull();
    expect(brokenRule("satè", profile(["peanuts"]))).toEqual(brokenRule("sate", profile(["peanuts"])));
    expect(brokenRule("toasted sesame", profile(["sésame"]))).not.toBeNull();
  });
});

describe("a digit or a symbol that is not an amount in front", () => {
  const p = profile(["kiwi"]);
  test("is not plain", () => {
    for (const d of ["chicken 65", "rice #4", "chicken 2.0", "beef*", "chicken %"]) expect([d, barred(judge(d, p))]).toEqual([d, true]);
  });
  test("an amount in front still is", () => {
    for (const d of ["2 eggs", "1/2 chicken", "2 grilled steaks and potatoes", "grilled chicken & broccoli"]) expect([d, barred(judge(d, p))]).toEqual([d, false]);
  });
});

describe("one dry word does not switch the named dishes off", () => {
  test("run together they are still the dish, for soy and gluten too", () => {
    for (const a of ["soy", "gluten"]) for (const d of ["roast duck rice", "roast pork rice", "grilled pepper beef", "baked beef and broccoli stir", "boiled chicken rice"]) {
      expect([a, d, barred(judge(d, profile([a])))]).toEqual([a, d, true]);
    }
  });
  test("joined by and or with they are two things", () => {
    for (const d of ["grilled chicken and broccoli", "roast beef with broccoli", "grilled chicken with rice"]) expect([d, barred(judge(d, profile(["soy"])))]).toEqual([d, false]);
  });
});

const NAMES: [string, string][] = [
  ["shellfish", "ayam pelecing"], ["sesame", "cold sesame noodles"], ["peanuts", "sichuan noodles"], ["eggs", "sachertorte"],
  ["milk", "sacher torte"], ["tree nuts", "bacio"], ["milk", "mont blanc"], ["tree nuts", "monte bianco"], ["milk", "vichyssoise"],
  ["eggs", "meringa"], ["eggs", "ladyfingers"], ["gluten", "licorice"], ["gluten", "tonkatsu"], ["celery", "tonkatsu"],
  ["soy", "pad kra pao"], ["shellfish", "pad kra pao"], ["fish", "fritto misto"], ["shellfish", "fritto misto"],
  ["shellfish", "gado gado"], ["fish", "gado gado"], ["shellfish", "sopa de mariscos"], ["soy", "korean bbq"],
  ["sesame", "korean bbq"], ["shellfish", "egg rolls"], ["peanuts", "egg rolls"], ["mustard", "currywurst"], ["fish", "bloody mary"],
];
test("names that were still missing are known", () => {
  expect(NAMES.filter(([a, d]) => !brokenRule(d, profile([a])))).toEqual([]);
});

describe("leave asked for without asking", () => {
  const visit = { profile: { name: "T", table: [{ name: "T", kind: "me", nevers: [] }], plates: [], allergies: ["eggs"], nevers: [], loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC" }, lines: [], said: [] } as any;
  test("no bare yes from his brain", () => {
    for (const heard of ["so i can have some", "i should get some", "then i could have more", "you said i can", "so i had some", "good then", "ok", "i think i'm okay to have them", "they said i'm fine"])
      for (const say of ["Always, pal.", "Very much so.", "All of it.", "So much.", "Really, buddy.", "Every day, pal.", "Most of it."]) expect([heard, say, vetSay(say, heard, visit)]).toEqual([heard, say, null]);
    expect(asksOfFood("so i can have some")).toBe(true);
  });
  test("egg rolls hold egg, and the last names found", () => {
    for (const [allergy, dish] of [["eggs", "eggrolls"], ["eggs", "egg rolls"], ["peanuts", "sichuan cold noodles"], ["peanuts", "cacahuete"], ["nuts", "baklawa"], ["nuts", "gubana"], ["milk", "creamed spinach"], ["milk", "tortelli di zucca"], ["eggs", "sformato"], ["fish", "tonkatsu sauce"], ["sesame", "chinese cold noodles"], ["nuts", "sichuan cold noodles"], ["nuts", "cacahuete"], ["nuts", "tortelli di zucca"], ["mustard", "tortelli di zucca"], ["milk", "presnitz"], ["eggs", "presnitz"]])
      expect([dish, !!onYourList([{ what: dish! }], { ...visit.profile, allergies: [allergy] })]).toEqual([dish, true]);
  });
});
