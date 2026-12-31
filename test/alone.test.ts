// A food said alone is on the check, whatever the brain calls it; and the tour's seat keeps to their allergies.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { saidAlone } from "../lib/billy";
import { openFoods } from "../lib/foods";
import { createApp } from "../server";
import { gateway, visitor, NOON } from "./helpers";

const data = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "..", "data", name), "utf8"));
const house = data("house.json");
const survey = data("foods.json");
const foods = openFoods(survey, house);
const names = (list: { name: string; also?: string[] }[]) => [...new Set(list.flatMap((f) => [f.name, ...(f.also ?? [])]))];

function kitchenThatSays(act: string, over: object = {}) {
  const g = gateway({ chat: [JSON.stringify({ act, lines: [], mood: "taking", say: "Which kind, and where'd they come from?", ...over })] });
  const app = createApp({ env: g.env, db: ":memory:", now: () => NOON, fetch: g.fake });
  return () => visitor(app);
}
const lines = (body: any) => body.state.check.lines.map((l: any) => l.what);

const EATEN = ["peas", "some peas", "coffee", "a coffee", "meatloaf", "nothing but coffee", "just coffee", "only a yogurt",
  "I had peas", "I ate peas", "nothing but peas", "just had some peas", "I had peas for dinner", "peas this morning"];
const TALK = ["peas?", "do you like peas", "no peas", "I hate peas", "I want peas", "peas for dinner", "peas tonight", "Sam", "nah, burgers"];

describe("a food said alone", () => {
  for (const act of ["chat", "dinner"]) {
    test(`is a line when the brain answers ${act}, with no question back`, async () => {
      const who = kitchenThatSays(act, act === "dinner" ? { plate: "peas" } : {});
      for (const said of EATEN) {
        const { body } = await who().say(said);
        expect([said, lines(body).length]).toEqual([said, 1]);
        expect(body.say).not.toContain("?");
      }
    });
  }

  test("a question, a no, a wish, a plan or a name stays talk", async () => {
    const who = kitchenThatSays("chat");
    for (const said of TALK) expect([said, lines((await who().say(said)).body)]).toEqual([said, []]);
  });

  test("black coffee is written and is not a meal", async () => {
    const { body } = await kitchenThatSays("chat")().say("nothing but coffee");
    expect(body.state.tally.strokes).toBe(0);
  });

  test("every name in our own list, said alone to a brain that only chats, is a line", async () => {
    const who = kitchenThatSays("chat");
    const missed: string[] = [];
    for (const name of names(house.foods).filter((n) => n.trim())) if (!lines((await who().raw("/api/talk", { text: name })).body).length) missed.push(name);
    console.log(`house names with no line: ${missed.length}`);
    expect(missed).toEqual([]);
  }, 60_000);

  test("and every name of the survey, but baby and toddler formula, which have no portion to count", () => {
    const missed = names(survey).filter((name) => !saidAlone(name, foods));
    console.log(`survey names not read as a food: ${missed.length}`);
    expect(missed.filter((n) => !n.includes("formula"))).toEqual([]);
  }, 60_000);
});

describe("the tour and their allergies", () => {
  async function tour(allergies: string[] | null) {
    const app = createApp({ env: { BILLY_FAKE: "1" }, db: ":memory:", now: () => NOON });
    const jar = new Map<string, string>();
    const call = async (seat: boolean, path: string, body?: unknown) => {
      const headers: Record<string, string> = { "content-type": "application/json", cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
      if (seat) headers["x-seat"] = "judge";
      const res = await app.handle(new Request("http://billy.test" + path, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) }));
      for (const line of res.headers.getSetCookie()) { const [k, v] = line.split(";")[0]!.split("="); jar.set(k!, v!); }
      return res.json() as Promise<any>;
    };
    if (allergies) await call(false, "/api/profile", { profile: { allergies } });
    else await call(false, "/api/undo", {});
    const row = () => JSON.stringify(app.peek(jar.get("billy")!) ?? [...jar.values()].map((id) => app.peek(id)).find((v) => !v!.judge));
    const before = row();
    await call(true, "/api/judge", { do: "open" });
    const states = [await call(true, "/api/talk", { text: "Nothing" })];
    states.push(await call(true, "/api/judge", { do: "skip" }), await call(true, "/api/talk", { text: "Cheddar and crackers" }));
    const seatRow = [...jar.values()].map((id) => app.peek(id)).find((v) => v?.judge)!;
    expect(row()).toBe(before);
    expect(seatRow.profile).toBeNull();
    for (const s of states) expect(s.state.profile).toBeNull();
    return states.map((s) => s.say as string);
  }

  test("what he says on the tour keeps to their allergy words, and their row is not written", async () => {
    const free = await tour(null);
    expect(free[2]).toContain("half a fist of cheddar");
    const careful = await tour(["dairy"]);
    expect(careful[2]).not.toContain("half a fist of cheddar");
  });
});
