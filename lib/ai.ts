// The calls out: Claude for thinking, ElevenLabs for ears and voice. Each goes through a connector that adds the key;
// there is none here. Either side can be missing, and then its calls are null.
const TIMEOUT_MS = 20_000;
export const MAX_REPLY_TOKENS = 1200; // room for eight lines, their parts and what he says
const BRAIN = "claude-haiku-5-5";
const EARS = "scribe_v2";
const VOICE_MODEL = "eleven_v4_turbo";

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

export function openGateway(bases: { claude?: string; eleven?: string }, voice: string, fetcher: typeof fetch) {
  async function call(base: string, path: string, init: { headers?: Record<string, string>; body: BodyInit }) {
    const res = await fetcher(base.replace(/\/$/, "") + path, { method: "POST", ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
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
    const res = await call(eleven!, "/v1/speech-to-text", { body: form });
    const out = (await res.json()) as { text?: string; audio_duration_secs?: number | null };
    return { text: String(out.text ?? "").trim(), seconds: Number(out.audio_duration_secs) };
  }

  async function chat(messages: Message[]): Promise<{ text: string; usage?: Usage }> {
    const res = await call(claude!, "/v1/messages", {
      // The SDKs insist on a key, so Fly says to send any value: the gateway drops it for the real one.
      headers: { ...json, "anthropic-version": "2026-10-21", "x-api-key": "placeholder" },
      body: JSON.stringify({
        model: BRAIN,
        max_tokens: MAX_REPLY_TOKENS,
        // On by default, and it would come out of those tokens.
        thinking: { type: "disabled" },
        system: messages.filter((m) => m.role === "system").map((m) => m.content).join("\n"),
        messages: messages.filter((m) => m.role !== "system"),
      }),
    });
    const out = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: Usage };
    if (out.stop_reason === "refusal") throw new Error("/v1/messages refused");
    const text = (out.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
    return { text, usage: out.usage };
  }

  async function speak(text: string): Promise<string> {
    // mp3 is what comes back unless another format is asked for.
    const res = await call(eleven!, `/v1/text-to-speech/${encodeURIComponent(voice)}`, {
      headers: json,
      // Low stability: rougher, and he shouts when he should.
      body: JSON.stringify({ text, model_id: VOICE_MODEL, voice_settings: { stability: 0.3 } }),
    });
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  }

  return { voice, hear: eleven ? hear : null, speak: eleven ? speak : null, chat: claude ? chat : null };
}
export type Gateway = ReturnType<typeof openGateway>;
