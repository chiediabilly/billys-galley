// An allergy word he does not know shuts every plate; the words people really type are known.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blocks, listed, understood } from "../lib/allergens";
import { unknownAllergies } from "../lib/billy";
import { barred, judge, RECIPES } from "../lib/recipes";
import { gateway, kitchen, visitor } from "./helpers";

const UNKNOWN = [
  "zorblium", "lehce", "glten", "histamine", "salicylates", "fodmap", "nickel", "sorbitol", "latex", "penicillin",
  "tyramine", "xylitol", "carrageenan", "alpha gal", "nightshaded", "shelf", "peanite", "E621", "花生", "frobnitz allergy",
];
const DISHES = [...RECIPES.slice(0, 6).map((r) => r.name), "mac and cheese", "grilled chicken and rice", "steak and potatoes"];

const table = (allergies: string[]) =>
  ({ profile: { name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [], dinnerAt: "16:00" } });
const brain = (plate: string) => JSON.stringify({ act: "dinner", plate, lines: [], mood: "taking", say: `${plate} it is!` });
const ticket = (plate: string) => ({ plate, for: 1, crossed: null, pull: "what you froze for it", because: "Because." });

async function open(allergies: string[], plates: string[]) {
  const g = gateway({ chat: plates.map(brain) });
  const path = join(mkdtempSync(join(tmpdir(), "billy-ua-")), "billy.db");
  const k = kitchen({ db: path, env: g.env, fetch: g.fake });
  const db = new Database(path);
  const v = visitor(k.app);
  await v.post("/api/profile", table(allergies));
  const kept = () => k.app.peek(v.id())!;
  const put = (over: object) => db.run("UPDATE visitors SET data = ? WHERE id = ?", [JSON.stringify({ ...kept(), ...over }), v.id()]);
  return { ...v, kept, put };
}

describe("the one gate", () => {
  test("an unknown word makes every plate unsure, recipes and plain ones too", () => {
    for (const word of UNKNOWN) {
      const profile = table([word]).profile as any;
      expect([word, unknownAllergies(profile).length]).toEqual([word, 1]);
      for (const plate of [...DISHES, ...RECIPES.map((r) => r.name)]) expect([word, plate, barred(judge(plate, profile))]).toEqual([word, plate, true]);
    }
  });
});

describe("over HTTP, a word he does not know", () => {
  for (const word of UNKNOWN) {
    test(`«${word}»: no dish gets on the ticket, and he asks what they can eat`, async () => {
      const v = await open([word], DISHES);
      for (const dish of DISHES) {
        const out = await v.say(`make it ${dish} tonight`);
        expect([dish, out.body.state.dinner, v.kept().dinner]).toEqual([dish, null, null]);
        expect(out.body.say).not.toMatch(/how about|for you instead|it is!|So ordered/i);
        expect(out.body.say).toContain("What can you eat?");
      }
    });
  }

  test("an old ticket comes off: state and claim, and a served one is not offered again", async () => {
    const v = await open(["glten"], ["mac and cheese"]);
    v.put({ dinner: ticket("grilled chicken and rice") });
    const claimed = await v.post("/api/claim", {});
    expect(claimed.body.say).toContain("I don't know «glten»");
    expect(v.kept().dinner).toBeNull();
    expect(v.kept().lines).toHaveLength(0);
    v.put({ dinner: ticket(RECIPES[0]!.name) });
    expect((await v.state()).dinner).toBeNull();
    expect(v.kept().dinner).toBeNull();
  });

  test("a new word on the profile takes the ticket off", async () => {
    const v = await open([], ["grilled chicken and rice"]);
    await v.say("make it grilled chicken and rice tonight");
    expect(v.kept().dinner).not.toBeNull();
    const out = await v.post("/api/profile", table(["glten"]));
    expect(out.body.dinner).toBeNull();
  });

  test("known allergies and none behave as before", async () => {
    for (const allergies of [[], ["peanuts"]]) {
      const v = await open(allergies, ["grilled chicken and rice"]);
      await v.say("make it grilled chicken and rice tonight");
      expect(v.kept().dinner!.plate.toLowerCase()).toBe("grilled chicken and rice");
    }
  });
});

describe("the words people type", () => {
  const WORDS: Record<string, string[]> = {
    egg: ["huevo", "huevos", "œufs", "oeuf", "Eier", "Ei", "egs"],
    milk: ["leche", "lait", "Milch", "lattosio", "lactosa", "Laktose", "lácteos", "dairi"],
    bread: ["glutten", "glutine", "gluteen", "celiaco", "coeliac", "trigo", "blé", "Weizen"],
    peanut: ["Erdnüsse", "Erdnuss", "erdnuesse", "cacahuetes", "cacahuètes", "cacahuates", "maní", "peanutz", "peanuts pls", "frutos secos"],
    walnut: ["noci", "noix", "nueces", "Nüsse", "no nuts pls", "frutos secos", "fruits à coque", "Schalenfrüchte"],
    shrimp: ["mariscos", "marisco", "shell fish", "shelfish", "fruits de mer", "Meeresfrüchte", "crustacés", "Krebstiere"],
    mussel: ["mariscos", "moluscos", "mollusques", "Weichtiere"],
    salmon: ["pescado", "poisson", "Fisch"],
    "sesame seeds": ["Sesam", "ajonjolí"],
    mustard: ["mostaza", "moutarde", "Senf"],
    celery: ["apio", "céleri", "Sellerie", "celary"],
    wine: ["sulfitos"],
    lupin: ["altramuces", "Lupinen"],
  };
  for (const [food, typed] of Object.entries(WORDS)) {
    test(`${typed.join(", ")} keep out ${food}`, () => {
      for (const word of typed) {
        expect([word, understood(word), listed(word)]).toEqual([word, true, true]);
        expect([word, food, barred(judge(food, table([word]).profile as any))]).toEqual([word, food, true]);
        // And they get fed: something of ours is still theirs.
        expect([word, RECIPES.some((r) => !barred(judge(r.name, table([word]).profile as any)))]).toEqual([word, true]);
      }
    });
  }

  test("«no allergies» in other words is no allergy", () => {
    for (const word of ["none", "nessuna", "no allergies", "nada", "ninguna", "keine", "aucune", "nessuna allergia"])
      expect([word, understood(word), blocks(word, true).length]).toEqual([word, true, 0]);
  });

  test("a word near two things, or near none, stays unknown", () => {
    for (const word of UNKNOWN) expect([word, understood(word)]).toEqual([word, false]);
  });
});
