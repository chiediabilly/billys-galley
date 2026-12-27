// Stand-in server for trying the counter on its own: `bun dev-mock.ts`. No network, no AI, nothing saved.
import { join } from "node:path";

const round = (n: number, to: number) => Math.round(n / to) * to;
const clockNow = () => new Date().toTimeString().slice(0, 5);
const fresh = () => ({
  profile: null as any, clock: clockNow(), mood: "opening",
  check: { lines: [] as any[], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 } },
  dinner: null as any, canTalk: true,
  days: 1, chest: null as any, canUndo: false,
  // MOCK_YESTERDAY=1: there is a check from yesterday to copy.
  yesterday: (process.env.MOCK_YESTERDAY === "1" ? { date: "2026-12-26", lines: [{ id: 90, at: "12:30", who: "You", what: "grilled cheese", kcal: 400, was: null, protein: 15, carbs: 35, fat: 20 }] } : null) as any,
});
// MOCK_CHEST=1: the chest comes with the next state, once.
let chestDue = process.env.MOCK_CHEST === "1";
const OLD_CHECKS = Array.from({ length: 7 }, (_, i) => ({
  date: `2026-12-${20 + i}`,
  lines: [{ id: i, at: "12:30", what: ["Cereal over the sink", "Half a burrito", "Grilled cheese"][i % 3], kcal: [250, 350, 400][i % 3] }],
}));
let state = fresh();
let waiting: any = null;
let before: any[] | null = null; // the check before the last tap

function total() {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const l of state.check.lines) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += l[k];
  state.check.totals = t;
}

/** A second of grumbling as WAV, so the mouth has something to move to. */
function murmur() {
  const rate = 8000, n = rate, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const loud = Math.abs(Math.sin((i / rate) * Math.PI * 5));
    b.writeInt16LE(Math.round(Math.sin((i / rate) * Math.PI * 2 * 130) * loud * 6000), 44 + i * 2);
  }
  return b.toString("base64");
}

function talk(text: string) {
  if (/at the fridge/i.test(text)) return "Refrigerator Room. What's in there? Name me three things.";
  const last = state.check.lines.at(-1);
  if (/burger/i.test(text) && state.dinner) {
    state.dinner = { ...state.dinner, crossed: state.dinner.plate, plate: "Burgers", pull: "buns", because: "you said nah" };
    return "Burgers. Fine. Buns outta the freezer.";
  }
  if (/half/i.test(text) && last) {
    last.was = last.kcal;
    for (const k of ["kcal", "protein", "carbs", "fat"]) last[k] = round(last[k] / 2, k === "kcal" ? 50 : 5);
    total();
    return "Half. Sure. I'll scratch it.";
  }
  state.check.lines.push({ id: state.check.lines.length + 1, at: state.clock, who: state.profile?.name ?? "You",
    what: text, kcal: 400, was: null, protein: 20, carbs: 45, fat: 15 });
  total();
  state.mood = "soft";
  return "About four hundred. Eat it sittin' down.";
}

function ring(at: string) {
  state.clock = at;
  if (at < "15:30") {
    state.mood = "worried";
    return { kind: "missed", say: "You're still typing. When did you eat?", speech: murmur(), mood: state.mood, state };
  }
  state.mood = "fired";
  state.dinner = { plate: "Tomato soup and grilled cheese", for: state.profile?.table.length ?? 1, pull: "bread", because: "Long day. Something easy.", crossed: null };
  return { kind: "dinner", say: "Four o'clock! Soup. Get the bread outta the icebox.", speech: murmur(), mood: state.mood, state };
}

function changed(say: string) {
  total();
  state.canUndo = !!before;
  return Response.json({ say, speech: null, mood: "taking", state });
}

export async function handle(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url);
  const route = `${req.method} ${pathname}`;
  if (route === "GET /api/state") {
    const chest = chestDue ? { days: OLD_CHECKS } : null;
    return Response.json({ ...state, chest });
  }
  if (route === "POST /api/chest/seen") { chestDue = false; return Response.json(state); }
  if (route === "POST /api/reset") { state = fresh(); waiting = null; return Response.json(state); }
  if (route === "POST /api/profile") { state.profile = (await req.json()).profile; return Response.json(state); }
  if (route === "POST /api/copy") {
    const { ids } = await req.json();
    before = structuredClone(state.check.lines);
    for (const l of state.yesterday?.lines ?? []) if (ids.includes(l.id)) state.check.lines.push({ ...l, id: state.check.lines.length + 100 });
    return changed("Carbon copy. It's on your check.");
  }
  if (route === "POST /api/line") {
    const c = await req.json();
    before = structuredClone(state.check.lines);
    const line = state.check.lines.find((l) => l.id === c.id);
    if (line && c.remove) state.check.lines = state.check.lines.filter((l) => l !== line);
    else if (line && c.who) line.who = c.who;
    else if (line && c.text) line.what = c.text;
    else if (line && c.factor) Object.assign(line, { was: line.kcal, kcal: round(line.kcal * c.factor, 50) });
    return changed("Fixed.");
  }
  if (route === "POST /api/undo") {
    if (before) state.check.lines = before;
    before = null;
    return changed("Put it back how it was.");
  }
  if (route === "POST /api/bell") return Response.json(ring((await req.json()).at ?? clockNow()));
  if (route === "GET /api/bell") { const b = waiting; waiting = null; return Response.json(b); }
  if (route === "POST /api/talk") {
    const heard = req.headers.get("content-type")?.includes("json")
      ? String((await req.json()).text ?? "").trim()
      : ((await req.formData()).get("audio") ? "a bowl of soup" : "");
    if (!heard) return Response.json({ error: "empty", say: "You said nothin'. Try again." }, { status: 400 });
    const say = talk(heard);
    return Response.json({ heard, say, speech: murmur(), mood: state.mood, state });
  }
  const file = Bun.file(join(import.meta.dir, "public", pathname === "/" ? "index.html" : pathname.replace(/\.\./g, "")));
  return (await file.exists()) ? new Response(file) : new Response("not found", { status: 404 });
}

if (import.meta.main) {
  const server = Bun.serve({ port: Number(process.env.PORT ?? 3333), fetch: handle });
  console.log(`dev mock on ${server.url}`);
}
