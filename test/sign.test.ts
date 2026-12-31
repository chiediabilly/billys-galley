// The sign: its words, and its small print held to what the code does.
import { describe, expect, test } from "bun:test";
import { BACKUP_DAYS, KEEP_DAYS, TIMINGS_KEPT, VISITOR_DAYS, openStore } from "../lib/store";
import { ALLERGY_LINE, INTRO, LUNCH, NOTICE, SERIOUS, SMALL_PRINT } from "../public/sign.js";

const read = (path: string) => Bun.file(new URL(`../${path}`, import.meta.url)).text();
const print = SMALL_PRINT.join(" ");

describe("the small print is true to the code", () => {
  test("its numbers are the code's", () => {
    expect(print).toContain(`until ${VISITOR_DAYS} days after your last visit`);
    expect(print).toContain(`saved for ${KEEP_DAYS} days`);
    expect(print).toContain(`newest ${TIMINGS_KEPT} of everybody`);
    expect(print).toContain(`${VISITOR_DAYS} days after it was last used`);
    expect(print).toContain(`for up to ${KEEP_DAYS + 1} days`);
    expect(print).toContain(`within ${BACKUP_DAYS} days after a Wipe`);
    // and there is no other number in it
    expect(print.match(/\d+/g)!.map(Number).sort((a, b) => a - b)).toEqual([KEEP_DAYS, KEEP_DAYS + 1, VISITOR_DAYS, VISITOR_DAYS, TIMINGS_KEPT, BACKUP_DAYS].sort((a, b) => a - b));
  });

  test("the timing record is named, and is what the code keeps", () => {
    for (const words of ["how long an answer took", "milliseconds", "never what you said or ate", "Wipe erases yours"]) expect(print).toContain(words);
    const store = openStore(":memory:");
    const id = store.create(0);
    for (let at = 0; at <= TIMINGS_KEPT; at++) store.keepTiming(at, id, "type", 1, 1, 1);
    const columns = (store.db.query("PRAGMA table_info(timings)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(["at", "visitor", "kind", "words_ms", "sound_ms", "server_ms"]);
    const count = () => (store.db.query("SELECT COUNT(*) AS n FROM timings").get() as { n: number }).n;
    expect(count()).toBe(TIMINGS_KEPT);
    store.wipe(id);
    expect(count()).toBe(0);
  });

  test("both cookies are named, and the code sets no other", async () => {
    const server = await read("server.ts");
    const names = [...server.matchAll(/^const (?:COOKIE|SEAT) = "([^"]+)";/gm)].map((m) => m[1]!);
    expect(names).toEqual(["billy", "billy-judge"]);
    for (const name of names) expect(print).toContain(`“${name}”`);
    expect(server.match(/bake\((\w+),/g)).toEqual(["bake(COOKIE,", "bake(SEAT,"]);
    expect(server.match(/set-cookie/g)).toHaveLength(1);
    expect(server).toContain("Max-Age=${VISITOR_DAYS * 86400}");
  });

  test("what else is sent, remembered and left on the phone is said", () => {
    for (const words of ["who is a kid", "the time", "tonight's dinner", "time zone", "sounded low", "quiet hours", "Your own phone keeps", "not sent"]) expect(print).toContain(words);
  });

  test("it names who gets the words, and those are the models the code calls", async () => {
    const ai = await read("lib/ai.ts");
    for (const [name, model] of [["ElevenLabs", "eleven_v4_turbo"], ["Anthropic", "claude-haiku"]]) {
      expect(print).toContain(name!);
      expect(ai).toContain(model!);
    }
    // nobody else is in the code, so nobody else is named
    expect(print).not.toContain("OpenRouter");
    expect(ai).not.toMatch(/openrouter/i);
  });

  test("recordings are never written anywhere", async () => {
    expect(print).toContain("does not store your recordings");
    for (const file of ["server.ts", "lib/store.ts", "lib/ai.ts"]) expect(await read(file)).not.toMatch(/Bun\.write|writeFile|createWriteStream/);
  });
});

describe("the words", () => {
  test("the three serious lines stand alone, and lunch is not among them", () => {
    expect(NOTICE).toBe("NOTICE FROM THE MANAGEMENT");
    expect(SERIOUS).toHaveLength(3);
    expect(SERIOUS.join(" ")).not.toContain("listen to him");
    expect(INTRO).not.toContain("listen");
    expect(LUNCH).toContain("About lunch");
    expect(SERIOUS[1]!.toLowerCase()).toContain(ALLERGY_LINE.toLowerCase());
  });

  test("no clinical words anywhere on screen", async () => {
    for (const file of ["public/sign.js", "public/setup.js", "public/app.js", "public/index.html", "public/check.js", "server.ts", "lib/billy.ts"])
      expect(await read(file)).not.toMatch(/adhd|disorder|symptom/i);
  });

  test("it is hung up in all its places", async () => {
    const app = await read("public/app.js");
    for (const hook of ["showSign()", "forgetSign()", "tellAllergy(el.rail)"]) expect(app).toContain(hook);
    const setup = await read("public/setup.js");
    expect(setup.match(/allergyLine\(\)/g)).toHaveLength(2);
    expect(setup).toContain("noticeButton()");
    expect(await read("public/index.html")).toContain('href="sign.css"');
  });
});
