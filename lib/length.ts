// How long a recording is, read from the file before anybody is paid to hear it. What a container claims can be
// written by anyone, so the sound itself is counted: every Opus packet says its own length, every AAC frame is
// 1,024 samples. Anything not understood to the last byte is null: unreadable.

const fail = (): never => { throw new Error("unreadable"); };
const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

// Seconds in one Opus packet, from its first byte (RFC 6716 § 3.1).
function opus(packet: Uint8Array): number {
  if (!packet.length) return fail();
  const toc = packet[0]!;
  const config = toc >> 3;
  const ms = config < 12 ? [10, 20, 40, 60][config & 3]! : config < 16 ? [10, 20][config & 1]! : [2.5, 5, 10, 20][config & 3]!;
  const code = toc & 3;
  const frames = code === 0 ? 1 : code < 3 ? 2 : packet.length > 1 ? packet[1]! & 63 : 0;
  const total = frames * ms;
  return total > 0 && total <= 120 ? total / 1000 : fail();
}

// ---- WAV: plain samples only ----
function wav(b: Uint8Array): number {
  const v = view(b);
  let rate = 0;
  for (let at = 12; at + 8 <= b.length; ) {
    const id = text(b, at, 4);
    const size = v.getUint32(at + 4, true);
    if (id === "fmt ") {
      const format = v.getUint16(at + 8, true);
      if (rate || ![1, 3, 0xfffe].includes(format)) return fail();
      rate = v.getUint32(at + 12, true) * v.getUint16(at + 10, true) * (v.getUint16(at + 22, true) / 8);
      if (!(rate > 0)) return fail();
    }
    // Everything after the header counts, whatever size it claims.
    if (id === "data") return rate ? (b.length - at - 8) / rate : fail();
    at += 8 + size + (size & 1);
  }
  return fail();
}

// ---- Ogg, as Firefox records it: one Opus stream ----
function ogg(b: Uint8Array): number {
  const v = view(b);
  let serial: number | null = null;
  let held: Uint8Array[] = [];
  let packets = 0;
  let seconds = 0;
  let granule = 0;
  for (let at = 0; at < b.length; ) {
    if (text(b, at, 4) !== "OggS") return fail();
    const mine = v.getUint32(at + 14, true);
    if (serial !== null && mine !== serial) return fail();
    serial = mine;
    const clock = v.getBigInt64(at + 6, true);
    if (clock > 0n) granule = Math.max(granule, Number(clock));
    const count = v.getUint8(at + 26);
    let from = at + 27 + count;
    for (let i = 0; i < count; i++) {
      const size = v.getUint8(at + 27 + i);
      if (from + size > b.length) return fail();
      held.push(b.subarray(from, from + size));
      from += size;
      if (size === 255) continue; // the packet goes on
      const packet = held.length === 1 ? held[0]! : Buffer.concat(held);
      held = [];
      if (packets === 0 && text(packet, 0, 8) !== "OpusHead") return fail();
      if (packets === 1 && text(packet, 0, 8) !== "OpusTags") return fail();
      if (packets > 1) seconds += opus(packet);
      packets++;
    }
    at = from;
  }
  if (held.length || packets < 3) return fail();
  return Math.max(seconds, granule / 48000);
}

// ---- WebM ----
const SEGMENT = 0x18538067, CLUSTER = 0x1f43b675, GROUP = 0xa0, INFO = 0x1549a966, TRACKS = 0x1654ae6b, TRACK = 0xae;
const OPENED = [SEGMENT, CLUSTER, GROUP, INFO, TRACKS, TRACK]; // read inside; the rest is stepped over
const STEPPED = [
  0x1a45dfa3, 0x114d9b74, 0x1c53bb6b, 0x1254c367, 0x1043a770, 0x1941a469, 0xec, 0xbf, // heads, indexes, tags, padding
  0xe7, 0xa7, 0xab, 0x9b, 0xfb, 0xfa, 0x75a1, 0x75a2, 0xc8, // inside a cluster and its groups
  0x2ad7b1, 0x4489, 0x4461, 0x4d80, 0x5741, 0x73a4, 0x7ba9, // inside Info
  0xd7, 0x73c5, 0x83, 0xb9, 0x88, 0x55aa, 0x9c, 0x86, 0x63a2, 0x56aa, 0x56bb, 0xe1, 0x536e, 0x22b59c, 0x258688, 0x23e383, 0x23314f, 0x6de7, 0x55ee, // inside a track
];

function webm(b: Uint8Array): number {
  let at = 0;
  // A variable-length number: how many bytes is told by the first one. All ones means «not known».
  function number(keepMark: boolean): number {
    const first = b[at] ?? fail();
    const length = Math.clz32(first) - 23;
    if (length > 8 || at + length > b.length) return fail();
    let n = keepMark ? first : first & (0xff >> length);
    let open = n === 0xff >> length;
    for (let i = 1; i < length; i++) {
      n = n * 256 + b[at + i]!;
      open &&= b[at + i] === 0xff;
    }
    at += length;
    return !keepMark && open ? -1 : n;
  }
  const uint = (from: number, size: number) => b.subarray(from, from + size).reduce((n, x) => n * 256 + x, 0);

  const ends: number[] = []; // where the elements we are inside stop, when they said
  let scale = 1_000_000; // nanoseconds in one tick of the clock
  let cluster = 0;
  let first = Infinity;
  let last = 0;
  let seconds = 0;
  let claimed = 0;
  let tracks = 0;
  let segments = 0;
  let codec = "";

  function block(from: number, size: number) {
    const end = from + size;
    at = from;
    number(false); // the track: there is only one
    const time = cluster + view(b).getInt16(at);
    const lacing = (b[at + 2]! >> 1) & 3;
    at += 3;
    const sizes: number[] = [];
    if (lacing) {
      const count = b[at++]! + 1;
      if (lacing === 1) { // Xiph
        for (let i = 0; i < count - 1; i++) {
          let n = 0, x = 255;
          while (x === 255) n += x = b[at++] ?? fail();
          sizes.push(n);
        }
      } else if (lacing === 3) { // EBML: a size, then the differences
        let n = number(false);
        sizes.push(n);
        for (let i = 1; i < count - 1; i++) {
          const start = at;
          const raw = number(false);
          n += raw - (2 ** (7 * (at - start) - 1) - 1);
          sizes.push(n);
        }
      } else {
        const each = (end - at) / count;
        if (!Number.isInteger(each)) fail();
        for (let i = 0; i < count - 1; i++) sizes.push(each);
      }
    }
    sizes.push(end - at - sizes.reduce((a, n) => a + n, 0));
    let inBlock = 0;
    for (const n of sizes) {
      if (!(n > 0) || at + n > end) fail();
      inBlock += opus(b.subarray(at, at + n));
      at += n;
    }
    seconds += inBlock;
    const starts = (time * scale) / 1e9;
    first = Math.min(first, starts);
    last = Math.max(last, starts + inBlock);
    at = end;
  }

  while (at < b.length) {
    while (ends.length && at >= ends.at(-1)!) ends.pop();
    const id = number(true);
    const size = number(false);
    const end = at + size;
    if (size >= 0 && (end > b.length || (ends.length && end > ends.at(-1)!))) return fail();
    if (id === SEGMENT && ++segments > 1) return fail();
    if (id === TRACK) tracks++;
    if (OPENED.includes(id)) {
      if (size >= 0) ends.push(end);
      continue;
    }
    if (size < 0) return fail();
    if (id === 0xa3 || id === 0xa1) { block(at, size); continue; }
    if (!STEPPED.includes(id)) return fail();
    if (id === 0xe7) cluster = uint(at, size);
    if (id === 0x2ad7b1) scale = uint(at, size);
    if (id === 0x86) codec = text(b, at, size);
    if (id === 0x4489) claimed = size === 4 ? view(b).getFloat32(at) : size === 8 ? view(b).getFloat64(at) : fail();
    at = end;
  }
  if (tracks !== 1 || codec !== "A_OPUS" || !seconds) return fail();
  return Math.max(seconds, last - first, (claimed * scale) / 1e9);
}

// ---- MP4: Safari and Chrome, AAC or Opus, plain or in fragments ----
type Box = { type: string; start: number; body: number; end: number };
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const TOP = ["ftyp", "moov", "moof", "mdat", "free", "skip", "wide", "styp", "sidx", "mfra", "udta", "meta", "prft", "emsg", "uuid"];

function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const v = view(b);
  const out: Box[] = [];
  for (let at = from; at < to; ) {
    if (at + 8 > to) return fail();
    let size = v.getUint32(at);
    let body = at + 8;
    if (size === 1) { size = Number(v.getBigUint64(at + 8)); body = at + 16; }
    else if (size === 0) size = to - at;
    if (size < body - at || at + size > to) return fail();
    out.push({ type: text(b, at + 4, 4), start: at, body, end: at + size });
    at += size;
  }
  return out;
}

// The rate the AAC decoder will use, from its own setup bytes inside «esds».
function aacRate(b: Uint8Array, from: number, to: number): number {
  let at = from + 4;
  // Descriptors: a tag, a length in seven-bit pieces, then the body.
  function open(tag: number) {
    if (b[at++] !== tag) fail();
    while (at < to && b[at]! & 0x80) at++;
    at++;
  }
  open(3);
  const flags = b[at + 2]!;
  if (flags & 0xe0) fail();
  at += 3;
  open(4);
  if (![0x40, 0x66, 0x67, 0x68].includes(b[at]!)) fail(); // AAC and nothing else
  at += 13;
  open(5);
  let bit = at * 8;
  const read = (n: number) => {
    let out = 0;
    for (let i = 0; i < n; i++, bit++) out = out * 2 + (((b[bit >> 3] ?? fail()) >> (7 - (bit & 7))) & 1);
    return out;
  };
  let kind = read(5);
  if (kind === 31) kind = 32 + read(6);
  if (![2, 5, 29].includes(kind)) fail(); // the kinds whose frames are 1,024 samples
  const index = read(4);
  const rate = index === 15 ? read(24) : RATES[index] ?? fail();
  return rate > 0 ? rate : fail();
}

function mp4(b: Uint8Array): number {
  const v = view(b);
  const u32 = (at: number) => v.getUint32(at);
  const inside = (box: Box, skip = 0) => boxes(b, box.body + skip, box.end);
  const only = (list: Box[], type: string) => {
    const found = list.filter((x) => x.type === type);
    return found.length === 1 ? found[0]! : fail();
  };

  const top = boxes(b, 0, b.length);
  if (top.some((x) => !TOP.includes(x.type))) return fail();
  const moov = inside(only(top, "moov"));
  const mdia = inside(only(inside(only(moov, "trak")), "mdia"));
  const mdhd = only(mdia, "mdhd");
  const timescale = u32(mdhd.body + (b[mdhd.body] === 1 ? 20 : 12));
  if (!timescale) return fail();
  const stbl = inside(only(inside(only(mdia, "minf")), "stbl"));
  const stsd = only(stbl, "stsd");
  if (u32(stsd.body + 4) !== 1) return fail();
  const entry = boxes(b, stsd.body + 8, stsd.end)[0] ?? fail();
  let rate = 0; // 0: Opus, which tells its own length
  if (entry.type === "mp4a") {
    const version = v.getUint16(entry.body + 8);
    const skip = version === 0 ? 28 : version === 1 ? 44 : fail();
    const children = inside(entry, skip);
    const wrapper = children.find((x) => x.type === "wave");
    const esds = only(wrapper ? inside(wrapper) : children, "esds");
    rate = aacRate(b, esds.body, esds.end);
  } else if (entry.type !== "Opus") return fail();

  const media = top.filter((x) => x.type === "mdat");
  let frames = 0;
  let ticks = 0;
  let sound = 0; // seconds, Opus
  let used = 0;
  let free = 0; // nothing before this has been read twice
  function sample(at: number, size: number, duration: number) {
    if (!size || at < free || !media.some((m) => at >= m.body && at + size <= m.end)) fail();
    free = at + size;
    used += size;
    frames++;
    ticks += duration;
    if (!rate) sound += opus(b.subarray(at, at + size));
  }
  // A table can claim billions of samples in a few bytes: never more than there are bytes.
  const sane = (n: number) => (n <= b.length ? n : fail());

  // The plain tables. A fragmented file leaves them empty.
  const stsz = stbl.find((x) => x.type === "stsz");
  const count = stsz ? sane(u32(stsz.body + 8)) : 0;
  if (count) {
    const fixed = u32(stsz!.body + 4);
    const durations: number[] = [];
    const stts = only(stbl, "stts");
    for (let i = 0, at = stts.body + 8; i < u32(stts.body + 4); i++, at += 8) {
      const n = sane(durations.length + u32(at)) - durations.length;
      for (let k = 0; k < n; k++) durations.push(u32(at + 4));
    }
    const chunks = stbl.find((x) => x.type === "stco") ?? only(stbl, "co64");
    const wide = chunks.type === "co64";
    const stsc = only(stbl, "stsc");
    const runs = Array.from({ length: sane(u32(stsc.body + 4)) }, (_, i) => ({ first: u32(stsc.body + 8 + i * 12), each: u32(stsc.body + 12 + i * 12) }));
    let done = 0;
    for (let chunk = 0; chunk < u32(chunks.body + 4) && done < count; chunk++) {
      let at = wide ? Number(v.getBigUint64(chunks.body + 8 + chunk * 8)) : u32(chunks.body + 8 + chunk * 4);
      const each = runs.findLast((r) => r.first <= chunk + 1)?.each ?? fail();
      for (let k = 0; k < each && done < count; k++, done++) {
        const size = fixed || u32(stsz!.body + 12 + done * 4);
        sample(at, size, durations[done] ?? 0);
        at += size;
      }
    }
    if (done !== count) return fail();
  }

  const mvex = moov.find((x) => x.type === "mvex");
  const trex = mvex ? inside(mvex).find((x) => x.type === "trex") : undefined;
  for (const moof of top.filter((x) => x.type === "moof")) {
    for (const traf of inside(moof).filter((x) => x.type === "traf")) {
      const parts = inside(traf);
      const tfhd = only(parts, "tfhd");
      const flags = u32(tfhd.body) & 0xffffff;
      let at = tfhd.body + 8;
      const next = (flag: number, size = 4) => (flags & flag ? ((at += size), size === 8 ? Number(v.getBigUint64(at - 8)) : u32(at - 4)) : null);
      const base = next(0x1, 8) ?? moof.start;
      next(0x2);
      const duration = next(0x8) ?? (trex ? u32(trex.body + 12) : 0);
      const size = next(0x10) ?? (trex ? u32(trex.body + 16) : 0);
      let data = base;
      for (const trun of parts.filter((x) => x.type === "trun")) {
        const has = u32(trun.body) & 0xffffff;
        const n = sane(u32(trun.body + 4));
        let p = trun.body + 8;
        if (has & 0x1) { data = base + v.getInt32(p); p += 4; }
        if (has & 0x4) p += 4;
        for (let i = 0; i < n; i++) {
          let d = duration, s = size;
          if (has & 0x100) { d = u32(p); p += 4; }
          if (has & 0x200) { s = u32(p); p += 4; }
          if (has & 0x400) p += 4;
          if (has & 0x800) p += 4;
          if (p > trun.end) return fail();
          sample(data, s, d);
          data += s;
        }
      }
    }
  }

  // Sound the tables say nothing about could be anything.
  const room = media.reduce((n, m) => n + m.end - m.body, 0);
  if (!frames || room - used > 4096 + room / 10) return fail();
  return Math.max(ticks / timescale, rate ? (frames * 1024) / rate : sound);
}

/** Seconds of sound in the file, or null when that cannot be told for certain. */
export function recordingSeconds(bytes: Uint8Array): number | null {
  try {
    const at = (from: number) => text(bytes, from, 4);
    // Told apart the same way as when it is sent on (lib/ai.ts).
    const read = at(4) === "ftyp" ? mp4 : at(0) === "RIFF" ? wav : at(0) === "OggS" ? ogg : at(0) === "\x1a\x45\xdf\xa3" ? webm : null;
    const seconds = read?.(bytes) ?? null;
    return seconds !== null && seconds > 0 && Number.isFinite(seconds) ? seconds : null;
  } catch {
    return null;
  }
}
