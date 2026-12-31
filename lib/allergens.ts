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
    say: "gluten, gluton, glutin, glutine, wheat, weat, grano, frumento, farina, celiac, coeliac, celliac, ceoliac, celiac disease, coeliac disease, celiachia, celiaco, celiaca, flour, barley, orzo, rye, segale, spelt, farro, kamut, semolina, bulgur, malt, oat, avena, glutten, gluteen, trigo, blé, weizen",
    in: `${WHEAT}, wheat, gluten, barley, rye, oat, oatmeal, spelt, farro, semolina, bulgur, malt, orzo, rigatoni, tagliatelle, cappelletti, birra, tigelle, gnocco fritto, cotoletta, pbj`,
    not: NO_WHEAT, kind: "pasta, bread, sandwich", skip: "rice cake, arepa, taco", // maize: a flour one is caught by its tortilla
  },
  dairy: { has: "lobster roll, caesar salad, greek salad, caprese, coleslaw, mashed potatoes, tzatziki, arancino, biryani, nachos, pierogi, tikka, dal, moussaka, parmigiana, poutine, chicken fried steak, chicken parm, amatriciana, kebab, mcdouble, big mac, quarter pounder, cuban sandwich, fish sandwich, breakfast burrito, calzone, corn dog, naan, french toast, garlic bread, biscuit and gravy, panettone, colomba, pandoro, sfogliatella, cannoncino, chiacchiere, zuppa inglese, trifle, cannolo, pie, tart, scone, danish, cinnamon roll, banana bread, cupcake, carrot cake, caramel, kit kat, oreo, twix, m and ms, salad dressing, cafe con leche, doritos, erbazzone, doughnut, donut, protein shake, protein drink",
    say: "dairy, dairey, diary, milk, cow's milk, cows milk, cow milk, lactose, lactos, lactose intolerant, latte, latticini, lattosio, formaggio, cheese, casein, whey, dairi, leche, lait, milch, lactosa, laktose, lácteos",
    in: `${DAIRY}, ${DAIRY_NAMES}`, not: NO_DAIRY, kind: "cheese",
  },
  egg: { has: "lobster roll, shakshuka, caesar salad, chicken salad, coleslaw, tuna salad, insalata russa, arancino, fried rice, lumpia, pierogi, bibimbap, moussaka, schnitzel, chicken nugget, fried chicken, chicken fried steak, chicken tenders, chicken parm, meatloaf, salisbury steak, onion rings, mozzarella stick, lasagna, ravioli, tortellini, gelato, ice cream, big mac, whopper, club sandwich, blt, banh mi, breakfast burrito, fish sandwich, corn dog, veggie burger, empanada, naan, french toast, pad thai, panettone, colomba, torrone, cantucci, sfogliatella, cannoncino, chiacchiere, amaretti, zuppa inglese, trifle, cheesecake, pudding, pie, tart, churro, scone, danish, cinnamon roll, banana bread, cupcake, salad dressing, erbazzone",
    say: "egg, egg white, egss, uovo, uova, albumen, egs, huevo, oeuf, œuf, ei, eier",
    in: "egg, zabaione, zabaglione, eggnog, mayo, mayonnaise, pancake, waffle, gnocchi, ramen, noodle, pasta, spaghetti, bun, omelet, omelette, frittata, carbonara, quiche, meatball, aioli, cake, cookie, muffin, brownie, donut, doughnut, croissant, brioche, crepe, tiramisu, meringue, custard, tagliatelle, tortelli, maionese, pandoro",
    not: "rice noodle, rice cake, risotto alla milanese, pizza pie, fior di latte mozzarella", kind: "egg dish",
  },
  fish: { has: "pho, banh mi, pad thai, miso soup, salad dressing",
    say: "fish, fis, pesce, salmon, tuna, pescado, poisson, fisch",
    in: "fish, seafood, salmon, tuna, cod, sardine, anchovy, sushi, curry sauce, caesar, worcestershire, branzino, orata, salmone, tonno, sashimi, poke",
    kind: "fish", skip: "shrimp, calamari, crab, lobster, mussels, clams, oysters, octopus",
  },
  crustacean: { has: "pad thai",
    say: "crustacean, crustacea, crustaceo, crostacei, crostaceo, shrimp, prawn, praun, gamberi, gambero, gamberetti, scampi, crab, lobster, crayfish, crustacés, crustáceos, krebstiere",
    in: "shrimp, prawn, scampi, crab, lobster, crayfish, seafood, sushi, paella, curry sauce, crustacean, granchio, aragosta, astice",
  },
  mollusc: {
    say: "mollusc, mollusk, mollusco, molluschi, mussel, cozze, clam, vongole, oyster, scallop, squid, calamari, octopus, snail, moluscos, mollusques, weichtiere",
    in: "mussel, clam, oyster, scallop, squid, calamari, octopus, snail, seafood, sushi, paella, mollusc, mollusk, polpo",
  },
  shellfish: { say: "shellfish, shell fish, shelfish, shellfis, frutti di mare, mariscos, marisco, fruits de mer, meeresfrüchte", in: "shellfish", also: ["crustacean", "mollusc"] },
  seafood: { say: "seafood, sea food", also: ["fish", "shellfish"] },
  peanut: { has: "chocolate bar, snickers, m and ms",
    say: "peanut, peenut, penut, pea nut, peanut butter, groundnut, arachide, arachidi, peanutz, erdnuss, erdnüsse, erdnuesse, cacahuete, cacahuète, cacahuate, maní, frutos secos",
    in: `peanut, groundnut, nut, satay, thai, ${NUT_MIXES}, pbj, amaretti, frutta secca`,
  },
  nut: { has: "chocolate bar, snickers, toblerone, confetti, torrone, cantucci, colomba, kinder bueno, carrot cake",
    say: "nut, tree nut, frutta a guscio, frutta secca, noce, noci, mandorle, mandorla, nocciole, nocciola, pistacchio, pistacchi, anacardi, almond, almon, cashew, walnut, pistachio, hazelnut, pecan, macadamia, pine nut, brazil nut, noix, nueces, nuez, nuss, nüsse, nuesse, schalenfrüchte, fruits à coque, frutos secos, frutos de cáscara",
    in: `nut, peanut, almond, cashew, walnut, pistachio, hazelnut, pecan, macadamia, pesto, satay, thai, ${NUT_MIXES}, marzipan, nutella, praline, pbj, amaretti, frutta secca`,
  },
  soy: { has: "fried rice, bibimbap, bulgogi, pad thai, satay, chow mein, dumpling, poke, kit kat, oreo, twix, m and ms, veggie burger, protein shake, protein drink, beef jerky",
    say: "soy, soya, soja, soia, soybean, soya bean, soy bean",
    in: "soy, soya, soybean, soy sauce, tofu, edamame, miso, tempeh, teriyaki, ramen, stir, sushi, chocolate",
  },
  sesame: { has: "falafel, bibimbap, bulgogi, poke, big mac, whopper, quarter pounder, mcdouble, kebab, bagel",
    say: "sesame, sesame seed, seasame, sesami, sesamo, tahini, sesam, ajonjolí", in: "sesame, hummus, tahini, bun, sushi" },
  mustard: { say: "mustard, musterd, senape, mostaza, moutarde, senf", in: `mustard, mayonnaise, mayo, ${LINKS}, dressing` },
  celery: { say: "celery, celeriac, sedano, celary, apio, céleri, sellerie", in: `celery, celeriac, broth, stock, ${LINKS}, soup, minestrone`,
    skip: "ragu, pasta with ragu" }, // their other names are our two meat sauce recipes, made without it
  sulphite: {
    say: "sulphite, sulfite, sulphur dioxide, sulfur dioxide, solfiti, solfito, anidride solforosa, sulfitos",
    primary: "wine, vinegar, dried apricot, dried fruit",
    skip: "olive oil", // «oil» on its own is no olive
    in: `wine, vinegar, dried apricot, dried fruit, date, trail mix, ${LINKS}, bacon, ham, salami, salame, broth, ketchup, mustard, jam, syrup, pickle, olive, shrimp, prawn`,
  },
  lupin: { say: "lupin, lupine, lupini, lupino, altramuces, lupinen", in: "lupin, lupine, lupini" },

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

// The second shelf: doughs and breads, pastry and desserts, sauces and condiments, cured fish, brand snacks and
// Italian regional names. Plates only too. Both spellings where an accent splits the word.
const PEANUT_DEEP = "bamba, bissli, sichuan noodle, szechuan noodle, szechwan noodle, sichuan chicken, dandan, liang pi, hot and sour noodle, bang bang chicken, bon bon chicken, mouthwatering chicken, saliva chicken, gong bao, kung po, satay sauce, sate, saté ayam, sate ayam, sambal kacang, kacang, lotek, karedok, siomay, batagor, asinan, otak otak sauce, nasi lemak, rendang sauce, thai basil chicken, pad kee mao, khao soi, miang kham, nam jim satay, bun thit nuong, goi cuon, nem nuong, che ba mau, goi ga, banh trang tron, chicken 65 chutney, chutney podi, shenga, sabudana khichdi, poha, bhel puri, chana jor, sev mix, namkeen, chivda, mixture namkeen, peda, gajak, muri naru, hwajeon, ttangkong, kacang goreng, tamarind peanut, arachidi tostate, croccante, torrone morbido, nocciolini, lindt ball, reeses, nutrageous, oh henry, mr goodbar, take 5, 100 grand, whatchamacallit, nutty buddy, nutty bar, pb cup, pbandj, fluffernutter, ants on a log, muddy buddy, puppy chow, monster cookie, no bake cookie, haystack cookie, king size crunch, kind bar, clif bar, larabar, rx bar, perfect bar, quest bar, cliff bar, planters, nutella alternative, sunpat, skippy, jif, peter pan spread, chick o stick, goober, goober pea, monkey nut, circus peanut, party mix, chex mix, bridge mix, studentenfutter, mixed snack, apple and pb, ramen salad, sesame noodle, african stew, west african soup, chicken groundnut, nkatenkwan, tigadegena, moambe, huancaina, salsa macha, encacahuatado, cacahuate, pacoca, pe de moleque, turron de mani, mazamorra, inca kola nut";
const NUT_DEEP = "marzapane, marzapan, pasta di mandorle, pasta reale, frutta martorana, amaretto, cantuccini, gianduiotto, gianduja, torta caprese, caprese al cioccolato, sbrisolona, mandorlato, mandorlata, orzata, horchata de almendra, latte di mandorla, pesto alla trapanese, pesto trapanese, salsa di noci, pansoti, pansotti, torta di noci, torta di nocciole, nocino, frangelico, bicerin, baci di dama, brutti ma buoni, spongata, certosino, panpepato, pampepato, mostaccioli, croccantino, parrozzo, delizia, pasticciotto alle mandorle, cassata, martorana, zuccotto, semifreddo al torroncino, torroncino, amaretti di saronno, biancomangiare, blancmange, ajoblanco, picada, salbitxada, xato, catalogna romesco, tarta de santiago, mantecados, alfajor, yemas, almendrado, mazapan, marcona, pralin, praline, pralines, praliné, dragee, sugared almond, confetto, calisson, financier aux amandes, paris brest, marjolaine, opera cake, joconde, amandine, bearclaw, bear claw, almond joy, heath bar, skor, toffifee, raffaello, lindor, godiva, guylian, quality street, roses chocolates, turtle candy, sticky bun, pecan pie, derby pie, lady baltimore, german chocolate cake, hummingbird cake, ambrosia, charoset, haroset, mandelbrot, kransekake, spekulaas, speculaas, pfeffernusse, lebkuchen, marzipankartoffeln, vanillekipferl, engadiner, nusstorte, nussecken, esterhazy, dobos, sacher nut, kipferl, rugelach, maamoul, mamoul, basbousa, namoura, harissa cake, qatayef, atayef, ghraybeh, barazek, chak chak, sohan, gaz candy, lokum, turkish delight, kolompeh, qottab, sholeh zard, shole zard, firni, phirni, shrikhand, rasmalai, ras malai, basundi, mysore pak, soan papdi, sohan papdi, besan ladoo, peda, modak, sandesh, shahi tukda, biryani shahi, navratan, shahi paneer, malai kofta, pulao kashmiri, peshwari, thandai, badam milk, praline latte, almond croissant, pain aux noix, nut roast, nut loaf, nut butter, nutty, energy ball, bliss ball, acai bowl, bircher, müsli, pistachio cream, dubai chocolate, kunafa chocolate, spumoni, butter pecan, maple walnut, rocky road, walnut chutney, circassian chicken, cerkez tavugu, khoresh, bademjan walnut, chiles en nogada, nogada, pipian, encacahuatado, korma badami, rogan badam, mandelsplitter, amandel, noisette, noix, amande, nuez, almendra, avellana";
const MILK_DEEP = "chicken kiev, kiev, polenta concia, polenta taragna, concia, khachapuri, pierogi ruskie, pierog, pizzoccheri, canederli, knodel, alla panna, syrniki, syrnik, blintz, shrikhand, rasmalai, ras malai, queijo, pao de queijo, pão de queijo, gougere, goug re, raclette, frico, sartu, gateau di patate, gattò, chocotorta, milky way, werther, ovaltine, horlicks, malted milk, hot chocolate, cioccolata calda, white chocolate, milk chocolate, truffle chocolate, kinder, galak, lindt, cadbury, dairy milk, hershey, snickers, twirl, mars bar, bounty, wispa, aero, rolo, smarties, toblerone, baileys, irish cream, eggnog, white russian, cortado, latte macchiato, chai latte, matcha latte, golden milk, frappe, frappé, milk tea, boba, bubble tea, ice cream, sorbetto al latte, fior di latte, frozen yogurt, froyo, sherbet, malai, mawa, khoya, chhena, chenna, rabdi, basundi, payasam, phirni, firni, sholeh, muhallebi, sutlac, kazandibi, ashta, qashta, basbousa, om ali, umm ali, rice pudding, riz au lait, riso al latte, arroz con leche, leche, leche flan, cajeta, alfajor, brigadeiro, natilla, chocoflan, pastel de tres, mazamorra, champurrado, atole, horchata de leche, quesadilla, queso, quesabirria, birria taco, chilaquiles, tlayuda, molletes, choripan provoleta, provoleta, arepa con queso, pupusa, tequeño, teque o, empanada de queso, poutine, fettuccine, fettuccine alfredo, boscaiola, quattro formaggi, four cheese, gorgonzola, taragna, fonduta, valdostana, parmigiana, melanzane alla parm, gnocchi alla romana, crespelle, vol au vent, rose sauce, vodka sauce, penne alla vodka, burro e salvia, burro, panna, formaggi, mantecato, mantecata, baccala mantecato, risi, risotto ai funghi, pure di patate, sformato, flan di verdure, timballo, passatelli, tortelli di erbetta, tortelloni, rosette, cappellacci, casoncelli, culurgiones, seadas, sebadas, pardulas, cannoli, sfoglia, pastiera, babà, delizia al limone, maritozzo, bombolone, krapfen, cornetto alla crema, sfogliatina, millefoglie, diplomatica, saint honore, charlotte, bavarese, bavarois, semolino, budino, zuccotto, cassata, spumoni, coppa del nonno, granita con panna, panna acida, smetana, creme anglaise, crème, cr me, chantilly, mornay, gratinee, au gratin, parmentier, hachis parmentier, shepherd pie, cottage pie, fisherman pie, chicken and dumpling, biscuits and gravy, country gravy, white gravy, sausage gravy, mash, colcannon, rarebit, welsh rarebit, scone and clotted, clotted, trifle, banoffee, eton mess, cranachan, syllabub, posset, junket, key lime, banana pudding, butterscotch, caramello, dulcey, latte condensato, condensed milk, evaporated milk, buttermilk, sour cream, creme cheese, philly, cheesesteak, cheesy, cheeseburger soup, mcflurry, blizzard, sundae, cheetos, cheez it, goldfish, cheese puff, pizza roll, hot pocket, lunchable, uncrustable bagel, babybel, laughing cow, kraft single, velveeta, cool whip, reddi wip, redi whip, half and half, creamer, ghi, paratha butter, dal makhani, shahi, pav bhaji, pasanda, tikka masala, curd rice, dahi, raita, lassi, chaas, kadhi, aloo paratha, moo juice, cow juice, sartù";
const EGG_DEEP = "tortilla espanola, tortilla española, tortilla de patata, spanish omelette, spanish omelet, pavlova, challah, crema catalana, crema inglese, crema pasticcera, pasticciera, stracciatella soup, zuppa pavese, pavese, shakshouka, chawanmushi, egg drop, pastel de nata, pasteis, floating island, ile flottante, île flottante, pisco sour, whiskey sour, amaretto sour, marshmallow fluff, lady finger, savoiardi, savoiardo, zeppole, latke, wiener schnitzel, schnitzel, kaiserschmarrn, chitarra, pappardelle, fettuccine, fettucine, maccheroncini all uovo, all uovo, passatelli, pizzoccheri, agnolotti, cappellacci, casoncelli, anolini, tortelloni, pizzelle, waffel, dorayaki, castella, kasutera, mochi cake, chiffon, genoise, pan di spagna, pound cake, layer cake, birthday cake, cheese cake, victoria sandwich, swiss roll, rotolo dolce, madeleines, langue de chat, sable, shortbread egg, pasta frolla, frolla, crostata, sbrisolona, ciambella, ciambellone, torta margherita, torta paradiso, torta della nonna, babà, baba au rhum, bignè, bign, choux, cream puff, profiterol, paris brest, religieuse, croquembouche, gougere, goug re, clafoutis, far breton, kouign, crepes suzette, blintz, dutch baby, popover, yorkshire pudding, toad in the hole, bread pudding, custard tart, egg tart, dan tat, pudim, quindim, ovos moles, fios de ovos, flan parisien, leche flan, yema, tocino de cielo, natillas, zabaglione, zuppa inglese, marsala cream, sabayon, sabaglione, ovis, sbattuto, uovo sbattuto, carbonade, cacio e uova, frittatina, uova in purgatorio, occhio di bue, asparagi alla bismarck, bismarck, cordon bleu, chicken francese, francaise, piccata frittata, scotch egg, egg salad, coronation chicken, waldorf, russian salad, olivier, ensaladilla, salsa rosa, salsa tonnata, remouladen, gribiche, ravigote, aioli sauce, garlic mayo, special sauce, secret sauce, yum yum sauce, spicy mayo, kewpie, miracle whip, sandwich spread, huevo, huevos rancheros, chilaquiles con huevo, migas, menemen, strapatsada, avgolemono, avgolemono soup, terbiye, uitsmijter, croque madame, omurice, tamagoyaki, ajitama, ajitsuke, balut, century egg, salted egg, egg bun, pineapple bun, bolo bao, wife cake, mooncake, nian gao egg, hangtown fry, egg foo young, egg fu yung, foo yung, moo shu, mu shu, pad kai, kai jeow, khao pad, bibim, gyeran, kimbap egg, carbonara, hen fruit, cackleberry, cackle berry, onsen egg, son in law egg, sponge cake";
const GLUTEN_DEEP = "beef wellington, wellington, en croute, en cro te, freekeh, frikeh, fregola, panzanella, ribollita, pappa al pomodoro, pappa col, acquacotta, pizzoccheri, pierog, borek, börek, b rek, burek, empanada, empanadilla, matzo, matzah, matzoh, cous cous, malloreddus, trofie, orecchiette, pici, passatelli, streusel, sticky toffee, yorkshire pudding, pappardelle, fettuccine, fettucine, linguine, bucatini, fusilli, farfalle, conchiglie, paccheri, cavatelli, cavatappi, strozzapreti, maltagliati, garganelli, gramigna, bigoli, tonnarelli, mezzemaniche, ditalini, stelline, pastina, anellini, vermicelli, capellini, angel hair, agnolotti, cappellacci, casoncelli, anolini, tortelloni, sagne, lagane, scialatielli, cecamariti, testaroli, gnocchi alla romana, spatzle, spaetzle, knodel, canederli, crespelle, schlutzkrapfen, ravioloni, sfoglia, sfogliatine, puff pastry, shortcrust, pastry case, frolla, crostata, ciambella, ciambellone, sbrisolona, pizzelle, ferratelle, cenci, castagnole, frittole, zeppole, bombolone, krapfen, maritozzo, sfincione, sgagliozze, panuozzo, pinsa, pinza, schiacciata, carasau, pane carasau, pane frattau, frisella, friselle, taralli, tarallo, crescentine, crescenta, borlengo, torta fritta, pizza fritta, panzerotti, rustico, pizzetta, pizzette, stromboli, lahmacun, lahmajun, pide, manti, pelmeni, varenyky, vareniki, khinkali, momo, jiaozi, xiao long bao, xlb, soup dumpling, shumai, siu mai, har gow wheat, char siu bao, scallion pancake, roujiamo, jianbing, youtiao, dan bing, lamian, biang biang, hand pulled noodle, somen, hiyamugi, kishimen, champon, tsukemen, mazesoba, miso ramen, shoyu ramen, tonkotsu, monjayaki, korokke, menchi, tori katsu, agedashi, kakiage, ebi fry, curry pan, melon pan, anpan, shokupan, sando, hotteok, bungeoppang, kalguksu, sujebi, mandu, twigim, banh mi, banh bao, mi quang wheat, pan de sal, pandesal, siopao, pancit canton, lumpiang, turon, roti canai, roti prata, martabak, murtabak, bhatura, luchi, thepla, phulka, poori, pooris, kachori, samosa, pav, vada pav, dabeli, golgappa, pani puri, bhel, sev puri, papdi, mathri, sheera, rava, suji, sooji, upma, seviyan, sewai, jalebi, malpua, balushahi, injera di grano, kamut, khobz, msemen, baghrir, harcha, brik, brick pastry, warka, pastilla, bastilla, couscoussier, bulgar, kibbe, kubbeh, tabule, ashura, harees, sambousek, sambusa, fatayer, sfiha, ka ak, kaak, simit, pogaca, acma, gozleme, börekas, bourekas, matzo ball, kneidlach, kreplach, knish, rugelach, hamantaschen, babka, blintz, latke flour, kugel, lokshen, pierniki, paczki, paczek, kolache, kolach, chebureki, piroshki, pirozhki, blini, syrniki, medovik, napoleon cake, pretzl, brezel, bretzel, laugen, stollen, strudel, spekulaas, stroopwafel, poffertjes, bitterballen, kroket, frikandel, sausage roll, cornish pasty, pasty, steak and kidney, shepherd pie crust, bangers, bangers and mash, toad in the hole, bread sauce, treacle tart, spotted dick, jam roly poly, crumpet, english muffin, teacake, barm, cob roll, soda bread, farl, boxty, bannock, hardtack, frybread, fry bread, sopaipilla, bunuelo, buñuelo, bu uelo, churros, porras, picatostes, migas, salmorejo, gazpacho, ajoblanco, ensaimada, rosquilla, magdalena, tarte tatin, tarte, quiche lorraine, tartine, pain perdu, brioche, fougasse, flammekueche, tarte flambee, pissaladiere, pissaladi re, gougere, goug re, clafoutis, far breton, kouign, crepes, religieuse, choux, mille feuilles, vol au vent, bouchee, coq au vin, veloute, bechamel, meuniere, meuni re, bourguignon, fricassee, country gravy, brown gravy, au jus gravy, hoisin sauce, oyster sauce, black bean sauce, ketjap, kecap, shoyu, teriyaki, brown sauce, hp sauce, marmite, vegemite, bovril, ovaltine, horlicks, malted, whopper, malteser, maltesers, rusk, zwieback, melba, crostino, fette biscottate, pavesini, savoiardi, lady finger, wafel, waffel, nilla, graham, s mores, smores, animal cracker, goldfish, cheez it, triscuit, wheat thin, ritz, saltine, oyster cracker, teddy graham, fig newton, hobnob, digestive, rich tea, jaffa cake, penguin biscuit, club biscuit, tunnock, leibniz, petit beurre, bahlsen, loacker, ringo, pan di stelle, gocciole, macine, tarallucci, abbracci, baiocchi, mulino bianco, kinder bueno, kinder delice, fiesta snack, tronky, duplo, kitkat, twirl, penguin bar, little debbie, twinkie, ho ho, ding dong, zinger, honey bun, pop tarts, toaster strudel, eggo, bagel bite, pizza roll, hot pocket, lunchable, uncrustable, cup noodle, instant noodle, maggi, pot noodle, mac and cheese, hamburger helper, chicken noodle soup, noodle soup, beer batter, battered, breaded, panko, cotoletta, cordon bleu, chicken francese, marsala, scaloppine, scaloppina, piccata, involtini, polpette, polpettone, arancini, supplì di riso, olive ascolane, mozzarella in carrozza, carrozza, frittura, fritters, tempura udon, seitan, mock duck, mock chicken, wheat gluten, mianjin, malt vinegar, malt loaf, weetabix, weetos, shreddies, cheerio, cornflake, frosted flake, wheetabix, all bran, raisin bran, grape nut, farina di grano, cream of wheat, semola, semolino, orzotto, farrotto, zuppa di farro, zuppa di orzo, minestra di farro";
const FISH_DEEP = "taramasalata, taramosalata, tarama, unagi, anago, bottarga, botargo, pissaladiere, pissaladi re, anchoiade, ancho ade, anchoïade, garum, kipper, rollmop, gefilte, saor, mantecato, baccal, mojama, ikura, tobiko, masago, caviar, caviale, roe, hamachi, mentaiko, tarako, katsuobushi, bonito, con le sarde, acciughe, acciuga, sarda, sarde, alici, brandade, morue, bacalao, bacalhau, pastel de bacalhau, lutefisk, herring, aringa, aringhe, surstromming, pickled herring, smoked mackerel, sgombro, pesce spada, spada, tonnetto, ventresca, palamita, ricciola, amberjack, yellowtail, snapper, grouper, cernia, rombo, turbot, sogliola, plaice, flounder, pollock, pollack, hake, nasello, merluzzo, merluza, whiting, catfish, pangasius, basa, carp, carpa, pike, perch, persico, persico fritto, trota, salmerino, char arctic, eel, anguilla, capitone, monkfish, coda di rospo, rana pescatrice, skate, razza, shark, palombo, verdesca, sturgeon, mahi, mahi mahi, barramundi, pompano, branzino, spigola, dentice, sarago, triglia, mullet, cefalo, muggine, lampuga, smelt, whitebait, bianchetti, gianchetti, frittura di paranza, paranza, frittura mista, cacciucco, brodetto, guazzetto, zuppa di pesce, ciuppin, buridda, burrida, bouillabaise, rouille, fumet, fish stock, fish sauce, nam pla, patis, bagoong isda, prahok, padaek, pla ra, ikan, ikan bilis, sambal teri, assam laksa, mohinga, pho ca, cha ca, ca kho, banh canh ca, amok, ngan pya ye, dashi, miso shiru, ochazuke, chazuke, oden, kamaboko, chikuwa, narutomaki, fish ball, fish cake, fishcake, fish finger, fish stick, filet o, mcfish, long john silver, kedgeree, smoked haddock, cullen skink, arbroath, stargazy, jellied eel, gravad, gravadlax, nova lox, whitefish, sable fish, schmaltz, matjes, poke bowl, tataki, usuzukuri, kaisendon, unadon, unaju, sake don, tekka, negitoro, toro, maguro, saba, sanma, iwashi, aji fry, shishamo, niboshi, jako, shirasu, godeungeo, eomuk, odeng, hoe deopbap, maeuntang, yu xiang, squirrel fish, fish maw, salsa verde italiana, salsa verde piemontese, bagnet, puntarelle, puntarelle alla romana, crostino toscano, pizza napoli, napoletana, pizza romana, siciliana, vitel tonne, tonne, vitel tone, insalata di mare, sushi burrito, temaki, uramaki, hosomaki, futomaki, gunkan";
const CRUSTACEAN_DEEP = "ceviche, cebiche, belacan, belachan, terasi, trassi, sambal terasi, kapi, mam tom, bagoong, pescatora, allo scoglio, scoglio, cacciucco, zuppa di pesce, percebe, barnacle, langoustine, langostino, scampo, mazzancolle, mazzancolla, gamberoni, gamberone, canocchie, cicale di mare, granseola, granceola, moeche, moleche, astice, moqueca, vatapa, acaraje, caruru, bobo de camarao, camarao, camaron, camarones, ebi, ebi fry, ebi chili, kakiage, tom yam, tom yum goong, pad kra pao goong, prawn cracker, krupuk, kerupuk, shrimp chip, shrimp paste, shrimp cocktail, cocktail di gamberi, coctel, crab rangoon, rangoon, crab stick, kani, kanikama, soft shell, lobster roll, newburg, thermidor, crawfish, crawdad, mudbug, krill, yabby, insalata di mare, frittura di mare, frittura di paranza, fritto di mare, brodetto, guazzetto, buridda, surf n turf, risotto ai frutti, sauce nantua, nantua, americaine, am ricaine, bisque, har kau, wor wonton, shrimp toast, sesame prawn, ha cheong, hae mee, prawn mee, mee siam, assam laksa, char kway teow, kway teow, pancit, palabok, kare kare bagoong, pinakbet, binagoongan, nam prik, som tum, khao pad goong, goi cuon, banh khot, cha gio, gyoza ebi, haemul, haemul pajeon, saeujeot, jeotgal, chili crab, black pepper crab, singapore noodle, seafood stick, nigiri mix, sushi burrito, temaki, uramaki, futomaki";
const MOLLUSC_DEEP = "ceviche, cebiche, moule, moules frites, pescatora, allo scoglio, coquille, saint jacques, st jacques, seppia, seppie, nero di seppia, al nero, squid ink, cacciucco, zuppa di pesce, percebe, pulpo, polipo, polipetti, moscardini, moscardino, seppioline, calamaro, calamarata, totani, totano, capesante, capasanta, canestrelli, cannolicchi, razor clam, lumaca, lumache, lumachine, bovoletti, vongola, telline, fasolari, cozza, ostrica, ostriche, ostra, huitre, hu tre, tellina, mejillon, mejillones, almeja, almejas, sepia, chipiron, chipirones, puntillitas, calamares, choco frito, arroz negro, fideua, fideu, fideuà, octopus, takoyaki, ika, tako, hotate, hotategai, kaki fry, abalone, whelk, periwinkle, winkle, cockle, limpet, conch, geoduck, quahog, steamer clam, clam dip, clam sauce, linguine alle vongole, impepata, sauté di cozze, saute di cozze, soutè, sout di cozze, teglia barese, tiella, oyster sauce, oyster pail, rockefeller, moqueca, insalata di mare, frittura di mare, frittura di paranza, fritto di mare, brodetto, guazzetto, buridda, haemul, ojingeo, nakji, hoy tod, or suan, hokkien mee, gambas y calamar";
const SESAME_DEEP = "gomasio, sesame brittle, pasteli, chikki til, til chikki, til ladoo, tilgul, gajak, revdi, rewari, tahinopita, tahin, tehina, techina, tahina, halawa, halaweh, helva, everything bagel, everything bun, za atar, za'atar, sunsum, sumsum, simsim, ajonjoli, ajonjolí, ka ak, kaak, manakish, manoushe, man ouche, mankoushe, fattet, fatteh, sabich, amba sandwich, shawarma plate, falafel, kebab wrap, doner, döner, gyro tahini, mezze, meze, mutabbal, hoummous, houmous, humous, hommus, msabbaha, musabaha, lahm bi, semit, gevrek, susamli, pogaca, barazek, barazi, sesame ball, matuan, tangyuan, black sesame, kurogoma, shirogoma, goma dare, gomaae, goma ae, gomadofu, yakiniku, bulgogi, bibimbap, bibim guksu, tteokbokki, sundubu, kongnamul, sigeumchi, chamgireum, gochujang bowl, poke bowl, sesame noodle, ma jiang, majiang, liang mian, re gan mian, hot dry noodle, mala, mala xiang guo, malatang, hot pot sauce, youpo, chili crisp, lao gan ma, sichuan noodle, szechuan noodle, bang bang chicken, saliva chicken, mouthwatering chicken, sesame seared, ahi tuna, seaweed salad, wakame salad, goma wakame, onigiri, yakisoba, sushi burrito, temaki, uramaki, salsa macha, pipian, mole poblano, mole negro, benne wafer, tahini cookie, sesame snap, sesame bar, sesame cracker, grissini al sesamo, reginelle, giuggiulena, cubbaita, cubaita, filone al sesamo, mafalda, pane siciliano, big mac sauce, hamburger bun";
const SOY_DEEP = "okara, inari, inarizushi, agedashi, hiyayakko, sundubu, soondubu, kinako, doubanjiang, toban djan, tianmianjiang, soya sauce, tvp, soy curl, textured vegetable, bean curd, beancurd, dou fu, doufu, tau foo, tauhu, tahu, tau hu, dau hu, yu ba, tofu skin, fupi, fu zhu, stinky tofu, douhua, tau huay, taho, bean sprout soy, doenjang jjigae, cheonggukjang, miso shiru, misoshiru, shiru, ramen shoyu, sushi roll, sashimi soy, yakimeshi, teppanyaki, hibachi, yakiniku, gyudon, gyu don, oyakodon, katsudon, unadon, tendon bowl, mentsuyu, tsuyu, men tsuyu, teri chicken, bulgogi, galbitang, japchae, tteokbokki, bibimbap, kimchi jjigae, budae, ssam, lettuce wrap asian, moo shu, mu shu, egg foo young, chop suey, chow mein, moo goo, orange chicken, sesame chicken, lemon chicken chinese, mongolian, mongolian beef, hunan, kung bao, gong bao, yu xiang, twice cooked, red braised, hong shao, lu rou, braised pork rice, hainanese, chicken rice, beef and broccoli, black bean sauce, black bean chicken, douchi, hoisin sauce, oyster sauce, xo sauce, kecap manis, ketjap, bami goreng, nasi campur, rendang tofu, gado, tahu goreng, pad see, rad na, lard na, pad woon sen, khao pad, pad prik, basil chicken, adobo, pancit, teriyaki burger, veggie sausage, veggie nugget, vegan burger, vegan cheese, vegan nugget, vegan chicken, meatless, plant burger, plant sausage, beyond burger, beyond meat, quorn soy, morningstar, gardein, tofurky, vegetable protein, lecithin, chocolate spread, margarine, nutella, ferrero, kinder, snickers, mars bar, twirl, protein powder, protein oat, soy latte, soylent, impossible burger";
const MUSTARD_DEEP = "dijon, mostaza, moutarde, lapin a la moutarde, honey dijon, senf, senfbraten, colman, gribiche, sauce gribiche, ravigote, sauce ravigote, piccalilli, mostarda, mostarda di cremona, mostarda mantovana, wholegrain mustard, honey mustard, english mustard, french dressing, italian dressing, house dressing, salsa verde piemontese, kasundi, sarson, sorshe, shorshe, sarson ka saag, achar, achaar, pickle indian, tempering, tadka, sambar, rasam, vindalho, bengali fish, ilish, paturi, deviled egg, egg salad, deli sandwich, hoagie, hero sandwich, cubano, croque monsieur, rarebit, welsh rarebit, pretzel dip, weisswurst, bratwurst, wurst, knackwurst, bockwurst, frankfurter, corn dog, kielbasa, chorizo hot, sauce robert, porc a la, rabbit mustard, coniglio alla senape, russian salad, insalata russa, remouladen, tartar sauce, tartare, big tasty, special sauce, secret sauce, burger sauce, mcdouble, quarter pounder, whopper, kebab sauce, salsa rosa, gold sauce, glazed ham, baked ham, salad cream, coronation chicken, mayo chicken, chicken mayo, kewpie, tonkatsu sauce, karashi, oden, natto, shumai karashi, chinese hot mustard, egg roll mustard";
const CELERY_DEEP = "soffritto, sofrito, ragu bolognese, rag bolognese, rag alla bolognese, ragu alla bolognese, ragu, bolognese, lasagne, lasagna, cannelloni, sugo, minestra, minestrone, brodo, in brodo, coratella, pinzimonio, remouladen, pot au feu, bollito, bollito misto, lesso, spezzatino, stracotto, brasato, stufato, goulash, gulasch, gumbo z herbes, creole, cajun, holy trinity, bisque, chowder, veloute, consomme, consomm, bouillon, broth, stock, gravy, pho, ramen, noodle soup, chicken soup, vegetable soup, passato di verdure, vellutata, ribollita, acquacotta, caldo de pollo, sancocho, ajiaco, pozole, sopa, soupe, potage, pistou, risotto, arancino, arancini, pappa al pomodoro, ossobuco, osso buco, cacciatore, cacciatora, umido, in umido, peposo, scottiglia, lampredotto, trippa, tripe, cacciucco, buridda, court bouillon, waldorf salad, bloody caesar, v8, celery salt, old bay, seasoning salt, stock cube, dado da brodo, better than bouillon, maggi, vegeta, matzo ball soup, borscht, borsch, shchi, solyanka, zurek, rosol, ros, avgolemono, harira, shorba, chorba, lentil soup, split pea, ham and bean, navy bean soup, tortellini soup, wedding soup, cobb dressing, stuffed turkey, thanksgiving stuffing, coq au vin, bourguignon, blanquette, fricassee, cassoulet, hotpot, shepherd pie, cottage pie, sloppy joe, chili con carne, bloody mary mix, clamato, zuppa di verdure, zuppa di legumi, passato di verdura";
const SULPHITE_DEEP = "dijon, mostaza, moutarde, vino, al vino, barolo, amarone, lambrusco, chianti, rioja, port wine, porto, sherry, madeira, vermouth, mimosa, bellini, cider, sidro, beer cheese, cocktail cherry, maraschino, glace cherry, candied fruit, canditi, dried mango, dried fig, craisin, golden raisin, currant, uvetta, sultanina, mincemeat, panettone, fruitcake, fruit cake, trail bar, mollases, molasses, treacle, golden syrup, grape juice, lemon juice bottle, lime cordial, cordial, squash drink, vinegar chip, salt and vinegar, pickled, giardiniera, sottaceti, sottaceto, capperi, caper, cornichon, gherkin, kraut, choucroute, crauti, kimchi, achar, chutney, horseradish, rafano, cren, dehydrated potato, instant mash, frozen fries, gambas, langoustine, scampi, crevette, wine sauce, red wine, white wine, scaloppine al, piccata, marsala, zabaione, risotto, brasato, stracotto, saltimbocca, sausage, salsiccia, luganega, cotechino, zampone, wurst, deli meat, affettati, cold cut, charcuterie, antipasto misto";
const DEEP: Record<string, string> = {
  peanut: PEANUT_DEEP,
  nut: `${PEANUT_DEEP}, ${NUT_DEEP}`,
  dairy: MILK_DEEP, egg: EGG_DEEP, gluten: GLUTEN_DEEP, fish: FISH_DEEP, crustacean: CRUSTACEAN_DEEP,
  mollusc: MOLLUSC_DEEP, sesame: SESAME_DEEP, soy: SOY_DEEP, mustard: MUSTARD_DEEP, celery: CELERY_DEEP, sulphite: SULPHITE_DEEP,
};
DEEP.peanut += ", goober, goober pea";
DEEP.dairy += ", moo juice, cow juice";
// Convenience foods under a name of ours that the shop's version may hold what our recipe does not.
for (const k of ["peanut", "nut", "mustard"]) DEEP[k] += ", veggie burger, vegetable burger";

// Names that still got through, with their cousins. Plates only too.
const PECEL = "ayam pelecing, ayam plecing, pelecing, plecing, ayam taliwang";
const COLD_NOODLES = "cold sesame noodle, sesame noodle, sichuan noodle, szechuan noodle, liang mian, ma jiang mian, biang biang";
const KBBQ = "korean bbq, korean barbecue, kbbq, bulgogi";
const SACHER = "sachertorte, sacher torte, sacher, dobos torte";
const MONT_BLANC = "mont blanc, montblanc, monte bianco";
const KRAPAO = "pad kra pao, pad krapao, pad krapow, pad gaprao, pad kaprao";
const SEA_SOUP = "sopa de mariscos, sopa de marisco, mariscada, zarzuela de mariscos, caldeirada";
const LADYFINGERS = "ladyfinger, lady finger, savoiardi, pavesini";
const LICORICE = "licorice, liquorice, twizzler, red vine";
const COLD_PLAIN = "chinese cold noodle, sichuan cold noodle, szechuan cold noodle, cold noodle";
const EGG_ROLLS = "egg roll, eggroll";
const PEANUT_LAST = `${COLD_NOODLES}, ${COLD_PLAIN}, ${PECEL}, ${EGG_ROLLS}, cacahuete, cacahuate`;
const LAST: Record<string, string> = {
  peanut: PEANUT_LAST,
  nut: `${PEANUT_LAST}, tortelli di zucca, ${MONT_BLANC}, bacio, baci di dama, brutti ma buoni, baklawa, baclava, gubana, presnitz`,
  sesame: `${COLD_NOODLES}, ${COLD_PLAIN}, ${KBBQ}`,
  soy: `${COLD_NOODLES}, ${COLD_PLAIN}, ${KBBQ}, ${KRAPAO}, ${EGG_ROLLS}, gado gado, tonkotsu`,
  gluten: `${COLD_NOODLES}, ${COLD_PLAIN}, gubana, presnitz, baklawa, baclava, tortelli di zucca, ${KBBQ}, ${SACHER}, ${KRAPAO}, ${LADYFINGERS}, ${LICORICE}, ${EGG_ROLLS}, bacio di dama, baci di dama, tonkotsu, currywurst, bloody mary, fritto misto`,
  dairy: `${SACHER}, ${MONT_BLANC}, bacio, baci di dama, meringata, vichyssoise, potage parmentier, creamed spinach, creamed corn, creamed, tortelli di zucca, sformato, gubana, presnitz, baklawa, baclava`,
  egg: `${SACHER}, ${MONT_BLANC}, ${LADYFINGERS}, meringa, meringue, meringata, brutti ma buoni, tonkotsu, ${EGG_ROLLS}, sformato, tortelli di zucca, gubana, presnitz`,
  crustacean: `${PECEL}, ${SEA_SOUP}, gado gado, fritto misto, ${EGG_ROLLS}`,
  mollusc: `${SEA_SOUP}, ${KRAPAO}, clamato`,
  fish: `${SEA_SOUP}, tonkatsu sauce, ${KRAPAO}, gado gado, fritto misto, bloody mary, michelada, clamato`,
  celery: `vichyssoise, tonkatsu, currywurst, ${EGG_ROLLS}, sopa de mariscos, sopa de marisco`,
  mustard: "currywurst, tortelli di zucca",
  sulphite: "tortelli di zucca",
  pork: `tonkatsu, tonkotsu, currywurst, ${EGG_ROLLS}`,
  meat: `tonkatsu, tonkotsu, currywurst, ${EGG_ROLLS}, ${KBBQ}`,
  tomato: "bloody mary, currywurst",
  alcohol: "bloody mary",
};

const phrases = (list = "") => list.split(",").map((s) => words(s).join(" ")).filter(Boolean);
const TERMS = new Map<string, string[]>(); // a word or phrase people type, and its families
for (const [name, f] of Object.entries(FAMILIES)) {
  for (const t of phrases(f.say)) TERMS.set(t, [...(TERMS.get(t) ?? []), name]);
}
const LONGEST = Math.max(...[...TERMS.keys()].map((t) => t.split(" ").length));

// The talk around the word, never a food.
const FILLER = new Set(words(
  "a an the to of and or no not sono pls plz thank thanks allergico allergica allergia alergia alergico alergica allergie allergique intollerante free food foods tree i im m am is are have has got my me we he she allergy allergies allergic intolerant intolerance disease condition diet severe serious very really all any every kind type product products eat cant can t don dont please anything with sensitivity sensitive strict also particular",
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
const NOTHING = new RegExp(`^${AROUND}(?:none|no|nope|n\\.?k\\.?a|non ho allergi[ae]|n\\s*/?\\s*a|nothing|nada|ningun[ao]|keine|aucune?|no (?:known )?allerg(?:y|ies)|nessun[ao]?(?: allergia)?|niente)${AROUND}$|^\\s*[-–—]+\\s*$`, "i");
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
    // «latte e uova»: the Italian «and», only between two words he knows. An «e» anywhere else is unknown.
    else if (!FILLER.has(said[i]!) && !(said[i] === "e" && TERMS.has(said[i - 1] ?? "") && TERMS.has(said[i + 1] ?? ""))) rest.push(said[i]!);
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
  const own = [...phrases(f.say), ...phrases(f.in), ...phrases(f.has), ...phrases(MORE[name]), ...phrases(DEEP[name]), ...phrases(LAST[name])].filter((p) => !TOO_WIDE.has(p));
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
  return anyOf(text, find);
}

// Is any of the phrases a run of whole words here? The same answer as looking for each in turn, but a plate has
// a few dozen runs and a family has thousands of phrases.
const SETS = new WeakMap<string[], { all: Set<string>; longest: number }>();
function anyOf(text: string, find: string[]): boolean {
  let set = SETS.get(find);
  if (!set) SETS.set(find, (set = { all: new Set(find), longest: find.reduce((n, p) => Math.max(n, p.split(" ").length), 0) }));
  const said = text.split(" ").filter(Boolean);
  for (let i = 0; i < said.length; i++) {
    let run = said[i]!;
    for (let n = 1; ; n++) {
      if (set.all.has(run)) return true;
      if (n >= set.longest || i + n >= said.length) break;
      run += ` ${said[i + n]}`;
    }
  }
  return false;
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
// Known dishes made of plain words: each is sold with what its words do not say.
const PLAIN_DISHES = phrases(
  "beef broccoli, broccoli beef, chicken broccoli, broccoli chicken, rice pea, pepper steak, pepper beef, pepper chicken, pepper shrimp, lemon pepper, "
  + "black bean chicken, black bean beef, black bean pork, black bean shrimp, black bean fish, chicken black bean, beef black bean, pork black bean, shrimp black bean, fish black bean, "
  + "orange chicken, lemon chicken, orange beef, garlic chicken, garlic shrimp, garlic prawn, mushroom chicken, pork bean, bean pork, duck orange, veal tuna",
);
// «chicken rice» run together is the Hainanese plate; «chicken and rice» is supper.
const RUN_TOGETHER = phrases("chicken rice, duck rice, pork rice");
// Said of food cooked dry, so that two things named together are two things on a plate.
const DRY = new Set(words("grilled roasted roast baked boiled plain"));
function namedDish(said: string[]): boolean {
  const all = ` ${said.join(" ")} `;
  const bare = ` ${said.filter((w) => !["with", "and", "a", "an", "the", "some"].includes(w)).join(" ")} `;
  // Cooked dry, two things joined by «and» or «with» are two things; run together they are still the dish.
  const dry = said.some((w) => DRY.has(w));
  return RUN_TOGETHER.some((d) => all.includes(` ${d} `))
    || PLAIN_DISHES.some((d) => bare.includes(` ${d} `) && (!dry || all.includes(` ${d} `)));
}
const AMOUNT = /^\s*(?:\d+(?:[.,/]\d+)?|[½¼¾])\s*(?:x|g|kg|oz|lbs?|ml)?(?![a-z0-9])/i;
/** Made only of plain foods: one unknown word and it is not. Baked beans out of a tin are a sauce. */
export function plainOnly(name: string): boolean {
  if (unreadable(name)) return false;
  // «chicken 65» is a dish: a digit or a symbol counts only as an amount in front.
  if (/[^a-z\s,.'’&+!?;:()|-]/i.test(name.replace(AMOUNT, ""))) return false;
  const said = words(name.replace(/&/g, " and "));
  if (` ${said.join(" ")} `.includes(" baked bean ") || namedDish(said)) return false;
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
