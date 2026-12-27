// Billy talks fast. His voice model has no speed control, so the pace is made here, with the pitch left alone.
export const PACE = 1.14;
// Played this much slower he is a bigger man, deeper by a semitone and a half. The pace above makes up for it.
export const DEEP = 0.92;

/** The same voice, sooner: short pieces laid closer together, each slid to where the waves line up. */
export function quicken(input, rate, pace = PACE) {
  const half = Math.round(rate * 0.015), size = half * 2, reach = Math.round(rate * 0.008);
  if (pace === 1 || input.length < size * 3) return input;
  const out = new Float32Array(Math.ceil(input.length / pace) + size);
  const fade = Float32Array.from({ length: half }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / half));
  out.set(input.subarray(0, half));
  let from = 0, to = half;
  for (;;) {
    // What would come next if nothing were skipped: the new piece must look like this.
    const next = from + half;
    const aim = Math.round(to * pace);
    if (Math.max(aim, next) + reach + size > input.length) break;
    let best = aim, score = -Infinity;
    for (let at = Math.max(0, aim - reach); at <= aim + reach; at += 2) {
      let match = 0, power = 1e-9;
      for (let i = 0; i < half; i += 4) { match += input[next + i] * input[at + i]; power += input[at + i] ** 2; }
      const s = match / Math.sqrt(power);
      if (s > score) { score = s; best = at; }
    }
    for (let i = 0; i < half; i++) out[to + i] = input[next + i] * (1 - fade[i]) + input[best + i] * fade[i];
    from = best;
    to += half;
  }
  // The tail, as it is.
  const rest = input.subarray(from + half);
  const room = Math.min(rest.length, out.length - to);
  out.set(rest.subarray(0, room), to);
  return out.subarray(0, to + room);
}
