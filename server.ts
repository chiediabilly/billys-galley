import { join, resolve, sep } from "node:path";
import { openGateway } from "./lib/ai";
import {
  LINES, bellLine, cannedAnswer, chooseDinner, inTrouble, isSafe, makeDinner, parseAnswer, prompt, roundFood, voiceLine,
  type Answer,
} from "./lib/billy";
import { MAX_BYTES, MAX_SECONDS, openCaps } from "./lib/caps";
import { blankVisit, openStore, type Line, type Mood, type Person, type Profile, type Visit } from "./lib/store";

type Options = {
  env?: Record<string, string | undefined>;
  db?: string;
  now?: () => number;
  fetch?: typeof fetch;
};

const PUBLIC = resolve(import.meta.dir, "public");
const COOKIE = "billy";

class Refusal extends Error {
  constructor(public status: number, public code: string, public say: string) { super(code); }
}

export function createApp(options: Options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const fake = env.BILLY_FAKE === "1";
  const store = openStore(options.db ?? env.BILLY_DB ?? join(import.meta.dir, "billy.db"));
  const caps = openCaps(store, Number(env.BILLY_BUDGET ?? 7));
  const gateway = !fake && env.BILLY_GATEWAY
    ? openGateway(env.BILLY_GATEWAY, env.BILLY_VOICE || "bill", options.fetch ?? fetch)
    : null;
  if (!fake && !gateway) throw new Error("Set BILLY_GATEWAY, or BILLY_FAKE=1.");

  // ---- time, in the visitor's zone ----
  function local(visit: Visit) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: visit.profile?.tz ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now()).map((p) => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
  }

  function clockOf(visit: Visit) {
    const minutes = visit.jump
      ? Math.min(1439, visit.jump.minutes + Math.floor((now() - visit.jump.ms) / 60_000))
      : local(visit).minutes;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }

  // Loads the visitor, starting a clean check if the day has turned.
  function load(id: string): Visit {
    const visit = store.load(id) ?? blankVisit();
    const { day } = local(visit);
    if (visit.day !== day) {
      if (visit.day) Object.assign(visit, { lines: [], dinner: null, jump: null, mood: "opening" });
      visit.day = day;
      store.save(id, visit);
    }
    return visit;
  }

  function stateOf(id: string, visit: Visit) {
    const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const l of visit.lines) {
      totals.kcal += l.kcal; totals.protein += l.protein; totals.carbs += l.carbs; totals.fat += l.fat;
    }
    return {
      profile: visit.profile, clock: clockOf(visit), mood: visit.mood,
      check: { lines: visit.lines, totals }, dinner: visit.dinner,
      canTalk: caps.open(id, now()),
    };
  }

  // ---- voice ----
  async function speech(spoken: string): Promise<string | null> {
    if (!gateway) return null;
    const key = `${gateway.voice}\n${spoken}`;
    const kept = store.voice(key);
    if (kept) return kept;
    if (!caps.buyVoice(spoken.length)) return null;
    try {
      const mp3 = await gateway.speak(spoken);
      store.keepVoice(key, now(), mp3);
      return mp3;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  async function think(text: string, visit: Visit): Promise<Answer> {
    if (!gateway) return cannedAnswer(text, visit);
    const messages = [{ role: "system", content: prompt(visit, clockOf(visit)) }, { role: "user", content: text }];
    for (let attempt = 0; ; attempt++) {
      const raw = await gateway.chat(messages);
      try {
        return parseAnswer(raw);
      } catch (error) {
        if (attempt) throw error;
        messages.push({ role: "assistant", content: raw || "(nothing)" }, { role: "user", content: "That was not the JSON object asked for. Send only the JSON object." });
      }
    }
  }

  // ---- what an answer does to the check ----
  function apply(visit: Visit, answer: Answer): { say: string; mood: Mood } {
    const at = clockOf(visit);
    const add = (food: Answer["lines"][number]) =>
      visit.lines.push({ id: visit.nextId++, at, was: null, ...roundFood(food) });
    let { say, mood } = answer;
    const last: Line | undefined = visit.lines.at(-1);

    if (answer.act === "eat") answer.lines.forEach(add);
    if (answer.act === "fix" && last) {
      const f = answer.factor;
      if (f === 0) visit.lines.pop();
      else {
        const next = f === null
          ? answer.lines[0]!
          : { who: last.who, what: last.what, kcal: last.kcal * f, protein: last.protein * f, carbs: last.carbs * f, fat: last.fat * f };
        Object.assign(last, roundFood(next), { was: last.kcal });
      }
    }
    if (answer.act === "dinner") {
      const plate = answer.plate!;
      if (!isSafe(plate, visit.profile)) {
        say = `Not ${plate}. Somebody at your table can't have it. Pick another.`;
        mood = "worried";
      } else {
        visit.dinner = makeDinner(plate, visit, visit.dinner?.plate ?? null);
      }
    }
    return { say, mood };
  }

  // ---- routes ----
  async function readTalk(req: Request): Promise<{ text: string } | { audio: File }> {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) throw new Refusal(413, "too big", LINES.tooBig);
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const audio = (await req.formData().catch(() => null))?.get("audio");
      if (!(audio instanceof File) || !audio.size) throw new Refusal(400, "no audio", LINES.empty);
      if (audio.size > MAX_BYTES) throw new Refusal(413, "too big", LINES.tooBig);
      return { audio };
    }
    const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.trim().slice(0, 300) : "";
    if (!text) throw new Refusal(400, "nothing said", LINES.empty);
    return { text };
  }

  async function talk(req: Request, id: string) {
    const input = await readTalk(req);
    const paid = caps.take(id, now());
    let heard: string;
    if ("text" in input) heard = input.text;
    else if (!paid) {
      const visit = load(id);
      return { heard: "", say: LINES.typeIt, speech: null, mood: visit.mood, state: stateOf(id, visit) };
    } else if (!gateway) heard = "I'm having a bagel";
    else {
      const out = await gateway.hear(input.audio);
      if (out.seconds > MAX_SECONDS + 0.5) throw new Refusal(413, "too long", LINES.tooBig);
      if (!out.text) throw new Refusal(400, "nothing heard", LINES.empty);
      heard = out.text.slice(0, 300);
    }

    // Trouble never goes to the model and never goes on the check.
    const trouble = inTrouble(heard);
    const answer = trouble ? null : paid ? await think(heard, load(id)) : cannedAnswer(heard, load(id));

    // Loaded again after the waiting, so a turn that finished meanwhile is kept.
    const visit = load(id);
    const result = answer ? apply(visit, answer) : { say: LINES.starving, mood: "soft" as Mood };
    visit.mood = result.mood;
    store.save(id, visit);
    const line = voiceLine(result.say, result.mood);
    // The trouble line is said whole: it is fixed, and the part about trusting somebody must not be cut.
    const shown = trouble ? LINES.starving : line.shown;
    const mp3 = paid ? await speech(line.spoken) : null;
    return { heard, say: shown, speech: mp3, mood: result.mood, state: stateOf(id, visit) };
  }

  async function bell(req: Request, id: string) {
    const body = (await req.json().catch(() => ({}))) as { at?: unknown } | null;
    const at = body?.at;
    const visit = load(id);
    if (at !== undefined) {
      const m = typeof at === "string" ? at.match(/^([01]\d|2[0-3]):([0-5]\d)$/) : null;
      if (!m) throw new Refusal(400, "bad time", LINES.badRequest);
      visit.jump = { minutes: Number(m[1]) * 60 + Number(m[2]), ms: now() };
    }
    const kind = clockOf(visit) < "15:30" ? "missed" as const : "dinner" as const;
    if (kind === "dinner" && !visit.dinner) visit.dinner = chooseDinner(visit, visit.day);
    const out = bellLine(kind, visit);
    visit.mood = out.mood;
    store.save(id, visit);
    const paid = caps.take(id, now());
    const line = voiceLine(out.say, out.mood);
    const mp3 = paid ? await speech(line.spoken) : null;
    return { kind, say: line.shown, speech: mp3, mood: out.mood, state: stateOf(id, visit) };
  }

  function cleanProfile(input: unknown): Profile {
    const bad = () => new Refusal(400, "bad profile", LINES.badProfile);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw bad();
    const p = input as Record<string, any>;
    const text = (v: unknown, max = 60) => (typeof v === "string" ? v.replace(/[\x00-\x1f\[\]]/g, " ").trim().slice(0, max) : "");
    const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => text(x)).filter(Boolean).slice(0, 40) : []);
    const name = text(p.name, 30) || "pal";
    const people: Person[] = (Array.isArray(p.table) ? p.table : []).slice(0, 10).map((x: any) => ({
      name: text(x?.name, 30) || "somebody",
      kind: x?.kind === "me" || x?.kind === "kid" ? x.kind : "adult",
      nevers: list(x?.nevers),
    }));
    const me = people.find((x) => x.kind === "me") ?? { name, kind: "me" as const, nevers: [] };
    const others = people.filter((x) => x !== me).map((x) => (x.kind === "me" ? { ...x, kind: "adult" as const } : x));
    let tz = text(p.tz) || "UTC";
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { tz = "UTC"; }
    const hours = Number(p.checkAfterHours);
    return {
      name, table: [me, ...others], plates: list(p.plates), allergies: list(p.allergies), nevers: list(p.nevers),
      loud: ["easy", "loud", "newyork"].includes(p.loud) ? p.loud : "loud",
      checkAfterHours: hours >= 1 && hours <= 12 ? hours : 4,
      dinnerAt: /^([01]\d|2[0-3]):[0-5]\d$/.test(p.dinnerAt) ? p.dinnerAt : "16:00",
      tz,
    };
  }

  async function api(req: Request, path: string, id: string): Promise<unknown> {
    const route = `${req.method} ${path}`;
    if (route === "GET /api/state") return stateOf(id, load(id));
    if (route === "POST /api/talk") return talk(req, id);
    if (route === "POST /api/bell") return bell(req, id);
    // Nothing waits yet: he does not speak first until the Sprite's clock rings.
    if (route === "GET /api/bell") return null;
    if (route === "POST /api/reset") {
      store.save(id, blankVisit());
      return stateOf(id, load(id));
    }
    if (route === "POST /api/profile") {
      const body = (await req.json().catch(() => null)) as { profile?: unknown } | null;
      const profile = cleanProfile(body?.profile);
      const visit = load(id);
      visit.profile = profile;
      visit.day = local(visit).day;
      if (visit.dinner) {
        visit.dinner = isSafe(visit.dinner.plate, profile) ? { ...visit.dinner, for: profile.table.length } : null;
      }
      store.save(id, visit);
      return stateOf(id, visit);
    }
    throw new Refusal(404, "no such route", LINES.notHere);
  }

  async function file(path: string): Promise<Response> {
    let name: string;
    try { name = decodeURIComponent(path); } catch { name = "/"; }
    const full = resolve(PUBLIC, "." + (name === "/" ? "/index.html" : name));
    const found = full.startsWith(PUBLIC + sep) && (await Bun.file(full).exists());
    return found ? new Response(Bun.file(full)) : new Response("Not found", { status: 404 });
  }

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return file(url.pathname);

    store.purge(now());
    const sent = req.headers.get("cookie")?.match(/(?:^|;\s*)billy=([0-9a-f-]{36})/)?.[1];
    const known = sent && store.load(sent) ? sent : null;
    const id = known ?? store.create(now());
    let response: Response;
    try {
      response = Response.json(await api(req, url.pathname, id));
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error);
      const r = error instanceof Refusal ? error : new Refusal(502, "kitchen failed", LINES.broken);
      response = Response.json({ error: r.code, say: r.say }, { status: r.status });
    }
    if (!known) {
      const secure = url.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
      response.headers.set("set-cookie", `${COOKIE}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure ? "; Secure" : ""}`);
    }
    response.headers.set("cache-control", "no-store");
    return response;
  }

  return { handle };
}

if (import.meta.main) {
  const app = createApp();
  const server = Bun.serve({
    port: Number(process.env.PORT ?? 8080),
    maxRequestBodySize: MAX_BYTES + 100_000,
    fetch: app.handle,
  });
  console.log(`Billy's Galley on http://localhost:${server.port}`);
}
