import { expect, test } from "bun:test";
import { DEEP, PACE, quicken } from "../public/voice.js";
import { voiceLine } from "../lib/billy";

const RATE = 44100;
const tone = (hz: number, s: number) => Float32Array.from({ length: RATE * s }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE) * 0.5);
const crossings = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1]! < 0 && x[i]! >= 0) n++; return n / (x.length / RATE); };

test("sooner, and not a semitone higher", () => {
  const out = quicken(tone(110, 3), RATE);
  expect(out.length / RATE).toBeGreaterThan(3 / PACE - 0.06);
  expect(out.length / RATE).toBeLessThan(3 / PACE + 0.06);
  expect(Math.abs(crossings(out) - 110)).toBeLessThan(2);
  expect(out.every((x: number) => Math.abs(x) <= 0.75)).toBe(true);
});
test("deeper, and the pace stays", () => {
  const out = quicken(tone(110, 3), RATE, PACE / DEEP);
  expect(Math.abs(out.length / RATE / DEEP - 3 / PACE)).toBeLessThan(0.07);
  expect(Math.abs(crossings(out) * DEEP - 110 * DEEP)).toBeLessThan(2);
});
test("a scrap of sound is left alone", () => expect(quicken(tone(110, 0.05), RATE)).toHaveLength(2205));
test("always gravelly, never rushed when he goes quiet", () => {
  expect(voiceLine("Eat.", "fired").spoken).toBe("[shouting][gravelly, raspy, talking fast] Eat.");
  expect(voiceLine("Sit a minute.", "soft").spoken).toBe("[softly][gravelly, raspy] Sit a minute.");
});
