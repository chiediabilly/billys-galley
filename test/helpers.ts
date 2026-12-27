import { createApp } from "../server";

// How the files really begin: MP4 from Safari, WebM from the others.
const MP4 = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70];
export const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
export const NOON = Date.parse("2026-12-28T12:00:00Z");

export function kitchen(over: { env?: Record<string, string>; fetch?: typeof fetch; db?: string } = {}) {
  const clock = { ms: NOON };
  const app = createApp({
    env: over.env ?? { BILLY_FAKE: "1" },
    db: over.db ?? ":memory:",
    now: () => clock.ms,
    fetch: over.fetch,
  });
  return { app, clock };
}

export function visitor(app: ReturnType<typeof createApp>) {
  let cookie = "";
  async function send(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    const res = await app.handle(new Request("http://billy.test" + path, { ...init, headers }));
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    const body: any = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
    return { status: res.status, body, set };
  }
  const post = (path: string, data: unknown) =>
    send(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const record = (bytes = 1000, head: number[] = MP4) => {
    const data = new Uint8Array(bytes);
    data.set(head);
    const form = new FormData();
    form.append("audio", new File([data], "a"));
    return send("/api/talk", { method: "POST", body: form });
  };
  return { send, post, record, say: (text: string) => post("/api/talk", { text }), state: async () => (await send("/api/state")).body };
}

export type Call = { path: string; body: any };

// A stand-in for the gateway: records each request, answers with what the test lines up.
export function gateway(opts: { chat?: string[]; seconds?: number; heard?: string; ttsFails?: boolean; chatFails?: boolean; noSeconds?: boolean; usage?: object } = {}) {
  const calls: Call[] = [];
  const chat = [...(opts.chat ?? [])];
  const fake = (async (url: any, init: any) => {
    const path = new URL(String(url)).pathname;
    calls.push({ path, body: JSON.parse(init.body) });
    if (path.endsWith("/audio/transcriptions"))
      return Response.json({ text: opts.heard ?? "a bagel", usage: opts.noSeconds ? {} : { seconds: opts.seconds ?? 3 } });
    if (path.endsWith("/chat/completions") && opts.chatFails) return new Response("down", { status: 500 });
    if (path.endsWith("/chat/completions"))
      return Response.json({ usage: opts.usage, choices: [{ message: { content: chat.length > 1 ? chat.shift() : chat[0] } }] });
    if (opts.ttsFails) return new Response("no credit", { status: 402 });
    return new Response(new Uint8Array([73, 68, 51]));
  }) as typeof fetch;
  return { fake, calls, env: { BILLY_GATEWAY: "http://gw.test/v1" } };
}

export const eat = (over: object = {}) =>
  JSON.stringify({
    act: "eat",
    lines: [{ who: "you", what: "bagel", kcal: 312, protein: 11, carbs: 58, fat: 2 }],
    mood: "taking",
    say: "[shouting] One bagel. About three hundred. Sit down.",
    ...over,
  });
