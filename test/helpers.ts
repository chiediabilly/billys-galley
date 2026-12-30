import { join } from "node:path";
import { createApp } from "../server";
import { SYSTEM as BOOK } from "../lib/book";
import { mp4, webm } from "./audio";

// The older tests count from the small table; test/real.test.ts and test/house.test.ts use the real one.
const SMALL = join(import.meta.dir, "foods.fixture.json");

// Which of the two a test records.
const MP4 = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70];
export const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
export const NOON = Date.parse("2026-12-28T12:00:00Z");

export function kitchen(over: { env?: Record<string, string>; fetch?: typeof fetch; db?: string } = {}) {
  const clock = { ms: NOON };
  const app = createApp({
    env: { BILLY_FOODS: SMALL, ...(over.env ?? { BILLY_FAKE: "1" }) },
    db: over.db ?? ":memory:",
    now: () => clock.ms,
    fetch: over.fetch,
  });
  return { app, clock };
}

export function visitor(app: ReturnType<typeof createApp>) {
  let cookie = "";
  // The page is sent no figure. The tests of the count read them where they are kept, and put them back.
  function hidden(body: any) {
    const kept = app.peek(cookie.split("=")[1] ?? "");
    const state = body?.state ?? body;
    if (!kept || !state?.check) return;
    const all = [...kept.lines, ...kept.past.flatMap((d) => d.lines)];
    const fill = (l: any) => Object.assign(l, all.find((k) => k.id === l.id && k.at === l.at && k.what === l.what) ?? {});
    state.check.lines.forEach(fill);
    state.yesterday?.lines.forEach(fill);
    state.chest?.days.forEach((d: any) => d.lines.forEach(fill));
    state.check.totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const l of kept.lines) for (const k of ["kcal", "protein", "carbs", "fat"] as const) state.check.totals[k] += l[k] ?? 0;
    if (state.dinner && kept.dinner?.rough) state.dinner.rough = kept.dinner.rough;
  }
  async function send(path: string, init: RequestInit = {}, bare = false) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    const res = await app.handle(new Request("http://billy.test" + path, { ...init, headers }));
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    const body: any = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
    if (!bare) hidden(body);
    return { status: res.status, body, set };
  }
  const post = (path: string, data: unknown) =>
    send(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  // A second of sound in a file of exactly this size: MP4 as Safari records, or WebM.
  const record = (bytes = 1000, head: number[] = MP4) => {
    const data = head === WEBM ? webm() : mp4({ size: bytes });
    const form = new FormData();
    form.append("audio", new File([data], "a"));
    return send("/api/talk", { method: "POST", body: form });
  };
  // As the page gets it.
  const raw = (path: string, data: unknown) =>
    send(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }, true);
  return { id: () => cookie.split("=")[1] ?? "", send, raw, post, record, say: (text: string) => post("/api/talk", { text }), state: async () => (await send("/api/state")).body };
}

export type Asked = { check: { id: number; what: string; grams: number | null; kcal: number }[]; before: string[]; now: string; where?: string };
export type Call = { url: string; path: string; headers: Headers; body: any };

// A stand-in for both connectors: records each request, answers with what the test lines up.
export function gateway(opts: { chat?: string[]; seconds?: number; heard?: string; ttsFails?: boolean; chatFails?: boolean | number; sttFails?: number; refuses?: boolean; noSeconds?: boolean; usage?: object; book?: (asked: Asked) => unknown } = {}) {
  const calls: Call[] = [];
  const books: (Asked & { system: string })[] = []; // the calls to the book, apart from his own
  const chat = [...(opts.chat ?? [])];
  const fake = (async (url: any, init: any) => {
    const path = new URL(String(url)).pathname;
    const body = init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body);
    // The book (lib/book.ts) is its own call: not one of his, and with no stand-in book today's path counts.
    if (path.endsWith("/v1/messages") && body.system === BOOK) {
      const [, check, before, now, where] = String(body.messages[0].content).match(/^CHECK: (.*)\nSAID BEFORE: (.*)\nNOW: (.*?)(?:\nWHERE: (.*))?$/)!;
      const asked = { check: JSON.parse(check!), before: JSON.parse(before!), now: JSON.parse(now!), where };
      books.push({ ...asked, system: body.system });
      const out = (await opts.book?.(asked)) ?? {};
      if (out instanceof Response) return out;
      const text = typeof out === "string" ? out : JSON.stringify(out);
      return Response.json({ stop_reason: "end_turn", content: [{ type: "text", text }] });
    }
    calls.push({ url: String(url), path, headers: new Headers(init.headers), body });
    if (path.endsWith("/v1/speech-to-text")) {
      if (opts.sttFails) return new Response("quota_exceeded", { status: opts.sttFails });
      return Response.json({ text: opts.heard ?? "a bagel", ...(opts.noSeconds ? {} : { audio_duration_secs: opts.seconds ?? 3 }) });
    }
    if (path.endsWith("/v1/messages")) {
      if (opts.chatFails) return new Response("down", { status: opts.chatFails === true ? 500 : opts.chatFails });
      if (opts.refuses) return Response.json({ stop_reason: "refusal", content: [], usage: opts.usage });
      return Response.json({ stop_reason: "end_turn", usage: opts.usage, content: [{ type: "text", text: measured(chat.length > 1 ? chat.shift() : chat[0]) }] });
    }
    if (opts.ttsFails) return new Response("no credit", { status: 402 });
    return new Response(new Uint8Array([73, 68, 51]));
  }) as typeof fetch;
  return { fake, calls, books, env: { BILLY_CLAUDE: "http://claude.test", BILLY_ELEVEN: "http://eleven.test" } };
}

// A test that writes `kcal` on a stand-in line means «count this much»: it is turned into that many grams of the
// table's «measured» (100 kcal for 100 g), and `kcal: null` means «not in the table». The code never reads a kcal from the model; test/foods.test.ts holds that.
function measured(raw: string | undefined) {
  try {
    const answer = JSON.parse(raw!);
    answer.lines = answer.lines.map((l: any) => {
      if (l.food !== undefined || l.kcal === undefined) return l;
      return l.kcal === null ? { ...l, food: "unlisted" } : { ...l, food: "measured", amount: l.kcal || 0.001, unit: "g" };
    });
    return JSON.stringify(answer);
  } catch {
    return raw;
  }
}

export const eat = (over: object = {}) =>
  JSON.stringify({
    act: "eat",
    lines: [{ who: "you", what: "bagel", food: "bagel", amount: 110, unit: "g" }],
    mood: "taking",
    say: "[shouting] One bagel. About three hundred. Sit down.",
    ...over,
  });

// What he says without the hour and how far along, which come first on a first line.
export const unled = (say: string) => say.replace(/^(?:Noon|Midnight|[A-Z][a-z]+ o'clock|[A-Z][a-z-]+ (?:past|to) [a-z]+), [^.:]+[.:] /, "");

// How much of a food is said; calories, grams and what is in it never are.
export const FIGURES = /calor|kcal|\bcals?\b|protein|carb|macro|\bgrams?\b|\b\d+ ?g\b/i;
