// The judges' 90 seconds: its own seat, four beats, played start to end.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eat, gateway, kitchen, NOON, FIGURES } from "./helpers";
import { HOW, JUDGE, READY, isNew } from "../public/judge.js";

type App = ReturnType<typeof kitchen>["app"];

// One browser: both cookies, and the header the guided path sends.
function browser(app: App) {
  const jar = new Map<string, string>();
  async function call(seat: boolean, path: string, body?: unknown) {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (seat) headers["x-seat"] = "judge";
    const res = await app.handle(new Request("http://billy.test" + path, {
      method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    for (const line of res.headers.getSetCookie()) {
      const [name, value] = line.split(";")[0]!.split("=");
      jar.set(name!, value!);
    }
    return { status: res.status, ...(await res.json() as any) };
  }
  return {
    jar,
    own: {
      state: () => call(false, "/api/state"), say: (text: string) => call(false, "/api/talk", { text }), reset: () => call(false, "/api/reset", {}),
      profile: (profile: unknown) => call(false, "/api/profile", { profile }),
    },
    seat: {
      do: (what: string) => call(true, "/api/judge", { do: what }),
      say: (text: string) => call(true, "/api/talk", { text }),
      nudge: (what: string) => call(true, "/api/nudge", { do: what }),
      state: () => call(true, "/api/state"),
      profile: (profile: unknown) => call(true, "/api/profile", { profile }),
      reset: () => call(true, "/api/reset", {}),
    },
  };
}
const fake = () => browser(kitchen().app);
const whats = (r: any) => r.state.check.lines.map((l: any) => l.what);

describe("played start to end", () => {
  test("four beats, the ready answers, the last card", async () => {
    const b = fake();
    const open = await b.seat.do("open");
    expect(open.say).toBe(JUDGE.start);
    expect(open.state.judge).toEqual({ beat: 1 });
    expect(open.state.clock).toBe("14:00");
    expect(open.state.check.lines).toEqual([]);

    const ate = await b.seat.say(READY[1][0]);
    expect(ate.state.judge.beat).toBe(2);
    expect(ate.state.check.lines.length).toBeGreaterThan(0);
    expect(ate.state.tally.strokes).toBe(1);
    expect(ate.state.tally.word).toBeString();
    expect(ate.state.missing).toBeString();
    expect(ate.say.toLowerCase()).toContain(ate.state.missing.split(" ").at(-1).toLowerCase());

    const four = await b.seat.do("four");
    expect(four.state.judge.beat).toBe(3);
    expect(four.state.clock).toBe("16:00");
    expect(four.say).toBe(JUDGE.four);
    expect(four.mood).toBe("fired");
    expect(four.picture.title).toBe("Billy");
    expect(four.picture.body).toBeString();

    const plate = await b.seat.say(READY[3][0]);
    expect(whats(plate).at(-1).toLowerCase()).toBe("cheddar, crackers");
    expect(plate.state.judge.beat).toBe(4);
    expect(plate.state.nudge.buttons).toEqual(["ate", "later", "off"]);

    const rid = await b.seat.nudge("later");
    expect(rid.say).toBe("Ten minutes. Clock's tickin'.");
    expect(rid.state.nudge.back).toBe("16:10");
    expect(rid.state.judge.beat).toBe(5);

    for (const r of [open, ate, four, plate, rid]) expect(r.say).not.toMatch(FIGURES);
    expect(four.picture.body).not.toMatch(FIGURES);
  });

  test("«Nothing» is answered with what to eat, and nothing is written", async () => {
    const b = fake();
    await b.seat.do("open");
    const r = await b.seat.say(READY[1][1]);
    expect(r.state.check.lines).toEqual([]);
    expect(r.state.missing).toBeString();
    expect(r.say.toLowerCase()).toContain(r.state.missing.split(" ").at(-1).toLowerCase());
    expect(r.state.judge.beat).toBe(2);
  });

  test("«my kid's spaghetti» is what THEY ate: nobody else sits at this seat", async () => {
    const g = gateway({ chat: [eat({ lines: [{ who: "kid", what: "two forkfuls of my kid's spaghetti", food: "bagel", amount: 40, unit: "g" }], say: "Kid's plate." })] });
    const b = browser(kitchen({ env: g.env, fetch: g.fake }).app);
    await b.seat.do("open");
    const r = await b.seat.say(READY[1][0]);
    expect(r.state.check.lines.map((l: any) => l.who)).toEqual(["you"]);
    expect(r.state.tally.strokes).toBe(1);
    expect(r.state.missing).toBeString();
    expect(r.say.toLowerCase()).toContain(r.state.missing.split(" ").at(-1).toLowerCase());
  });

  test("talk that is no food stays on its beat, and the fridge stays open", async () => {
    const b = fake();
    await b.seat.do("open");
    expect((await b.seat.say("what do I need?")).state.judge.beat).toBe(1);
    await b.seat.do("skip");
    await b.seat.do("four");
    const empty = await b.seat.say("I've got nothing in there");
    expect(empty.state.judge.beat).toBe(3);
    expect(empty.state.fridge).toBe(true);
    const plate = await b.seat.say("Cheddar and crackers");
    expect(plate.state.judge.beat).toBe(4);
  });

  test("every beat can be skipped to the end", async () => {
    const b = fake();
    await b.seat.do("open");
    expect((await b.seat.do("skip")).state.judge.beat).toBe(2);
    const three = await b.seat.do("skip");
    expect([three.state.judge.beat, three.say, three.state.fridge, three.state.clock]).toEqual([3, JUDGE.fridge, true, "16:00"]);
    const four = await b.seat.do("skip");
    expect([four.state.judge.beat, four.say]).toEqual([4, JUDGE.rid]);
    expect(four.state.nudge.buttons).toEqual(["ate", "later", "off"]);
    expect((await b.seat.do("skip")).state.judge.beat).toBe(5);
  });

  test("each of the three answers really happens, typed as well as tapped", async () => {
    for (const [what, check] of [["ate", (s: any) => s.nudge === undefined], ["off", (s: any) => s.nudge.off === true]] as const) {
      const b = fake();
      await b.seat.do("open");
      for (let i = 0; i < 3; i++) await b.seat.do("skip");
      const r = await b.seat.nudge(what);
      expect(check(r.state)).toBe(true);
      expect(r.state.judge.beat).toBe(5);
    }
    const b = fake();
    await b.seat.do("open");
    for (let i = 0; i < 3; i++) await b.seat.do("skip");
    expect((await b.seat.say("ten more minutes")).state.judge.beat).toBe(5);
  });

  test("a reload comes back to the same beat; «Again» starts clean", async () => {
    const b = fake();
    await b.seat.do("open");
    await b.seat.say(READY[1][0]);
    const back = await b.seat.do("open");
    expect(back.state.judge.beat).toBe(2);
    expect(back.state.check.lines.length).toBeGreaterThan(0);
    const again = await b.seat.do("again");
    expect([again.state.judge.beat, again.state.clock, again.say]).toEqual([1, "14:00", JUDGE.start]);
    expect(again.state.check.lines).toEqual([]);
    expect(again.state.tally.strokes).toBe(0);
    expect(again.state.nudge).toBeUndefined();
    expect(again.state.missing).toBeNull();
  });

  test("the next day it starts from the first beat", async () => {
    const { app, clock } = kitchen();
    const b = browser(app);
    await b.seat.do("open");
    await b.seat.say(READY[1][0]);
    clock.ms = NOON + 86400_000;
    const r = await b.seat.do("open");
    expect(r.state.judge.beat).toBe(1);
    expect(r.state.check.lines).toEqual([]);
  });
});

describe("its own seat", () => {
  test("the visitor's own check is not read, changed or wiped", async () => {
    const b = fake();
    await b.own.say("two eggs and toast");
    const before = (await b.own.state()).check;
    const open = await b.seat.do("open");
    expect(open.check).toBeUndefined();
    expect(open.state.check.lines).toEqual([]);
    await b.seat.say(READY[1][0]);
    await b.seat.do("four");
    await b.seat.say(READY[3][0]);
    await b.seat.nudge("off");
    await b.seat.do("again");
    const after = await b.own.state();
    expect(after.check).toEqual(before);
    expect(after.clock).toBe("12:00");
    expect(after.judge).toBeUndefined();
    expect(after.nudge).toBeUndefined();
  });

  test("no table and no wipe from the tour: refused, and nothing is written on either row", async () => {
    const { app } = kitchen();
    const b = browser(app);
    const table = (allergies: string[]) => ({ name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }], allergies });
    await b.own.profile(table(["peanuts"]));
    await b.own.say("two eggs and toast");
    const kept = () => {
      const v = app.peek(b.jar.get("billy")!)!;
      return JSON.stringify([v.profile, v.lines]);
    };
    const before = kept();
    expect(before).toContain("peanuts");
    expect(app.peek(b.jar.get("billy")!)!.lines.length).toBeGreaterThan(0);

    const tried = async () => {
      const rows = () => JSON.stringify([...b.jar].map(([, id]) => app.peek(id)));
      const were = rows(), cookies = JSON.stringify([...b.jar]);
      for (const r of [await b.seat.profile(table([])), await b.seat.reset()]) {
        expect([r.status, r.error]).toEqual([409, "on tour"]);
        expect(r.say.length).toBeLessThan(80);
      }
      expect(rows()).toBe(were);
      expect(JSON.stringify([...b.jar])).toBe(cookies);
    };
    await tried(); // before there is a seat
    await b.seat.do("open");
    await tried();
    await b.seat.say(READY[1][0]);
    await tried();
    await b.seat.do("four");
    await b.seat.say(READY[3][0]);
    await tried();
    await b.seat.nudge("off");
    await tried();
    expect(kept()).toBe(before);

    // Off the tour both still work.
    expect((await b.own.profile(table(["shrimp"]))).status).toBe(200);
    expect(app.peek(b.jar.get("billy")!)!.profile!.allergies).toEqual(["shrimp"]);
    const old = b.jar.get("billy")!;
    expect((await b.own.reset()).status).toBe(200);
    expect(app.peek(old)).toBeNull();
  });

  test("the path's route is only for the seat", async () => {
    const { app } = kitchen();
    const res = await app.handle(new Request("http://billy.test/api/judge", { method: "POST", body: "{\"do\":\"again\"}" }));
    expect(res.status).toBe(404);
  });

  test("a seat belongs to the browser that opened it, and a wipe takes it too", async () => {
    const { app } = kitchen();
    const a = browser(app), other = browser(app);
    await a.seat.do("open");
    await a.seat.say(READY[1][0]);
    const theirs = a.jar.get("billy-judge")!;
    await other.own.state();
    other.jar.set("billy-judge", theirs);
    expect((await other.seat.do("open")).state.check.lines).toEqual([]);
    expect(other.jar.get("billy-judge")).not.toBe(theirs);
    expect(app.peek(theirs)!.lines.length).toBeGreaterThan(0);
    await a.own.reset();
    expect(app.peek(theirs)).toBeNull();
  });

  test("the Sprite's clock leaves the seat alone", async () => {
    const { app, clock } = kitchen();
    const b = browser(app);
    await b.seat.do("open");
    await b.seat.do("skip");
    await b.seat.do("four");
    clock.ms = NOON + 5 * 3600_000;
    app.tick();
    expect(app.peek(b.jar.get("billy-judge")!)!.dinner).toBeNull();
  });
});

describe("money and a dead brain", () => {
  const play = async (b: ReturnType<typeof browser>) => {
    const out = [await b.seat.do("open"), await b.seat.say(READY[1][0]), await b.seat.do("four"), await b.seat.say(READY[3][0]), await b.seat.nudge("later")];
    expect(out.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(out.map((r) => r.state.judge.beat)).toEqual([1, 2, 3, 4, 5]);
    return out;
  };

  test("with the brain down it still runs to the end", async () => {
    const g = gateway({ chatFails: true });
    await play(browser(kitchen({ env: g.env, fetch: g.fake }).app));
  });

  test("the fixed lines are bought once, whoever plays", async () => {
    const g = gateway({ chatFails: true });
    const { app } = kitchen({ env: g.env, fetch: g.fake });
    const first = browser(app), second = browser(app);
    await first.seat.do("open");
    await second.seat.do("open");
    await first.seat.do("again");
    await first.seat.do("skip");
    await first.seat.do("four");
    await second.seat.do("skip");
    const r = await second.seat.do("four");
    expect(r.speech).toBeString();
    expect(g.calls.filter((c) => c.path.includes("text-to-speech"))).toHaveLength(2);
  });

  test("its lines count in the visitor's own daily limits, not a fresh set", async () => {
    const g = gateway({ chatFails: true });
    const path = join(mkdtempSync(join(tmpdir(), "judge-")), "billy.db");
    const b = browser(kitchen({ env: g.env, fetch: g.fake, db: path }).app);
    await play(b);
    await b.seat.say("a bagel"); // their own words: the ready ones ask no brain
    const db = new Database(path);
    for (const table of ["turns", "thoughts", "visitor_credits"]) {
      const who = db.query(`SELECT DISTINCT visitor FROM ${table}`).all() as { visitor: string }[];
      expect([table, who.map((r) => r.visitor)]).toEqual([table, [b.jar.get("billy")!]]);
    }
  });
});

describe("the page", () => {
  test("only somebody new is offered it", () => {
    const fresh = { profile: null, check: { lines: [] }, yesterday: null, days: 1 };
    expect(isNew(fresh)).toBe(true);
    for (const over of [{ profile: {} }, { check: { lines: [{}] } }, { yesterday: {} }, { days: 2 }]) expect(isNew({ ...fresh, ...over })).toBe(false);
    expect(isNew(null)).toBe(false);
    expect(isNew(fresh, true)).toBe(false); // they have met him, and kept him
  });

  test("while the tour is on, the sheet, My table and Wipe stay shut", async () => {
    const js = await Bun.file(new URL("../public/app.js", import.meta.url)).text();
    for (const head of ["const wipe = () => {", "function openTable(then, first) {", "function askAllergies(then) {"]) {
      const at = js.indexOf(head);
      expect(at).toBeGreaterThan(0);
      const first = js.slice(at + head.length).split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("//"));
      expect(first).toContain("tour?.on");
    }
  });

  test("no figure in anything he says or the strip says", () => {
    for (const line of [...Object.values(JUDGE), ...Object.values(HOW), ...Object.values(READY).flat()]) expect(line).not.toMatch(/\d/);
  });

  test("the button, the strip and the four punches are on the page", async () => {
    const { app } = kitchen();
    const html = await (await app.handle(new Request("http://billy.test/"))).text();
    expect(html).toContain("Meet Billy: 90 seconds");
    expect(html).toContain('id="gc-tour"');
    expect(html.match(/data-punch="/g)).toHaveLength(4);
    expect(html).toContain(">Skip<");
  });
});
