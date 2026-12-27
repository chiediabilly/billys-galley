// Recordings made in the test, honest or crafted. Real browser ones are in test/recordings/.
const bytes = (...parts: (number[] | Uint8Array | string)[]) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le = (n: number, size: number) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) % 256);
const box = (type: string, ...parts: (number[] | Uint8Array | string)[]) => {
  const body = bytes(...parts);
  return bytes(u32(body.length + 8), type, body);
};

/** A plain MP4 with AAC: `frames` of 1024 samples each at 48 kHz, and whatever the tables are told to claim. */
export function mp4(over: { frames?: number; delta?: number; hidden?: number; size?: number } = {}) {
  const { frames = 47, delta = 1024, hidden = 0 } = over; // 47 frames: one second
  const each = 4;
  const ftyp = box("ftyp", "M4A ", u32(0), "M4A ");
  const audio = new Uint8Array(frames * each + hidden);
  const esds = box("esds", u32(0), [0x03, 25, 0, 1, 0, 0x04, 17, 0x40, 0x15, 0, 0, 0], u32(0), u32(0), [0x05, 2, 0x11, 0x90, 0x06, 1, 2]);
  const entry = box("mp4a", [0, 0, 0, 0, 0, 0, 0, 1], u32(0), u32(0), [0, 2, 0, 16, 0, 0, 0, 0], u32(48000 * 65536), esds);
  const moov = (at: number) => box("moov", box("trak", box("mdia",
    box("mdhd", u32(0), u32(0), u32(0), u32(48000), u32(frames * delta), u32(0)),
    box("hdlr", u32(0), u32(0), "soun", u32(0), u32(0), u32(0), [0]),
    box("minf", box("stbl",
      box("stsd", u32(0), u32(1), entry),
      box("stts", u32(0), u32(1), u32(frames), u32(delta)),
      box("stsc", u32(0), u32(1), u32(1), u32(frames), u32(1)),
      box("stsz", u32(0), u32(each), u32(frames)),
      box("stco", u32(0), u32(1), u32(at)))))));
  const head = bytes(ftyp, moov(0)).length;
  const file = bytes(ftyp, moov(head + 8), box("mdat", audio));
  const room = (over.size ?? 0) - file.length;
  return new Uint8Array(room >= 8 ? bytes(file, box("free", new Uint8Array(room - 8))) : file);
}

// One Opus packet of 20 ms: the first byte says so, whatever the container claims.
const PACKET = [0x08, 0, 0];
const el = (id: number[], ...parts: (number[] | Uint8Array | string)[]) => {
  const body = bytes(...parts);
  return bytes(id, [0x10, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255], body);
};
const OPEN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]; // «size unknown», as a live recorder writes it

/** WebM as a live recorder writes it: no duration, sizes left open. `stamp` is each packet's claimed time in ms. */
export function webm(over: { packets?: number; stamp?: (i: number) => number; codec?: string; packet?: number[] } = {}) {
  const { packets = 50, stamp = (i) => i * 20, codec = "A_OPUS", packet = PACKET } = over;
  const blocks = Array.from({ length: packets }, (_, i) => el([0xa3], [0x81, (stamp(i) >> 8) & 255, stamp(i) & 255, 0x80], packet));
  return new Uint8Array(bytes(
    el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], "webm")),
    [0x18, 0x53, 0x80, 0x67], OPEN,
    el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])),
    el([0x16, 0x54, 0xae, 0x6b], el([0xae], el([0xd7], [1]), el([0x83], [2]), el([0x86], codec))),
    [0x1f, 0x43, 0xb6, 0x75], OPEN, el([0xe7], [0]), ...blocks,
  ));
}

export function wav(seconds: number, rate = 8000, format = 1) {
  const data = new Uint8Array(Math.round(seconds * rate));
  return new Uint8Array(bytes("RIFF", le(36 + data.length, 4), "WAVE", "fmt ", le(16, 4), le(format, 2), le(1, 2), le(rate, 4), le(rate, 4), le(1, 2), le(8, 2), "data", le(data.length, 4), data));
}
