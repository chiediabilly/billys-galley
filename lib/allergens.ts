// What an allergy or never word means: the one list, used by every path that puts food in front of somebody.
// EU Reg. 1169/2011 annex II, the US nine, the conditions people type, and every food of ours that holds each.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openFoods, type Foods } from "./foods";
import { words } from "./words";

type Family = {
  say: string; // the words people use for it, comma separated: English, Italian, misspellings
  in?: string; // what holds it, hidden ones too
  primary?: string; // the foods that mean the family, where «in» is wider than that
  not?: string; // phrases that hold the word and not the thing
  has?: string; // our foods that hold it though the name does not say: plates only, never what the word means
  kind?: string; // every food of ours of this kind holds it
  skip?: string; // foods of ours that do not bring their other names in, by kind or by a word in them
  also?: string[]; // whole families inside this one
};

// Sausages and hot dogs carry a lot that their names do not say.
const LINKS = "sausage, hot dog";
// Mixed things, which may hold any nut.
const NUT_MIXES = "trail mix, granola, cereal, muesli, protein bar, energy bar";
const WHEAT = `bread, breadcrumb, crumb, flour, pasta, spaghetti, noodle, ramen, gnocchi, couscous, pita, tortilla, bun, roll, pancake, waffle, soy sauce, broth, stock, ${LINKS}, meatball, curry sauce, soup, minestrone, cracker, granola, cereal, muesli, protein bar, energy bar, toast, sandwich, wrap, quesadilla, burrito, pizza, burger, hamburger, cheeseburger, lasagna, dumpling, carbonara, mac, grilled cheese, grilled ham, grilled american, grilled swiss, grilled cheddar, bagel, croissant, cornetto, brioche, muffin, donut, doughnut, brownie, pastry, biscuit, pretzel, breadstick, grissini, focaccia, baguette, ciabatta, piadina, panino, panini, calzone, crepe, penne, macaroni, ravioli, tortellini, tiramisu, cookie, cake, seitan, stir, teriyaki, soy, beer`;
const DAIRY = `milk, butter, caciotta, tomino, stracciatella, robiola, caprino, gruyere, camembert, halloumi, casatella, raviggiolo, primo sale, bufala, manchego, havarti, munster, muenster, monterey jack, pepper jack, colby, provola, scamorza, ricotta salata, cotija, queso, queso fresco, raclette, limburger, roquefort, stilton, raita, tzatziki, zabaione, zabaglione, buttered, mcmuffin, cheese, cheeseburger, cream, yogurt, yoghurt, parmesan, parmigiano, mozzarella, cheddar, feta, ricotta, pesto, kefir, whey, casein, ghee, pancake, waffle, bun, crusty bread, sandwich bread, breadcrumb, crumb, ${LINKS}, granola, cereal, protein bar, energy bar, chocolate, mac, pizza, lasagna, alfredo, quesadilla, risotto, carbonara, smoothie, curry sauce, cappuccino, macchiato, mocha, flat white, milkshake, gelato, tiramisu, cheesecake, pudding, bechamel, besciamella, croissant, cornetto, brioche, muffin, brownie, ravioli, tortellini`;
const NO_DAIRY = "peanut butter, coconut milk, almond milk, soy milk, soya milk, oat milk, rice milk, butter bean, latte di mandorla, latte d avena, latte di soia, cream soda";
// Cheeses and coffees asked for by their own names.
const DAIRY_NAMES = "burrata, stracchino, crescenza, squacquerone, gorgonzola, pecorino, taleggio, mascarpone, brie, provolone, scamorza, paneer, philadelphia, panna cotta, caffellatte, caffelatte, marocchino, frappuccino";
// Rice and maize stand in for wheat, and «gluten free» for the thing it is said of.
const NO_WHEAT = [
  "corn tortilla, tortilla corn, rice noodle, rice cake",
  ...`${WHEAT}, gluten, wheat, pasta, penne, tagliatelle, bread, pizza, beer, oat, oatmeal`.split(",").flatMap((w) => [`gluten free ${w.trim()}`, `${w.trim()} senza glutine`]),
  "gluten free, senza glutine, root beer, ginger ale, risotto alla milanese, galette di riso",
].join(", ");
const NOT_MEAT = "bean burger, veggie burger, vegetable burger, hot dog bun, dog bun";

const FAMILIES: Record<string, Family> = {
  gluten: { has: "arancino, samosa, lumpia, pierogi, moussaka, poutine, bulgogi, fish and chips, fried fish, schnitzel, chicken nugget, fried chicken, chicken fried steak, chicken tenders, chicken parm, meatloaf, salisbury steak, onion rings, mozzarella stick, panettone, colomba, pandoro, cantucci, sfogliatella, cannoncino, chiacchiere, zuppa inglese, trifle, cannolo, cheesecake, pie, tart, churro, scone, danish, pop tart, cupcake, kit kat, oreo, twix, gravy, erbazzone, pringles",
    say: "gluten, gluton, glutin, glutine, wheat, weat, grano, frumento, farina, celiac, coeliac, celliac, ceoliac, celiac disease, coeliac disease, celiachia, celiaco, celiaca, flour, barley, orzo, rye, segale, spelt, farro, kamut, semolina, bulgur, malt, oat, avena",
    in: `${WHEAT}, wheat, gluten, barley, rye, oat, oatmeal, spelt, farro, semolina, bulgur, malt, orzo, rigatoni, tagliatelle, cappelletti, birra, tigelle, gnocco fritto, cotoletta, pbj`,
    not: NO_WHEAT, kind: "pasta, bread, sandwich", skip: "rice cake, arepa, taco", // maize: a flour one is caught by its tortilla
  },
  dairy: { has: "lobster roll, caesar salad, greek salad, caprese, coleslaw, mashed potatoes, tzatziki, arancino, biryani, nachos, pierogi, tikka, dal, moussaka, parmigiana, poutine, chicken fried steak, chicken parm, amatriciana, kebab, mcdouble, big mac, quarter pounder, cuban sandwich, fish sandwich, breakfast burrito, calzone, corn dog, naan, french toast, garlic bread, biscuit and gravy, panettone, colomba, pandoro, sfogliatella, cannoncino, chiacchiere, zuppa inglese, trifle, cannolo, pie, tart, scone, danish, cinnamon roll, banana bread, cupcake, carrot cake, caramel, kit kat, oreo, twix, m and ms, salad dressing, cafe con leche, doritos, erbazzone, doughnut, donut, protein shake, protein drink",
    say: "dairy, dairey, diary, milk, lactose, lactos, lactose intolerant, latte, latticini, lattosio, formaggio, cheese, casein, whey",
    in: `${DAIRY}, ${DAIRY_NAMES}`, not: NO_DAIRY, kind: "cheese",
  },
  egg: { has: "lobster roll, shakshuka, caesar salad, chicken salad, coleslaw, tuna salad, insalata russa, arancino, fried rice, lumpia, pierogi, bibimbap, moussaka, schnitzel, chicken nugget, fried chicken, chicken fried steak, chicken tenders, chicken parm, meatloaf, salisbury steak, onion rings, mozzarella stick, lasagna, ravioli, tortellini, gelato, ice cream, big mac, whopper, club sandwich, blt, banh mi, breakfast burrito, fish sandwich, corn dog, veggie burger, empanada, naan, french toast, pad thai, panettone, colomba, torrone, cantucci, sfogliatella, cannoncino, chiacchiere, amaretti, zuppa inglese, trifle, cheesecake, pudding, pie, tart, churro, scone, danish, cinnamon roll, banana bread, cupcake, salad dressing, erbazzone",
    say: "egg, egss, uovo, uova, albumen",
    in: "egg, zabaione, zabaglione, eggnog, mayo, mayonnaise, pancake, waffle, gnocchi, ramen, noodle, pasta, spaghetti, bun, omelet, omelette, frittata, carbonara, quiche, meatball, aioli, cake, cookie, muffin, brownie, donut, doughnut, croissant, brioche, crepe, tiramisu, meringue, custard, tagliatelle, tortelli, maionese, pandoro",
    not: "rice noodle, rice cake, risotto alla milanese, pizza pie, fior di latte mozzarella", kind: "egg dish",
  },
  fish: { has: "pho, banh mi, pad thai, miso soup, salad dressing",
    say: "fish, fis, pesce, salmon, tuna",
    in: "fish, seafood, salmon, tuna, cod, sardine, anchovy, sushi, curry sauce, caesar, worcestershire, branzino, orata, salmone, tonno, sashimi, poke",
    kind: "fish", skip: "shrimp, calamari, crab, lobster, mussels, clams, oysters, octopus",
  },
  crustacean: { has: "pad thai",
    say: "crustacean, crustacea, crustaceo, crostacei, crostaceo, shrimp, prawn, praun, gamberi, gambero, gamberetti, scampi, crab, lobster, crayfish",
    in: "shrimp, prawn, scampi, crab, lobster, crayfish, seafood, sushi, paella, curry sauce, crustacean, granchio, aragosta, astice",
  },
  mollusc: {
    say: "mollusc, mollusk, mollusco, molluschi, mussel, cozze, clam, vongole, oyster, scallop, squid, calamari, octopus, snail",
    in: "mussel, clam, oyster, scallop, squid, calamari, octopus, snail, seafood, sushi, paella, mollusc, mollusk, polpo",
  },
  shellfish: { say: "shellfish, shell fish, shelfish, shellfis, frutti di mare", in: "shellfish", also: ["crustacean", "mollusc"] },
  seafood: { say: "seafood, sea food", also: ["fish", "shellfish"] },
  peanut: { has: "chocolate bar, snickers, m and ms",
    say: "peanut, peenut, penut, pea nut, peanut butter, groundnut, arachide, arachidi",
    in: `peanut, groundnut, nut, satay, thai, ${NUT_MIXES}, pbj, amaretti, frutta secca`,
  },
  nut: { has: "chocolate bar, snickers, toblerone, confetti, torrone, cantucci, colomba, kinder bueno, carrot cake",
    say: "nut, tree nut, frutta a guscio, frutta secca, noce, noci, mandorle, mandorla, nocciole, nocciola, pistacchio, pistacchi, anacardi, almond, almon, cashew, walnut, pistachio, hazelnut, pecan, macadamia, pine nut, brazil nut",
    in: `nut, peanut, almond, cashew, walnut, pistachio, hazelnut, pecan, macadamia, pesto, satay, thai, ${NUT_MIXES}, marzipan, nutella, praline, pbj, amaretti, frutta secca`,
  },
  soy: { has: "fried rice, bibimbap, bulgogi, pad thai, satay, chow mein, dumpling, poke, kit kat, oreo, twix, m and ms, veggie burger, protein shake, protein drink, beef jerky",
    say: "soy, soya, soja, soia, soybean, soya bean, soy bean",
    in: "soy, soya, soybean, soy sauce, tofu, edamame, miso, tempeh, teriyaki, ramen, stir, sushi, chocolate",
  },
  sesame: { has: "falafel, bibimbap, bulgogi, poke, big mac, whopper, quarter pounder, mcdouble, kebab, bagel",
    say: "sesame, seasame, sesami, sesamo, tahini", in: "sesame, hummus, tahini, bun, sushi" },
  mustard: { say: "mustard, musterd, senape", in: `mustard, mayonnaise, mayo, ${LINKS}, dressing` },
  celery: { say: "celery, celeriac, sedano", in: `celery, celeriac, broth, stock, ${LINKS}, soup, minestrone` },
  sulphite: {
    say: "sulphite, sulfite, sulphur dioxide, sulfur dioxide, solfiti, solfito, anidride solforosa",
    primary: "wine, vinegar, dried apricot, dried fruit",
    skip: "olive oil", // «oil» on its own is no olive
    in: `wine, vinegar, dried apricot, dried fruit, date, trail mix, ${LINKS}, bacon, ham, salami, salame, broth, ketchup, mustard, jam, syrup, pickle, olive, shrimp, prawn`,
  },
  lupin: { say: "lupin, lupine, lupini, lupino", in: "lupin, lupine, lupini" },

  pork: {
    say: "pork, maiale, suino",
    in: `pork, bacon, ham, ${LINKS}, dog, ribs, carnitas, prosciutto, salami, salame, mortadella, coppa, speck, pancetta, pepperoni, guanciale, lard`,
    not: "hot dog bun, dog bun",
  },
  beef: {
    say: "beef, manzo",
    in: "beef, burger, hamburger, cheeseburger, burrito, meatball, steak, meatloaf, taco, chili, bresaola, veal, dog",
    not: NOT_MEAT,
  },
  meat: {
    say: "meat, red meat, carne",
    in: "meat, beef, pork, chicken, turkey, poultry, lamb, veal, burger, hamburger, cheeseburger, dog, sausage, bacon, ham, meatball, meatloaf, steak, ribs, carnitas, prosciutto, salami, salame, mortadella, bresaola, coppa, speck, pancetta, pepperoni, guanciale, lard",
    not: NOT_MEAT,
  },
  poultry: { say: "poultry, pollame", in: "chicken, turkey, poultry, duck" },
  chicken: { say: "chicken, pollo", in: "chicken" },
  turkey: { say: "turkey, tacchino", in: "turkey" },

  tomato: {
    say: "tomato, pomodoro, pomodori",
    in: "tomato, salsa, ketchup, pizza, marinara, bolognese, ragu, minestrone, vegetable soup, chili, bruschetta, shakshuka",
  },
  garlic: {
    say: "garlic, aglio",
    in: `garlic, pesto, hummus, salsa, ketchup, tomato sauce, ${LINKS}, salami, salame, meatball, broth, stock, soup, minestrone, curry sauce, guacamole, aioli`,
  },
  onion: {
    say: "onion, cipolla, cipolle",
    in: `onion, salsa, ketchup, tomato sauce, ${LINKS}, meatball, broth, stock, soup, minestrone, curry sauce, guacamole`,
  },
  corn: {
    say: "corn, maize, mais",
    in: "corn, cornmeal, polenta, popcorn, corn tortilla, tortilla corn, tortilla chip, syrup, ketchup, cereal, granola",
  },
  coconut: { say: "coconut, cocco", in: "coconut, curry sauce" },
  citrus: { say: "citrus, agrumi", in: "citrus, lemon, lime, orange, tangerine, mandarin, grapefruit, hummus, mayonnaise" },
  lemon: { say: "lemon, limone", in: "lemon, hummus, mayonnaise" },
  strawberry: { say: "strawberry, fragole", in: "strawberry, jam" },
  avocado: { say: "avocado", in: "avocado, guacamole" },
  chickpea: { say: "chickpea, chick pea, ceci", in: "chickpea, hummus" },
  legume: { say: "legume, legumi, pulse", in: "legume, bean, lentil, chickpea, pea, soy, tofu, edamame, peanut, hummus, lupin" },
  nightshade: { say: "nightshade, solanacee", in: "potato, pepper, eggplant", also: ["tomato"] },
  honey: { say: "honey, miele", in: "honey, granola" },
  gelatin: { say: "gelatin, gelatine, gelatina", in: "gelatin, gelatine, marshmallow, jello, gummy" },
  alcohol: { say: "alcohol, alcool, alcol", in: "alcohol, wine, beer, liquor, tiramisu, zabaione, zabaglione" },
  caffeine: { say: "caffeine, caffeina", in: "coffee, espresso, chocolate, tea, cola" },
  spicy: { say: "spicy, piccante", in: "spicy, curry, chili, salsa, jalapeno, kimchi, buffalo, pepperoni" },

  vegetarian: {
    say: "vegetarian, vegitarian, vegiterian, vegetariano, vegetariana, veggie",
    also: ["meat", "fish", "shellfish", "gelatin"],
  },
  vegan: { say: "vegan, vegano, vegana, plant based", also: ["vegetarian", "egg", "dairy", "honey"] },
  pescatarian: { say: "pescatarian, pescetarian", also: ["meat", "gelatin"] },
  kosher: { say: "kosher, casher", also: ["meat", "pork", "shellfish"] },
  halal: { say: "halal, halaal", also: ["meat", "pork", "alcohol", "gelatin"] },
  pregnant: {
    say: "pregnant, pregnancy, pregnent, incinta, gravidanza",
    in: "raw, rare, sushi, mayo, mayonnaise, aioli, fried egg, carbonara, tiramisu, prosciutto, salami, salame, coppa, speck, bresaola, mortadella, pepperoni, ham, roast beef, sliced turkey, smoked salmon, feta, ricotta, soft cheese",
    also: ["alcohol"],
  },
};

// Dishes whose usual recipe holds it though the name does not say, cuisine by cuisine: plates only, like «has».
const PEANUT_DISHES = "pb, kung pao, gado gado, massaman, panang, penang curry, dan dan, papaya salad, som tam, summer roll, pecel, rojak, ketoprak, bumbu kacang, mafe, maafe, groundnut stew, groundnut soup, domoda, kare kare, mole, suya, chikki, bun bo nam bo, hotteok, reese, nutter butter, butterfinger, baby ruth, payday, cracker jack, buckeye, rocky road, sundae";
const NUT_DISHES = "baklava, macaron, waldorf, romesco, korma, pasanda, kheer, barfi, burfi, ladoo, laddu, halwa, katli, badam, mole, frangipane, financier, nougat, gianduja, gianduiotti, ferrero, rocher, turron, mazapan, polvoron, pignoli, panforte, ricciarelli, baci, muhammara, tarator, ajo blanco, fesenjan, satsivi, orgeat, dukkah, linzer, stollen, dacquoise, friand, bakewell, castagnaccio, salame di cioccolato, biscotti, rocky road, sundae, hotteok";
const MORE: Record<string, string> = {
  peanut: PEANUT_DISHES,
  nut: `${PEANUT_DISHES}, ${NUT_DISHES}`,
  sesame: "halva, halvah, za atar, zaatar, baba ganoush, baba ghanoush, baba ganouj, moutabal, dan dan, tantanmen, tan tan noodle, goma, gomashio, furikake, kimbap, gimbap, japchae, benne, dukkah, simit, shawarma, mole, hoisin, galbi, kalbi, namul, mooncake, jian dui, sesame chicken",
  gluten: "tabbouleh, tabouleh, tabouli, tabbouli, udon, soba, gyoza, wonton, potsticker, pot sticker, bao, baozi, mantou, spring roll, egg roll, tempura, katsu, tonkatsu, katsudon, karaage, okonomiyaki, takoyaki, yakisoba, lo mein, chow mein, hoisin, naan, roti, chapati, paratha, puri, bhatura, kulcha, gulab jamun, shawarma, gyro, kebab, souvlaki, fattoush, kibbeh, manakish, knafeh, kunafa, baklava, spanakopita, tiropita, phyllo, filo, pastitsio, galaktoboureko, quiche, crouton, gumbo, jambalaya, etouffee, bouillabaisse, roux, eclair, profiterole, beignet, madeleine, mille feuille, millefeuille, galette, french onion soup, bruschetta, crostini, crostata, cannelloni, milanese, saltimbocca, puttanesca, croquette, croqueta, torta, cemita, mole, hoagie, sub, hero, slider, sloppy joe, pot pie, stuffing, dumpling, cobbler, crumble, apple crisp, hush puppy, funnel cake, fritter, mandazi, chin chin, strudel, babka, challah, wafer, ladyfinger, supplì, suppli, panzerotto, croque, worcestershire",
  dairy: "korma, butter chicken, paneer, lassi, kheer, gulab jamun, rasgulla, barfi, burfi, ladoo, laddu, halwa, rabri, makhani, saag, palak, malai, kulfi, french onion soup, gratin, dauphinoise, quiche, bearnaise, hollandaise, beurre, veloute, souffle, eclair, profiterole, mousse, creme brulee, creme caramel, creme fraiche, ganache, frosting, buttercream, fudge, toffee, sundae, affogato, semifreddo, gianduja, flan, custard, tres leches, dulce de leche, cajeta, enchilada, chile relleno, elote, spanakopita, tiropita, saganaki, pastitsio, galaktoboureko, knafeh, kunafa, labneh, labaneh, ayran, cacik, cacio, cacio e pepe, alla sorrentina, ossobuco, milanese, supplì, suppli, cannelloni, panzerotto, croquette, croqueta, croque, aligot, fondue, tartiflette, ranch, blue cheese, chowder, bisque, cornbread, corn bread, smores, rocky road, pot pie, stroganoff, bingsu, ca phe sua, vietnamese coffee, thai iced tea",
  egg: "hollandaise, bearnaise, benedict, florentine, tartar sauce, tartare, ranch, thousand island, souffle, eclair, profiterole, mousse, creme brulee, creme caramel, flan, lemon curd, macaron, macaroon, financier, madeleine, tempura, tonkatsu, katsu, katsudon, okonomiyaki, takoyaki, tamago, oyakodon, omurice, nasi goreng, gado gado, pad see ew, japchae, kimbap, gimbap, pajeon, jeon, chile relleno, tres leches, pastel, affogato, semifreddo, milanese, cotoletta, croquette, croqueta, crab cake, hush puppy, cornbread, corn bread, stuffing, spaetzle, kedgeree, devilled, deviled, tonnato, nicoise, galaktoboureko, mayonnaise",
  fish: "puttanesca, tonnato, paella, bouillabaisse, cioppino, nicoise, bagna cauda, tapenade, green goddess, colatura, kedgeree, ceviche, gravlax, lox, nigiri, maki, chirashi, onigiri, kimbap, gimbap, takoyaki, okonomiyaki, udon, dashi, furikake, nuoc mam, nuoc cham, som tam, papaya salad, pad see ew, tom yum, tom kha, green curry, red curry, panang, massaman, larb, laab, bun cha, banh xeo, kimchi, jjigae, brandade, baccala, stockfish, stoccafisso, surimi, california roll, filet o fish",
  crustacean: "gumbo, jambalaya, tom yum, bouillabaisse, cioppino, etouffee, gambas, har gow, shumai, siu mai, wonton, tempura, laksa, kimchi, xo sauce, paella, surimi, california roll, summer roll, po boy, bisque, surf and turf, chirashi, maki, nigiri",
  mollusc: "paella, bouillabaisse, cioppino, chowder, xo sauce, takoyaki, nigiri, maki, chirashi, gumbo, escargot, scoglio, fritto misto",
  soy: "hoisin, natto, yuba, kecap, shoyu, tamari, ponzu, gyoza, potsticker, pot sticker, wonton, udon, soba, yakisoba, yakitori, tonkatsu, katsu, sukiyaki, okonomiyaki, kung pao, mapo, general tso, sweet and sour, lo mein, chow fun, dan dan, bao, baozi, char siu, galbi, kalbi, japchae, kimbap, gimbap, jjigae, gochujang, doenjang, ssamjang, pad see ew, drunken noodle, pad kra pao, pad krapow, nasi goreng, mie goreng",
  mustard: "vinaigrette, deli, potato salad, coleslaw, deviled, devilled, remoulade, thousand island, vindaloo, piccalilli, dijonnaise, big mac, cuban sandwich, reuben, ranch, caesar, mostarda, bbq, barbecue, pulled pork",
  celery: "waldorf, bouillabaisse, gumbo, jambalaya, etouffee, mirepoix, stuffing, pot pie, stew, bloody mary, ossobuco, chowder, potato salad, tuna salad, chicken salad, caponata, remoulade",
  sulphite: "sangria, spritz, mostarda, sauerkraut, relish, balsamic, vinaigrette, champagne, prosecco, marsala, coq au vin, bourguignon, raisin, sultana, prune",
};

const phrases = (list = "") => list.split(",").map((s) => words(s).join(" ")).filter(Boolean);
const TERMS = new Map<string, string[]>(); // a word or phrase people type, and its families
for (const [name, f] of Object.entries(FAMILIES)) {
  for (const t of phrases(f.say)) TERMS.set(t, [...(TERMS.get(t) ?? []), name]);
}
const LONGEST = Math.max(...[...TERMS.keys()].map((t) => t.split(" ").length));

// The talk around the word, never a food.
const FILLER = new Set(words(
  "a an the to of and or no not free food foods tree i im m am is are have has got my me we he she allergy allergies allergic intolerant intolerance disease condition diet severe serious very really all any every kind type product products eat cant can t don dont please anything with sensitivity sensitive strict also particular",
));
// Said by people, and too loose to look for in a food's name.
const TOO_WIDE = new Set(phrases("tree nut, red meat, pea nut, shell fish, sea food, soy bean, soya bean, chick pea, plant based, veggie, pulse, frutta a guscio"));

let table: Foods | null = null;
const DATA = join(import.meta.dir, "..", "data");
const json = (name: string) => JSON.parse(readFileSync(join(DATA, name), "utf8"));
const foods = () => (table ??= openFoods(json("foods.json"), existsSync(join(DATA, "house.json")) ? json("house.json") : undefined));
const plainFood = (name: string) => {
  const entry = foods().named(name) as { dish?: boolean } | null;
  return !!entry && !entry.dish;
};

// In an ALLERGY, one food of a family means the family, and a made-up one every family in it. Diets and
// kinds of meat are not allergens: «chicken» stays chicken.
const ALLERGENS = [
  "gluten", "dairy", "egg", "fish", "crustacean", "mollusc", "peanut", "nut", "soy", "sesame", "mustard", "celery",
  "sulphite", "lupin", "tomato", "garlic", "onion", "corn", "coconut", "lemon", "strawberry", "avocado", "chickpea", "honey",
];
const MEANS = new Map<string, string[]>();
for (const name of ALLERGENS) {
  const f = FAMILIES[name]!;
  for (const t of new Set(phrases(f.primary ?? f.in))) MEANS.set(t, [...(MEANS.get(t) ?? []), name]);
}

// The box answered with «none»: nothing to look for. Only plain punctuation and spaces may stand around it.
const AROUND = `[\\s.,;:!?'"()«»“”‘’…–—-]*`;
const NOTHING = new RegExp(`^${AROUND}(?:none|no|n\\s*/?\\s*a|nothing|no (?:known )?allerg(?:y|ies)|nessun[ao]?|niente)${AROUND}$`, "i");
// Another alphabet, a picture: `words` drops it, so it is a word he does not know.
const UNREADABLE = /[^\s\x20-\x7E\u00A1\u00AB\u00B7\u00BB\u00BF\u00C0-\u024F\u0300-\u036F\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/;
const LONGEST_MEANS = Math.max(...[...MEANS.keys()].map((t) => t.split(" ").length));

type Meaning = { families: string[]; own: string[]; understood: boolean; listed: boolean };
// Read once and kept: every bite and plate asks about the same few words.
const KEPT = new Map<string, Meaning>();
const MOST_KEPT = 500;
function read(rule: string, allergy: boolean): Meaning {
  const key = `${allergy ? 1 : 0}${rule}`;
  let done = KEPT.get(key);
  if (done) return done;
  if (KEPT.size >= MOST_KEPT) KEPT.delete(KEPT.keys().next().value!);
  done = work(rule, allergy);
  if (UNREADABLE.test(rule)) done = { ...done, understood: false, listed: false };
  KEPT.set(key, done);
  return done;
}

function work(rule: string, allergy: boolean): Meaning {
  if (NOTHING.test(rule)) return { families: [], own: [], understood: true, listed: true };
  const said = words(rule);
  const families: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < said.length; ) {
    let n = Math.min(LONGEST, said.length - i);
    while (n > 0 && !TERMS.has(said.slice(i, i + n).join(" "))) n--;
    if (n) families.push(...TERMS.get(said.slice(i, i + n).join(" "))!);
    else if (!FILLER.has(said[i]!)) rest.push(said[i]!);
    i += n || 1;
  }
  const meant = new Set<string>(); // the words of the rest that brought a family with them
  if (allergy) {
    for (let i = 0; i < rest.length; i++) {
      for (let n = 1; n <= Math.min(LONGEST_MEANS, rest.length - i); n++) {
        const found = MEANS.get(rest.slice(i, i + n).join(" "));
        if (!found) continue;
        families.push(...found);
        rest.slice(i, i + n).forEach((w) => meant.add(w));
      }
    }
    // Shellfish is one family for an allergy, whichever shell was named.
    if (families.some((f) => f === "crustacean" || f === "mollusc")) families.push("shellfish");
  }
  // The same word many times is looked up once.
  const unmeant = [...new Set(rest.filter((w) => !meant.has(w)))];
  const understood = rest.length
    ? plainFood(rest.join(" ")) || unmeant.every(plainFood)
    : families.length > 0;
  return { families, own: rest, understood, listed: families.length > 0 && rest.every((w) => meant.has(w)) };
}

/** Whether he knows what this word rules out: a listed one, or a plain food. If not, he picks nothing himself. */
export const understood = (rule: string) => read(rule, true).understood;
/** A listed family, so more than the name is checked. */
export const listed = (rule: string) => read(rule, true).listed;

export type Block = { find: string[]; not: string[] };

type Ours = { name: string; also?: string[]; kind?: string };
let house: Ours[] | null = null;
const ourFoods = () => (house ??= existsSync(join(DATA, "house.json")) ? (json("house.json").foods as Ours[]) : []);

// A name is also read as what it is: a food of ours that holds it, by its main name or its kind, holds it under every name it has.
const MADE = new Map<string, Block>();
function familyBlock(name: string): Block {
  let done = MADE.get(name);
  if (done) return done;
  const f = FAMILIES[name]!;
  const own = [...phrases(f.say), ...phrases(f.in), ...phrases(f.has), ...phrases(MORE[name])].filter((p) => !TOO_WIDE.has(p));
  const not = phrases(f.not);
  const kinds = f.kind?.split(", ") ?? [];
  const skip = f.skip?.split(", ") ?? [];
  const names = ourFoods()
    .filter((h) => !skip.includes(h.name) && (kinds.includes(h.kind ?? "") || holds(words(h.name), { find: own, not })))
    .flatMap((h) => [h.name, ...(h.also ?? [])])
    .map((n) => words(n).join(" "))
    .filter(Boolean);
  MADE.set(name, (done = { find: [...new Set([...own, ...names])], not }));
  return done;
}

/** What this word rules out: each family with its own exceptions, and the words themselves. */
export function blocks(rule: string, allergy = false): Block[] {
  const { families, own } = read(rule, allergy);
  const out: Block[] = own.length ? [{ find: own, not: [] }] : [];
  const seen = new Set<string>();
  const add = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    out.push(familyBlock(name));
    FAMILIES[name]!.also?.forEach(add);
  };
  families.forEach(add);
  return out;
}

/** Whether these words of a plate or an ingredient run into the block. */
export function holds(plate: string[], { find, not }: Block): boolean {
  let text = ` ${plate.join(" ")} `;
  // A «not» anywhere before it and the exception does not count: «not gluten free», «isn't really gluten free».
  // An ice cream soda is not a cream soda.
  const denied = (before: string) => / (?:not|non|no|never|without|senza|[a-z]+n t|isnt|aint|wasnt)(?: |$)/.test(before) || / ice$/.test(before);
  for (const p of not) text = text.replaceAll(` ${p} `, (hit, at: number) => (denied(text.slice(0, at)) ? hit : " | "));
  return find.some((p) => text.includes(` ${p} `));
}

// ---- what can be vouched for ----
/** An allergy that is one: not the box answered with «none». */
export const realAllergy = (rule: string) => !NOTHING.test(rule);
/** Letters `words` cannot read: another alphabet, an accent, a picture. Nothing with them is vouched for. */
export const unreadable = (name: string) => UNREADABLE.test(name) || /[\u00C0-\u024F\u0300-\u036F]/.test(name);

// One ingredient each, by name. A plain food still goes through the families like any other.
const PLAIN = new Set(phrases(
  "chicken, chicken breast, chicken thigh, chicken leg, turkey, turkey breast, beef, ground beef, ground turkey, ground pork, steak, ribeye, sirloin, pork, pork chop, lamb, lamb chop, duck, veal, venison, rabbit, "
  + "fish, salmon, tuna, cod, trout, sea bass, sea bream, branzino, orata, sardine, mackerel, halibut, haddock, tilapia, swordfish, sole, anchovy, shrimp, prawn, lobster, mussel, clam, "
  + "egg, rice, brown rice, white rice, quinoa, potato, sweet potato, "
  + "bean, green bean, black bean, white bean, kidney bean, pinto bean, lentil, chickpea, pea, "
  + "vegetable, veggie, green, tomato, lettuce, carrot, broccoli, spinach, zucchini, eggplant, pepper, bell pepper, onion, garlic, mushroom, cucumber, avocado, corn, cabbage, cauliflower, kale, asparagus, squash, pumpkin, beet, brussels sprout, leek, celery, "
  + "fruit, apple, banana, orange, pear, peach, grape, melon, watermelon, strawberry, blueberry, raspberry, berry, mango, pineapple, kiwi, cherry, plum, apricot, lemon, lime, clementine, "
  + "oil, olive oil, salt, olive",
));
// Words that add nothing to what is on the plate.
const COOKED = new Set(words("grilled roasted roast baked boiled steamed with and a an the some of plain fresh fillet chop on plate side"));
/** Made only of plain foods: one unknown word and it is not. Baked beans out of a tin are a sauce. */
export function plainOnly(name: string): boolean {
  if (unreadable(name)) return false;
  const said = words(name);
  if (` ${said.join(" ")} `.includes(" baked bean ")) return false;
  let found = false;
  for (let i = 0; i < said.length; ) {
    let n = Math.min(3, said.length - i);
    while (n > 0 && !PLAIN.has(said.slice(i, i + n).join(" "))) n--;
    if (n) found = true;
    else if (!COOKED.has(said[i]!)) return false;
    i += n || 1;
  }
  return found;
}

// Foods of ours whose usual content the families know: what may come out of the fridge at an allergy table.
const KNOWN = new Set(phrases(
  "cheese, cheddar, parmesan, parmigiano, mozzarella, ricotta, feta, yogurt, milk, butter, cream, cream cheese, bread, toast, sandwich bread, tortilla, pita, bagel, pasta, spaghetti, "
  + "ham, bacon, salami, prosciutto, tofu, hummus, peanut butter, jam, honey, pickle, mayonnaise, ketchup, mustard, nut, almond, walnut, peanut",
));
export const contentKnown = (name: string) => !unreadable(name) && (KNOWN.has(words(name).join(" ")) || plainOnly(name));

// Every food we can name, to hear one being pushed.
let named: Set<string> | null = null;
export function foodsNamed(said: string[]): string[] {
  if (!named) {
    named = new Set([...ourFoods().flatMap((h) => [h.name, ...(h.also ?? [])]).map((n) => words(n).join(" ")), ...PLAIN, ...KNOWN]);
    for (const not of phrases("monster, date, water, green, side, plate")) named.delete(not);
  }
  const text = ` ${said.join(" ")} `;
  return [...named].filter((n) => n && text.includes(` ${n} `));
}
