import { expect, test } from "bun:test";
import { emptyFridge, thingsSeen } from "../lib/fridge";
import { LINES } from "../lib/billy";
import { kitchen, visitor, unled } from "./helpers";

test("an empty fridge, however they put it", () => {
  for (const t of ["nothing", "I've got nothing", "I have got nothing", "I have nothing", "and I got nothing", "we've got nothing in there", "there isn't anything", "I don't have anything to eat", "there's no food left", "it is empty"])
    expect([t, emptyFridge(t)]).toEqual([t, true]);
  for (const t of ["nothing but ham", "I have ham", "not much, an egg", "I don't have anything but eggs"]) expect([t, emptyFridge(t)]).toEqual([t, false]);
});
test("nothing is never served on a plate", async () => {
  expect(thingsSeen("nothing, an egg")).toEqual(["egg"]);
  const r = (await visitor(kitchen().app).post("/api/talk", { text: "I am at the fridge and I have got nothing" })).body;
  expect(unled(r.say)).toBe(LINES.nothingThere);
  expect(r.state.check.lines).toHaveLength(0);
});
