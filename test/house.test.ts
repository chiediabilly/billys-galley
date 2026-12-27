// The real table with the house layer over it: everyday food, none missing. Ranges were set before the first run.
import { describe, expect, test } from "bun:test";
import { openFoods, readHow, mergeHow, KINDS } from "../lib/foods";
import table from "../data/foods.json";
import house from "../data/house.json";

const foods = openFoods(table as any, house as any);
const how = (food: string, amount: number | null = null, unit: string | null = null, more: object = {}) =>
  ({ food, amount, unit, size: null, ...more });

// food | amount | unit | lowest | highest
const PROBE = `salami|3|slice|85|125
salame|3|slice|85|125
prosciutto|4|slice|80|180
bread|2|slice|130|280
egg|2||130|200
fried egg|2||160|260
banana|1||80|140
apple|1||70|130
coffee|1|cup|0|30
espresso|1||0|20
pasta|1|plate|350|650
spaghetti with meat sauce|1|plate|450|800
lasagna|1|slice|280|550
pizza|2|slice|400|700
margherita pizza|1||600|1100
cheeseburger|1||300|700
ham sandwich|1||250|500
yogurt|1||80|200
chicken breast|1||170|300
rice|1|bowl|200|400
salad|1||30|250
chocolate|1|piece|30|90
milk|1|glass|90|180
red wine|1|glass|100|170
beer|1||110|200
croissant|1||180|350
cookie|2||120|300
gelato|2|scoop|180|380
parmesan|30|g|100|130
mozzarella|1||250|420
butter|1|tbsp|90|120
olive oil|1|tbsp|100|135
french fries|1|handful|50|150
tuna|1||80|220
steak|1||300|500
sushi|6|piece|180|360
ramen|1|bowl|350|700
pho|1|bowl|250|550
pad thai|1|plate|400|800
chicken curry|1||250|550
biryani|1|plate|400|800
taco|3||450|800
burrito|1||400|800
samosa|2||200|450
falafel|4||180|320
dumpling|6||200|420
kebab|1||350|750
schnitzel|1||300|600
risotto|1|plate|350|700
fried rice|1|bowl|300|600
hummus|2|tbsp|60|90
chicken wings|6||350|700
bagel|1||220|350
soup|1|bowl|100|300`;
const LACKED = `chicken tikka|||200|500
feijoada|||350|700
shawarma|||350|750
doner kebab|||400|850
tagine|||300|650
jollof|1|plate|350|700
bulgogi|||250|550
egg fried rice|||300|650
spring roll|2||180|400
lumpia|3||200|450
satay|3||200|450
chicken schnitzel|1||300|600
goulash|||300|600
moussaka|||300|650
dolma|5||150|350
fish and chips|||600|1100
poutine|||500|1000
mushroom risotto|1|plate|350|700
spaghetti carbonara|1|plate|550|900
ragù|||80|300
banh mi|1||350|700
shakshuka|||250|500
mochi|2||150|320`;
const MORE = `mortadella|3|slice|180|250
bresaola|5|slice|55|85
prosciutto cotto|3|slice|60|100
piadina|1||280|450
focaccia|1|piece|200|380
grissini|3||60|120
cappuccino|1||60|150
cornetto|1||200|380
aperol spritz|1||100|220
white wine|2|glass|200|320
orange juice|1|glass|90|180
coke|1||120|180
water|1|glass|0|0
cereal|1|bowl|180|400
oatmeal|1|bowl|150|350
toast|2|slice|130|220
peanut butter|1|tbsp|80|120
nutella|1|tbsp|80|120
almonds|1|handful|140|220
chips|1|handful|100|200
orange|1||50|100
strawberries|1|handful|10|50
avocado|1||200|350
tomato|1||15|40
potato|1||110|280
mashed potatoes|||150|350
mac and cheese|1|bowl|350|700
hot dog|1||220|400
chicken nuggets|6||220|350
pancakes|3||250|500
tiramisu|||300|550
chocolate cake|1|slice|250|500
donut|1||200|350
ice cream|1|scoop|100|220
gnocchi|1|plate|350|650
minestrone|1|bowl|100|300
caesar salad|||200|500
poke bowl|||400|750
salmon|1||200|420
meatballs|4||200|400
arancino|1||250|500
tortellini in brodo|1|bowl|200|450
pierogi|4||200|400
arepa|1||200|450
dal|1|bowl|200|450
naan|1||220|380
onigiri|1||150|280
gyoza|6||200|420`;

const rows = (list: string) => list.split("\n").map((r) => r.split("|")).map(([food, amount, unit, lo, hi]) =>
  ({ food: food!, amount: amount ? Number(amount) : null, unit: unit || null, lo: Number(lo), hi: Number(hi) }));

describe("everyday food", () => {
  for (const [title, list, n] of [["the probe", PROBE, 54], ["what the survey lacks by name", LACKED, 23], ["forty more and then some", MORE, 40]] as const) {
    test(`${title}: none missing, every one sane, same words same number`, () => {
      expect(rows(list).length).toBeGreaterThanOrEqual(n);
      const off = rows(list).flatMap((r) => {
        const got = foods.count(how(r.food, r.amount, r.unit));
        if (!got) return [`${r.food}: MISSING`];
        expect(foods.count(how(r.food, r.amount, r.unit))).toEqual(got);
        return got.kcal >= r.lo && got.kcal <= r.hi ? [] : [`${r.food}: ${Math.round(got.kcal)} not ${r.lo}-${r.hi} (${got.counted})`];
      });
      expect(off).toEqual([]);
    });
  }
  test("thick weighs more, thin less", () => {
    const at = (size: string) => foods.count(how("salame", 3, "slice", { size }))!.kcal;
    expect(at("large")).toBeGreaterThan(at("normal") * 1.3);
    expect(at("small")).toBeLessThan(at("normal") * 0.8);
  });
});

describe("never a question mark for food", () => {
  test("a name that only starts alike is not the food", () => {
    expect(foods.find("apple")?.name).not.toContain("pie");
    expect(foods.find("egg")?.name).not.toContain("nog");
    expect(foods.find("apple turnover")?.name ?? "").not.toBe("apple");
    expect(foods.find("banana bread")?.name).toBe("banana bread");
  });
  test("plurals, word order and a neighbor", () => {
    expect(foods.find("bananas")).toEqual(foods.find("banana"));
    expect(foods.find("pizza margherita")).toEqual(foods.find("margherita pizza"));
    expect(foods.find("lamb kebab")?.name).toBe("kebab");
  });
  test("every kind has a normal plate", () => {
    for (const kind of KINDS) {
      const got = foods.count(how("blorp", null, null, { kind }))!;
      expect(got.kcal).toBeGreaterThan(30);
      expect(got.kcal).toBeLessThan(900);
    }
  });
  test("something with no kind is not food and gets no number", () => {
    expect(foods.count(how("blorp"))).toBeNull();
  });
  test("two plates with a joiner and no kind are never taken for one of them", () => {
    expect(foods.count(how("zorblat and salad"))).toBeNull();
    expect(foods.count(how("zorblat with fries"))).toBeNull();
  });
  test("an odd measure falls back to a serving", () => {
    expect(foods.count(how("coffee", 1, "bottle"))).not.toBeNull();
    expect(foods.count(how("pasta", null, "bit", { kind: "pasta" }))!.kcal).toBeLessThan(250);
  });
  test("the model's kind is read from the closed list only, and a correction keeps it", () => {
    expect(readHow({ food: "x", kind: "soup" }, "x").kind).toBe("soup");
    expect(readHow({ food: "x", kind: "poison" }, "x").kind).toBeUndefined();
    expect(mergeHow(how("x", 1, null, { kind: "soup" }), how("", 2)).kind).toBe("soup");
  });
});

test("every entry of the house layer takes its numbers from the survey or says from where", () => {
  const names = new Set((table as any[]).map((e) => e.name));
  for (const e of (house as any).foods) {
    if (e.usda) expect([e.name, names.has(e.usda)]).toEqual([e.name, true]);
    else expect([e.name, !!(e.source && e.per100)]).toEqual([e.name, true]);
  }
  expect((house as any).foods.length).toBeGreaterThanOrEqual(240);
});
