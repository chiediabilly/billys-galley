// The sign: its words, and its small print held to what the code does.
import { describe, expect, test } from "bun:test";
import { KEEP_DAYS, VISITOR_DAYS } from "../lib/store";
import { ALLERGY_LINE, INTRO, LUNCH, NOTICE, SERIOUS, SMALL_PRINT } from "../public/sign.js";

const read = (path: string) => Bun.file(new URL(`../${path}`, import.meta.url)).text();
const print = SMALL_PRINT.join(" ");

describe("the small print is true to the code", () => {
  test("its numbers are the code's", () => {
    expect(print).toContain(`until ${VISITOR_DAYS} days after your last visit`);
    expect(print).toContain(`saved for ${KEEP_DAYS} days`);
    expect(print).toContain(`for up to ${KEEP_DAYS + 1} days`);
    // and there is no other number in it
    expect(print.match(/\d+/g)!.map(Number).sort((a, b) => a - b)).toEqual([KEEP_DAYS, KEEP_DAYS + 1, VISITOR_DAYS].sort((a, b) => a - b));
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
