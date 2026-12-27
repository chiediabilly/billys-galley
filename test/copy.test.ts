// Same as yesterday: the carbon copy, ticked line by line, and taken back with one undo.
import { describe, expect, test } from "bun:test";
import { LINES } from "../lib/billy";
import { checkHTML, copySheetHTML } from "../public/check.js";
import { kitchen, visitor } from "./helpers";

const DAY = 86400_000;
const sat = () => { const k = kitchen(); return { ...k, v: visitor(k.app) }; };

async function twoDays() {
  const s = sat();
  await s.v.say("a bagel");
  await s.v.say("a burger");
  s.clock.ms += DAY;
  return s;
}

describe("same as yesterday", () => {
  for (const said of ["Same as yesterday", "the usual, please", "I'll have the usual"]) {
    test(`«${said}» opens yesterday's copy and writes nothing`, async () => {
      const { v } = await twoDays();
      const out = (await v.say(said)).body;
      expect(out.open).toBe("copy");
      expect(out.state.check.lines).toHaveLength(0);
      expect(out.state.yesterday.lines).toHaveLength(2);
    });
  }

  test("no yesterday: he says so", async () => {
    const { v } = sat();
    const out = (await v.say("the usual")).body;
    expect(out.say).toBe(LINES.noYesterday);
    expect(out.open).toBeUndefined();
    expect((await v.post("/api/copy", { ids: [1] })).body.say).toBe(LINES.noYesterday);
  });

  test("«the usual plus a banana» is food, not a copy", async () => {
    const out = (await sat().v.say("the usual plus a banana")).body;
    expect(out.open).toBeUndefined();
    expect(out.state.check.lines).toHaveLength(1);
  });

  test("only the ticked lines are copied, once, with their numbers, and undo takes them back", async () => {
    const { v } = await twoDays();
    const [bagel] = (await v.state()).yesterday.lines;
    const out = (await v.post("/api/copy", { ids: [bagel.id] })).body;
    expect(out.state.check.lines.map((l: any) => [l.what, l.kcal, l.was])).toEqual([["a bagel", 350, null]]);
    expect(out.state.check.lines[0].id).not.toBe(bagel.id);
    expect(out.state.canUndo).toBe(true);
    expect((await v.post("/api/copy", { ids: [bagel.id] })).body.state.check.lines).toHaveLength(1);
    const back = (await v.post("/api/undo", {})).body;
    expect(back.state.check.lines).toHaveLength(0);
    expect(back.state.canUndo).toBeFalsy();
  });

  test("something said afterwards is never taken back by undo", async () => {
    const { v } = await twoDays();
    await v.post("/api/copy", { ids: (await v.state()).yesterday.lines.map((l: any) => l.id) });
    await v.say("a salad");
    expect((await v.post("/api/undo", {})).body.state.check.lines).toHaveLength(3);
  });

  test("the sheet comes with every line ticked and no markup from the food's name", () => {
    const html = copySheetHTML({ lines: [{ id: 3, what: "<b>eggs</b>", kcal: 150, who: "you" }] });
    expect(html).toContain('value="3" checked');
    expect(html).toContain("&lt;b&gt;eggs");
    expect(html).toContain("Copy it");
  });
});
