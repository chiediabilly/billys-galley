// The calls out: Claude for thinking, ElevenLabs for ears and voice. Each goes through a connector that adds the key;
// there is none here. Either side can be missing, and then its calls are null.
import { billedCredits } from "./caps";

const TIMEOUT_MS = 20_000;
export const MAX_REPLY_TOKENS = 2400; // room for eight lines, their parts and what he says
const BRAIN = "claude-haiku-5-5";
const EARS = "scribe_v2";
const VOICE_MODEL = "eleven_v4_turbo";
// ElevenLabs takes three requests at once, hearing and speaking together.
const AT_ONCE = 3;
const WAIT_MS = 4000;
const RETRY_MS = 600;
// No crowd: brain calls in flight, and voice calls waiting for one of the three places.
const BRAINS_AT_ONCE = 12;
const MOST_WAITING = 20;
// Turned away for being too many: nothing was bought.
export class Busy extends Error {}
// They answered, and said no.
class StatusError extends Error {}

// Read from the file itself: Bun drops the type of an uploaded file. Safari records MP4, the others WebM.
function formatOf(bytes: Buffer) {
  const at = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (at(4, 8) === "ftyp") return ["m4a", "audio/mp4"] as const;
  if (at(0, 4) === "RIFF") return ["wav", "audio/wav"] as const;
  if (at(0, 4) === "OggS") return ["ogg", "audio/ogg"] as const;
  if (at(0, 3) === "ID3") return ["mp3", "audio/mpeg"] as const;
  return ["webm", "audio/webm"] as const;
}

export type Usage = { input_tokens?: number; output_tokens?: number };
type Message = { role: string; content: string };
export type BrainSlip = { day: string; input: number; output: number; done?: boolean };
// The day's money for the brain (lib/caps.ts): the worst case is held, then the real figure. Null: it is spent.
export type Meter = { hold(input: number, output: number): BrainSlip | null; settle(slip: BrainSlip, usage?: Usage): void };

export function openGateway(bases: { claude?: string; eleven?: string }, voice: string, fetcher: typeof fetch, pace: { waitMs?: number; retryMs?: number; meter?: Meter } = {}) {
  const { waitMs = WAIT_MS, retryMs = RETRY_MS, meter } = pace;
  let thinking = 0;
  let running = 0;
  const line: (() => void)[] = [];
  async function inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (running >= AT_ONCE) {
      if (line.length >= MOST_WAITING) throw new Busy("the line is full");
      await new Promise<void>((go, give) => {
        const mine = () => { clearTimeout(timer); go(); };
        const timer = setTimeout(() => { line.splice(line.indexOf(mine), 1); give(new Busy("the line is too long")); }, waitMs);
        line.push(mine);
      });
    } else running++;
    try {
      try {
        return await work();
      } catch (error) {
        if (!(error instanceof Busy)) throw error;
        await Bun.sleep(retryMs);
        return await work();
      }
    } finally {
      const next = line.shift(); // the place is handed on, not given up
      if (next) next();
      else running--;
    }
  }
  async function call(base: string, path: string, init: { headers?: Record<string, string>; body: BodyInit }) {
    const res = await fetcher(base.replace(/\/$/, "") + path, { method: "POST", ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      const why = `${path} ${res.status}: ${(await res.text()).slice(0, 300)}`;
      throw res.status === 429 && base !== claude && !/quota/i.test(why) ? new Busy(why) : new StatusError(why);
    }
    return res;
  }
  const json = { "content-type": "application/json" };
  const { claude, eleven } = bases;

  async function hear(audio: File): Promise<{ text: string; seconds: number }> {
    const bytes = Buffer.from(await audio.arrayBuffer());
    const [ext, type] = formatOf(bytes);
    const form = new FormData();
    form.append("model_id", EARS);
    form.append("language_code", "en");
    form.append("tag_audio_events", "false"); // no «(laughter)» in what they said
    form.append("file", new File([bytes], `talk.${ext}`, { type }));
    const out = await inTurn(async () => (await (await call(eleven!, "/v1/speech-to-text", { body: form })).json()) as { text?: string; audio_duration_secs?: number | null });
    return { text: String(out.text ?? "").trim(), seconds: Number(out.audio_duration_secs) };
  }

  async function chat(messages: Message[]): Promise<{ text: string; usage?: Usage }> {
    if (thinking >= BRAINS_AT_ONCE) throw new Busy("too many are thinking");
    const body = JSON.stringify({
      model: BRAIN,
      max_tokens: MAX_REPLY_TOKENS,
      // On by default, and it would come out of those tokens.
      thinking: { type: "disabled" },
      system: messages.filter((m) => m.role === "system").map((m) => m.content).join("\n"),
      messages: messages.filter((m) => m.role !== "system"),
    });
    // A token is at least a byte, so this is never under.
    const slip = meter?.hold(Buffer.byteLength(body), MAX_REPLY_TOKENS);
    if (slip === null) throw new Busy("today's money for the brain is spent");
    thinking++;
    try {
      // The SDKs insist on a key, so Fly says to send any value: the gateway drops it for the real one.
      const res = await call(claude!, "/v1/messages", { headers: { ...json, "anthropic-version": "2026-10-21", "x-api-key": "placeholder" }, body })
        .catch((error) => {
          // An answer with an error status is not billed. No answer at all may have been: the hold stands.
          if (slip && error instanceof StatusError) meter!.settle(slip, { input_tokens: 0, output_tokens: 0 });
          throw error;
        });
      const out = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: Usage };
      if (slip) meter!.settle(slip, out.usage);
      if (out.stop_reason === "refusal") throw new Error("/v1/messages refused");
      if (out.stop_reason === "max_tokens") console.error("/v1/messages ran out of tokens: the answer is cut");
      const text = (out.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
      return { text, usage: out.usage };
    } finally {
      thinking--;
    }
  }

  // `credits` is what the meter is to read for this line, or null when they did not say.
  async function speakBilled(text: string): Promise<{ mp3: string; credits: number | null }> {
    // mp3 is what comes back unless another format is asked for.
    return inTurn(async () => {
      const res = await call(eleven!, `/v1/text-to-speech/${encodeURIComponent(voice)}`, {
        headers: json,
        // Low stability: rougher, and he shouts when he should.
        body: JSON.stringify({ text, model_id: VOICE_MODEL, voice_settings: { stability: 0.3 } }),
      });
      const header = res.headers.get("character-cost");
      const cost = header ? Number(header) : NaN;
      return { mp3: Buffer.from(await res.arrayBuffer()).toString("base64"), credits: cost >= 0 ? billedCredits(cost) : null };
    });
  }
  const speak = async (text: string) => (await speakBilled(text)).mp3;

  return { voice, hear: eleven ? hear : null, speak: eleven ? speak : null, speakBilled: eleven ? speakBilled : null, chat: claude ? chat : null };
}
export type Gateway = ReturnType<typeof openGateway>;
