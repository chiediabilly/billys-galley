// On the home screen of a real iPhone: no blur over the top, no strip under the dock.
import { describe, expect, test } from "bun:test";

const read = (name: string) => Bun.file(new URL(`../public/${name}`, import.meta.url)).text();
const HOME = "@media (display-mode: standalone) and (pointer: coarse)";
/** The rules for the installed app, and the rules for everybody. */
async function split(name: string) {
  const css = await read(name);
  const at = css.indexOf(HOME);
  expect(at).toBeGreaterThan(-1);
  const end = css.indexOf("\n}", at);
  return { home: css.slice(at, end), rest: css.slice(0, at) + css.slice(end) };
}

describe("the top", () => {
  test("no translucent status bar, the page still covers the screen", async () => {
    const html = await read("index.html");
    expect(html).not.toContain("apple-mobile-web-app-status-bar-style");
    expect(html).toContain("viewport-fit=cover");
  });

  test("the top inset belongs to the header, not the room", async () => {
    const { rest } = await split("app.css");
    expect(rest).toMatch(/\.gc-top \{[^}]*env\(safe-area-inset-top\)/);
    expect(rest).not.toMatch(/\n\.gc-room \{[^}]*env\(safe-area-inset-top\)/);
  });

  test("installed, the header is a solid sticky band and reads below the blur", async () => {
    const { home } = await split("app.css");
    const top = home.match(/\.gc-top \{[^}]*\}/)![0];
    expect(top).toContain("position: sticky");
    expect(top).toContain("top: 0");
    expect(top).toContain("background: var(--gc-room)");
    expect(top).toContain("min(env(safe-area-inset-top), 32px)");
    expect(home).not.toContain("backdrop-filter");
  });

  test("the overlay under My table adds no inset of its own, or the sticky header lands on the tickets", async () => {
    expect((await split("app.css")).home).toMatch(/\.gc-setup \{ padding-top: 0; \}/);
  });

  test("so do My table, the sheets, the chest and the picture", async () => {
    const { home } = await split("app.css");
    for (const name of [".gc-sheet", ".gc-chest::before", ".gc-picture"])
      expect(home).toMatch(new RegExp(`${name.replace(".", "\\.")} \\{[^}]*min\\(env\\(safe-area-inset-top\\), 32px\\)`));
    const setup = (await split("setup.css")).home;
    for (const name of [".su-top", ".su-veil"])
      expect(setup).toMatch(new RegExp(`\\${name} \\{[^}]*min\\(env\\(safe-area-inset-top\\), 32px\\)`));
  });
});

describe("the bottom", () => {
  test("installed, the page is the whole screen and the ground under the dock is its colour", async () => {
    const { home, rest } = await split("app.css");
    // 100vh where the page draws under the clock (an older icon), 100dvh where it starts below it (a new one).
    expect(home).toContain("html, body { height: min(100vh, calc(100dvh + 10 * env(safe-area-inset-top))); }");
    expect(home).not.toMatch(/height: 100vh/);
    expect(home).toMatch(/html \{[^}]*overflow: hidden[^}]*background: var\(--gc-room-2\)/);
    expect(rest).toContain("height: 100dvh"); // a Safari tab is as it was
  });
});
