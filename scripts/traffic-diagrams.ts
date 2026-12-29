import type { Dimension, TrafficData } from './traffic';

/** Original explanatory drawings. Lengths come from the data; no official artwork is copied. */

const INK = '#222';
const ROAD = '#55585c';
const YELLOW = '#f2b600';
const ORANGE = '#f07f1c';
const RED = '#c4161c';
const BLUE = '#0b4ea2';
const GREEN = '#0a7a43';
const r1 = (v: number) => String(Math.round(v * 10) / 10);
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}" ${extra}/>`;
const text = (x: number, y: number, s: string, size = 15, extra = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" ${extra}>${s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</text>`;
const poly = (pts: [number, number][], fill: string, extra = '') =>
  `<polygon points="${pts.map((p) => p.map(r1).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, extra = '') =>
  `<path d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}" stroke="${INK}" stroke-width="1.5" fill="none" ${extra}/>`;
const MID = 'text-anchor="middle"';
const BOLD = 'font-weight="700"';
/** Dimension line with end ticks and a label. */
const span = (x1: number, x2: number, y: number, label: string) =>
  line(x1, y, x2, y) +
  line(x1, y - 5, x1, y + 5) +
  line(x2, y - 5, x2, y + 5) +
  text((x1 + x2) / 2, y - 8, label, 14, MID);
const rise = (x: number, y1: number, y2: number, label: string) =>
  line(x, y1, x, y2) +
  line(x - 5, y1, x + 5, y1) +
  line(x - 5, y2, x + 5, y2) +
  text(x + 9, (y1 + y2) / 2 + 5, label, 14);
const page = (w: number, h: number, title: string, note: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif" fill="${INK}">
${rect(0, 0, w, h, '#f7f7f5')}
${text(30, 40, title, 24, BOLD)}
${text(30, 64, note, 14)}
${body}
${text(30, h - 18, 'Explanatory diagram, not an official engineering drawing. Drawn by PCM Racing.', 13, 'fill="#555"')}
</svg>
`;

function find(list: Dimension[], what: string, when?: string): number {
  const d = list.find((x) => x.what === what && (when === undefined || x.when === when));
  const v = d?.value ?? d?.min ?? d?.max;
  if (v === undefined || v === null) throw new Error(`No dimension "${what}"`);
  return v;
}

function signs(): string {
  const ngon = (cx: number, cy: number, r: number, k: number, turn: number) =>
    Array.from({ length: k }, (_, i): [number, number] => {
      const a = ((i + turn) / k) * 2 * Math.PI;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  const edge = (c: string, w = 6) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round"`;
  const circle = (cx: number, cy: number, fill: string, stroke: string, w = 9) =>
    `<circle cx="${cx}" cy="${cy}" r="42" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
  const items: [string, string, (x: number, y: number) => string][] = [
    ['Stop', 'red, white border', (x, y) => poly(ngon(x, y, 48, 8, 0.5), RED, edge('#fff'))],
    [
      'Give way',
      'white, red border',
      (x, y) => poly([[x - 48, y - 40], [x + 48, y - 40], [x, y + 44]], '#fff', edge(RED, 10)), // prettier-ignore
    ],
    ['Prohibition', 'white, red border and bar', (x, y) => circle(x, y, '#fff', RED) + `<path d="M${x - 28} ${y - 28}L${x + 28} ${y + 28}" stroke="${RED}" stroke-width="8"/>`], // prettier-ignore
    ['No parking', 'blue, red border and bar', (x, y) => circle(x, y, BLUE, RED) + `<path d="M${x - 28} ${y - 28}L${x + 28} ${y + 28}" stroke="${RED}" stroke-width="8"/>`], // prettier-ignore
    ['Must do', 'blue, white border', (x, y) => circle(x, y, BLUE, '#fff', 5)],
    ['Warning', 'yellow, black border', (x, y) => poly(ngon(x, y, 52, 4, 0), YELLOW, edge(INK, 4))],
    ['Work zone', 'orange, black border', (x, y) => poly(ngon(x, y, 52, 4, 0), ORANGE, edge(INK, 4))],
    ['Highway guide', 'white, black border', (x, y) => rect(x - 60, y - 28, 120, 56, '#fff', edge(INK, 3))],
    ['Expressway, toll', 'blue, white border', (x, y) => rect(x - 60, y - 28, 120, 56, BLUE, edge('#fff', 4))],
    ['Expressway, toll-free', 'green, white border', (x, y) => rect(x - 60, y - 28, 120, 56, GREEN, edge('#fff', 4))],
    ['Interchange name', 'yellow, black border', (x, y) => rect(x - 60, y - 20, 120, 40, YELLOW, edge(INK, 3))],
    ['Work-zone text', 'orange, black border', (x, y) => rect(x - 60, y - 28, 120, 56, ORANGE, edge(INK, 3))],
  ]; // prettier-ignore
  const body = items
    .map(([name, look, draw], i) => {
      const x = 110 + (i % 6) * 185;
      const y = 165 + Math.floor(i / 6) * 220;
      return (
        rect(x - 85, y - 70, 170, 190, '#dfe3e6') +
        draw(x, y) +
        text(x, y + 82, name, 16, `${MID} ${BOLD}`) +
        text(x, y + 104, look, 12.5, MID)
      );
    })
    .join('\n');
  return page(
    1150,
    560,
    'Thai sign groups: shape and colour',
    'Blank faces only. Symbols are left out because the official artwork needs permission.',
    body,
  );
}

function markings({ markings: { items } }: TrafficData): string {
  const of = (id: string) => items.find((m) => m.id === id)?.dimensions ?? [];
  const M = 30; // px per metre along the road
  const W = 60; // px per metre across, so that thin lines stay visible
  const X = 330;
  const LEN = 24;
  const lane = of('MRK-TH-005');
  const wide = of('MRK-TH-007');
  const close = of('MRK-TH-008');
  const row = (i: number, name: string, note: string, draw: (y: number) => string) => {
    const y = 100 + i * 62;
    return (
      text(30, y + 20, name, 16, BOLD) +
      text(30, y + 39, note, 13) +
      rect(X, y, LEN * M, 48, ROAD) +
      draw(y + 24)
    );
  };
  const dash = (y: number, on: number, off: number, width: number, colour: string) => {
    let s = '';
    for (let a = 0.5; a < LEN; a += on + off)
      s += rect(X + a * M, y - (width * W) / 2, Math.min(on, LEN - a) * M, width * W, colour);
    return s;
  };
  const solid = (y: number, width: number, colour: string) =>
    rect(X, y - (width * W) / 2, LEN * M, width * W, colour);
  const w = find(lane, 'Line width') / 100;
  const town: [number, number] = [find(lane, 'Dash, towns'), find(lane, 'Gap, towns')];
  const rural: [number, number] = [
    find(lane, 'Dash, outside towns'),
    find(lane, 'Gap, outside towns'),
  ];
  const ww = find(wide, 'Line width') / 100;
  const rows = [
    row(0, 'Lane line, towns', `${town[0]} m line, ${town[1]} m gap`, (y) => dash(y, ...town, w, '#fff')), // prettier-ignore
    row(1, 'Lane line, outside towns', `${rural[0]} m line, ${rural[1]} m gap`, (y) => dash(y, ...rural, w, '#fff')), // prettier-ignore
    row(2, 'Centre line, towns', 'yellow, overtaking allowed', (y) => dash(y, ...town, w, YELLOW)),
    row(3, 'Double centre line', 'yellow, no overtaking', (y) => solid(y - w * W, w, YELLOW) + solid(y + w * W, w, YELLOW)), // prettier-ignore
    row(4, 'Merge or diverge line', `${find(wide, 'Dash')} m line, ${find(wide, 'Gap')} m gap, wide`, (y) => dash(y, find(wide, 'Dash'), find(wide, 'Gap'), ww, '#fff')), // prettier-ignore
    row(5, 'Turning guide line', `${find(close, 'Dash')} m line, ${find(close, 'Gap')} m gap`, (y) => dash(y, find(close, 'Dash'), find(close, 'Gap'), w, '#fff')), // prettier-ignore
  ].join('\n');
  // Plan views, equal scale both ways.
  const P = 34;
  const top = 540;
  const zebra = of('MRK-TH-012');
  const bar = find(zebra, 'Bar width') / 100;
  const gap = find(zebra, 'Gap between bars') / 100;
  const cw = find(zebra, 'Crossing width');
  const stop = find(of('MRK-TH-010'), 'Line width') / 100;
  let crossing = rect(30, top, 7 * P, 6 * P, ROAD);
  for (let a = 0.3; a + bar <= 7; a += bar + gap)
    crossing += rect(30 + a * P, top + 0.7 * P, bar * P, cw * P, '#fff');
  crossing += rect(30 + 3.5 * P, top + (0.7 + cw + 1) * P, 3.5 * P, stop * P, '#fff');
  crossing += text(30, top + 6 * P + 24, 'Zebra crossing and stop line', 16, BOLD);
  crossing += text(30, top + 6 * P + 44, `Bars ${bar * 100} cm, gaps ${gap * 100} cm; stop line 1 m before`, 13); // prettier-ignore
  const box = of('MRK-TH-014');
  const bx = 400;
  const B = 6 * P;
  const step = find(box, 'Diagonal spacing') * Math.SQRT2 * P;
  let yellow = `<clipPath id="b"><rect x="${bx}" y="${top}" width="${B}" height="${B}"/></clipPath>${rect(bx - 12, top, B + 24, B, ROAD)}<g clip-path="url(#b)" stroke="${YELLOW}" stroke-width="${r1((find(box, 'Diagonal width') / 100) * P)}">`;
  for (let k = -B; k <= B; k += step)
    yellow += `<path d="M${r1(bx + k)} ${top}l${B} ${B}M${r1(bx + B - k)} ${top}l${-B} ${B}"/>`;
  yellow += `</g><rect x="${bx + 3}" y="${top + 3}" width="${B - 6}" height="${B - 6}" fill="none" stroke="${YELLOW}" stroke-width="${r1((find(box, 'Frame width') / 100) * P)}"/>`;
  yellow += text(bx, top + B + 24, 'Yellow box', 16, BOLD);
  yellow += text(bx, top + B + 44, 'Lines 2 m apart at 45 degrees', 13);
  const chev = of('MRK-TH-016');
  const cx = 700;
  const mid = top + 3 * P;
  const half = (x: number) => (x / (11 * P)) * 1.7 * P;
  const cv = (find(chev, 'Chevron width') / 100) * Math.SQRT2 * P;
  let nose = rect(cx - 12, top, 11 * P + 24, 6 * P, ROAD);
  nose += poly([[cx, mid], [cx + 11 * P, mid - half(11 * P)], [cx + 11 * P, mid + half(11 * P)]], 'none', 'stroke="#fff" stroke-width="3.4"'); // prettier-ignore
  for (let a = 2.4 * P; a < 9 * P; a += find(chev, 'Chevron spacing along the road') * P) {
    // Arms run back at 45 degrees and stop short of the frame.
    const reach = (half(a) - 5) / (1 - 1.7 / 11);
    nose += poly([[a, 0], [a + reach, -reach], [a + reach + cv, -reach], [a + cv, 0], [a + reach + cv, reach], [a + reach, reach]].map(([p, q]): [number, number] => [cx + p, mid + q]), '#fff'); // prettier-ignore
  }
  nose += text(cx, top + 6 * P + 24, 'Chevron area at a ramp nose', 16, BOLD);
  nose += text(
    cx,
    top + 6 * P + 44,
    'Traffic comes from the left. Chevrons 50 cm wide, every 3 m',
    13,
  );
  return page(
    1120,
    870,
    'Thai road markings',
    'Lines: the width is drawn at twice the length scale. Lower row: one scale both ways.',
    [rows, crossing, yellow, nose].join('\n'),
  );
}

function signals({ signals: { items } }: TrafficData): string {
  const of = (id: string) => items.find((m) => m.id === id)?.dimensions ?? [];
  const lamp = { R: '#d8232a', Y: YELLOW, G: '#1f9d55' };
  type L = keyof typeof lamp;
  const bulb = (x: number, y: number, k: L, arrow = '') =>
    `<circle cx="${x}" cy="${y}" r="15" fill="${lamp[k]}"/>` +
    (arrow ? text(x, y + 7, arrow, 21, `${MID} ${BOLD} fill="#fff"`) : '');
  const box = (x: number, y: number, w: number, h: number) => rect(x, y, w, h, '#23262a', 'rx="5"');
  const D = 38;
  const heads =
    box(40, 110, 42, 120) + bulb(61, 132, 'R') + bulb(61, 170, 'Y') + bulb(61, 208, 'G') +
    text(61, 254, '3 lamps', 14, MID) +
    box(130, 110, 120, 42) + bulb(152, 131, 'G') + bulb(190, 131, 'Y') + bulb(228, 131, 'R') +
    text(190, 178, '3 lamps, flat', 14, MID) +
    box(330, 110, 42, 120) + box(292, 187, 80, 43) + bulb(351, 132, 'R') + bulb(351, 170, 'Y') + bulb(351, 208, 'G') + bulb(351 - D, 208, 'G', '←') +
    text(335, 254, '4 lamps, L shape', 14, MID) +
    box(468, 110, 42, 120) + box(430, 187, 118, 43) + bulb(489, 132, 'R') + bulb(489, 170, 'Y') + bulb(489, 208, 'G', '↑') + bulb(489 - D, 208, 'G', '←') + bulb(489 + D, 208, 'G', '→') +
    text(489, 254, '5 lamps', 14, MID) +
    box(600, 110, 84, 120) + [621, 662].map((x) => bulb(x, 132, 'R') + bulb(x, 170, 'Y')).join('') + bulb(621, 208, 'G', '↑') + bulb(662, 208, 'G', '→') +
    text(642, 254, 'combined', 14, MID); // prettier-ignore
  const S = 48;
  const g = 700;
  const pole = of('SIG-TH-008');
  const mast = of('SIG-TH-009');
  const ped = of('SIG-TH-012');
  const h1 = find(pole, 'Bottom of the head above the footpath');
  const h2 = find(mast, 'Bottom of the head above the road');
  const arm = find(mast, 'Arm length');
  const head = (x: number, y: number) =>
    box(x - 10, y - 50, 20, 50) +
    (['R', 'Y', 'G'] as const).map((k, i) => `<circle cx="${x}" cy="${y - 41 + i * 16}" r="6" fill="${lamp[k]}"/>`).join(''); // prettier-ignore
  const small = (() => {
    const kerb = 230;
    const x = kerb - 0.6 * S - 10;
    return (
      rect(60, g, kerb - 60, 14, '#b9b4a8') + rect(kerb, g + 7, 120, 7, ROAD) +
      rect(x - 3, g - h1 * S, 6, h1 * S, '#8a8f94') + head(x, g - h1 * S) +
      rise(x - 75, g - h1 * S, g, `${h1} m`) +
      span(x + 10, kerb, g + 42, '0.6 m') +
      rect(x - 9, g - find(ped, 'Button height') * S - 6, 7, 12, YELLOW) +
      text(60, g + 74, 'Pole: on the footpath. Yellow: push button', 14)
    );
  })(); // prettier-ignore
  const big = (() => {
    const kerb = 520;
    const x = kerb - find(mast, 'Pole centre from the kerb') * S;
    const y = g + 7 - h2 * S;
    const end = x + arm * S;
    return (
      rect(410, g, kerb - 410, 14, '#b9b4a8') + rect(kerb, g + 7, 260, 7, ROAD) +
      rect(x - 5, y - 40, 10, g - y + 40, '#8a8f94') + rect(x, y - 32, arm * S, 6, '#8a8f94') +
      head(end - 14, y) + rise(end + 18, y, g + 7, `${h2} m`) +
      span(x, end, y - 66, `at most ${arm} m`) + span(x, kerb, g + 42, '0.8 m') +
      text(410, g + 74, 'Mast arm: many lanes or a blocked view', 14)
    );
  })(); // prettier-ignore
  return page(
    830,
    830,
    'Thai traffic signals',
    'Common heads, and the least heights and distances for mounting.',
    heads + small + big,
  );
}

function supports({ signs: { rules } }: TrafficData): string {
  const of = (id: string) => rules.find((r) => r.id === id)?.dimensions ?? [];
  const mount = of('RULE-MOUNTING');
  const side = of('RULE-LATERAL');
  const S = 42;
  const g = 430;
  const STEEL = '#8a8f94';
  const panel = (x: number, y: number, w: number, h: number, c: string) =>
    rect(x, y, w, h, c, 'stroke="#fff" stroke-width="3"');
  const post = (x0: number, label: string, h: number, d: number, kerb: boolean) => {
    const edge = x0 + d * S + 60;
    return (
      rect(x0, g, edge - x0, 14, kerb ? '#b9b4a8' : '#9db27d') +
      rect(edge, g + (kerb ? 7 : 0), 90, kerb ? 7 : 14, ROAD) +
      rect(x0 + 40, g - h * S, 5, h * S, STEEL) +
      `<circle cx="${x0 + 42}" cy="${g - h * S - 16}" r="16" fill="#fff" stroke="${RED}" stroke-width="5"/>` +
      rise(x0 + 78, g - h * S, g, `${h} m`) +
      span(x0 + 58, edge, g + 42, `${d} m`) +
      text(x0, g + 74, label, 15, BOLD)
    );
  };
  const town = post(40, 'Town, kerb', find(mount, 'Lowest height, towns'), find(side, 'From the kerb, towns'), true); // prettier-ignore
  const open = post(290, 'Outside towns, narrow shoulder', find(mount, 'Lowest height, outside towns'), find(side, 'From the pavement edge'), false); // prettier-ignore
  const deck = 260;
  const cant =
    rect(640, g, 60, 14, '#b9b4a8') + rect(700, g + 7, 170, 7, ROAD) +
    rect(664, deck - 60, 11, g - deck + 60, STEEL) + rect(670, deck - 50, 150, 7, STEEL) +
    panel(715, deck - 72, 110, 58, BLUE) + rise(838, deck - 14, g + 7, 'not found') +
    text(640, g + 74, 'Cantilever', 15, BOLD); // prettier-ignore
  let truss = '';
  for (let x = 960; x < 1290; x += 30) truss += line(x, deck - 60, x + 15, deck - 34) + line(x + 15, deck - 34, x + 30, deck - 60); // prettier-ignore
  const gantry =
    rect(930, g, 40, 14, '#b9b4a8') + rect(970, g + 7, 310, 7, ROAD) + rect(1280, g, 40, 14, '#b9b4a8') +
    rect(946, deck - 66, 11, g - deck + 66, STEEL) + rect(1293, deck - 66, 11, g - deck + 66, STEEL) +
    rect(950, deck - 64, 350, 5, STEEL) + rect(950, deck - 36, 350, 5, STEEL) + truss +
    panel(985, deck - 80, 120, 62, BLUE) + panel(1140, deck - 80, 120, 62, GREEN) +
    rise(1122, deck - 18, g + 7, 'not found') +
    text(930, g + 74, 'Gantry over the whole carriageway', 15, BOLD); // prettier-ignore
  return page(
    1350,
    560,
    'Sign supports',
    'The two posts are to scale and show least values. The overhead ones are sketches: their clear height is not known.',
    town + open + cant + gantry,
  );
}

function equipment({ equipment: { items } }: TrafficData): string {
  const of = (name: string) => items.find((m) => m.nameEn === name)?.dimensions ?? [];
  const S = 170;
  const g = 420;
  const cone = find(of('Traffic cone'), 'Height') / 100;
  const tube = of('Tubular marker');
  const panel = of('Vertical panel');
  const guide = of('Work-zone guide post');
  const bar = of('Barricade');
  const stripes = (id: string) =>
    `<pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="36" height="36" fill="#fff"/><rect width="18" height="36" fill="${ORANGE}"/></pattern>`;
  const at = (x: number, name: string, h: string, body: string) =>
    body + text(x, g + 30, name, 15, `${MID} ${BOLD}`) + text(x, g + 50, h, 13, MID);
  const half = (y: number) => 5 + ((y - (g - cone * S)) / (cone * S)) * 24;
  const band = (x: number, top: number, h: number) =>
    poly([[x - half(top), top], [x + half(top), top], [x + half(top + h), top + h], [x - half(top + h), top + h]], '#fff'); // prettier-ignore
  const tw = (find(tube, 'Diameter') / 100) * S;
  const th = (find(tube, 'Height') / 100) * S;
  const pw = 0.2 * S;
  const ph = (find(panel, 'Panel height') / 100) * S;
  const pb = (find(panel, 'Height above the road') / 100) * S;
  const gh = (find(guide, 'Height') / 100) * S;
  const gw = (find(guide, 'Width') / 100) * S;
  const rail = (x: number, y: number, w: number) => rect(x, y, w, 0.2 * S, 'url(#st)', 'stroke="#777"'); // prettier-ignore
  const b2 = find(bar, 'Height, type 2') * S;
  const b1 = find(bar, 'Height, type 1') * S;
  const len = (find(bar, 'Rail length') / 100) * S;
  const body =
    `<defs>${stripes('st')}</defs>` +
    at(90, 'Cone', 'at least 70 cm', poly([[85, g - cone * S], [95, g - cone * S], [119, g], [61, g]], ORANGE) + band(90, g - cone * S + 22, 0.15 * S) + band(90, g - cone * S + 62, 0.1 * S) + rect(55, g - 6, 70, 6, ORANGE)) +
    at(220, 'Tubular marker', 'at least 70 cm', rect(220 - tw / 2, g - th, tw, th, ORANGE)) +
    at(360, 'Vertical panel', 'panel 60 cm high', rect(358, g - pb, 5, pb, '#8a8f94') + rect(360 - pw / 2, g - pb - ph, pw, ph, 'url(#st)', 'stroke="#777"')) +
    at(490, 'Guide post', '125 cm', rect(490 - gw / 2, g - gh, gw, gh, '#fff', 'stroke="#777"')) +
    at(670, 'Barricade, type 1', '1 m', rect(670 - len / 2 + 8, g - b1, 5, b1, '#8a8f94') + rect(670 + len / 2 - 13, g - b1, 5, b1, '#8a8f94') + rail(670 - len / 2, g - b1, len)) +
    at(900, 'Barricade, type 2', 'at least 1.5 m', rect(900 - len / 2 + 8, g - b2, 5, b2, '#8a8f94') + rect(900 + len / 2 - 13, g - b2, 5, b2, '#8a8f94') + [0, 0.45, 0.9].map((d) => rail(900 - len / 2, g - b2 + d * S, len)).join('')); // prettier-ignore
  return page(
    1060,
    520,
    'Work-zone equipment',
    'Heights to one scale. Shapes are simplified, and the number of rails is only an example.',
    line(30, g, 1030, g) + body,
  );
}

function ramp({ signs: { rules } }: TrafficData): string {
  const adv = rules.find((r) => r.id === 'RULE-ADVANCE')?.dimensions ?? [];
  const main = find(adv, 'Main advance sign');
  const second = find(adv, 'First advance sign');
  const lane = find(adv, 'Lane sign before the diverge');
  const nose = 900;
  const xs = [90, 370, 610, 820];
  const y = 300;
  const L = 34;
  let road = rect(30, y, 1130, L * 3, ROAD);
  // Exit on the left: Thai traffic keeps left, so the exit is above the main road here.
  const slope = 108 / 260;
  road += poly([[640, y], [690, y - L], [900, y - L], [1160, y - 150], [1160, y - 108], [nose, y]], ROAD); // prettier-ignore
  road += poly([[nose, y + 1], [1020, y + 1], [1020, y - 120 * slope]], ROAD); // prettier-ignore
  for (let x = 40; x < 1150; x += 40) road += rect(x, y + L - 1.5, 12, 3, '#fff') + rect(x, y + 2 * L - 1.5, 12, 3, '#fff'); // prettier-ignore
  road += rect(30, y + 3 * L - 7, 1130, 3, YELLOW);
  road += rect(30, y + 3, 612, 3, '#fff');
  for (let x = 655; x < 745; x += 24) road += rect(x, y - 2, 10, 5, '#fff');
  road += rect(752, y - 2, 148, 5, '#fff');
  road += `<path d="M${nose} ${y}L1160 ${y}M${nose} ${y}L1160 ${y - 108}" stroke="#fff" stroke-width="3" fill="none"/>`;
  // Chevrons fill the nose and point at the traffic.
  for (const x of [938, 962, 986]) {
    const c = ((x - nose) * slope) / 2;
    const h = (c - 3) / (1 - slope / 2) - 1;
    road += `<path d="M${r1(x + h)} ${r1(y - c + h)}L${x} ${r1(y - c)}L${r1(x + h)} ${r1(y - c - h)}" stroke="#fff" stroke-width="4" fill="none"/>`;
  }
  for (const [i, dy] of [y + L / 2, y + L * 1.5, y + L * 2.5].entries())
    road += `<path d="M${60 + i * 4} ${dy}h34m-9 -6l9 6l-9 6" stroke="#fff" stroke-width="3" fill="none"/>`;
  const label = (x: number, a: string, b: string, colours: string[]) =>
    line(x, 178, x, y + 3 * L, 'stroke-dasharray="5 4"') +
    colours
      .map((c, i) =>
        rect(x - 55 + (i * 110) / colours.length, 138, 110 / colours.length - 3, 40, c),
      )
      .join('') + // prettier-ignore
    text(x, 110, a, 15, `${MID} ${BOLD}`) +
    text(x, 128, b, 13, MID);
  const gores = text(nose + 60, y + 3 * L + 30, 'Nose: chevrons and exit sign', 14, MID);
  return page(
    1190,
    500,
    'Signs and markings before an expressway exit',
    'Department of Highways rule for motorways. Not to scale, and not a map of any ramp in Bangkok.',
    road +
      label(xs[0], `${second / 1000} km before`, 'wide roads only', [BLUE]) +
      label(xs[1], `${main / 1000} km before`, 'advance sign', [BLUE]) +
      label(xs[2], `About ${lane} m before`, 'sign over each lane', [GREEN, BLUE, BLUE]) +
      label(xs[3], 'At the diverge', 'exit sign', [GREEN]) +
      gores +
      text(30, 440, 'Blue leads to a toll expressway, green to a toll-free road or street. Traffic keeps left, so the exit is on the left of the driver.', 14), // prettier-ignore
  );
}

export const renderDiagrams = (data: TrafficData): Record<string, string> => ({
  signs: signs(),
  markings: markings(data),
  signals: signals(data),
  supports: supports(data),
  equipment: equipment(data),
  ramp: ramp(data),
});
