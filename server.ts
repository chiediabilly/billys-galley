import { join, resolve, sep } from "node:path";
import { MAX_REPLY_TOKENS, openGateway, type Usage } from "./lib/ai";
import {
  LINES, brokenRule, cannedAnswer, foodName, inTrouble, labelled, noZero, onlyPortion, parseAnswer, prompt, roundFood, voiceLine,
  type Answer, type Rule,
} from "./lib/billy";
import {
  MAX_BYTES, MAX_SECONDS, USD_PER_SECOND, USD_PER_TOKEN_IN, USD_PER_TOKEN_OUT, openCaps, voiceCost,
} from "./lib/caps";
import { chooseDinner, dueCall, keepNah, makeDinner, platesFor, ring, seedMemory } from "./lib/dinner";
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

  const minutesNow = (visit: Visit) => visit.jump
    ? Math.min(1439, visit.jump.minutes + Math.floor((now() - visit.jump.ms) / 60_000))
    : local(visit).minutes;

  function clockOf(visit: Visit) {
    const minutes = minutesNow(visit);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }

  // Loads the visitor, starting a clean check if the day has turned.
  function load(id: string): Visit {
    const visit = store.load(id) ?? blankVisit();
    const { day } = local(visit);
    if (visit.day !== day) {
      if (visit.day) Object.assign(visit, { lines: [], dinner: null, jump: null, mood: "opening", rang: {} });
      visit.day = day;
      store.save(id, visit);
    }
    return visit;
  }

  function stateOf(id: string, visit: Visit) {
    const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const l of visit.lines) {
      totals.kcal += l.kcal ?? 0; totals.protein += l.protein; totals.carbs += l.carbs; totals.fat += l.fat;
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
    if (!caps.reserve(voiceCost(spoken.length))) return null;
    try {
      const mp3 = await gateway.speak(spoken);
      store.keepVoice(key, now(), mp3);
      return mp3;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  function reported(usage?: Usage): number | null {
    if (Number.isFinite(usage?.cost)) return usage!.cost!;
    const { prompt_tokens: i, completion_tokens: o } = usage ?? {};
    return Number.isFinite(i) && Number.isFinite(o) ? i! * USD_PER_TOKEN_IN + o! * USD_PER_TOKEN_OUT : null;
  }

  function refusal(plate: string, rule: Rule, visit: Visit): string {
    const offers = platesFor(visit);
    const offer = offers.find((p) => p !== visit.dinner?.plate) ?? offers[0];
    const why = rule.kind === "allergy"
      ? `${rule.word.slice(0, 30)} allergy at this table`
      : `${rule.who ?? "somebody"} never eats ${rule.word.slice(0, 30)}`;
    const next = offer ? `How about ${offer.toLowerCase()}?` : "Give me another.";
    return labelled(`No ${plate.slice(0, 30)}: ${why}. ${next}`, visit.profile);
  }

  async function think(text: string, visit: Visit): Promise<Answer> {
    if (!gateway) return cannedAnswer(text, visit);
    const messages = [{ role: "system", content: prompt(visit, clockOf(visit)) }, { role: "user", content: text }];
    for (let attempt = 0; ; attempt++) {
      // Each attempt is held at its worst case: three characters a token in, the whole reply limit out.
      const chars = messages.reduce((n, m) => n + m.content.length, 0);
      const reserved = (chars / 3) * USD_PER_TOKEN_IN + MAX_REPLY_TOKENS * USD_PER_TOKEN_OUT;
      if (!caps.reserve(reserved)) return cannedAnswer(text, visit);
      let reply;
      try {
        reply = await gateway.chat(messages);
      } catch (error) {
        // The brain is down: he still writes, with only the figures he has himself.
        console.error(error);
        return cannedAnswer(text, visit);
      }
      const { text: raw, usage } = reply;
      const cost = reported(usage);
      if (cost !== null) caps.settle(reserved, cost);
      try {
        return parseAnswer(raw);
      } catch (error) {
        if (attempt) throw error;
        messages.push({ role: "assistant", content: raw || "(nothing)" }, { role: "user", content: "That was not the JSON object asked for. Send only the JSON object." });
      }
    }
  }

  // ---- what an answer does to the check ----
  function apply(visit: Visit, answer: Answer, heard: string): { say: string; mood: Mood } {
    const at = clockOf(visit);
    // The customer is always «you», whatever the model calls them; anybody else keeps their name.
    const self = visit.profile?.name || "you";
    const clean = (food: Answer["lines"][number]) => roundFood({
      ...food, what: foodName(food.what, heard), who: /^(the )?(customer|user|speaker|you|me|i)$/i.test(food.who) ? self : food.who,
    });
    let { say, mood } = answer;
    say = noZero(say);

    // A correction first, so "the last line" means the one already there.
    if (answer.act === "fix" || (answer.act === "eat" && answer.id !== null && answer.factor !== null)) {
      const line: Line | undefined = answer.id === null ? visit.lines.at(-1) : visit.lines.find((l) => l.id === answer.id);
      const f = answer.factor;
      if (!line) {
        if (answer.id !== null) { say = LINES.whichOne; mood = "suspicious"; }
      } else if (f === 0) visit.lines.splice(visit.lines.indexOf(line), 1);
      else if (f === null) {
        const next = clean(answer.lines[0]!);
        // "it was a big bowl" changes the figure, never the name.
        if (onlyPortion(next.what)) Object.assign(next, { what: line.what, who: line.who });
        Object.assign(line, next, { was: line.kcal });
      }
      else if (line.kcal === null) say = LINES.stillNoNumber;
      else {
        const next = { ...line, kcal: line.kcal * f, protein: line.protein * f, carbs: line.carbs * f, fat: line.fat * f };
        Object.assign(line, roundFood(next), { was: line.kcal });
      }
    }
    if (answer.act === "eat") for (const food of answer.lines) visit.lines.push({ id: visit.nextId++, at, was: null, ...clean(food) });
    if (answer.act === "dinner") {
      const plate = answer.plate!;
      const rule = brokenRule(plate, visit.profile);
      if (rule) {
        say = refusal(plate, rule, visit);
        mood = "worried";
      } else {
        const old = visit.dinner?.plate ?? null;
        if (old) keepNah(visit, minutesNow(visit), old, plate);
        visit.dinner = makeDinner(plate, visit, old);
        say = labelled(say, visit.profile);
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
    const held = MAX_SECONDS * USD_PER_SECOND;
    if ("text" in input) heard = input.text;
    else if (!paid || (gateway && !caps.reserve(held))) {
      const visit = load(id);
      return { heard: "", say: LINES.typeIt, speech: null, mood: visit.mood, state: stateOf(id, visit) };
    } else if (!gateway) heard = "I'm having a bagel";
    else {
      const out = await gateway.hear(input.audio);
      const billed = Number.isFinite(out.seconds) && out.seconds > 0 ? out.seconds : MAX_SECONDS;
      caps.settle(held, billed * USD_PER_SECOND);
      if (out.seconds > MAX_SECONDS + 0.5) throw new Refusal(413, "too long", LINES.tooBig);
      if (!out.text) throw new Refusal(400, "nothing heard", LINES.empty);
      heard = out.text.slice(0, 300);
    }

    // Trouble never goes to the model and never goes on the check.
    const trouble = inTrouble(heard);
    const answer = trouble ? null : paid ? await think(heard, load(id)) : cannedAnswer(heard, load(id));

    // Loaded again after the waiting, so a turn that finished meanwhile is kept.
    const visit = load(id);
    const result = answer ? apply(visit, answer, heard) : { say: LINES.starving, mood: "soft" as Mood };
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
    return call(id, visit, clockOf(visit) < "15:30" ? "missed" : "dinner");
  }

  async function call(id: string, visit: Visit, kind: "missed" | "dinner") {
    const out = ring(kind, visit, minutesNow(visit));
    visit.mood = out.mood;
    store.save(id, visit); // marked as made before any waiting, so it is not made twice
    const paid = caps.take(id, now());
    const line = voiceLine(out.say, out.mood);
    const mp3 = paid ? await speech(line.spoken) : null;
    return { kind, say: line.shown, speech: mp3, mood: out.mood, state: stateOf(id, visit) };
  }

  // What the Sprite's clock runs: dinner is picked before anyone asks. Nothing is bought.
  function tick() {
    store.purge(now());
    let dinner = 0;
    for (const id of store.ids()) {
      try {
        const visit = load(id);
        if (visit.dinner || dueCall(visit, minutesNow(visit)) !== "dinner") continue;
        visit.dinner = chooseDinner(visit, minutesNow(visit));
        if (!visit.dinner) continue;
        store.save(id, visit);
        dinner++;
      } catch (error) {
        // The error's kind only: its message can quote the record.
        console.error(`tick: skipped one visitor (${(error as Error).name})`);
      }
    }
    return { dinner };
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
    if (route === "GET /api/bell") {
      const visit = load(id);
      const due = dueCall(visit, minutesNow(visit));
      return due ? call(id, visit, due) : null;
    }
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
      const seeded = visit.nahs.some((n) => n.seeded);
      seedMemory(visit);
      const d = visit.dinner;
      if (d) {
        // A memory that belonged to the demo family goes with it.
        const stale = seeded && !visit.nahs.some((n) => n.seeded);
        visit.dinner = brokenRule(d.plate, profile) ? null
          : makeDinner(d.plate, visit, stale ? null : d.crossed, stale ? undefined : d.because.split(" Check the label")[0]);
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

  return { handle, tick };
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
