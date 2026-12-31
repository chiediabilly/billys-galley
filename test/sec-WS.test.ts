// The first screen: who gets it, what it says, and that looking at it makes nothing.
import { describe, expect, test } from "bun:test";
import { firstVisit } from "../public/app.js";
import { JUDGE } from "../public/judge.js";
import { DEMO, FACTS, HELLO, START } from "../public/welcome.js";
import { kitchen } from "./helpers";

const read = (name: string) => Bun.file(new URL(`../public/${name}`, import.meta.url)).text();
const fresh = { profile: null, check: { lines: [] }, yesterday: null, days: 1 };

describe("who is welcomed", () => {
  test("a newcomer, and nobody who is set up or has a check now or yesterday", () => {
    expect(firstVisit(fresh, null, false)).toBe(true);
    for (const over of [{ profile: {} }, { check: { lines: [{}] } }, { yesterday: { lines: [{}] } }])
      expect(firstVisit({ ...fresh, ...over }, null, false)).toBe(false);
  });
  test("not again for somebody already let in", () => expect(firstVisit(fresh, "1", false)).toBe(false));
});

describe("what it says", () => {
  test("his line, the two buttons and one small line", () => {
    expect(HELLO).toBe(JUDGE.bye);
    expect(START).toBe("Start using Billy");
    expect(DEMO).toBe("Demo");
    for (const fact of [/AI/, /Allergies.*label/]) expect(FACTS).toMatch(fact);
    expect(FACTS.length).toBeLessThan(50);
    expect(`${HELLO} ${FACTS}`).not.toMatch(/\bsafe\b/i);
  });
  test("nothing the security policy would refuse", async () => {
    expect(await read("welcome.js")).not.toMatch(/innerHTML|style[=:"']|\.style\b/);
  });
});

describe("looking", () => {
  test("the files and the page's own questions leave no cookie, on both addresses", async () => {
    const { app } = kitchen();
    for (const path of ["/", "/?judge", "/welcome.js", "/api/state", "/api/fridge", "/api/push", "/api/bell"]) {
      const res = await app.handle(new Request("http://billy.test" + path));
      expect([path, res.status, res.headers.getSetCookie()]).toEqual([path, 200, []]);
    }
  });
});

describe("the ways through", () => {
  test("the address alone starts no demo", async () => {
    const js = await read("judge.js");
    expect(js).toContain("let on = asked && under();");
  });
  test("«Keep him» asks for their own table, after the tour's seat is gone", async () => {
    const app = await read("app.js");
    expect(app).toContain('keep: () => keep.set(SET_NEXT, "1")');
    expect(app).toContain("if (kept && setup) openTable(letIn, true);");
    const judge = await read("judge.js");
    expect(judge.slice(judge.indexOf('el.keep.addEventListener'))).toContain("location.replace(url)");
  });
});

describe("«Just feed me»", () => {
  test("their own answers so far, never the made-up family's", async () => {
    const setup = await read("setup.js");
    expect(setup).toContain("finish(profile || buildProfile(d))");
    const { buildProfile } = await import("../public/setup.js");
    const none = { name: "", me: [], goal: "feed", stools: [], plates: [], allergies: [], extraAllergy: "", nevers: [], extraNever: "", loud: "loud", checkAfterHours: 4, dinnerAt: "16:00" };
    expect(buildProfile(none)).toMatchObject({ name: "Stranger", allergies: [], nevers: [], table: [{ kind: "me" }] });
    expect(buildProfile({ ...none, extraAllergy: "eggs" }).allergies).toEqual(["eggs"]);
  });
});
