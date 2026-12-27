// The three gateway calls. The connector adds the key; there is none here.
const TIMEOUT_MS = 20_000;
export const MAX_REPLY_TOKENS = 700; // room for eight lines and what he says

// Read from the file itself: Bun drops the type of an uploaded file. Safari records MP4, the others WebM.
function formatOf(bytes: Buffer) {
  const at = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (at(4, 8) === "ftyp") return "m4a";
  if (at(0, 4) === "RIFF") return "wav";
  if (at(0, 4) === "OggS") return "ogg";
  if (at(0, 3) === "ID3") return "mp3";
  return "webm";
}

export type Usage = { cost?: number; prompt_tokens?: number; completion_tokens?: number };

export function openGateway(base: string, voice: string, fetcher: typeof fetch) {
  async function call(path: string, body: unknown) {
    const res = await fetcher(base.replace(/\/$/, "") + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res;
  }

  return {
    voice,
    async hear(audio: File): Promise<{ text: string; seconds: number }> {
      const bytes = Buffer.from(await audio.arrayBuffer());
      const data = bytes.toString("base64");
      const format = formatOf(bytes);
      const res = await call("/audio/transcriptions", { model: "elevenlabs/scribe-v2", input_audio: { data, format }, language: "en" });
      const out = (await res.json()) as { text?: string; usage?: { seconds?: number } };
      return { text: String(out.text ?? "").trim(), seconds: Number(out.usage?.seconds) };
    },
    async chat(messages: { role: string; content: string }[]): Promise<{ text: string; usage?: Usage }> {
      const res = await call("/chat/completions", { model: "anthropic/claude-haiku-5.5", messages, max_tokens: MAX_REPLY_TOKENS });
      const out = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: Usage };
      return { text: out.choices?.[0]?.message?.content ?? "", usage: out.usage };
    },
    async speak(input: string): Promise<string> {
      const res = await call("/audio/speech", { model: "elevenlabs/eleven-v4-turbo", input, voice, response_format: "mp3" });
      return Buffer.from(await res.arrayBuffer()).toString("base64");
    },
  };
}
export type Gateway = ReturnType<typeof openGateway>;
