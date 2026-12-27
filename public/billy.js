// Billy: the cook, drawn in flat SVG, rigged at shoulders and elbows.
// createBilly(el) -> { setMood(m), setMouth(0..1), act(name) }

const INK = '#1b1412', SKIN = '#e9a97d', SHADE = '#c97f58', SHIRT = '#f4ecd9', STRIPE = '#2f4f74';
const APRON = '#c4432f', APRON_DK = '#9b2f22', HAT = '#fdf8ec', GOLD = '#f2b84b', CHROME = '#c9d3d6';

export const MOODS = ['opening', 'taking', 'suspicious', 'fired', 'worried', 'soft'];
export const ACTS = ['ring', 'write', 'point', 'wave', 'slam', 'serve'];

// Arm angles are degrees at shoulder (s) and elbow (e); "tool" is where the spatula points on screen.
const POSE = {
  opening:    { ls: 22,  le: 138,  rs: -38,  re: 80,   tool: -12, head: -3, hy: 0,  by: 0,  lid: .22, bl: [10, 0],   br: [-10, 0] },
  taking:     { ls: 18,  le: -114, rs: -18,  re: 114,  tool: -20, head: 5,  hy: 5,  by: 4,  lid: 0,   bl: [-2, -5],  br: [2, -5] },
  suspicious: { ls: 12,  le: -102, rs: -12,  re: 106,  tool: -55, head: -9, hy: 2,  by: 0,  lid: .55, bl: [14, 4],   br: [-4, -13] },
  fired:      { ls: 112, le: 58,   rs: -105, re: -70,  tool: -22, head: 0,  hy: -4, by: -5, lid: .12, bl: [24, 4],   br: [-24, 4] },
  worried:    { ls: 10,  le: -130, rs: -10,  re: 130,  tool: -48, head: 7,  hy: 4,  by: 2,  lid: 0,   bl: [-20, -6], br: [20, -6] },
  soft:       { ls: 16,  le: 24,   rs: -14,  re: 134,  tool: -28, head: 8,  hy: 2,  by: 0,  lid: .46, bl: [-6, -4],  br: [6, -4] },
};

const line = (d, w, c = INK, extra = '') =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const shape = (d, fill, w = 4) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const tube = (d, w, c) => line(d, w + 8) + line(d, w, c);
const at = (x, y, inner) => `<g transform="translate(${x} ${y})">${inner}</g>`;
const g = (cls, inner = '') => `<g class="${cls}">${inner}</g>`;

const hand = shape('M-15 -4 C-18 14 -4 22 8 18 C20 13 21 -2 13 -10 C5 -17 -12 -16 -15 -4Z', SKIN)
  + line('M-9 8 Q0 13 9 8', 3) + line('M-13 -3 Q-4 -1 -1 6', 3);

// a fist seen head on, the index finger coming straight at you
const pointHand = shape('M-20 -10 C-24 -24 22 -26 22 -8 L21 14 C18 27 -16 27 -20 14 Z', SKIN)
  + [-12, 1, 14].map((x) => `<rect x="${x - 7}" y="6" width="13" height="19" rx="6.5" fill="${SKIN}" stroke="${INK}" stroke-width="3"/>`).join('')
  + tube('M-20 -2 Q-6 6 8 1', 9, SKIN)
  + `<circle cx="5" cy="-12" r="12" fill="${SKIN}" stroke="${INK}" stroke-width="4"/>`
  + `<ellipse cx="5" cy="-13" rx="6.5" ry="7" fill="#f8d3ba" stroke="${INK}" stroke-width="2"/>`;

const spatula = shape('M-6 14 L-5 -30 L5 -30 L6 14 Z', '#8a5a34')
  + tube('M0 -30 L0 -54', 4, CHROME)
  + shape('M-13 -54 L13 -54 L18 -96 Q0 -101 -18 -96 Z', CHROME)
  + line('M-7 -64 L-8 -86 M0 -64 L0 -87 M7 -64 L8 -86', 3.5, '#5d6c72');

const pad = shape('M-26 -46 L22 -48 L25 16 L-23 18 Z', '#fbf1d3', 3.5)
  + line('M-19 -30 L17 -31 M-18 -18 L18 -19 M-17 -6 L19 -7 M-17 6 L19 5', 2, '#4f9a72')
  + line('M-14 -34 q5 -5 9 0 t9 0 M-13 -22 q4 -4 8 0 t8 -1', 2, '#5a5a60')
  + shape('M-27 -46 L22 -49 L22 -40 L-26 -38Z', APRON, 3);

const pencil = shape('M-5 -20 L5 -20 L5 18 L0 30 L-5 18 Z', GOLD, 3)
  + `<path d="M-2 25 L0 30 L2 25Z" fill="${INK}"/>`
  + shape('M-5 -28 L5 -28 L5 -20 L-5 -20Z', '#e8857f', 3);

const anchor = `<g class="by-tattoo">` + line('M0 -13 L0 13 M-7 -6 L7 -6 M-12 4 Q-11 14 0 13 Q11 14 12 4', 2.8, '#2d5470')
  + `<circle cy="-16" r="3.5" fill="none" stroke="#2d5470" stroke-width="2.4"/></g>`;

function arm(side) {
  const right = side === 'r';
  const upper = tube('M0 0 L0 64', 31, SKIN)
    + tube('M0 0 L0 27', 37, SHIRT) + line('M-17 11 L17 11 M-17 24 L17 24', 6, STRIPE);
  const fore = tube('M0 0 L0 58', 26, SKIN)
    + (right ? at(0, 29, anchor) : line('M-6 16 l4 5 M5 24 l3 5 M-4 34 l3 5', 2, SHADE));
  const held = right
    ? g('by-hand', hand) + g('by-pointhand', `<g transform="rotate(-127)">${pointHand}</g>`) + g('by-pencil', pencil)
    : g('by-tool', spatula) + g('by-pad', at(0, -8, pad)) + g('by-hand', hand);
  return at(right ? 248 : 112, 238,
    g(`by-j by-${side}s`, upper + at(0, 64, g(`by-j by-${side}e`, fore + at(0, 62, g(`by-j by-${side}h`, held))))));
}

const torso = shape('M140 214 C112 218 94 232 94 262 L104 410 L256 410 L266 262 C266 232 248 218 220 214 Z', SHIRT)
  + line('M100 244 Q180 252 260 244 M99 268 Q180 276 261 268 M100 292 Q180 300 260 292 M102 316 Q180 324 258 316 M103 340 L257 340 M105 364 L255 364', 9, STRIPE)
  + tube('M148 216 L142 266', 8, APRON_DK) + tube('M212 216 L218 266', 8, APRON_DK)
  + shape('M138 260 Q180 266 222 260 L228 326 L250 334 L252 410 L108 410 L110 334 L132 326 Z', APRON)
  + line('M112 336 Q180 348 248 336', 7, APRON_DK)
  + shape('M148 356 L212 356 L208 388 Q180 396 152 388 Z', APRON_DK, 3.5)
  + shape('M192 358 L197 340 L204 342 L200 358Z', GOLD, 2.5)
  + `<ellipse cx="157" cy="296" rx="9" ry="6" fill="${APRON_DK}" opacity=".7"/><circle cx="170" cy="305" r="3" fill="${APRON_DK}" opacity=".7"/>`
  + `<ellipse cx="214" cy="373" rx="6" ry="10" fill="#6f2117" opacity=".6"/>`
  // buttons of the apron straps
  + `<circle cx="143" cy="265" r="5" fill="${GOLD}" stroke="${INK}" stroke-width="2.5"/><circle cx="217" cy="265" r="5" fill="${GOLD}" stroke="${INK}" stroke-width="2.5"/>`;

const eye = at(153, 133,
  `<ellipse rx="15" ry="13" fill="#fff" stroke="${INK}" stroke-width="3.5"/>`
  + g('by-pupil', `<circle cx="2" cy="1" r="6" fill="${INK}"/><circle cx="4" cy="-1.5" r="2" fill="#fff"/>`)
  + at(0, -15, g('by-lid', shape('M-17 0 L17 0 L17 27 Q0 32 -17 27 Z', SKIN, 3.5))
      + g('by-blink', shape('M-17 0 L17 0 L17 27 Q0 32 -17 27 Z', SKIN, 3.5))));

const mouths = {
  opening: line('M-23 6 Q-2 -8 24 2', 5),
  taking: line('M-17 0 Q2 7 18 -3', 5),
  suspicious: line('M-21 3 L4 1 Q16 -1 22 -9', 5),
  fired: shape('M-29 -7 Q0 -15 29 -7 L27 13 Q0 5 -27 13 Z', '#fff', 4) + line('M-28 3 Q0 -6 28 3 M-14 -10 L-14 8 M0 -11 L0 6 M14 -10 L14 8', 2.5),
  worried: line('M-21 3 q7 -9 14 -1 t14 0 t14 -1', 4.5),
  soft: line('M-22 -4 Q0 17 23 -5', 5) + line('M-26 -7 l7 5 M27 -8 l-7 5', 3),
};

const openMouth = shape('M-24 -8 Q0 -14 24 -8 Q27 26 0 28 Q-27 26 -24 -8 Z', '#4a1512', 4)
  + `<path d="M-14 20 Q0 7 15 20 Q8 26 0 26 Q-8 26 -14 20Z" fill="#e0766a"/>`
  + shape('M-21 -8 Q0 -13 21 -8 L19 0 Q0 -4 -19 0 Z', '#fff', 2.5)
  + `<path d="M6 -10 L13 -9 L12 -2 L6 -2.6Z" fill="${GOLD}"/>`;

const head =
  // ears, and the earring
  `<circle cx="121" cy="146" r="14" fill="${SKIN}" stroke="${INK}" stroke-width="4"/><circle cx="239" cy="146" r="14" fill="${SKIN}" stroke="${INK}" stroke-width="4"/>`
  + `<circle cx="244" cy="166" r="9" fill="none" stroke="${INK}" stroke-width="8"/><circle cx="244" cy="166" r="9" fill="none" stroke="${GOLD}" stroke-width="4"/>`
  + shape('M123 98 C130 76 230 76 237 98 L240 166 C240 202 214 222 180 222 C146 222 120 202 120 166 Z', SKIN)
  + `<path d="M122 164 Q138 178 156 172 Q180 162 204 172 Q222 178 238 164 C238 202 214 220 180 220 C146 220 122 202 122 164Z" fill="#8d6658" opacity=".45"/>`
  + line('M134 190 l1 3 M145 202 l1 3 M160 209 l0 3 M199 210 l0 3 M215 201 l-1 3 M226 189 l-1 3', 2.5, '#5a3c33')
  // sideburns
  + shape('M123 100 L136 100 L134 136 L122 128 Z', '#4b3028', 3) + shape('M237 100 L224 100 L226 120 L238 116 Z', '#4b3028', 3)
  + g('by-cheeks', `<ellipse cx="139" cy="163" rx="12" ry="7" fill="#e2574a"/><ellipse cx="222" cy="163" rx="12" ry="7" fill="#e2574a"/>`)
  + eye
  // the patch
  + line('M121 104 Q170 108 208 124 M222 142 L239 156', 6)
  + shape('M190 122 Q209 112 228 124 Q228 150 210 152 Q190 148 190 122 Z', INK)
  + line('M203 128 l10 10 M213 128 l-10 10', 2.5, '#6d625e')
  + at(153, 111, g('by-brow by-bl', line('M-19 2 Q-2 -7 19 1', 10, '#3a241e')))
  + at(209, 109, g('by-brow by-br', line('M-19 1 Q2 -7 19 2', 10, '#3a241e')))
  + shape('M175 128 C176 146 160 154 165 165 C172 176 199 173 200 162 C201 154 190 150 188 141', '#de9269', 4)
  + at(180, 193, Object.entries(mouths).map(([m, d]) => g(`by-mouth by-mouth-${m}`, d)).join('')
      + g('by-open', g('by-jaw', openMouth)))
  + g('by-toothpick', tube('M197 193 L231 206', 2.5, '#e9cf97'))
  // paper hat: skull over two crossed spatulas
  + shape('M116 101 L131 48 Q156 58 181 37 Q206 58 229 46 L244 101 Q180 82 116 101 Z', HAT)
  + line('M123 82 Q180 66 237 81', 7, APRON)
  + at(180, 57, line('M-13 9 L13 -7 M13 9 L-13 -7', 3.5)
      + `<circle cy="-2" r="8" fill="${HAT}" stroke="${INK}" stroke-width="3"/><rect x="-4" y="3" width="8" height="6" rx="1.5" fill="${HAT}" stroke="${INK}" stroke-width="2.5"/>`
      + `<circle cx="-3" cy="-2" r="2" fill="${INK}"/><circle cx="3" cy="-2" r="2" fill="${INK}"/>`);

const puff = 'M-12 6 C-22 4 -20 -10 -9 -8 C-8 -20 10 -19 10 -7 C21 -8 21 8 10 8 C6 14 -6 14 -12 6 Z';
const steam = g('by-steam', at(95, 126, g('by-puff', shape(puff, '#eef4f4', 3))) + at(265, 126, g('by-puff by-puff2', shape(puff, '#eef4f4', 3))));
const sweat = g('by-sweat', shape('M246 90 C252 101 257 107 254 113 C250 120 239 118 238 111 C237 104 243 99 246 90 Z', '#9fd8ee', 3));

const bell = g('by-prop by-bell', at(298, 383,
  shape('M-34 12 L34 12 L30 24 L-30 24 Z', '#4a3a34') + shape('M-29 12 C-29 -26 29 -26 29 12 Z', GOLD)
  + shape('M-5 -17 L5 -17 L5 -26 L-5 -26Z', CHROME, 3) + line('M-18 2 Q-15 -11 -3 -13', 4, '#fff0c4'))
  + g('by-ding', line('M262 352 l-13 -10 M298 342 l0 -16 M334 352 l13 -10', 5, GOLD)));

const plate = g('by-prop by-plate', g('by-dish',
  `<ellipse rx="66" ry="16" fill="#eef2f3" stroke="${INK}" stroke-width="4"/><ellipse rx="47" ry="9" fill="none" stroke="#a8bcc2" stroke-width="2.5"/>`
  + shape('M-32 -4 Q0 6 32 -4 L29 -15 Q0 -9 -29 -15 Z', '#d99a4e', 3.5)
  + shape('M-33 -16 Q0 -8 33 -16 L31 -25 Q0 -20 -31 -25 Z', '#6b3a26', 3.5)
  + shape('M-32 -25 L-6 -22 L2 -13 L10 -23 L32 -25 Z', GOLD, 3)
  + shape('M-32 -27 C-32 -58 32 -58 32 -27 Q0 -20 -32 -27 Z', '#e5a957', 3.5)
  + line('M-13 -43 l4 2 M2 -48 l4 1 M14 -40 l4 2', 3, '#fff3d0')));

const impact = g('by-impact', line('M250 392 l-30 -12 M262 374 l-18 -22 M318 374 l18 -22 M330 392 l26 -12', 6, GOLD));

const SVG = `<svg class="by-svg" viewBox="0 0 360 400" role="img" aria-label="Billy">
${g('by-all', g('by-breath', g('by-body', torso
  + shape('M156 196 L156 224 Q180 240 204 224 L204 196 Z', SHADE)
  + at(180, 214, g('by-head', at(-180, -214, head + sweat + steam)))
  + arm('l') + arm('r') + plate)))}
${bell}${impact}
</svg>`;

// Act scripts: [offset, value] per joint. Each one ends back on the mood's own pose.
const flip = (vals, from = .12, to = .88) => vals.map((v, i) => [from + (i * (to - from)) / (vals.length - 1), v]);
const hold = (v, from = .2, to = .82) => [[from, v], [to, v]];

const SCRIPTS = {
  ring: {
    ms: 1100, show: ['bell'], key: { rs: -30, re: 12 },
    rs: [[.16, -62], [.3, -30], [.4, -48], [.52, -30], [.82, -34]],
    re: [[.16, -38], [.3, 12], [.4, -6], [.52, 12], [.82, 10]],
    extra: [['.by-ding', [[0, 0], [.29, 0], [.32, 1], [.4, 0], [.51, 0], [.54, 1], [.75, 0], [1, 0]], 'opacity']],
  },
  write: {
    ms: 1500, show: ['pad', 'pencil'], hide: ['tool'], key: { ls: 18, le: -114, rs: -18, re: 114 },
    ls: hold(18, .14, .88), le: hold(-114, .14, .88), rs: hold(-18, .14, .88),
    re: flip([114, 104, 118, 106, 120, 108, 116, 102, 114]),
  },
  point: {
    ms: 1100, show: ['pointhand'], hide: ['hand-r'], key: { rs: -25, re: 152 },
    rs: hold(-25), re: hold(152),
    rh: [[.18, 'scale(1.15)'], [.3, 'scale(1.75)'], [.42, 'scale(1.35)'], [.54, 'scale(1.75)'], [.82, 'scale(1.55)']],
  },
  wave: {
    ms: 1300, key: { ls: 122, le: 48 },
    ls: hold(122, .16, .84), le: flip([48, 80, 24, 80, 24, 56], .16, .84),
  },
  slam: {
    ms: 900, key: { rs: -24, re: 10 },
    rs: [[.28, -138], [.38, -146], [.48, -24], [.8, -24]],
    re: [[.28, -36], [.38, -44], [.48, 10], [.8, 10]],
    extra: [
      ['.by-impact', [[0, 0], [.46, 0], [.49, 1], [.66, 0], [1, 0]], 'opacity'],
      ['.by-all', [[0, 'translateY(0px)'], [.47, 'translateY(0px)'], [.52, 'translateY(9px)'], [.6, 'translateY(-4px)'], [.7, 'translateY(2px)'], [.8, 'translateY(0px)'], [1, 'translateY(0px)']], 'transform'],
    ],
  },
  serve: {
    ms: 1700, show: ['plate'], hide: ['tool'], key: { ls: 14, le: -60, rs: -14, re: 60 },
    ls: hold(14), le: hold(-60), rs: hold(-14), re: hold(60),
    extra: [['.by-dish', [[0, 'translate(180px, 322px) scale(.9)'], [.22, 'translate(180px, 322px) scale(.95)'], [.46, 'translate(180px, 336px) scale(1.2)'], [.82, 'translate(180px, 336px) scale(1.2)'], [1, 'translate(180px, 330px) scale(1.05)']], 'transform']],
  },
};

const PROPS = {
  bell: '.by-bell', pad: '.by-pad', pencil: '.by-pencil', plate: '.by-plate',
  pointhand: '.by-pointhand', tool: '.by-tool', 'hand-r': '.by-rh .by-hand',
};

function linkStyles() {
  const href = new URL('billy.css', import.meta.url).href;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) return;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
}

export function createBilly(el) {
  linkStyles();
  el.innerHTML = SVG;
  const svg = el.querySelector('svg');
  const q = (s) => svg.querySelector(s);
  const jaw = q('.by-jaw'), open = q('.by-open');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let mood = 'opening', running = [];

  const rot = (deg) => `rotate(${deg}deg)`;
  const toolAngle = (p) => p.tool - (p.ls + p.le);

  function setMood(m) {
    if (!POSE[m]) return;
    mood = m;
    const p = POSE[m];
    svg.dataset.mood = m;
    svg.setAttribute('aria-label', `Billy the cook, ${m === 'taking' ? 'taking your order' : m === 'opening' ? 'behind the counter' : m === 'fired' ? 'fired up' : m}`);
    for (const j of ['ls', 'le', 'rs', 're']) q(`.by-${j}`).style.transform = rot(p[j]);
    q('.by-lh').style.transform = rot(0);
    q('.by-tool').style.transform = rot(toolAngle(p));
    // pad stays upright in whatever hand position the pose has
    q('.by-pad').style.transform = rot(-(POSE.taking.ls + POSE.taking.le));
    q('.by-pencil').style.transform = rot(-(POSE.taking.rs + POSE.taking.re) + 46);
    q('.by-head').style.transform = `translateY(${p.hy}px) rotate(${p.head}deg)`;
    q('.by-body').style.transform = `translateY(${p.by}px)`;
    q('.by-lid').style.transform = `scaleY(${p.lid})`;
    for (const k of ['bl', 'br']) q(`.by-${k}`).style.transform = `translateY(${p[k][1]}px) rotate(${p[k][0]}deg)`;
  }

  function setMouth(v) {
    const n = Math.min(1, Math.max(0, Number(v) || 0));
    const talking = n > .06;
    svg.classList.toggle('by-talking', talking);
    open.style.opacity = talking ? 1 : 0;
    jaw.style.transform = `scale(${1 - n * .12}, ${talking ? .28 + n * .87 : .28})`;
  }

  function play(node, frames, ms, easing = 'cubic-bezier(0.77, 0, 0.175, 1)') {
    if (!node?.animate) return;
    // easing sits on each keyframe so every beat of the act gets its own push
    running.push(node.animate(frames.map((f) => ({ easing, ...f })), { duration: ms }));
  }

  function act(name) {
    const s = SCRIPTS[name];
    if (!s) return Promise.resolve();
    running.forEach((a) => a.cancel());
    running = [];
    const p = POSE[mood], calm = still.matches;
    const ms = calm ? 900 : s.ms;

    const joints = { ...s };
    if (calm) for (const [j, v] of Object.entries(s.key)) joints[j] = [[0, v], [1, v]];
    for (const j of ['ls', 'le', 'rs', 're']) {
      if (!joints[j]) continue;
      const beats = joints[j].map(([offset, v]) => ({ offset, transform: rot(v) }));
      play(q(`.by-${j}`), calm ? beats : [{ offset: 0, transform: rot(p[j]) }, ...beats, { offset: 1, transform: rot(p[j]) }], ms);
    }
    // the spatula keeps its own angle on screen while the arm swings
    if (s.ls) play(q('.by-tool'), [{ transform: rot(toolAngle(p)) }, { offset: .2, transform: rot(-20 - (s.key.ls + s.key.le)) }, { offset: .82, transform: rot(-20 - (s.key.ls + s.key.le)) }, { transform: rot(toolAngle(p)) }], ms);
    if (s.rh && !calm) play(q('.by-rh'), [{ offset: 0, transform: 'scale(1)' }, ...s.rh.map(([offset, transform]) => ({ offset, transform })), { offset: 1, transform: 'scale(1)' }], ms);

    const flash = (prop, to) => play(q(PROPS[prop]), [{ offset: 0, opacity: 1 - to }, { offset: .1, opacity: to }, { offset: .9, opacity: to }, { offset: 1, opacity: 1 - to }], ms, 'linear');
    // whatever the mood already holds stays put
    const held = mood === 'taking' ? ['pad', 'pencil'] : [];
    const show = (s.show || []).filter((n) => !held.includes(n));
    show.forEach((n) => flash(n, 1));
    (s.hide || []).forEach((n) => flash(n, 0));
    if (mood === 'taking' && name !== 'write') {
      flash('pad', 0);
      flash('pencil', 0);
    }

    if (!calm) for (const [sel, frames, prop] of s.extra || []) {
      play(q(sel), frames.map(([offset, v]) => ({ offset, [prop]: v })), ms, prop === 'opacity' ? 'linear' : undefined);
    }
    return Promise.all(running.map((a) => a.finished)).then(() => {}, () => {});
  }

  setMood(mood);
  setMouth(0);
  return { setMood, setMouth, act };
}
