// The fridge plate can be corrected, the empty fridge asks for one thing, and no small orders.
import { describe, expect, test } from "bun:test";
import { LINES, VARIANTS } from "../lib/billy";
import { dropBanned } from "../lib/character";
import { kitchen, visitor, gateway, eat } from "./helpers";

const answer = (over: object) => JSON.stringify({ act: "chat", lines: [], mood: "taking", say: "Half an avocado and rice, that's the check.", ...over });
const food = (kcal: number) => eat({ lines: [{ who: "you", what: "x", kcal, protein: 20, carbs: 10, fat: 10 }] });
const whats = (out: any) => out.state.check.lines.map((l: any) => l.what);

// A plate from the fridge through the stand-in brain; `then` is what it answers after that.
async function plated(things: string, ...then: string[]) {
  const g = gateway({ chat: [food(430), ...then] });
  const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
  await v.say("I'm at the fridge");
  await v.say(things);
  return { v, g };
}

describe("taking one thing off a fridge plate", () => {
  for (const said of ["take the ham off", "Take off the ham.", "no ham", "remove the ham please", "I didn't eat the ham", "actually, there's no ham", "lose the ham"]) {
    test(`«${said}» re-makes the line without it, with a new number`, async () => {
      const { v } = await plated("ham, pickle, cheese", food(260));
      const out = (await v.say(said)).body;
      expect(out.state.check.lines.map((l: any) => [l.what, l.kcal, l.was, l.table])).toEqual([["pickle, cheese", 250, 450, "Refrigerator Room"]]);
      expect(out.say).toBe("Ham's off. Pickle, cheese. About 250.");
    });
  }

  test("two things at once, and then the last one takes the line with it", async () => {
    const { v } = await plated("ham, pickle, cheese", food(100));
    expect(whats((await v.say("take the ham and the pickles off")).body)).toEqual(["cheese"]);
    const out = (await v.say("take the cheese off")).body;
    expect(whats(out)).toEqual([]);
    expect(out.say).toBe(LINES.takenOff);
  });

  test("with no model the line is re-made, and no number is made up", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    await v.say("half an avocado and rice");
    const out = (await v.say("take the avocado off")).body;
    expect(whats(out)).toEqual(["rice"]);
    expect(out.say).toBe("Half an avocado's off. Rice. About 300.");
  });

  test("a list that starts «half an avocado» is still a plate, not a correction", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    expect(whats((await v.say("half an avocado, rice and ham")).body)).toEqual(["half an avocado, rice, ham"]);
    expect(whats((await v.say("take the ham off")).body)).toEqual(["half an avocado, rice"]);
  });

  for (const said of ["take the plate off", "take it off", "scratch that", "I didn't eat any of it"]) {
    test(`«${said}» takes the whole plate`, async () => {
      const { v } = await plated("ham, pickle, cheese", answer({ act: "fix", factor: 0 }));
      expect(whats((await v.say(said)).body)).toEqual([]);
    });
  }

  test("a model that drops the whole plate over one thing is overruled", async () => {
    const { v } = await plated("ham, pickle, cheese", answer({ act: "fix", factor: 0 }), food(260));
    const out = (await v.say("the ham was never in there")).body;
    expect(whats(out)).toEqual(["pickle, cheese"]);
    expect(out.say).toBe("Ham's off. Pickle, cheese. About 250.");
  });

  test("a model that drops it over a thing not on it keeps the plate and asks", async () => {
    const { v } = await plated("ham, pickle, cheese", answer({ act: "fix", factor: 0 }));
    const out = (await v.say("lose the mayo")).body;
    expect(whats(out)).toEqual(["ham, pickle, cheese"]);
    expect(out.say).toBe(LINES.whichBit);
  });

  test("one thing off and new food in the same breath does both", async () => {
    const egg = eat({ lines: [{ who: "you", what: "an egg", kcal: 150, protein: 15, carbs: 0, fat: 10 }], id: 1, factor: 0, say: "Egg's in." });
    const { v } = await plated("ham, pickle, cheese", egg, food(260));
    const out = (await v.say("take the ham off and add an egg")).body;
    expect(whats(out)).toEqual(["pickle, cheese", "an egg"]);
    expect(out.say.startsWith("Ham's off. Pickle, cheese.")).toBe(true);
  });

  test("a later line with that name is the one meant", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    await v.say("rice, egg");
    await v.say("I had a banana");
    expect(whats((await v.say("take the banana off")).body)).toEqual(["rice, egg"]);
  });
});

describe("an empty fridge", () => {
  for (const said of ["I'm at the fridge and I've got nothing", "I'm at the fridge. I have nothing.", "my fridge is empty", "there's nothing in the fridge"]) {
    test(`«${said}» asks for one thing they can see, in code`, async () => {
      const g = gateway({ chat: [answer({ say: "What are you craving?" })] });
      const v = visitor(kitchen({ env: g.env, fetch: g.fake }).app);
      const out = (await v.say(said)).body;
      expect(out.say).toBe(LINES.nothingThere);
      expect(out.say).toContain("bread, an egg, a jar");
      expect(out.state.check.lines).toHaveLength(0);
      expect(out.state.fridge).toBe(true);
    });
  }

  test("what they see next makes the plate", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    await v.say("nothing");
    expect(whats((await v.say("an egg")).body)).toEqual(["egg"]);
  });

  test("giving up ends it", async () => {
    const v = visitor(kitchen().app);
    await v.say("I'm at the fridge");
    expect((await v.say("never mind")).body.state.fridge).toBe(false);
  });

  test("things named after «and I've got» are the plate", async () => {
    const v = visitor(kitchen().app);
    expect(whats((await v.say("I'm at the fridge and I've got ham and cheese")).body)).toEqual(["ham, cheese"]);
  });

  test("the brain is told never to ask what they crave", async () => {
    const g = gateway({ chat: [answer({ say: "Hi." })] });
    await visitor(kitchen({ env: g.env, fetch: g.fake }).app).say("hello there");
    expect(g.calls[0]!.body.messages[0].content).toContain("never ask what they crave");
  });
});

describe("a plain «I had a X»", () => {
  for (const [said, what] of [["I had a peach", "peach"], ["I just ate a kumquat.", "kumquat"], ["oh, I had an apricot for lunch", "apricot"]] as const) {
    test(`«${said}» reaches the check though he never names it`, async () => {
      const g = gateway({ chat: [answer({ say: "Fancy. What else?" })] });
      const out = (await visitor(kitchen({ env: g.env, fetch: g.fake }).app).say(said)).body;
      expect(whats(out)).toEqual([what]);
    });
  }

  for (const said of ["I had a fight", "I had a long day", "I had a shower", "I had a dream about a peach", "did I had a peach?"]) {
    test(`«${said}» is not food`, async () => {
      const g = gateway({ chat: [answer({ say: "Rough." })] });
      const out = (await visitor(kitchen({ env: g.env, fetch: g.fake }).app).say(said)).body;
      expect(whats(out)).toEqual([]);
    });
  }
});

describe("no small orders", () => {
  for (const order of ["Eat it slow.", "Now wipe the counter.", "Wipe down your table!", "Chew it.", "Drink some water.", "Slow down.", "Eat up.", "Clean that up."]) {
    test(`«${order}» is dropped`, () => expect(dropBanned(`Peach. ${order}`)).toBe("Peach."));
  }
  for (const fine of ["Wipe's on the sign.", "Eat somethin'.", "Slow cooker, huh.", "Chewy bagel.", "I wipe the counter, you eat.", "Clean plate. Beautiful."]) {
    test(`«${fine}» stays`, () => expect(dropBanned(fine).replace(/\s+/g, " ")).toBe(fine));
  }

  test("an order with nothing else never turns into «got it down»", async () => {
    const g = gateway({ chat: [answer({ say: "Wipe the counter." })] });
    const out = (await visitor(kitchen({ env: g.env, fetch: g.fake }).app).say("hello there")).body;
    expect(VARIANTS.chat.some((l) => out.say.startsWith(l))).toBe(true);
  });

  test("the brain is told", async () => {
    const g = gateway({ chat: [answer({ say: "Hi." })] });
    await visitor(kitchen({ env: g.env, fetch: g.fake }).app).say("hello there");
    expect(g.calls[0]!.body.messages[0].content).toContain("No small orders");
  });
});
