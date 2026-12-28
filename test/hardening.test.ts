// Words that are also built-in property names, one broken record, and the price of thinking.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server";
import { CREDITS_PER_CHAR, CREDITS_PER_SECOND, MONTH_CREDITS, PER_DAY, PER_VISITOR } from "../lib/caps";
import { kitchen, visitor, NOON } from "./helpers";

const WORDS = ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"];
const profile = {
  name: "constructor", table: [{ name: "toString", kind: "me", nevers: WORDS }],
  plates: ["Burgers", "constructor stew"], allergies: WORDS, nevers: WORDS, tz: "UTC",
};

describe("built-in names typed as words", () => {
  test("setup, talk and bell all answer", async () => {
    const v = visitor(kitchen().app);
    expect((await v.post("/api/profile", { profile })).status).toBe(200);
    for (const word of WORDS) {
      expect((await v.say(`a ${word}`)).status).toBe(200);
      expect((await v.say(`nah, ${word} stew`)).status).toBe(200);
    }
    const bell = await v.post("/api/bell", { at: "16:00" });
    expect(bell.status).toBe(200);
    expect(bell.body.say).toContain("I don't know «constructor»");
    expect(bell.body.state.dinner).toBeNull();
    expect((await v.say("nah, burgers")).status).toBe(200);
  });
});

describe("tick", () => {
  test("a broken record is logged without its content and the rest still get dinner", async () => {
    const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
    const seat = async () => {
      const v = visitor(kitchen({ db }).app);
      await v.post("/api/profile", { profile: { ...profile, allergies: [] } });
      return v;
    };
    const raw = new Database(db, { create: true });
    await seat();
    raw.run("INSERT INTO visitors VALUES ('bad', ?, ?)", [NOON, '{"secretname": Robin']);
    const good = await seat();
    const logged: string[] = [];
    const error = console.error;
    console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
    try {
      const app = createApp({ env: { BILLY_FAKE: "1" }, db, now: () => NOON + 4 * 3600_000 });
      expect(app.tick()).toEqual({ dinner: 2 });
    } finally {
      console.error = error;
    }
    expect(logged).toHaveLength(1);
    expect(logged[0]).not.toMatch(/robin|secretname/i);
    expect((await good.state()).dinner.plate).toBe("Burgers");
  });
});

test("the limits are the ones that were set", () => {
  expect([PER_VISITOR, PER_DAY, MONTH_CREDITS, CREDITS_PER_CHAR, CREDITS_PER_SECOND]).toEqual([60, 1000, 18_000, 0.2, 5.5]);
});
