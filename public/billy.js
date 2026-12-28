// Billy: the cook, drawn in flat SVG, rigged at shoulders and elbows.
// createBilly(el) -> { setMood(m), setMouth(0..1), setPencil(0..1), act(name) }
// act("lean") is held until act("rest"); every other act ends by itself.

const INK = '#1b1412', SKIN = '#e9a97d', SHADE = '#c97f58';
// his T-shirt: A faded Cape Cod blue, B washed-out white sand
const TEES = { A: { cloth: '#5f86a0', fold: '#456b85', worn: '#7a9fb6' }, B: { cloth: '#efe6d2', fold: '#cdbf9f', worn: '#fbf5e6' } };
const TEE = TEES.B;
const LOGO_RED = '#9e0012';
const APRON = '#c4432f', APRON_DK = '#9b2f22', HAT = '#fdf8ec', GOLD = '#f2b84b', CHROME = '#c9d3d6';

export const MOODS = ['opening', 'taking', 'suspicious', 'fired', 'worried', 'soft'];
export const ACTS = ['ring', 'write', 'point', 'wave', 'slam', 'serve', 'lean', 'patch', 'hat', 'fan', 'oops', 'duck', 'think', 'tear', 'sing'];

// Arm angles are degrees at shoulder (s) and elbow (e); "tool" is where the spatula points on screen.
const POSE = {
  opening:    { ls: 22,  le: 138,  rs: -38,  re: 80,   tool: -12, head: -3, hy: 0,  by: 0,  lid: .22, bl: [10, 0],   br: [-10, 0] },
  taking:     { ls: 18,  le: -62,  rs: -18,  re: 62,   tool: -20, head: 5,  hy: 5,  by: 4,  lid: 0,   bl: [-2, -5],  br: [2, -5] },
  suspicious: { ls: 12,  le: -70,  rs: -12,  re: 74,   tool: -55, head: -9, hy: 2,  by: 0,  lid: .55, bl: [14, 4],   br: [-4, -13] },
  fired:      { ls: 112, le: 58,   rs: -105, re: -70,  tool: -22, head: 0,  hy: -4, by: -5, lid: .12, bl: [24, 4],   br: [-24, 4] },
  worried:    { ls: 10,  le: -74,  rs: -10,  re: 74,   tool: -48, head: 7,  hy: 4,  by: 2,  lid: 0,   bl: [-20, -6], br: [20, -6] },
  soft:       { ls: 16,  le: 24,   rs: -14,  re: 82,   tool: -28, head: 8,  hy: 2,  by: 0,  lid: .46, bl: [-6, -4],  br: [6, -4] },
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

// a crease: a sliver of shadow with no outline, then one loose ink line along its top
const fold = (d, w = 2.2) => `<path d="${d}" fill="${TEE.fold}"/>` + line(d.slice(0, d.indexOf(' Q', d.indexOf(' Q') + 1)), w);

// a short sleeve with a crooked hem and two hard creases
const sleeve = shape('M-20 2 C-21 -26 21 -26 20 2 L22 31 L14 36 L4 33 L-19 40 Z', TEE.cloth)
  + fold('M-20 8 Q-4 12 12 25 Q-6 20 -20 16 Z') + fold('M20 14 Q8 20 2 30 Q12 26 21 23 Z')
  + line('M-18 33 L3 27 L20 26', 2);

function arm(side) {
  const right = side === 'r';
  const upper = tube('M0 0 L0 64', 31, SKIN) + (right ? at(0, 0, `<g transform="scale(-1 1)">${sleeve}</g>`) : sleeve);
  const fore = tube('M0 0 L0 58', 26, SKIN)
    + (right ? at(0, 29, anchor) : line('M-6 16 l4 5 M5 24 l3 5 M-4 34 l3 5', 2, SHADE));
  const held = right
    ? g('by-upright', check) + g('by-hand', hand) + g('by-pointhand', `<g transform="rotate(-127)">${pointHand}</g>`) + g('by-pencil', pencil)
    : g('by-tool', spatula) + g('by-pad', at(-12, 6, pad)) + g('by-hand', hand);
  return at(right ? 248 : 112, 238,
    g(`by-j by-${side}s`, upper + at(0, 64, g(`by-j by-${side}e`, fore + at(0, 62, g(`by-j by-${side}h`, held))))));
}

// Our two B's, traced from the official logo (in its own pixels), then pressed onto the shirt.
// The print sinks a little where the belly crease crosses it.
const LOGO_B = [
  'M360 340 C355 326 376 322 420 318 C450 314 480 314 500 315 C602 320 670 376 670 480 C670 562 636 610 574 637 C608 650 642 668 680 698 C716 730 728 776 728 828 C728 882 700 912 660 928 C620 946 576 950 500 950 C440 951 410 952 380 952 C358 952 352 936 353 910 C354 830 353 740 354 660 C356 620 358 590 358 560 C359 500 361 440 362 400 Z',
  'M477 347 C522 346 560 351 590 366 C620 385 632 422 630 490 C628 532 614 556 590 575 C560 602 524 618 478 622 C470 622 473 608 474 590 C474 540 475 420 477 347 Z',
  'M470 655 C506 655 540 660 570 673 C630 698 665 750 665 825 C665 878 632 904 590 915 C558 924 520 925 478 924 C473 924 475 900 472 830 C472 800 475 790 473 770 C472 730 470 690 470 655 Z',
];
const press = (x, y) => {
  const k = 72 / 823;
  const X = 144 + (x - 353) * k, Y = 245 + (y - 315) * k;
  const near = Math.max(0, 1 - Math.abs(Y - (292 - (X - 144) * .34)) / 15);
  return [X + near * 1.6, Y + near * 2.4].map((v) => Math.round(v * 10) / 10).join(' ');
};
const letter = (dx) => LOGO_B.map((d) => d.replace(/(\d+) (\d+)/g, (_, x, y) => press(+x + dx, +y))).join(' ');
const logo = g('by-logo', [0, 448].map((dx) => `<path d="${letter(dx)}" fill="${LOGO_RED}" fill-rule="evenodd" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`).join('')
  // cracks in an old print
  + line('M145 262 l6 -2 l3 3 l6 -1 M159 290 l5 -4 l5 1 M188 252 l5 3 l2 5 M196 282 l7 -3 l4 2 l8 -3 M208 268 l5 -1', 1.1, TEE.cloth));

// a T-shirt he slept in
const torso = shape('M140 214 C112 218 94 232 94 262 C96 284 104 296 100 312 C99 320 108 324 104 332 L102 410 L258 410 L256 334 C250 326 262 320 261 310 C256 294 266 284 266 262 C266 232 248 218 220 214 Z', TEE.cloth)
  // skin in the stretched neck, and the collar band sagging to one side
  + shape('M147 215 C152 236 170 244 184 240 C200 236 210 227 214 214 Z', SHADE, 0)
  + tube('M146 214 C150 237 170 246 185 241 C201 237 211 228 215 213', 6, TEE.worn)
  + line('M160 237 l2 -5 M173 243 l1 -6 M190 240 l-1 -6 M204 230 l-4 -4', 1.6)
  // pulled from the armpits
  + fold('M130 258 Q146 268 150 292 Q140 276 129 270 Z', 2.6) + fold('M126 280 Q138 292 137 308 Q132 296 123 292 Z')
  + fold('M230 256 Q216 266 213 284 Q222 272 232 268 Z', 2.6) + fold('M237 280 Q224 288 222 306 Q230 294 240 291 Z')
  // across the belly
  + fold('M106 312 Q142 330 182 316 Q148 338 106 322 Z', 2.6) + fold('M254 298 Q232 318 190 323 Q232 328 255 309 Z', 2.6)
  + fold('M150 302 Q164 310 184 306 Q168 316 154 310 Z', 2)
  + line('M112 330 q8 -5 14 1 M236 332 q8 -7 15 -2', 2.4)
  + logo
  // one old coffee stain
  + `<path d="M160 312 c7 -6 17 -1 14 7 c-2 8 -14 8 -16 2 c-2 -3 -1 -7 2 -9Z" fill="#7a5626" fill-opacity=".4" stroke="#6b4a1f" stroke-opacity=".75" stroke-width="1.8"/><circle cx="180" cy="323" r="2.4" fill="#6b4a1f" opacity=".7"/>`
  // the half apron, tied at the waist
  + shape('M104 340 Q180 354 256 340 L260 410 L100 410 Z', APRON)
  + shape('M102 334 Q180 349 258 333 L259 347 Q180 363 101 348 Z', APRON_DK, 3.5)
  + line('M126 362 q-4 18 -12 34 M238 360 q3 16 12 30', 3.5, APRON_DK)
  + shape('M121 347 C108 356 112 372 106 384 L117 386 C120 372 126 362 129 350 Z', APRON_DK, 3)
  + shape('M128 348 C130 362 138 368 136 380 L146 377 C144 364 138 356 136 346 Z', APRON_DK, 3)
  + shape('M119 339 Q129 332 139 340 Q141 353 129 353 Q117 352 119 339 Z', APRON, 3)
  + g('by-stub', shape('M191 332 L201 332 L201 364 L191 364 Z', GOLD, 2.5) + shape('M191 326 L201 326 L201 333 L191 333 Z', '#e8857f', 2.5)
      + line('M191 336 L201 336', 2.5, CHROME))
  + shape('M148 364 L212 364 L208 394 Q180 402 152 394 Z', APRON_DK, 3.5)
  + `<ellipse cx="162" cy="362" rx="7" ry="4" fill="#6f2117" opacity=".6"/><circle cx="173" cy="368" r="2.5" fill="#6f2117" opacity=".6"/>`
  + `<ellipse cx="226" cy="378" rx="6" ry="10" fill="#6f2117" opacity=".6"/>`
  + `<path d="M124 374 q9 -6 13 2 q-2 9 -11 6 q-6 -3 -2 -8Z" fill="#8a6a2e" opacity=".4"/>`;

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
  // ink shadow under the hat, and an old scar
  + `<path d="M124 99 Q180 81 236 99 L237 108 Q180 93 123 108 Z" fill="${INK}" opacity=".14"/>`
  + line('M130 171 L147 182', 3, '#9a4b3b') + line('M134 178 l4 -6 M140 182 l4 -6', 2, '#9a4b3b')
  + g('by-cheeks', `<ellipse cx="139" cy="163" rx="12" ry="7" fill="#e2574a"/><ellipse cx="222" cy="163" rx="12" ry="7" fill="#e2574a"/>`)
  + eye
  // the patch
  + line('M121 104 Q170 108 208 124 M222 142 L239 156', 6)
  + line('M199 134 q10 7 20 0 M205 139 l-2 5 M214 139 l2 5', 3)
  + g('by-patch', shape('M190 122 Q209 112 228 124 Q228 150 210 152 Q190 148 190 122 Z', INK)
      + line('M203 128 l10 10 M213 128 l-10 10', 2.5, '#6d625e'))
  + at(153, 111, g('by-brow by-bl', line('M-19 2 Q-2 -7 19 1', 10, '#3a241e')))
  + at(209, 109, g('by-brow by-br', line('M-19 1 Q2 -7 19 2', 10, '#3a241e')))
  + shape('M175 128 C176 146 160 154 165 165 C172 176 199 173 200 162 C201 154 190 150 188 141', '#de9269', 4)
  + at(180, 193, Object.entries(mouths).map(([m, d]) => g(`by-mouth by-mouth-${m}`, d)).join('')
      + g('by-open', g('by-jaw', openMouth)))
  + g('by-toothpick', tube('M197 193 L231 206', 2.5, '#e9cf97'))
  // paper hat: skull over two crossed spatulas
  + g('by-hat', shape('M116 101 L131 48 Q156 58 181 37 Q206 58 229 46 L244 101 Q180 82 116 101 Z', HAT)
  + line('M123 82 Q180 66 237 81', 7, APRON)
  + at(180, 57, line('M-13 9 L13 -7 M13 9 L-13 -7', 3.5)
      + `<circle cy="-2" r="8" fill="${HAT}" stroke="${INK}" stroke-width="3"/><rect x="-4" y="3" width="8" height="6" rx="1.5" fill="${HAT}" stroke="${INK}" stroke-width="2.5"/>`
      + `<circle cx="-3" cy="-2" r="2" fill="${INK}"/><circle cx="3" cy="-2" r="2" fill="${INK}"/>`)
    + `<ellipse cx="217" cy="66" rx="7" ry="5" fill="#8a6a2e" opacity=".28"/>`);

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

const half = (d, lines) => shape(d, '#fbf1d3', 3) + line(lines, 2, '#4f9a72');
const check = g('by-check', g('by-checkbot', half('M-22 -34 L-13 -29 L-5 -35 L4 -29 L13 -35 L22 -31 L22 6 L-22 6 Z', 'M-15 -20 L15 -20 M-15 -9 L15 -9'))
  + g('by-checktop', half('M-22 -68 L22 -68 L22 -31 L13 -35 L4 -29 L-5 -35 L-13 -29 L-22 -34 Z', 'M-15 -56 L15 -56 M-15 -45 L15 -45')));

const note = 'M0 0 L0 -30 Q14 -26 14 -12 M0 0 a8 6 0 1 1 -1 -1';
const notes = g('by-note by-note1', at(70, 120, line(note, 9) + line(note, 4, GOLD)))
  + g('by-note by-note2', at(292, 100, line(note, 9) + line(note, 4, '#9fd8ee')));
const huff = g('by-huff', line('M163 188 q-12 -34 -4 -72 M180 182 q6 -34 -2 -74 M197 188 q14 -34 6 -72', 5, '#eef4f4'));

let uid = 0;
const SVG = `<svg class="by-svg" viewBox="0 0 360 400" role="img" aria-label="Billy">
<defs><clipPath class="by-counter"><rect x="-200" y="-300" width="760" height="712"/></clipPath></defs>
${g('by-under', g('by-all', g('by-breath', g('by-body', torso
  + shape('M156 196 L156 224 Q180 240 204 224 L204 196 Z', SHADE)
  + at(180, 214, g('by-head', at(-180, -214, head + huff + sweat + steam)))
  + arm('l') + arm('r') + plate))))}
${bell}${impact}${notes}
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
    ms: 1500, show: ['pad', 'pencil'], hide: ['tool'], key: { ls: 18, le: -62, rs: -18, re: 62 },
    ls: hold(18, .14, .88), le: hold(-62, .14, .88), rs: hold(-18, .14, .88),
    re: flip([62, 52, 66, 54, 68, 56, 64, 50, 62]),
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

// The newer acts move the face and body too, so each is built from the pose he is in right now.
const EASE = 'cubic-bezier(0.77, 0, 0.175, 1)';
const headAt = (p, x = 0, y = 0, r = 0) => `translate(${p.hx + x}px, ${p.hy + y}px) rotate(${p.head + r}deg)`;
const browAt = (p, k, y = 0, r = 0) => `translateY(${p[k][1] + y}px) rotate(${p[k][0] + r}deg)`;
const xy = (x, y) => `translate(${x}px, ${y}px)`;
const track = (sel, base, beats, prop = 'transform') => [sel, [[0, base], ...beats, [1, base]], prop];
// opacity that switches on at a and off at b
const during = (sel, a, b, base = 0, on = 1) => [sel, [[0, base], [a, base], [a + .01, on], [b, on], [b + .01, base], [1, base]], 'opacity'];
// wear one mouth (or none, with null) from a to b
const wear = (mood, name, a, b) => [
  ...MOODS.map((m) => during(`.by-mouth-${m}`, a, b, m === mood ? 1 : 0, m === name ? 1 : 0)),
  during('.by-toothpick', a, b, ['opening', 'suspicious', 'worried'].includes(mood) ? 1 : 0, 0),
];
const jaw = (beats) => track('.by-jaw', 'scale(1, 0.28)', beats.map(([o, x, y]) => [o, `scale(${x}, ${y})`]));

Object.assign(SCRIPTS, {
  // eyebrow up, a beat later the patch slips
  patch: (p) => ({
    ms: 1700,
    extra: [
      track('.by-br', browAt(p, 'br'), [[.14, browAt(p, 'br', -17, -9)], [.84, browAt(p, 'br', -17, -9)]]),
      track('.by-head', headAt(p), [[.16, headAt(p, 0, -2, -4)], [.84, headAt(p, 0, -2, -4)]]),
      track('.by-patch', 'translateY(0px) rotate(0deg)', [[.38, 'translateY(0px) rotate(0deg)'], [.47, 'translateY(8px) rotate(30deg)'],
        [.54, 'translateY(6px) rotate(21deg)'], [.6, 'translateY(7px) rotate(26deg)'], [.84, 'translateY(7px) rotate(26deg)']]),
      track('.by-pupil', xy(0, 0), [[.5, xy(0, 0)], [.56, xy(6, 3)], [.82, xy(6, 3)]]),
    ],
    calm: [['.by-patch', 'translateY(7px) rotate(26deg)'], ['.by-br', browAt(p, 'br', -17, -9)]],
  }),
  // the bell knocks his hat flat, he blows it straight
  hat: (p, m) => ({
    ms: 2100, show: ['bell'],
    extra: [
      during('.by-ding', .08, .2),
      track('.by-hat', 'scale(1, 1)', [[.1, 'scale(1, 1)'], [.17, 'scale(1.3, 0.26)'], [.22, 'scale(1.22, 0.36)'], [.6, 'scale(1.22, 0.34)'],
        [.7, 'scale(0.9, 1.22)'], [.79, 'scale(1.05, 0.94)'], [.87, 'scale(1, 1)']]),
      track('.by-pupil', xy(0, 0), [[.24, xy(0, 0)], [.31, xy(1, -6)], [.78, xy(1, -6)]]),
      track('.by-head', headAt(p), [[.17, headAt(p, 0, 7)], [.42, headAt(p, 0, 3)], [.54, headAt(p, 0, -5)], [.68, headAt(p, 0, -5)]]),
      ...wear(m, null, .46, .72), during('.by-open', .46, .72),
      jaw([[.46, .4, .5], [.54, .34, .62], [.66, .34, .62], [.72, .4, .4]]),
      during('.by-huff', .52, .68),
      ['.by-huff', [[0, xy(0, 14)], [.52, xy(0, 14)], [.69, xy(0, -16)], [1, xy(0, -16)]], 'transform'],
    ],
    calm: [['.by-hat', 'scale(1.22, 0.34)']],
  }),
  // fans off his own steam
  fan: (p, m) => ({
    ms: 1800, key: { rs: -116, re: -52 },
    rs: hold(-116, .16, .84), re: flip([-30, -88, -24, -90, -26, -88, -40], .18, .84),
    extra: [
      during('.by-steam', .02, .9, m === 'fired' ? 1 : 0),
      track('.by-puff', xy(0, 0) + ' scale(1)', [[.1, 'translate(0px, -4px) scale(1.15)'], [.3, 'translate(-8px, -14px) scale(1.1)'], [.5, 'translate(-4px, -8px) scale(1.2)'], [.82, 'translate(-26px, -34px) scale(0.6)']]),
      track('.by-head', headAt(p), [[.18, headAt(p, -8, 0, -8)], [.82, headAt(p, -8, 0, -8)]]),
      track('.by-lid', `scaleY(${p.lid})`, [[.18, 'scaleY(0.62)'], [.82, 'scaleY(0.62)']]),
    ],
  }),
  // rings the bell by accident, looks for witnesses
  oops: (p, m) => ({
    ms: 2500, show: ['bell'], key: { rs: -24, re: 10 },
    rs: [[.1, -58], [.17, -24], [.24, -24], [.3, -44], [.8, -44]],
    re: [[.1, -20], [.17, 10], [.24, 10], [.3, 60], [.8, 60]],
    extra: [
      during('.by-ding', .17, .27),
      track('.by-body', `translateY(${p.by}px)`, [[.24, `translateY(${p.by}px)`], [.29, `translateY(${p.by - 8}px)`], [.8, `translateY(${p.by - 8}px)`]]),
      track('.by-pupil', xy(0, 0), [[.34, xy(0, 0)], [.39, xy(-9, 0)], [.52, xy(-9, 0)], [.58, xy(7, 0)], [.72, xy(7, 0)], [.78, xy(0, 0)]]),
      track('.by-head', headAt(p), [[.34, headAt(p, 0, 3)], [.41, headAt(p, -7, 3, -7)], [.52, headAt(p, -7, 3, -7)], [.6, headAt(p, 7, 3, 7)], [.72, headAt(p, 7, 3, 7)]]),
      track('.by-lid', `scaleY(${p.lid})`, [[.19, 'scaleY(0)'], [.8, 'scaleY(0)']]),
      ...wear(m, 'worried', .2, .84),
    ],
  }),
  // drops behind the counter, eyes come up first
  duck: (p) => ({
    ms: 2600, clip: true,
    extra: [
      ['.by-all', [[0, xy(0, 0)], [.06, xy(0, -10)], [.17, xy(0, 390)], [.32, xy(0, 390)], [.45, xy(0, 262)], [.74, xy(0, 262)], [.9, xy(0, -8)], [1, xy(0, 0)]], 'transform'],
      track('.by-pupil', xy(0, 0), [[.48, xy(0, 0)], [.53, xy(-9, 0)], [.6, xy(-9, 0)], [.65, xy(7, 0)], [.72, xy(7, 0)], [.77, xy(0, 0)]]),
      track('.by-lid', `scaleY(${p.lid})`, [[.45, 'scaleY(0)'], [.74, 'scaleY(0)']]),
    ],
    calm: [], fade: true,
  }),
  // mouth opens, closes, pulls aside
  think: (p, m) => ({
    ms: 2100,
    extra: [
      ...wear(m, null, .08, .36), during('.by-open', .08, .36),
      jaw([[.1, .8, .4], [.2, .85, .75], [.28, .85, .7], [.36, .6, .28]]),
      ...MOODS.map((k) => during(`.by-mouth-${k}`, .37, .86, k === m ? 1 : 0, k === 'taking' ? 1 : 0)).map(([sel, f]) => [sel,
        // the first word of the mouth, then the sideways pull, in one opacity track
        [[0, f[0][1]], [.08, f[0][1]], [.09, 0], [.36, 0], [.37, sel.endsWith('taking') ? 1 : 0], [.86, sel.endsWith('taking') ? 1 : 0], [.87, f[0][1]], [1, f[0][1]]], 'opacity']),
      during('.by-toothpick', .08, .86, ['opening', 'suspicious', 'worried'].includes(m) ? 1 : 0, 0),
      track('.by-mouth-taking', 'translate(0px, 0px) rotate(0deg)', [[.36, 'translate(0px, 0px) rotate(0deg)'], [.5, 'translate(17px, -4px) rotate(-12deg)'], [.84, 'translate(17px, -4px) rotate(-12deg)']]),
      track('.by-pupil', xy(0, 0), [[.3, xy(0, 0)], [.42, xy(7, -5)], [.82, xy(7, -5)]]),
      track('.by-br', browAt(p, 'br'), [[.42, browAt(p, 'br', -10)], [.82, browAt(p, 'br', -10)]]),
      track('.by-head', headAt(p), [[.42, headAt(p, 0, 0, 7)], [.82, headAt(p, 0, 0, 7)]]),
    ],
    calm: [['.by-pupil', xy(7, -5)]],
  }),
  // one-handed check tear
  tear: (p, m) => ({
    ms: 1900, show: ['check'], hide: ['hand-r-item'], key: { rs: -30, re: 120 },
    rs: [[.18, -30], [.42, -22], [.5, -52], [.6, -34], [.84, -34]],
    re: [[.18, 120], [.42, 126], [.5, 100], [.6, 120], [.84, 120]],
    upright: -90,
    extra: [
      track('.by-checktop', 'translate(0px, 0px) rotate(0deg)', [[.44, 'translate(0px, 0px) rotate(0deg)'], [.55, 'translate(26px, -34px) rotate(34deg)'],
        [.68, 'translate(52px, -12px) rotate(96deg)'], [.86, 'translate(64px, 120px) rotate(170deg)']]),
      during('.by-checktop', .78, .98, 1, 0),
      track('.by-checkbot', 'rotate(0deg)', [[.44, 'rotate(0deg)'], [.52, 'rotate(-14deg)'], [.62, 'rotate(5deg)'], [.72, 'rotate(0deg)']]),
      track('.by-pupil', xy(0, 0), [[.2, xy(3, 6)], [.46, xy(3, 6)], [.58, xy(0, 0)]]),
      track('.by-br', browAt(p, 'br'), [[.5, browAt(p, 'br')], [.58, browAt(p, 'br', -12)], [.84, browAt(p, 'br', -12)]]),
      ...wear(m, 'taking', .46, .86),
    ],
  }),
  // the spatula is the microphone
  sing: (p, m) => ({
    ms: 3000, key: { ls: 14, le: -118, rs: -106, re: -44 }, tool: -10,
    ls: hold(14, .12, .9), le: hold(-118, .12, .9),
    rs: hold(-106, .12, .9), re: flip([-44, -16, -66, -16, -66, -44], .14, .88),
    extra: [
      track('.by-head', headAt(p), [[.2, headAt(p, -5, -3, -10)], [.4, headAt(p, 5, -3, 10)], [.6, headAt(p, -5, -3, -10)], [.8, headAt(p, 5, -3, 10)]]),
      track('.by-lid', `scaleY(${p.lid})`, [[.14, 'scaleY(0.6)'], [.86, 'scaleY(0.6)']]),
      ...wear(m, null, .1, .9), during('.by-open', .1, .9),
      jaw([[.12, .8, 1.05], [.24, .9, .55], [.34, .75, 1.1], [.46, .9, .5], [.58, .72, 1.15], [.68, .9, .6], [.78, .7, 1.2], [.88, .7, 1.2]]),
      during('.by-note1', .14, .6), during('.by-note2', .42, .9),
      ['.by-note1', [[0, xy(0, 20)], [.14, xy(0, 20)], [.6, xy(-18, -46)], [1, xy(-18, -46)]], 'transform'],
      ['.by-note2', [[0, xy(0, 20)], [.42, xy(0, 20)], [.9, xy(20, -46)], [1, xy(20, -46)]], 'transform'],
    ],
  }),
});

// Lean: good ear in, elbow wide, hand cupped. The elbow takes the shorter way from wherever it is.
const leaning = (p) => ({
  ...p, rs: -100, re: p.re > 68 ? 248 : -112, hx: 20, hy: p.hy + 3, head: 14, bx: 7,
  lid: 0, bl: [p.bl[0], p.bl[1] - 7],
});

const PROPS = {
  bell: '.by-bell', pad: '.by-pad', pencil: '.by-pencil', plate: '.by-plate',
  pointhand: '.by-pointhand', tool: '.by-tool', 'hand-r': '.by-rh .by-hand', check: '.by-check',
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
  const all = (s) => svg.querySelectorAll(s);
  const jawEl = q('.by-jaw'), open = q('.by-open'), under = q('.by-under');
  const counter = q('.by-counter');
  counter.id = `by-counter-${++uid}`;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let mood = 'opening', leant = false, running = [], turn = 0;

  const rot = (deg) => `rotate(${deg}deg)`;
  const toolAngle = (p) => p.tool - (p.ls + p.le);
  const pose = () => {
    const p = { hx: 0, bx: 0, ...POSE[mood] };
    return leant ? leaning(p) : p;
  };

  function settle() {
    const p = pose();
    for (const j of ['ls', 'le', 'rs', 're']) q(`.by-${j}`).style.transform = rot(p[j]);
    q('.by-lh').style.transform = rot(0);
    q('.by-tool').style.transform = rot(toolAngle(p));
    // pad stays upright in whatever hand position the pose has
    q('.by-pad').style.transform = rot(-(POSE.taking.ls + POSE.taking.le));
    q('.by-pencil').style.transform = rot(-(POSE.taking.rs + POSE.taking.re) + 46);
    q('.by-head').style.transform = headAt(p);
    q('.by-body').style.transform = p.bx ? `translate(${p.bx}px, ${p.by}px)` : `translateY(${p.by}px)`;
    q('.by-lid').style.transform = `scaleY(${p.lid})`;
    for (const k of ['bl', 'br']) q(`.by-${k}`).style.transform = browAt(p, k);
    svg.toggleAttribute('data-lean', leant);
  }

  // Stop whatever is moving, remembering where it had got to, so the next move starts from there.
  function cut() {
    const was = new Map();
    for (const a of running) {
      const node = a.effect?.target;
      if (!node || was.has(node)) continue;
      const c = getComputedStyle(node);
      was.set(node, { transform: c.transform, opacity: c.opacity });
    }
    running.forEach((a) => a.cancel());
    running = [];
    turn++;
    return was;
  }
  // whatever the next move does not touch eases home
  function glide(was, taken = new Set()) {
    if (still.matches) return;
    for (const [node, v] of was) {
      for (const prop of ['transform', 'opacity']) {
        if (taken.has(node) && taken.has(`${prop}:${node.getAttribute('class')}`)) continue;
        if (!node.animate || (prop === 'transform' && v.transform === 'none')) continue;
        running.push(node.animate([{ [prop]: v[prop], offset: 0 }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }));
      }
    }
  }
  function finished() {
    const mine = turn;
    return Promise.all(running.map((a) => a.finished)).then(
      () => { if (mine === turn) under.removeAttribute('clip-path'); },
      () => {},
    );
  }

  function setMood(m) {
    if (!POSE[m]) return;
    const changed = m !== mood;
    const was = changed && running.some((a) => a.playState === 'running') ? cut() : null;
    mood = m;
    svg.dataset.mood = m;
    svg.setAttribute('aria-label', `Billy the cook, ${m === 'taking' ? 'taking your order' : m === 'opening' ? 'behind the counter' : m === 'fired' ? 'fired up' : m}`);
    settle();
    if (was) {
      glide(was);
      finished();
    }
  }

  function setMouth(v) {
    const n = Math.min(1, Math.max(0, Number(v) || 0));
    const talking = n > .06;
    svg.classList.toggle('by-talking', talking);
    open.style.opacity = talking ? 1 : 0;
    jawEl.style.transform = `scale(${1 - n * .12}, ${talking ? .28 + n * .87 : .28})`;
  }

  // 1 is a new pencil, 0 is Sunday's stub
  function setPencil(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    q('.by-stub').style.transform = `translateY(${(1 - Math.min(1, Math.max(0, n))) * 23}px)`;
  }

  // {still}: the move with his mouth left as the mood has it, for waiting without seeming to talk
  function act(name, { still: shut = false } = {}) {
    if (name === 'rest' || name === 'lean') {
      const was = cut();
      leant = name === 'lean';
      settle();
      glide(was);
      const done = finished();
      return Promise.all([done, new Promise((r) => setTimeout(r, still.matches ? 0 : 280))]).then(() => {});
    }
    if (!SCRIPTS[name]) return Promise.resolve();
    const was = cut();
    const p = pose(), calm = still.matches;
    const s = typeof SCRIPTS[name] === 'function' ? SCRIPTS[name](p, mood) : SCRIPTS[name];
    const key = s.key || {};
    const ms = calm ? Math.max(900, s.calm ? 1400 : 0) : s.ms;
    const taken = new Set();

    // Easing sits on each keyframe so every beat of the act gets its own push.
    function play(sel, frames, easing = EASE) {
      const prop = 'opacity' in frames[0] ? 'opacity' : 'transform';
      for (const node of all(sel)) {
        if (!node.animate) continue;
        const list = frames.map((f) => ({ easing, ...f }));
        const from = was.get(node)?.[prop];
        if (from && from !== 'none' && !calm) list[0] = { ...list[0], offset: 0, [prop]: from };
        taken.add(node).add(`${prop}:${node.getAttribute('class')}`);
        running.push(node.animate(list, { duration: ms }));
      }
    }

    const joints = { ...s };
    if (calm) for (const [j, v] of Object.entries(key)) joints[j] = [[0, v], [1, v]];
    for (const j of ['ls', 'le', 'rs', 're']) {
      if (!joints[j]) continue;
      const beats = joints[j].map(([offset, v]) => ({ offset, transform: rot(v) }));
      play(`.by-${j}`, calm ? beats : [{ offset: 0, transform: rot(p[j]) }, ...beats, { offset: 1, transform: rot(p[j]) }]);
    }
    // the spatula keeps its own angle on screen while the arm swings
    if (s.ls) {
      const t = rot((s.tool ?? -20) - (key.ls + key.le));
      play('.by-tool', [{ offset: 0, transform: rot(toolAngle(p)) }, { offset: .2, transform: t }, { offset: .82, transform: t }, { offset: 1, transform: rot(toolAngle(p)) }]);
    }
    if (s.rh && !calm) play('.by-rh', [{ offset: 0, transform: 'scale(1)' }, ...s.rh.map(([offset, transform]) => ({ offset, transform })), { offset: 1, transform: 'scale(1)' }]);
    if (s.upright !== undefined) play('.by-upright', [{ transform: rot(s.upright) }, { transform: rot(s.upright) }]);

    const flash = (prop, to) => play(PROPS[prop], [{ offset: 0, opacity: 1 - to }, { offset: .1, opacity: to }, { offset: .9, opacity: to }, { offset: 1, opacity: 1 - to }], 'linear');
    // whatever the mood already holds stays put
    const held = mood === 'taking' && !leant ? ['pad', 'pencil'] : [];
    const show = (s.show || []).filter((n) => !held.includes(n));
    show.forEach((n) => flash(n, 1));
    (s.hide || []).forEach((n) => PROPS[n] && flash(n, 0));
    if (mood === 'taking' && !leant && name !== 'write') {
      flash('pad', 0);
      flash('pencil', 0);
    }

    if (s.clip && !calm) under.setAttribute('clip-path', `url(#${counter.id})`);
    else under.removeAttribute('clip-path');
    for (const [sel, frames, prop] of s.extra || []) {
      if (shut && /by-(jaw|open|mouth|toothpick)/.test(sel)) continue;
      // reduced motion keeps the fades (mouths, props) and drops the movement
      if (calm && (prop !== 'opacity' || !s.calm)) continue;
      play(sel, frames.map(([offset, v]) => ({ offset, [prop]: v })), prop === 'opacity' ? 'linear' : EASE);
    }
    if (calm) for (const [sel, v] of s.calm || []) play(sel, [{ transform: v }, { transform: v }]);
    if (calm && s.fade) play('.by-all', [{ offset: 0, opacity: 1 }, { offset: .3, opacity: 0 }, { offset: .7, opacity: 0 }, { offset: 1, opacity: 1 }], 'linear');

    glide(was, taken);
    return finished();
  }

  setMood(mood);
  setMouth(0);
  return { setMood, setMouth, setPencil, act };
}
