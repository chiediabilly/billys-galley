import { describe, expect, test } from "bun:test";
import { kitchen, visitor, gateway, eat } from "./helpers";

const profile = {
  name: "Sam",
  table: [{ name: "Sam", kind: "me", nevers: [] }, { name: "Jo", kind: "kid", nevers: ["fish"] }],
  plates: ["mac and cheese", "fish tacos", "pad thai", "burgers", "chicken and rice"],
  allergies: ["dairy", "peanuts"],
  nevers: [],
  tz: "UTC",
};

async function seated(app = kitchen().app) {
  const v = visitor(app);
  await v.post("/api/profile", { profile });
  return v;
}

describe("profile", () => {
  test("is filled in with defaults and me comes first", async () => {
    const v = visitor(kitchen().app);
    const { body } = await v.post("/api/profile", { profile: { name: "Sam" } });
    expect(body.profile).toMatchObject({
      name: "Sam", table: [{ name: "Sam", kind: "me", nevers: [] }],
      loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz: "UTC",
    });
  });

  test("junk is refused", async () => {
    const v = visitor(kitchen().app);
    const r = await v.post("/api/profile", { profile: "hi" });
    expect(r.status).toBe(400);
    expect(r.body.say).toBeString();
  });
});

describe("the bell", () => {
  test("before 15:30 it is the missed meal", async () => {
    const v = await seated();
    const { body } = await v.post("/api/bell", { at: "13:00" });
    expect(body.kind).toBe("missed");
    expect(body.state.clock).toBe("13:00");
    expect(body.say).toContain("eat");
  });

  test("after, it is dinner for the table, never an allergy or a never", async () => {
    const v = await seated();
    const { body } = await v.post("/api/bell", { at: "16:00" });
    expect(body.kind).toBe("dinner");
    expect(body.state.dinner.for).toBe(2);
    expect(["burgers", "chicken and rice"]).toContain(body.state.dinner.plate);
    expect(body.state.dinner.pull).toBeString();
    expect(body.state.dinner.because).toBeString();
    expect(body.state.dinner.crossed).toBeNull();
  });

  test("«nah, chicken and rice» crosses out the old plate", async () => {
    const v = await seated();
    const first = (await v.post("/api/bell", { at: "16:00" })).body.state.dinner.plate;
    const other = "tacos"; // the burger buns have milk in them, and this table has a dairy allergy
    const { body } = await v.say(`Nah, ${other}`);
    expect(body.state.dinner).toMatchObject({ plate: other, crossed: first });
    expect(body.state.check.lines).toEqual([]);
  });

  test("he will not swap to something on the never list", async () => {
    const v = await seated();
    const first = (await v.post("/api/bell", { at: "16:00" })).body.state.dinner.plate;
    const { body } = await v.say("nah, mac and cheese");
    expect(body.state.dinner.plate).toBe(first);
  });

  test("with nothing safe on the plates he picks a safe stand-in", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", { profile: { ...profile, plates: ["pad thai"] } });
    const { body } = await v.post("/api/bell", { at: "17:00" });
    expect(body.state.dinner.plate).not.toBe("pad thai");
  });

  test("a new allergy drops an unsafe dinner", async () => {
    const v = visitor(kitchen().app);
    await v.post("/api/profile", { profile: { ...profile, plates: ["burgers"], allergies: [] } });
    await v.post("/api/bell", { at: "16:00" });
    const { body } = await v.post("/api/profile", { profile: { ...profile, plates: ["burgers"], allergies: ["beef"] } });
    expect(body.dinner).toBeNull();
  });

  test("a bad time is refused; with none it uses the clock", async () => {
    const v = await seated();
    expect((await v.post("/api/bell", { at: "99:00" })).status).toBe(400);
    expect((await v.post("/api/bell", {})).body.kind).toBe("missed");
  });

  test("nothing is waiting when nothing is due", async () => {
    const k = kitchen();
    k.clock.ms -= 2 * 3600_000; // 10:00
    const v = await seated(k.app);
    expect((await v.send("/api/bell")).body).toBeNull();
  });

  test("with the gateway the bell is spoken", async () => {
    const g = gateway({ chat: [eat()] });
    const v = await seated(kitchen({ env: g.env, fetch: g.fake }).app);
    const { body } = await v.post("/api/bell", { at: "16:00" });
    expect(body.speech).toBeString();
    expect(g.calls.map((c) => c.path)).toEqual([expect.stringContaining("/v1/text-to-speech/")]);
    expect(g.calls[0]!.body.text.replace("[gravelly, raspy, talking fast]", "").replace("[gravelly, raspy]", "").length).toBeLessThan(160);
  });
});
