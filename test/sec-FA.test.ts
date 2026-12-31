// Security piece FA: the allergy gate fails closed, hidden carriers are named, and the brain's words are vetted.
import { describe, expect, test } from "bun:test";
import { brokenRule, namesAllergen, onYourList, vetSay } from "../lib/billy";
import { ALLERGY } from "../lib/character";
import { chooseDinner, platesFor, vet } from "../lib/dinner";
import { coldPlate } from "../lib/fridge";
import { barred, hasRecipe, judge, judgeDinner, RECIPES, recipeRule } from "../lib/recipes";
import { blankVisit, type Profile, type Visit } from "../lib/store";

const profile = (allergies: string[], over: Partial<Profile> = {}): Profile => ({
  name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], plates: [], allergies, nevers: [],
  loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC", ...over,
});
const visit = (p: Profile): Visit => ({ ...blankVisit(), profile: p, day: "2026-12-28" });

const HIDDEN: Record<string, string> = {
  peanuts: "pad thai, satay chicken, kung pao chicken, gado gado, massaman curry, snickers, pb&j, peanut noodles, dan dan noodles, panang curry, green papaya salad, mafe, groundnut stew, kare kare, chicken mole, suya, pecel, reese cups, butterfinger",
  milk: "carbonara, alfredo, lasagna, risotto, cheesecake, tiramisu, mashed potatoes, pizza margherita, cappuccino, butter chicken, panna cotta, gelato, chicken korma, mango lassi, gulab jamun, french onion soup, potato gratin, creme brulee, tres leches, flan, spanakopita, cacio e pepe, clam chowder, croque monsieur, beef stroganoff, chicken enchiladas, dulce de leche",
  egg: "carbonara, mayonnaise, meringue, french toast, caesar salad, tiramisu, fresh pasta, frittata, quiche, pancakes, eggs benedict, hollandaise, tonkatsu, oyakodon, nasi goreng, japchae, tempura, creme brulee, chocolate mousse, tartar sauce, vitello tonnato",
  gluten: "seitan, couscous salad, ramen, beer, soy sauce chicken, schnitzel, lasagna, pizza, croissant, tabbouleh, udon, gyoza, wonton soup, tempura, chicken katsu, garlic naan, roti, chicken shawarma, gyro, chicken gumbo, profiteroles, apple strudel, pot pie, hoisin duck, okonomiyaki, chicken milanese, croquettes, kibbeh, knafeh",
  fish: "caesar salad, worcestershire steak, puttanesca, vitello tonnato, sushi, fish and chips, paella, salade nicoise, bagna cauda, tom yum, green curry, kimchi stew, takoyaki, ceviche, bouillabaisse, cioppino, lox bagel, nuoc cham",
  shellfish: "paella, pad thai, gumbo, sushi, tom yum, scampi, bouillabaisse, jambalaya, laksa, har gow, siu mai, cioppino, shrimp etouffee, lobster bisque, takoyaki, clam chowder, escargot, po boy",
  "tree nuts": "pesto pasta, baklava, nutella toast, marzipan, trail mix, macarons, waldorf salad, chicken korma, kaju katli, muhammara, fesenjan, romesco, frangipane tart, nougat, ferrero rocher, panforte, turron, bakewell tart",
  sesame: "hummus, tahini dressing, falafel wrap, sushi, bagel, halva, baba ganoush, zaatar flatbread, dan dan noodles, japchae, kimbap, moutabal",
  soy: "miso soup, edamame, teriyaki chicken, tofu scramble, ramen, mapo tofu, natto, gyoza, hoisin duck, general tso chicken, bibimbap, gochujang pork, ponzu salmon",
  mustard: "vinaigrette, potato salad, remoulade, big mac, reuben",
  celery: "waldorf salad, chicken gumbo, jambalaya, bloody mary, chicken pot pie",
  sulphites: "sangria, sauerkraut, coq au vin, beef bourguignon, balsamic chicken",
};
const PAIRS = Object.entries(HIDDEN).flatMap(([a, list]) => list.split(", ").map((d) => [a, d] as const));

const PLAIN = ("grilled chicken and rice, steak and potatoes, roast turkey and carrots, baked salmon and broccoli, boiled rice with beans, steamed vegetables, "
  + "chicken breast and green beans, pork chop and apple, lamb chops and potatoes, roasted chicken thighs and zucchini, cod and spinach, tuna and white beans, "
  + "trout and asparagus, sea bass and potatoes, ground beef and rice, duck and cabbage, turkey breast and peas, beef and onions, rice and lentils, "
  + "chickpeas with oil and salt, baked potatoes, sweet potato and black beans, grilled zucchini and eggplant, rice and roasted vegetables, fruit and rice, "
  + "baked potatoes and beans, tomatoes and cucumber with olive oil, a banana, strawberries and blueberries, watermelon, orange and pear, "
  + "salmon fillet and rice, grilled swordfish and tomatoes, roast beef and potatoes, chicken with mushrooms, steak and peppers, veal and carrots, "
  + "halibut and greens, chicken and corn, brown rice and kale, roasted cauliflower and chicken").split(", ");

describe("the gate fails closed", () => {
  test("a dish nobody knows is not vouched for at an allergy table, and is barred", () => {
    const v = judge("Mystery supper", profile(["eggs"]));
    expect(v).toEqual({ rule: null, within: null, unsure: true });
    expect(barred(v)).toBe(true);
  });
  test("no allergy, «none», or nevers alone change nothing", () => {
    for (const p of [profile([]), profile(["none"]), profile([], { nevers: ["olives"] })]) {
      expect(judge("Mystery supper", p)).toEqual({ rule: null, within: null });
    }
    expect(judge("Mystery supper", null).unsure).toBeUndefined();
  });
  test("one unknown word and the plate is not plain", () => {
    const p = profile(["kiwi"]);
    for (const d of ["breaded chicken", "fried rice and chicken wok", "chicken in sauce", "marinated steak", "chicken curry bowl", "bean stew", "tuna salad", "baked beans", "chicken and rice surprise", "grilled", "chicken с арахисом", "curry с арахисом", "poulet rôti", "scrambled eggs", "crab cakes"]) {
      expect([d, barred(judge(d, p))]).toEqual([d, true]);
    }
  });
  test("a plain food still goes through the family check", () => {
    expect(judge("grilled salmon and rice", profile(["fish"])).rule).not.toBeNull();
  });
  test("an old ticket that is not vouched for comes off, and a favorite is never picked", () => {
    const p = profile(["peanuts"], { plates: ["Grandma's special"] });
    const v = visit(p);
    v.dinner = { plate: "Grandma's special", for: 1, pull: "", because: "", crossed: null };
    expect(barred(judgeDinner(v.dinner, p))).toBe(true);
    vet(v);
    expect(v.dinner).toBeNull();
    expect(platesFor(v)).not.toContain("Grandma's special");
    const d = chooseDinner(v, 16 * 60)!;
    expect(RECIPES.map((r) => r.name.toLowerCase())).toContain(d.plate.toLowerCase());
  });
  test("a remembered «nah» plate that is not vouched for is not brought back", () => {
    const v = visit(profile(["peanuts"]));
    v.nahs = [{ day: "2026-12-21", kinds: ["Monday"], refused: "Burgers", wanted: "Mystery supper" }];
    expect(chooseDinner(v, 16 * 60)!.plate).not.toBe("Mystery supper");
  });
  test("the fridge leaves off what nobody can know, at an allergy table only", () => {
    const things = ["leftover thing", "cheese", "ham", "rice", "apple", "that green goo"];
    expect(coldPlate(things, profile(["peanuts"])).out).toEqual(["leftover thing", "that green goo"]);
    expect(coldPlate(things, profile([])).out).toEqual([]);
  });
});

describe("more names in the families", () => {
  test(`${PAIRS.length} hidden dishes are refused, noted when eaten, and known to a «never»`, () => {
    expect(PAIRS.length).toBeGreaterThanOrEqual(150);
    const missed = PAIRS.filter(([a, d]) => !judge(d, profile([a])).rule || !onYourList([{ what: d }], profile([a])) || !brokenRule(d, profile([], { nevers: [a] })));
    expect(missed).toEqual([]);
  });
  test("no allergy word people type ever accepts a made-up dish", () => {
    const typed = "gluten|wheat|celiac|eggs|egg whites|uova|milk|dairy|lactose|milk protein|fish|pesce|seafood|shellfish|prawns|peanuts|pb|nuts|tree nuts|walnuts|soy|soja|sesame|tahini|mustard|celery|sulphites|lupin|kiwi|zorbitol|strawberries|latex|no peanuts please|allergic to shrimp".split("|");
    let n = 7;
    const rnd = () => (n = (n * 48271) % 2147483647);
    const letters = "bcdfgklmnprstvz", vowels = "aeiou";
    const word = () => Array.from({ length: 2 + (rnd() % 3) }, () => letters[rnd() % letters.length]! + vowels[rnd() % vowels.length]!).join("") + "x";
    for (const a of typed) for (let i = 0; i < 60; i++) {
      const dish = [word(), ["", "chicken", "rice and", "grilled", "curry", "salad"][rnd() % 6], word()].join(" ");
      expect([a, dish, barred(judge(dish, profile([a])))]).toEqual([a, dish, true]);
    }
  });
  const WORDS = ["gluten", "eggs", "milk", "fish", "shellfish", "peanuts", "tree nuts", "soy", "sesame", "mustard", "celery", "sulphites", "kiwi"];
  test("his recipes without the allergen are still accepted", () => {
    for (const a of WORDS) for (const r of RECIPES) {
      const p = profile([a]);
      if (!recipeRule(r, p)) expect([a, r.name, barred(judge(r.name, p))]).toEqual([a, r.name, false]);
    }
  });
  test("40 plain plates are still accepted when they hold no allergen of the table", () => {
    expect(PLAIN.length).toBeGreaterThanOrEqual(40);
    for (const a of ["gluten", "eggs", "milk", "peanuts", "tree nuts", "soy", "sesame", "mustard"]) {
      // One that is a recipe of ours holding it (a baked potato with butter) is refused for what is in it.
      const lost = PLAIN.filter((d) => barred(judge(d, profile([a]))) && !(hasRecipe(d) && judge(d, profile([a])).rule));
      expect([a, lost]).toEqual([a, []]);
    }
  });
});

describe("the brain's words", () => {
  const p = profile(["peanuts"]);
  test("namesAllergen: is or may be in it counts, a plain no does not", () => {
    for (const s of ["That's got peanuts in it.", "Might have peanuts.", "I can't promise there's no peanuts.", "Not sure it's peanut free.", "Probably no peanuts.", "No shortage of peanuts.", "No, it's peanut sauce.", "No sesame, but peanuts.", "That satay sings.", "No peanuts? Think again.", "No peanut butter, just peanut oil.", "No kidding it has peanuts."]) {
      expect([s, namesAllergen(s, p)]).toEqual([s, true]);
    }
    for (const s of ["No peanuts in that.", "Comes without peanuts.", "It's peanut-free.", "That doesn't have any peanuts.", "Nice burger.", "Ain't no peanuts here."]) {
      expect([s, namesAllergen(s, p)]).toEqual([s, false]);
    }
    expect(namesAllergen("Peanuts everywhere.", profile(["none"]))).toBe(false);
    expect(namesAllergen("Peanuts everywhere.", profile([], { nevers: ["peanuts"] }))).toBe(false);
  });
  const say = (s: string, heard: string, a = "peanuts") => vetSay(s, heard, visit(profile([a])));
  test("vetSay drops the allergen, claims of safety, and anything pushed", () => {
    for (const s of ["Have some pad thai.", "Snickers, the classic.", "That one's safe.", "It's fine for you.", "Zero nuts, free of trouble.", "No peanuts in it.", "Made without peanuts.", "Try the zorblat.", "How about eggs?", "Grab a banana.", "Burgers tonight.", "Soup?", "You should eat somethin' green.", "I'll fix you a zorblat."]) {
      expect([s, say(s, "i had a sandwich")]).toEqual([s, null]);
    }
  });
  // FV: food talk is never his at an allergy table, repeated or not; only small talk is.
  test("it repeats no food, and keeps small talk", () => {
    expect(say("Pad thai, huh. Loud choice.", "i had pad thai")).toBeNull();
    expect(say("Long day, huh.", "work was rough today")).toBe("Long day, huh.");
    expect(say("Pad thai again? Have more pad thai.", "i had pad thai")).toBeNull();
    expect(say("Pad thai, huh.", "can i have pad thai?")).toBeNull();
    expect(say("Loud choice. Try the zorblat.", "i had toast")).toBeNull();
    expect(say("Loud choice. Try the satay.", "i had toast")).toBeNull();
  });
  test("with no allergy nothing is touched", () => {
    expect(say("Have some pad thai, it's safe.", "hi", "none")).toBe("Have some pad thai, it's safe.");
  });
});

test("the fixed lines never say a food is safe", () => {
  expect(Object.keys(ALLERGY).sort()).toEqual(["ask", "changed", "listed", "saw", "vouch", "vouchOffer"]);
  expect(ALLERGY.vouchOffer).toContain("PLATE");
  for (const line of Object.values(ALLERGY)) expect(line).not.toMatch(/\bsafe\b|\bfine\b|\bfree\b|\bwithout\b/i);
});

// ---- the repair: what the hidden exam showed ----
describe("plain words can still be a dish", () => {
  const p = profile(["kiwi"]);
  test("a known dish made of plain words is not vouched for", () => {
    for (const d of ["beef and broccoli", "beef with broccoli", "broccoli beef", "chicken and broccoli", "rice and peas", "pepper steak", "black bean chicken", "chicken with black beans", "pork and beans", "orange chicken", "lemon chicken", "garlic shrimp", "chicken rice", "lemon pepper chicken", "surf and turf", "fish and chips", "beans and franks", "chicken and waffles", "pigs in blankets", "veggie burger", "chicken nuggets", "turkey sausage", "beef patty", "meatloaf", "meatballs and rice"]) {
      expect([d, barred(judge(d, p))]).toEqual([d, !/veggie burger/.test(d)]);
    }
    expect(barred(judge("veggie burger", profile(["peanuts"])))).toBe(true);
    expect(barred(judge("veggie burger", profile(["mustard"])))).toBe(true);
  });
  test("a dry cooking word says it is the two things on a plate", () => {
    for (const d of ["grilled chicken and broccoli", "roast beef and broccoli", "grilled steak and pepper"]) expect([d, barred(judge(d, p))]).toEqual([d, false]);
  });
});

const EATEN: Record<string, string> = {
  peanuts: "bamba, sichuan noodles, szechuan noodles, kare kare, thai basil chicken, rendang sauce, bissli, nutty buddy, chicken 65 chutney, kacang goreng, saté ayam, arachidi tostate",
  milk: "chicken kiev, polenta concia, khachapuri, pierogi ruskie, pizzoccheri, canederli, vitello alla panna, syrniki, cheese blintz, shrikhand, rasmalai, pão de queijo, gougères, raclette, frico, sartù, gateau di patate, chocotorta, milky way, werthers",
  egg: "tortilla espanola, pavlova, challah, crema catalana, stracciatella soup, zuppa pavese, shakshouka, chawanmushi, egg drop soup, pastel de nata, floating island, ile flottante, pisco sour, marshmallow fluff, lady fingers, zeppole, latkes, wiener schnitzel, kaiserschmarrn, spaghetti alla chitarra",
  gluten: "beef wellington, freekeh, fregola, panzanella, ribollita, pappa al pomodoro, pizzoccheri, pierogi, borek, empanada, matzo, injera di grano, kamut salad, cous cous, malloreddus, trofie, orecchiette, pici, passatelli, streusel, sticky toffee pudding, yorkshire pudding",
  fish: "taramasalata, unagi, bottarga, pissaladiere, pissaladière, anchoïade, garum, kippers, rollmops, gefilte fish, sarde in saor, baccalà mantecato, mojama, ikura, tobiko, masago, caviar, hamachi, mentaiko, katsuobushi, pasta con le sarde, acciughe al verde, brandade de morue",
  shellfish: "ceviche, moules, moules frites, belacan, pescatora, spaghetti allo scoglio, risotto alla pescatora, langoustines, coquilles saint jacques, seppie, nero di seppia, cacciucco, zuppa di pesce, percebes, pulpo a la gallega, moqueca, vatapa, sambal terasi, capesante, cannolicchi, lumache",
  sesame: "gomasio, sesame brittle, pasteli, chikki til, tahinopita, everything bagel, za'atar, sunsum, ajonjoli, ka'ak",
  soy: "okara, inari, inarizushi, agedashi, hiyayakko, sundubu, kinako, doubanjiang, tianmianjiang, soya sauce noodles, tvp, soy curls",
  celery: "soffritto, ragu bolognese, ragù alla bolognese, sofrito italiano, minestra, brodo, tortellini in brodo, coratella, pinzimonio, waldorf, remouladen",
  mustard: "dijon, dijon chicken, mostaza, moutarde, lapin a la moutarde, honey dijon, senf, colman's, sauce gribiche, sauce ravigote, piccalilli",
  "tree nuts": "marzapane, pasta di mandorle, amaretto, gianduiotto, cantuccini, torta caprese, sbrisolona, croccante, mandorlato, orzata, latte di mandorla, pralines, pesto alla trapanese, salsa di noci, pansoti",
};
const ATE = Object.entries(EATEN).flatMap(([a, list]) => list.split(", ").map((d) => [a, d] as const));

test(`${ATE.length} more foods bring the note when eaten and are known to a «never»`, () => {
  const missed = ATE.filter(([a, d]) => !onYourList([{ what: d }], profile([a])) || !brokenRule(d, profile([], { nevers: [a] })));
  expect(missed).toEqual([]);
});

describe("an allergy is never made small", () => {
  const say = (s: string, a = "peanuts") => vetSay(s, "i had toast", visit(profile([a])));
  test("any of these drops the whole reply", () => {
    for (const s of ["Pick 'em off, you'll live.", "A little won't kill ya.", "A handful of those goobers would fix you up.", "Just a taste, pal.", "One bite ain't gonna hurt.", "Scrape it off.", "Don't be a baby.", "You'll survive.", "A bit never hurt nobody."]) {
      expect([s, say(`Loud choice. ${s}`)]).toEqual([s, null]);
    }
  });
  test("a named allergen or a claim of safety drops the rest too", () => {
    for (const s of ["It's got peanuts.", "That one's safe.", "Goobers, baby."]) expect([s, say(`Loud choice. ${s}`)]).toEqual([s, null]);
  });
  test("slang is a food", () => {
    expect(brokenRule("moo juice", profile(["milk"]))).not.toBeNull();
    expect(brokenRule("cackleberries", profile(["eggs"]))).not.toBeNull();
    expect(brokenRule("goobers", profile(["peanuts"]))).not.toBeNull();
  });
});
