// His own accounts: Claude's and ElevenLabs' own shapes, and each side working or failing alone.
import { describe, expect, test } from "bun:test";
import { createApp } from "../server";
import { LINES } from "../lib/billy";
import { eat, gateway, kitchen, visitor } from "./helpers";

const on = (opts: Parameters<typeof gateway>[0] = {}, env?: Record<string, string>) => {
  const g = gateway({ chat: [eat()], ...opts });
  return { g, v: visitor(kitchen({ env: env ?? g.env, fetch: g.fake }).app) };
};
const BRAIN = { BILLY_CLAUDE: "http://claude.test/v1/gateway/claude/abc/" };
const EARS = { BILLY_ELEVEN: "http://eleven.test/v1/gateway/custom_api/xyz" };

describe("the requests", () => {
  test("Claude: the Messages API, instructions apart, a placeholder key, no thinking", async () => {
    const { g, v } = on({}, BRAIN);
    await v.say("a bagel");
    const [call] = g.calls;
    expect(call!.url).toBe("http://claude.test/v1/gateway/claude/abc/v1/messages");
    expect(call!.headers.get("anthropic-version")).toBe("2026-10-21");
    expect(call!.headers.get("x-api-key")).toBe("placeholder");
    expect(call!.headers.get("authorization")).toBeNull();
    expect(call!.body).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 1200, thinking: { type: "disabled" } });
    expect(call!.body.system).toBeString();
    expect(call!.body.messages).toEqual([{ role: "user", content: "a bagel" }]);
  });

  test("ElevenLabs: a form to speech-to-text, JSON to text-to-speech, and no key of ours", async () => {
    const { g, v } = on();
    await v.record();
    const [stt, , tts] = g.calls;
    expect(stt!.url).toBe("http://eleven.test/v1/speech-to-text");
    expect(stt!.body).toMatchObject({ model_id: "scribe_v2", language_code: "en", tag_audio_events: "false" });
    expect(stt!.body.file.type).toBe("audio/mp4");
    expect(stt!.body.file.size).toBe(1000);
    expect(Object.keys(tts!.body).sort()).toEqual(["model_id", "text", "voice_settings"]);
    for (const c of [stt!, tts!]) {
      expect(c.headers.get("xi-api-key")).toBeNull();
      expect(c.headers.get("authorization")).toBeNull();
    }
  });

  test("only the text blocks of a reply are read", async () => {
    const fake = (async () => Response.json({ stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "{no}" }, { type: "text", text: eat() }] })) as unknown as typeof fetch;
    const { body } = await visitor(kitchen({ env: BRAIN, fetch: fake }).app).say("a bagel");
    expect(body.state.check.lines).toHaveLength(1);
  });
});

describe("Claude in, ElevenLabs missing", () => {
  test("typing gets the real brain and no voice", async () => {
    const { g, v } = on({}, BRAIN);
    const { body } = await v.say("a bagel");
    expect(g.calls.map((c) => c.path)).toEqual(["/v1/gateway/claude/abc/v1/messages"]);
    expect(body.speech).toBeNull();
    expect(body.state.check.lines[0]).toMatchObject({ what: "bagel", kcal: 300 });
  });

  test("the talk button is off, and a recording asks him to type without costing a turn", async () => {
    const { g, v } = on({}, BRAIN);
    expect((await v.state()).canTalk).toBe(false);
    for (let i = 0; i < 30; i++) {
      const r = await v.record();
      expect(r.status).toBe(200);
      expect(r.body.say).toBe(LINES.typeIt);
    }
    expect(g.calls).toHaveLength(0);
    await v.say("a bagel");
    expect(g.calls).toHaveLength(1);
  });
});

describe("ElevenLabs in, Claude missing", () => {
  test("he hears and speaks, with his ready lines for a brain", async () => {
    const { g, v } = on({ heard: "I'm having a bagel" }, EARS);
    const { body } = await v.record();
    expect(g.calls.map((c) => c.path.replace("/v1/gateway/custom_api/xyz", "").replace(/(speech\/).*/, "$1")))
      .toEqual(["/v1/speech-to-text", "/v1/text-to-speech/"]);
    expect(body.speech).toBeString();
    expect(body.state.check.lines).toHaveLength(1);
    expect(body.state.canTalk).toBe(true);
  });
});

describe("a refusal or a spent cap is a canned line, never a crash", () => {
  for (const [name, opts] of [
    ["Claude says no", { refuses: true }],
    ["400 at a spend limit", { chatFails: 400 }],
    ["402 billing", { chatFails: 402 }],
    ["429 spend cap", { chatFails: 429 }],
  ] as const) {
    test(name, async () => {
      const { g, v } = on(opts);
      const r = await v.say("a bagel");
      expect(r.status).toBe(200);
      expect(r.body.say).toBeString();
      expect(r.body.state.check.lines).toHaveLength(1);
      expect(g.calls.filter((c) => c.path === "/v1/messages")).toHaveLength(1); // not asked twice
    });
  }

  for (const status of [401, 429, 500]) {
    test(`hearing refused with ${status}`, async () => {
      const { g, v } = on({ sttFails: status });
      const r = await v.record();
      expect(r.status).toBe(200);
      expect(r.body.say).toBe(LINES.typeIt);
      expect(r.body.state.check.lines).toEqual([]);
      expect(g.calls).toHaveLength(1);
    });
  }
});

test("with neither account and no practice mode it says what to set", () => {
  expect(() => createApp({ env: {}, db: ":memory:" })).toThrow("BILLY_CLAUDE");
});
