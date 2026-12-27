// Hands-free: one tap to start, stops by itself after a quiet stretch or at the cap.
import { describe, expect, test } from "bun:test";
import { QUIET_MS, isTap, quietEar } from "../public/app.js";

// Feeds one loudness every 100 ms and says when it asked to stop.
function stopsAt(levels: number[]) {
  const ear = quietEar();
  const i = levels.findIndex((level, n) => ear(level, n * 100));
  return i < 0 ? null : i * 100;
}
const for_ = (level: number, ms: number) => Array<number>(ms / 100).fill(level);

describe("the ear", () => {
  test("about 1.2 s of quiet after talking stops it", () => {
    expect(QUIET_MS).toBe(1200);
    expect(stopsAt([...for_(0.02, 300), ...for_(0.5, 1000), ...for_(0.02, 3000)])).toBe(1200 + QUIET_MS);
  });

  test("a short breath does not", () => {
    expect(stopsAt([...for_(0.02, 300), ...for_(0.5, 500), ...for_(0.02, 900), ...for_(0.5, 500)])).toBeNull();
  });

  test("quiet before the first word does not: the cap is for that", () => {
    expect(stopsAt(for_(0.02, 6000))).toBeNull();
  });

  test("talking from the first instant still counts", () => {
    expect(stopsAt([...for_(0.5, 1000), ...for_(0.02, 3000)])).toBe(900 + QUIET_MS);
  });

  test("a noisy kitchen: quiet is quiet against its own noise", () => {
    expect(stopsAt([...for_(0.15, 500), ...for_(0.7, 1000), ...for_(0.15, 3000)])).toBe(1400 + QUIET_MS);
  });
});

test("a tap is a short press that did not slide away", () => {
  expect(isTap(120, 0)).toBe(true);
  expect(isTap(600, 0)).toBe(false); // that was holding, and holding still works
  expect(isTap(120, 200)).toBe(false);
});

test("the switch is on the page", async () => {
  const html = await Bun.file(new URL("../public/index.html", import.meta.url)).text();
  expect(html).toMatch(/id="gc-free"[^>]*role="switch"/);
});
