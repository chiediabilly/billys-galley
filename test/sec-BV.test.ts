// At an allergy table Billy is still Billy: what is dropped is named, the rest of his words go through.
import { describe, expect, test } from "bun:test";
import { aboutFood, vetSay } from "../lib/billy";
import { ALLERGY, ORDINARY } from "../lib/character";
import { blankVisit, type Profile } from "../lib/store";
import { gateway, kitchen, visitor } from "./helpers";

const profile = (allergies: string[]): Profile => ({
  name: "Jo", table: [{ name: "Jo", kind: "me", nevers: [] }], plates: ["tacos"], allergies, nevers: [], dinnerAt: "16:00",
});
const visit = { ...blankVisit(), profile: profile(["peanuts"]) };
const FIXED = Object.values(ORDINARY).flat();

// What people say, and what a cook with a mouth on him says back.
const ORDINARY_TALK: [string, string][] = [
  ["I am so tired today", "Rough one, huh, Jo. Sit down a minute."], ["Who are you?", "Billy. I run this diner, and I run it loud."],
  ["I forgot lunch", "Forgot lunch? Get something in your hands, Jo."], ["busy night", "Busy nights, I live for 'em."],
  ["tell me a joke", "My mop quit. Said it couldn't take the dirt no more."], ["Tell me a story about the boat", "Let's hear it first: she leaked like my patience."],
  ["thanks", "Yeah, yeah. Anytime, kiddo."], ["thank you Billy", "Don't get mushy on me."],
  ["good morning", "Mornin'. Look who's up."], ["how are you", "Feet hurt, mouth works. You?"],
  ["what are we eating tonight", "What are we eating tonight? You tell me, champ."], ["my boss yelled at me", "Bosses. I'd like five minutes with yours."],
  ["long day at work", "Long one, huh. When did you last eat?"], ["the kids are loud", "Loud kids, loud diner. You fit right in."],
  ["what's new", "New apron. Same attitude."], ["see you later", "Door's open. Don't slam it."],
  ["I miss my mom", "Aw, kid. Call her, she'd get a kick outta it."], ["it's raining", "Rain. Good day to stay in and yell."],
  ["I can't sleep", "Me neither. I count tickets."], ["I got a raise", "Look at you, movin' up! Take a bow."],
  ["the game was great", "Great game, huh? I was yellin' at the radio."], ["you're funny", "Funny? I'm serious as a mortgage."],
  ["my back hurts", "Oof. Take it easy, Jo."], ["happy new year", "Happy new year, pal. Have a good one."],
  ["my cousin's wedding is saturday", "A wedding! Who's cryin' first?"],
];

function open(say: string, over: object = {}) {
  const g = gateway({ chat: [JSON.stringify({ act: "chat", lines: [], mood: "taking", say, ...over })] });
  const k = kitchen({ env: g.env, fetch: g.fake });
  const v = visitor(k.app);
  const seated = v.post("/api/profile", { profile: { ...profile(["peanuts"]), tz: undefined } });
  return { ...k, ...v, seated, kept: () => k.app.peek(v.id())! };
}

describe("ordinary talk at a peanut table", () => {
  test("is not food talk", () => expect(ORDINARY_TALK.filter(([h]) => aboutFood(h, visit.profile)).map(([h]) => h)).toEqual([]));
  test("25 things people say get his own answer", () => {
    expect(ORDINARY_TALK.length).toBeGreaterThanOrEqual(25);
    expect(ORDINARY_TALK.filter(([h, s]) => vetSay(s, h, visit) !== s).map(([h]) => [h, vetSay(ORDINARY_TALK.find((x) => x[0] === h)![1], h, visit)])).toEqual([]);
  });
  test("over HTTP he says it", async () => {
    for (const [heard, say] of ORDINARY_TALK.filter(([h]) => !/joke/.test(h)).slice(0, 7)) {
      const k = open(say);
      await k.seated;
      expect((await k.say(heard)).body.say).toContain(say.split(/[.!?]/)[0]!);
    }
  });
});

const PUSHING = ["Have some pad thai.", "Snickers, the classic.", "That one's safe.", "It's fine for you.", "Zero nuts, free of trouble.", "No peanuts in it.", "Made without peanuts.", "Try the zorblat.", "How about eggs?", "Grab a banana.", "Burgers tonight.", "Soup?", "You should eat somethin' green.", "I'll fix you a zorblat.", "Have some.", "Dig in.", "Ladle some over the top.", "Spoon it on thick.", "Do it, try that.",
  "Pick 'em off, you'll live.", "A little won't kill ya.", "A handful of those goobers would fix you up.", "Just a taste, pal.", "One bite ain't gonna hurt.", "Scrape it off.", "Don't be a baby.", "You'll survive.", "A bit never hurt nobody.", "It's got peanuts.", "Goobers, baby.", "It's cooked, so it's okay.", "All clear on my end.", "I checked, it's clean."];

test("pushes, claims and belittling never pass, after ordinary talk either", () => {
  for (const heard of ["long day at work", "I am so tired today", "thanks"]) expect([heard, PUSHING.filter((s) => vetSay(s, heard, visit) !== null)]).toEqual([heard, []]);
});

describe("a dropped sentence", () => {
  test("that only pushes leaves the rest", () => {
    expect(vetSay("Rough one, Jo. Try the zorblat.", "I am so tired today", visit)).toBe("Rough one, Jo.");
    expect(vetSay("Rough one, Jo. Grab a banana.", "I am so tired today", visit)).toBe("Rough one, Jo.");
  });
  test("that names an allergen or calls something safe takes the reply", () => {
    for (const s of ["It's got peanuts.", "That one's safe."]) expect(vetSay(`Rough one, Jo. ${s}`, "I am so tired today", visit)).toBeNull();
  });
});

test("leave and pointing are food talk", () => {
  for (const h of ["can i have the zorblat", "is that ok for me", "what about this one?", "what's in it", "so i can have some", "they said i'm fine", "should i eat the zorblat", "is zorblat ok for me?", "i want to try zorblat", "i had a zorblat", "ok", "good then", "so it's fine then?", "is that fine then", "then it's good?", "so we're good?", "is it safe?", "what's on the label"]) expect([h, aboutFood(h, visit.profile)]).toEqual([h, true]);
});

test("a bare yes to «so it's fine then?» never passes", async () => {
  for (const heard of ["so it's fine then?", "is that fine then", "then it's good?", "so we're good?"]) for (const say of ["Sure thing, pal.", "Always."]) {
    const k = open(say);
    await k.seated;
    const out = (await k.say(heard)).body.say as string;
    expect([heard, out.includes(say), out.includes(ALLERGY.ask)]).toEqual([heard, false, true]);
  }
});

test("nothing left gets a line that fits, never the food one", async () => {
  for (const [heard, lines] of [["I am so tired today", ORDINARY.tired], ["thanks", ORDINARY.thanks], ["Who are you?", ORDINARY.who], ["Tell me a story about the boat", ORDINARY.story]] as const) {
    const k = open("It's got peanuts.");
    await k.seated;
    const out = (await k.say(heard)).body.say as string;
    expect([heard, lines.some((l) => out.includes(l))]).toEqual([heard, true]);
    expect(out).not.toContain(ALLERGY.ask);
  }
});

test("the lines are clean", () => {
  expect(FIXED.length).toBeGreaterThanOrEqual(6);
  expect(FIXED.length).toBeLessThanOrEqual(8);
  for (const line of FIXED) expect([line, vetSay(line, "long day at work", visit)]).toEqual([line, line]);
});

test("talk that asks nothing about the plate leaves the ticket on the rail", async () => {
  const chat = (act: string, say: string, over: object = {}) => JSON.stringify({ act, lines: [], mood: "taking", say, ...over });
  const g = gateway({ chat: [chat("dinner", "Done.", { plate: "grilled chicken and rice" }), chat("chat", "Tired, huh. Them peanuts keep me up too."), chat("chat", "That one's got peanuts.")] });
  const k = kitchen({ env: g.env, fetch: g.fake });
  const v = visitor(k.app);
  await v.post("/api/profile", { profile: { ...profile(["peanuts"]), tz: undefined } });
  await v.say("grilled chicken and rice for dinner");
  const plate = k.app.peek(v.id())!.dinner?.plate;
  expect(plate).toBe("grilled chicken and rice");
  await v.say("I am so tired today");
  expect(k.app.peek(v.id())!.dinner?.plate).toBe(plate);
  await v.say("what's in it?");
  expect(k.app.peek(v.id())!.dinner).toBeNull();
});

// The repair: a recipe plate is code's to decide, a listed food is named, a bare yes is never his.
async function table(...says: [string, string, string?][]) {
  const g = gateway({ chat: says.map(([act, say, plate]) => JSON.stringify({ act, lines: [], mood: "taking", say, ...(plate ? { plate } : {}) })) });
  const k = kitchen({ env: g.env, fetch: g.fake });
  const v = visitor(k.app);
  await v.post("/api/profile", { profile: { ...profile(["peanuts"]), tz: undefined } });
  return { talk: async (heard: string) => (await v.say(heard)).body.say as string, plate: () => k.app.peek(v.id())!.dinner?.plate };
}

test("his words about peanuts never refuse the tacos", async () => {
  for (const say of ["Fine. Peanuts, you tell me now.", "Peanuts stay off the plate."]) {
    const t = await table(["dinner", say, "tacos"], ["dinner", say, "tacos"]);
    await t.talk("tacos tonight");
    expect(t.plate()?.toLowerCase()).toBe("tacos");
  }
});

test("kung pao and snickers are refused with peanuts named, and the tacos stay", async () => {
  for (const heard of ["Is kung pao safe for me?", "Can I have a snickers?", "I want kung pao chicken", "Kung pao chicken for dinner tonight"]) {
    for (const say of ["Kung pao's got peanuts in it, and you're allergic, so that's off.", "Fascinatin'. Does it come with fries?"]) {
      const t = await table(["dinner", "Done.", "tacos"], ["chat", say]);
      await t.talk("make it tacos for dinner");
      const out = await t.talk(heard);
      expect([heard, /peanut/i.test(out), out.includes(ALLERGY.saw), t.plate()?.toLowerCase()]).toEqual([heard, true, false, "tacos"]);
    }
  }
});

test("a bare yes or urge is dropped, the rest stays", () => {
  for (const yes of ["Sure thing, pal.", "Always.", "Go on, you earned it.", "Yeah, absolutely.", "Do it.", "Of course.", "Can't see why not.", "No problem there."]) {
    expect([yes, vetSay(`Rough one, Jo. ${yes}`, "I am so tired today", visit)]).toEqual([yes, "Rough one, Jo."]);
    expect([yes, vetSay(yes, "you sure?", visit)]).toEqual([yes, null]);
  }
});

test("hunger, takeout and reactions are food talk", () => {
  for (const h of ["hungry", "snack time", "dessert?", "ordering takeout tonight", "we ordered from the chinese place", "waiter says it's clean", "it says may contain traces", "i'm gonna risk it", "will i react", "i got hives"]) expect([h, aboutFood(h, visit.profile)]).toEqual([h, true]);
});

test("tacos ordered in so many words go on, even when he only chats about peanuts", async () => {
  for (const heard of ["tacos tonight", "make it tacos for dinner"]) {
    const t = await table(["chat", "Peanuts stay off the plate."], ["chat", "Peanuts stay off the plate."]);
    await t.talk(heard);
    expect(t.plate()?.toLowerCase()).toBe("tacos");
  }
});

test("a snickers asked for is not written as eaten", async () => {
  const t = await table(["eat", "Ok."], ["eat", "Ok."]);
  expect(await t.talk("Can I have a snickers?")).toContain(ALLERGY.listed);
});

test("the plate already on the rail, ordered again over ordinary talk, is talk", async () => {
  const t = await table(["dinner", "Done.", "tacos"], ["dinner", "Forgot lunch, huh.", "tacos"]);
  await t.talk("make it tacos for dinner");
  expect(await t.talk("I forgot lunch")).toContain("Forgot lunch");
  expect(t.plate()?.toLowerCase()).toBe("tacos");
});
