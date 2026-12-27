// How long a recording is, read from the file before anybody is paid to hear it.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordingSeconds } from "../lib/length";
import { LINES } from "../lib/billy";
import { mp4, wav, webm } from "./audio";
import { eat, gateway, kitchen, visitor, NOON } from "./helpers";

const DIR = join(import.meta.dir, "recordings");
const file = (name: string) => new Uint8Array(readFileSync(join(DIR, name)));
const real = readdirSync(DIR).filter((n) => !n.startsWith("long-") && !n.endsWith(".ogg"));

describe("real recordings pass, with about their length", () => {
  // Recorded on this Mac by Chrome and by WebKit (Safari's engine). The Ogg files are kept to show they are refused.
  for (const name of real) {
    test(name, () => {
      const said = Number(name.match(/(\d+)s\./)![1]);
      const got = recordingSeconds(file(name))!;
      expect(got).toBeGreaterThan(said * 0.85);
      expect(got).toBeLessThan(said * 1.1 + 0.2);
    });
  }
});

describe("a minute squeezed small is still a minute", () => {
  for (const name of ["long-60s.webm", "long-60s.mp4", "long-60s-frag.mp4"]) {
    test(name, () => {
      expect(file(name).length).toBeLessThan(400 * 1024);
      expect(recordingSeconds(file(name))!).toBeGreaterThan(59);
    });
  }
  test("only what a browser records is read: no WAV, no Ogg", () => {
    expect(recordingSeconds(wav(1))).toBeNull();
    expect(recordingSeconds(file("long-60s.ogg"))).toBeNull();
    expect(recordingSeconds(file("ffmpeg-opus-3s.ogg"))).toBeNull();
  });
});

describe("what the container claims is not believed", () => {
  test("WebM with every packet stamped zero: the packets are counted", () => {
    expect(recordingSeconds(webm({ packets: 3000, stamp: () => 0 }))!).toBeCloseTo(60, 1);
  });
  test("WebM with few packets far apart: the clock is counted", () => {
    expect(recordingSeconds(webm({ packets: 3, stamp: (i) => i * 10_000 }))!).toBeGreaterThan(20);
  });
  test("MP4 whose tables say each frame lasts nothing: the frames are counted", () => {
    expect(recordingSeconds(mp4({ frames: 2813, delta: 1 }))!).toBeCloseTo(60, 0);
  });
  test("MP4 with sound its tables do not mention is unreadable", () => {
    expect(recordingSeconds(mp4({ hidden: 100_000 }))).toBeNull();
  });
});

describe("unreadable is nothing", () => {
  const cases: [string, Uint8Array][] = [
    ["noise", new Uint8Array(1000).fill(7)],
    ["an MP4 header and zeros", new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...new Array(900).fill(0)])],
    ["a WebM header and zeros", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(900).fill(0)])],
    ["an MP3", new Uint8Array([0x49, 0x44, 0x33, ...new Array(900).fill(0)])],
    ["a cut WebM", webm().slice(0, -2)],
    ["WebM that is not Opus", webm({ codec: "A_VORBIS" })],
    ["compressed WAV", wav(1, 8000, 0x11)],
    ["nothing", new Uint8Array(0)],
  ];
  for (const [name, data] of cases) test(name, () => expect(recordingSeconds(data)).toBeNull());
});

function counted(env: Record<string, string> = {}, seconds = 3) {
  const g = gateway({ chat: [eat()], seconds });
  const db = join(mkdtempSync(join(tmpdir(), "billy-")), "billy.db");
  const k = kitchen({ env: { ...g.env, ...env }, fetch: g.fake, db });
  const used = () => (new Database(db).query("SELECT COALESCE(SUM(used), 0) AS n FROM credits").get() as { n: number }).n;
  return { ...k, g, db, used, v: visitor(k.app) };
}
const upload = (v: ReturnType<typeof visitor>, data: Uint8Array) => {
  const form = new FormData();
  form.append("audio", new File([data], "a"));
  return v.send("/api/talk", { method: "POST", body: form });
};

describe("before anybody is paid", () => {
  for (const [name, data, status, say] of [
    ["a minute", file("long-60s.webm"), 413, LINES.tooBig],
    ["an unreadable one", new Uint8Array(1000).fill(7), 400, LINES.garbled],
  ] as const) {
    test(`${name} is refused: nothing bought, nothing counted`, async () => {
      const c = counted();
      const r = await upload(c.v, data);
      expect([r.status, r.body.say]).toEqual([status, say]);
      expect(c.g.calls).toHaveLength(0);
      expect(c.used()).toBe(0);
    });
  }
  test("every real recording reaches his ears", async () => {
    for (const name of real) {
      const c = counted();
      expect((await upload(c.v, file(name))).status).toBe(200);
      expect(c.g.calls[0]!.path).toBe("/v1/speech-to-text");
    }
  });
});

describe("one visitor's voice for one day", () => {
  const spend = (db: string, used: number) => new Database(db).run("UPDATE visitor_credits SET used = ?", [used]);
  const bought = (c: ReturnType<typeof counted>) => c.g.calls.filter((x) => !x.path.endsWith("/v1/messages")).length;

  test("hearing and speaking both count", async () => {
    const c = counted();
    await upload(c.v, file("chrome-opus-2s.webm"));
    const mine = (new Database(c.db).query("SELECT used FROM visitor_credits").get() as { used: number }).used;
    expect(mine).toBeCloseTo(c.used(), 5);
    expect(mine).toBeGreaterThan(3 * 5.5);
  });

  test("past 1,500 he answers in writing; others and tomorrow are untouched; Wipe does not reset it", async () => {
    const c = counted();
    expect((await c.v.say("a bagel")).body.speech).toBeString();
    spend(c.db, 1499);
    const before = bought(c);
    const typed = (await c.v.say("a burger")).body;
    expect(typed.speech).toBeNull();
    expect(typed.say).toBeString();
    expect(typed.state.canTalk).toBe(false);
    expect((await upload(c.v, mp4())).body.say).toBe(LINES.typeIt);
    await c.v.post("/api/reset", {});
    expect((await c.v.state()).canTalk).toBe(false);
    expect(bought(c)).toBe(before);
    expect((await visitor(c.app).say("a bagel")).body.state.canTalk).toBe(true);
    c.clock.ms = NOON + 86400_000;
    expect((await c.v.state()).canTalk).toBe(true);
  });

  test("the limit can be set", async () => {
    const c = counted({ BILLY_VISITOR_CREDITS: "0" });
    expect((await c.v.say("a bagel")).body.speech).toBeNull();
    expect(bought(c)).toBe(0);
  });
});
