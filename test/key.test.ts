// The food is right: what people say, and what a cook who knows food would nod at.
// Each range was set from the USDA survey (or CREA) figure times the usual portion, before the first run.
import { describe, expect, test } from "bun:test";
import { openFoods } from "../lib/foods";
import { cannedAnswer, counted, parseAnswer, plainPlate, withSides } from "../lib/billy";
import table from "../data/foods.json";
import house from "../data/house.json";
import { wrong } from "../bin/check-house";

const foods = openFoods(table as any, house as any);
const visit = { profile: null, lines: [], dinner: null, said: [], nextId: 1, day: "2026-12-28", off: 0 } as any;

// what they say | lowest | highest | lines on the check
const KEY = `
I had a coffee this morning|0|10|1
a coffee|0|10|1
black coffee|0|10|1
an espresso|0|10|1
an americano|0|10|1
a coffee with milk|15|45|1
coffee with a splash of milk|15|45|1
coffee with milk and sugar|30|65|1
coffee with two sugars|30|55|1
black coffee with no sugar|0|10|1
coffee with cream|20|55|1
two coffees with milk|30|90|1
a tea|0|10|1
tea with milk|15|45|1
tea with lemon|0|15|1
tea with honey|15|45|1
a cappuccino|50|90|1
a latte|90|160|1
a macchiato|8|35|1
a hot chocolate|140|220|1
a mocha|120|260|1
an iced coffee|0|45|1
an iced latte|45|110|1
a glass of milk|100|160|1
a glass of chocolate milk|130|200|1
a glass of almond milk|30|70|1
a glass of oat milk|90|140|1
a glass of orange juice|95|140|1
a glass of apple juice|90|140|1
a glass of water|0|1|1
a bottle of water|0|1|1
a coke|110|160|1
a can of coke|110|160|1
a bottle of coke|170|240|1
a diet coke|0|10|1
a can of red bull|90|130|1
a beer|120|170|1
a bottle of beer|120|170|1
a can of beer|120|170|1
a pint of beer|170|240|1
two beers|250|320|1
half a bottle of red wine|260|380|1
a bottle of red wine|550|720|1
a bottle of white wine|520|700|1
a glass of red wine|105|150|1
a glass of prosecco|100|145|1
two glasses of wine|220|290|1
a shot of vodka|80|110|1
a shot of whiskey|80|110|1
two shots of tequila|160|220|1
a spritz|90|140|1
a gin and tonic|100|220|1
a margarita|150|230|1
a smoothie|170|230|1
a milkshake|350|520|1
a protein shake|160|260|1
a lemonade|60|140|1
a kombucha|30|75|1
a gatorade|100|160|1
some toast|120|210|1
a slice of toast|70|100|1
toast with butter|180|270|1
a slice of toast with butter|140|180|1
two slices of toast with butter|280|360|1
toast with butter and jam|230|350|1
toast with jam|200|260|1
toast with peanut butter|240|300|1
bread with olive oil|200|330|1
a bagel|230|300|1
a bagel with cream cheese|330|420|1
a croissant|220|280|1
a cornetto|220|280|1
a muffin|330|420|1
a donut|250|320|1
a cinnamon roll|350|450|1
a scone|240|300|1
an english muffin|110|160|1
two pancakes|220|300|1
pancakes with syrup|400|500|1
a waffle|200|260|1
french toast|300|400|1
cereal with milk|280|360|1
a bowl of cereal|190|270|1
a bowl of cereal with milk|280|360|1
granola with milk|320|420|1
a bowl of oatmeal|190|260|1
porridge with honey|220|300|1
a yogurt|100|160|1
greek yogurt with honey|140|260|1
yogurt with granola|220|320|1
yogurt with strawberries|140|240|1
an egg|60|85|1
two eggs|125|165|1
two fried eggs|160|210|1
scrambled eggs|170|260|1
two eggs and toast|260|390|2
eggs and cheddar|260|340|2
eggs with cheese|200|300|1
an omelette|220|320|1
three slices of bacon|100|140|1
bacon and eggs|250|320|2
a hash brown|140|200|1
a breakfast burrito|400|600|1
an egg sandwich|250|420|1
a banana|100|135|1
an apple|90|130|1
an orange|55|90|1
a pear|85|120|1
a peach|55|85|1
two clementines|65|95|1
strawberries|40|70|1
a handful of grapes|40|60|1
grapes|80|120|1
a slice of watermelon|65|105|1
a mango|100|140|1
a kiwi|40|60|1
an avocado|200|270|1
a handful of almonds|160|200|1
a handful of nuts|160|200|1
nuts|160|200|1
a handful of peanuts|150|190|1
a bag of chips|200|320|1
a bag of crisps|200|320|1
half a can of Pringles|390|500|1
a can of pringles|800|980|1
a handful of pringles|110|160|1
a bag of doritos|200|320|1
popcorn|130|180|1
a bucket of popcorn|600|900|1
some crackers|130|180|1
pretzels|100|135|1
a pretzel|300|450|1
a snickers|220|280|1
a kit kat|180|250|1
a chocolate bar|220|290|1
a piece of chocolate|45|65|1
a square of dark chocolate|45|65|1
two cookies|140|180|1
cookies|200|260|1
oreos|160|230|1
a brownie|180|230|1
a slice of cake|300|400|1
a slice of chocolate cake|300|400|1
a slice of cheesecake|430|550|1
a slice of pie|320|390|1
a tiramisu|340|440|1
a scoop of ice cream|120|170|1
two scoops of gelato|240|330|1
a tub of ice cream|800|1100|1
a spoonful of nutella|80|110|1
a jar of nutella|1700|2100|1
a tablespoon of peanut butter|85|110|1
a cannolo|230|300|1
a churro|160|220|1
a pop tart|170|240|1
a granola bar|150|230|1
a protein bar|180|240|1
a ham sandwich|240|320|1
a ham and cheese sandwich|240|340|1
a grilled cheese|360|460|1
a tuna sandwich|320|420|1
a club sandwich|480|620|1
a blt|350|440|1
a chicken sandwich|500|620|1
a peanut butter and jelly sandwich|360|450|1
a cheeseburger|430|520|1
a burger|430|520|1
a big mac|500|600|1
a whopper|550|680|1
a quarter pounder with cheese|490|590|1
a hot dog|270|370|1
a corn dog|190|250|1
french fries|300|400|1
a handful of fries|80|120|1
onion rings|360|480|1
chicken nuggets|280|340|1
six chicken nuggets|280|340|1
chicken wings|600|750|1
two chicken wings|200|250|1
mini chicken legs|240|420|1
chicken drumsticks|220|330|1
chicken legs|300|560|1
fried chicken|300|500|1
chicken tenders|230|320|1
mozzarella sticks|160|230|1
meatballs|260|340|1
a slice of pizza|260|320|1
two slices of pizza|520|640|1
a pizza|750|950|1
half a pizza|380|480|1
a kebab|450|580|1
a burrito|470|580|1
two tacos|380|500|1
a quesadilla|420|530|1
nachos|350|450|1
spaghetti|380|500|1
a plate of pasta|380|500|1
pasta with ragu|600|750|1
a plate of carbonara|600|720|1
lasagna|350|460|1
mac and cheese|500|620|1
a bowl of risotto|420|540|1
gnocchi|360|450|1
tortellini|330|430|1
ravioli|340|430|1
a bowl of rice|250|320|1
fried rice|390|480|1
a bowl of ramen|450|560|1
a bowl of pho|300|400|1
pad thai|410|500|1
sushi|220|280|1
six pieces of sushi|160|230|1
a chicken curry|280|360|1
a bowl of chili|310|400|1
a bowl of soup|100|220|1
chicken soup|130|200|1
a bowl of minestrone|110|180|1
a salad|40|90|1
a salad with dressing|170|300|1
a caesar salad|340|420|1
a chicken breast|200|260|1
chicken|260|360|1
a steak|350|440|1
a pork chop|210|270|1
ribs|400|510|1
a schnitzel|350|450|1
meatloaf|220|340|1
pulled pork|240|380|1
a piece of salmon|360|460|1
tuna|70|100|1
a can of tuna|70|100|1
shrimp|150|200|1
three slices of salame|85|115|1
three slices of prosciutto|95|135|1
two slices of ham|40|65|1
a slice of bread|110|150|1
a piece of cheese|100|140|1
cheese and crackers|270|350|2
a mozzarella|330|410|1
hummus|120|170|1
a baked potato|140|190|1
mashed potatoes|210|270|1
broccoli|80|110|1
a carrot|25|40|1
a tomato|18|30|1
a coffee and a croissant|220|290|2
toast with butter and a coffee|180|280|2
a burger with fries|750|950|2
a burger and a coke|540|680|2
schnitzel with fries|700|850|2
pancakes with strawberries|390|450|1
chips and salsa|160|300|2
cookies and milk|320|420|2
a coffee, a banana and a yogurt|200|310|3
I just had a bottle of red wine|550|720|1
um, I had like two eggs for breakfast|125|165|1
two forkfuls of my kid's spaghetti|35|90|1
a forkful of pasta|15|45|1
two forkfuls of lasagna|40|80|1
a spoonful of peanut butter|80|120|1
a mouthful of cake|60|110|1
a sip of red wine|10|30|1
three sips of beer|15|45|1
a nibble of cheese|25|60|1
a splash of olive oil|60|130|1
a drizzle of olive oil|60|130|1
a dollop of cream|40|80|1
a crumb of cake|1|15|1
a splash of milk|10|25|1
one pound of ground beef|1100|1300|1
half a pound of ham|370|460|1
a kilo of watermelon|270|330|1
two hundred grams of chicken breast|320|390|1
a hundred grams of almonds|560|650|1
fifty grams of parmigiano|180|220|1
a quarter pound of mortadella|290|360|1
two hundred and fifty grams of gnocchi|300|380|1
a quarter pounder|480|600|1
two pounds of potatoes|750|900|1
a turkey sandwich|280|400|1
a prosciutto panino|320|430|1
a piadina with prosciutto and squacquerone|470|650|1
a slice of panettone|290|420|1
a slice of pandoro|300|420|1
a slice of colomba|300|420|1
a piece of torrone|100|170|1
some cotechino|250|380|1
a piece of erbazzone|250|400|1
some gnocco fritto|330|500|1
some squacquerone|110|180|1
some stracchino|120|200|1
a spoonful of nduja|40|90|1
two amaretti|80|130|1
two cantucci|70|120|1
a sfogliatella|300|430|1
some porchetta|250|400|1
some tigelle|220|350|1
insalata russa|160|280|1
pasta e fagioli|350|520|1
tortelli di zucca|450|650|1
some chiacchiere|150|260|1
a cannoncino|110|220|1
zuppa inglese|200|320|1
a handful of candy|130|190|1
some gummy bears|130|190|1
a handful of candies|130|190|1
a big can of energy drink|190|250|1
a can of monster|200|260|1
a big can of monster|200|260|1
a can of red bull|90|130|1
a mortadella panino|330|500|1
a piece of zampone|100|180|1
a bowl of tortellini in brodo|260|380|1
a piece of porchetta|90|150|1
a slice of cotechino|100|160|1
some culatello|75|150|1
a bar of dark chocolate|220|320|1
two mouthfuls of risotto|55|100|1
`.trim().split("\n").map((row) => row.split("|") as [string, string, string, string]);

const eat = (text: string) => plainPlate(text, foods) ?? cannedAnswer(text, visit, foods).lines;

describe("the key", () => {
  test("is long enough", () => expect(KEY.length).toBeGreaterThanOrEqual(250));
  test.each(KEY)("%s", (said, low, high, count) => {
    const lines = eat(said);
    expect(lines.map((l) => l.kcal === null)).not.toContain(true);
    const sum = lines.reduce((a, l) => a + l.kcal!, 0);
    expect(sum).toBeGreaterThanOrEqual(Number(low));
    expect(sum).toBeLessThanOrEqual(Number(high));
    expect(lines.length).toBe(Number(count));
  });
});

describe("what the brain sends is corrected by code", () => {
  const read = (what: string, how: object) => counted({ who: "you", what, how: { amount: null, unit: null, size: null, ...how } as any }, foods);
  const said = (what: string, how: object) => read(what, how).kcal!;
  test("coffee with milk is never a latte", () => {
    expect(said("a coffee with milk", { food: "latte" })).toBeLessThan(45);
    expect(said("coffee with milk", { food: "coffee with milk" })).toBeLessThan(45);
    expect(said("coffee with milk", { food: "coffee", parts: [{ food: "coffee" }, { food: "milk" }] })).toBeLessThan(45);
  });
  test("an addition the brain dropped is put back", () => {
    expect(said("toast with butter", { food: "toast", amount: 1, unit: "slice" })).toBeGreaterThan(140);
    expect(said("cereal with milk", { food: "cereal", unit: "bowl", amount: 1 })).toBeGreaterThan(280);
  });
  test("containers", () => {
    expect(said("a bottle of red wine", { food: "red wine", amount: 1, unit: "bottle" })).toBeGreaterThan(550);
    expect(said("half a can of Pringles", { food: "pringles", amount: 0.5, unit: "can" })).toBeGreaterThan(390);
    expect(said("a sleeve of crackers", { food: "crackers", amount: 1, unit: "sleeve" })).toBeGreaterThan(300);
  });
  test("a plural with no number is a serving", () => {
    expect(said("mini chicken legs", { food: "chicken drumstick", unit: "piece" })).toBeGreaterThan(240);
    expect(said("meatballs", { food: "meatball", unit: "piece" })).toBeGreaterThan(260);
  });
  test("a drink, a sauce, a fruit or a vegetable nobody knows is never a plate", () => {
    for (const kind of ["other", undefined]) {
      expect(said("a zorblat juice", { food: "zorblat juice", kind })).toBeLessThan(200);
      expect(said("zorblat sauce", { food: "zorblat sauce", kind })).toBeLessThan(200);
      expect(said("a zorblat berry", { food: "zorblat berry", kind })).toBeLessThan(150);
      expect(said("zorblat greens", { food: "zorblat greens", kind })).toBeLessThan(150);
    }
  });
  test("a loose survey name never changes the food", () => {
    for (const name of ["coffee", "tea", "fried chicken", "milk", "yogurt"]) {
      expect(foods.find(name)!.name).not.toMatch(/meatless|non-dairy|nonfat|iced|baby|flavored|sweetened/);
    }
  });
  test("words with no food are not a line, and he asks a handful of what", () => {
    const answer = parseAnswer(JSON.stringify({ act: "eat", lines: [{ who: "you", what: "I just had like, um, handful of, um", food: "snack", kind: "snack" }], say: "Got it." }), foods);
    expect(answer.lines).toEqual([]);
    expect(answer.say).toBe("A handful of what?");
    expect(cannedAnswer("I just had like, um, handful of, um", visit, foods)).toMatchObject({ act: "chat", lines: [], say: "A handful of what?" });
  });
  test("every food named is a line", () => {
    const line = counted({ who: "you", what: "eggs and cheddar", how: { food: "cheddar", amount: null, unit: null, size: null } }, foods);
    expect(withSides([line], foods)).toHaveLength(2);
  });
  test("half of a line with an addition is half", () => {
    const one = read("two coffees with milk", { food: "coffee", amount: 2 });
    const half = foods.count({ ...one.how!, amount: 1 })!;
    expect(half.kcal).toBeCloseTo(one.kcal! / 2, 3);
  });
});

test("the checker refuses a usual portion that is not sane for its kind", () => {
  const survey = new Map([["wine, red", 85]]);
  const glass = { name: "red wine", usda: "wine, red", portions: { serving: 150 } };
  expect(wrong(glass, survey, "drink")).toBeNull();
  expect(wrong({ ...glass, portions: { serving: 750 } }, survey, "drink")).toContain("638");
  expect(wrong(glass, survey, undefined)).toContain("no kind");
});

test.each([["a pint", 170, 240], ["a glass of wine with dinner", 105, 150], ["a brioche with jam", 260, 340]])("%s", (said, low, high) => {
  const lines = eat(said as string);
  expect(lines).toHaveLength(1);
  expect(lines[0]!.kcal).toBeGreaterThanOrEqual(low as number);
  expect(lines[0]!.kcal).toBeLessThanOrEqual(high as number);
});

test.each([["a yoghurt with a spoon of honey on it", 140, 220], ["leftover lasagna, a big slab", 450, 650], ["porridge with honey on top and a coffee", 220, 310]])("%s, as the brain heard it too", (said, low, high) => {
  const lines = plainPlate(said as string, foods)!;
  expect(lines).not.toBeNull();
  const sum = lines.reduce((a, l) => a + l.kcal!, 0);
  expect(sum).toBeGreaterThanOrEqual(low as number);
  expect(sum).toBeLessThanOrEqual(high as number);
});
