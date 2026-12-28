// The page's side of the messages: what is offered, and what the worker does with a push.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pushOffer } from "../public/app.js";
import { SMALL_PRINT } from "../public/sign.js";

const phone = { supported: true, ios: false, home: false, permission: "default", on: false };

describe("what the page offers", () => {
  test.each([
    [{}, "offer"],
    [{ on: true, permission: "granted" }, "on"],
    [{ on: false, permission: "granted" }, "offer"],
    [{ permission: "denied" }, "denied"],
    [{ on: true, permission: "denied" }, "denied"],
    [{ ios: true, supported: false }, "home"],
    [{ ios: true, home: true }, "offer"],
    [{ supported: false }, "none"],
  ])("%j is %s", (over, what) => expect(pushOffer({ ...phone, ...over })).toBe(what));
});

function worker() {
  const on: Record<string, (e: any) => void> = {};
  const shown: any[] = [], opened: string[] = [], told: any[] = [];
  let windows: any[] = [];
  const self = {
    addEventListener: (type: string, run: any) => (on[type] = run),
    skipWaiting: () => {},
    registration: { showNotification: async (title: string, options: any) => void shown.push({ title, ...options }) },
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (url: string) => void opened.push(url) },
  };
  new Function("self", readFileSync(join(import.meta.dir, "..", "public", "sw.js"), "utf8"))(self);
  const fire = async (type: string, event: object) => {
    let done: Promise<unknown> = Promise.resolve();
    on[type]!({ ...event, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  return { fire, shown, opened, told, open: () => (windows = [{ focus: async () => {}, postMessage: (m: any) => told.push(m) }]) };
}

describe("the worker", () => {
  test("every push is shown, even one it cannot read", async () => {
    const w = worker();
    await w.fire("push", { data: { json: () => ({ title: "Billy", body: "Eat." }) } });
    await w.fire("push", { data: { json: () => { throw new Error("junk"); } } });
    await w.fire("push", { data: null });
    expect(w.shown).toHaveLength(3);
    expect(w.shown[0]).toMatchObject({ title: "Billy", body: "Eat.", icon: "icon-192.png" });
    expect(w.shown[2].body.length).toBeGreaterThan(0);
  });

  test("a tap opens him, or brings him forward and tells him", async () => {
    const w = worker();
    const tap = () => w.fire("notificationclick", { notification: { close: () => {} } });
    await tap();
    expect(w.opened).toEqual(["/?call"]);
    w.open();
    await tap();
    expect(w.told).toEqual([{ billy: "call" }]);
    expect(w.opened).toHaveLength(1);
  });
});

test("the small print says where a message goes", () => {
  expect(SMALL_PRINT.join(" ")).toMatch(/messages.*Apple, Google, Mozilla or Microsoft.*cannot read.*Wipe/);
});
