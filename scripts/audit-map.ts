import { CELLS, type AuditData } from './audit';

const COLOUR: Record<string, string> = {
  green: '#2e9e5b',
  yellow: '#e9b000',
  red: '#d0342c',
  grey: '#9aa0a6',
};
const LIGHT: Record<string, string> = {
  green: '#cfeedd',
  yellow: '#fdeeb5',
  red: '#f7cfcb',
  grey: '#e4e6e8',
};
const STATUS: Record<string, string> = {
  READY: 'green',
  CONDITIONAL: 'yellow',
  'CONDITIONAL IN PART': 'yellow',
  BLOCKED: 'red',
};
/** Where each zone number stands on the map: longitude, latitude. */
const LABEL: Record<string, [number, number]> = {
  'ZON-BKK-DDM-01': [100.5467, 13.7655],
  'ZON-BKK-DDM-02': [100.5583, 13.7752],
  'ZON-BKK-DDM-03': [100.5528, 13.7762],
  'ZON-BKK-DDM-04': [100.5447, 13.7606],
  'ZON-BKK-DDM-05': [100.5492, 13.7588],
  'ZON-BKK-DDM-06': [100.5556, 13.7568],
  'ZON-BKK-DDM-07': [100.5523, 13.7497],
  'ZON-BKK-DDM-08': [100.5437, 13.7538],
};
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const r1 = (v: number) => String(Math.round(v * 10) / 10);
const text = (x: number, y: number, s: string, size = 14, extra = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" ${extra}>${esc(s)}</text>`;
const BOLD = 'font-weight="700"';
const MID = 'text-anchor="middle"';

/** Breaks a text into lines of at most `max` characters. */
function wrap(s: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    if (line && line.length + word.length + 1 > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line];
}

export function renderReadinessMap(data: AuditData, ring: [number, number][]): string {
  const { zones, features, gates, recommendation } = data.readiness;
  const SCALE = 0.345; // px per metre
  const LAT = 110_600;
  const LON = 108_140;
  const west = 100.5418;
  const north = 13.7806;
  const X = (lon: number) => 50 + (lon - west) * LON * SCALE;
  const Y = (lat: number) => 120 + (north - lat) * LAT * SCALE;
  const path = (points: [number, number][]) =>
    points.map(([lon, lat], i) => `${i ? 'L' : 'M'}${r1(X(lon))} ${r1(Y(lat))}`).join('');
  const width = 1500;
  const height = 1400;
  const status = new Map(features.map((f) => [f.feature, f.status]));
  const order = ['surface', 'ramp', 'expressway'];
  const kind = (role: string) => order.findIndex((o) => role.startsWith(o));
  const roads = [...data.lines.features].sort(
    (a, b) =>
      kind(a.properties.role) - kind(b.properties.role) ||
      Number(status.get(b.id) === 'BLOCKED') - Number(status.get(a.id) === 'BLOCKED'),
  );
  const drawn = roads
    .map((road) => {
      const k = kind(road.properties.role);
      const w = [2, 4.5, 6.5][k];
      const colour = COLOUR[STATUS[status.get(road.id)!]];
      const casing = k ? `<path d="${path(road.geometry.coordinates)}" stroke="#fff" stroke-width="${w + 2.5}"/>` : ''; // prettier-ignore
      return `${casing}<path d="${path(road.geometry.coordinates)}" stroke="${colour}" stroke-width="${w}"${k ? '' : ' opacity="0.75"'}/>`;
    })
    .join('\n');
  const faint = roads
    .map((r) => `<path d="${path(r.geometry.coordinates)}" stroke="#c9ccd0" stroke-width="1.5"/>`)
    .join('\n');
  const badges = zones
    .map((z) => {
      const [lon, lat] = LABEL[z.id];
      const c = COLOUR[STATUS[z.status]];
      return `<circle cx="${r1(X(lon))}" cy="${r1(Y(lat))}" r="15" fill="${c}" stroke="#fff" stroke-width="3"/>${text(X(lon), Y(lat) + 6, String(Number(z.id.slice(-2))), 17, `${MID} ${BOLD} fill="${c === COLOUR.yellow ? '#222' : '#fff'}"`)}`;
    })
    .join('\n');

  // Zone table.
  const tx = 700;
  const cells = Object.entries(CELLS);
  const nameW = 212;
  const cw = 78;
  let table = text(tx, 128, 'What the evidence allows, zone by zone', 19, BOLD);
  cells.forEach(([, label], i) => {
    wrap(label, 9).forEach((l, j) => {
      table += text(tx + nameW + cw * (i + 0.5), 156 + j * 14, l, 12.5, MID);
    });
  });
  const rowH = 74;
  zones.forEach((z, i) => {
    const y = 180 + i * rowH;
    const c = STATUS[z.status];
    table += `<rect x="${tx}" y="${y}" width="${nameW - 6}" height="${rowH - 6}" rx="4" fill="${LIGHT[c]}"/>`;
    table += `<rect x="${tx}" y="${y}" width="7" height="${rowH - 6}" fill="${COLOUR[c]}"/>`;
    const lines = wrap(`${Number(z.id.slice(-2))}. ${z.name}`, 25);
    lines.forEach((l, j) => (table += text(tx + 15, y + 20 + j * 16, l, 14, BOLD)));
    table += text(tx + 15, y + 22 + lines.length * 16, z.status.toLowerCase(), 13);
    cells.forEach(([key], k) => {
      const { level } = z.cells[key as keyof typeof CELLS];
      const x = tx + nameW + cw * k;
      table += `<rect x="${x}" y="${y}" width="${cw - 5}" height="${rowH - 6}" rx="4" fill="${COLOUR[level]}"/>`;
      const word = { green: 'enough', yellow: 'partial', red: 'missing', grey: 'n/a' }[level]!;
      table += text(x + (cw - 5) / 2, y + 39, word, 13, `${MID} fill="${level === 'yellow' ? '#222' : '#fff'}"`); // prettier-ignore
    });
  });

  // Gates, result and legend.
  let y = 180 + zones.length * rowH + 40;
  let side = text(tx, y, 'Readiness gates', 19, BOLD);
  gates.forEach((g, i) => {
    const gx = tx + (i % 3) * 255;
    const gy = y + 18 + Math.floor(i / 3) * 62;
    const c = { PASS: 'green', 'CONDITIONAL PASS': 'yellow', FAIL: 'red' }[g.result]!;
    side += `<rect x="${gx}" y="${gy}" width="243" height="52" rx="4" fill="${LIGHT[c]}"/><rect x="${gx}" y="${gy}" width="7" height="52" fill="${COLOUR[c]}"/>`;
    side += text(gx + 16, gy + 21, `${g.id.slice(-1)}. ${g.name}`, 14, BOLD);
    side += text(gx + 16, gy + 40, g.result.toLowerCase(), 13);
  });
  y += 175;
  side += text(tx, y, `Result: ${recommendation.title.toLowerCase()}`, 19, BOLD);
  wrap(recommendation.summary, 104).forEach((l, i) => (side += text(tx, y + 24 + i * 19, l, 14)));
  y += 125;
  side += text(tx, y, 'Colours', 19, BOLD);
  const key: [string, string][] = [
    ['green', 'Enough evidence. No road has reached this'],
    ['yellow', 'Conditional: usable only as a documented estimate, after the open checks'],
    ['red', 'Blocked: essential evidence is missing'],
    ['grey', 'Outside the boundary or not studied'],
  ];
  key.forEach(([c, label], i) => {
    side += `<rect x="${tx}" y="${y + 14 + i * 25}" width="34" height="14" rx="2" fill="${COLOUR[c]}"/>${text(tx + 46, y + 26 + i * 25, label, 14)}`;
  });
  y += 142;
  for (const l of [
    'A road takes the colour of its weakest essential evidence: existence, direction, line, connections, height.',
    'A main road is judged on driving straight on. Its exits are judged on their own.',
    'Thick lines are expressways and ramps. Thin lines are streets, which are scenery in the first version.',
    'Zones 2 and 3 lie above each other.',
  ]) {
    side += text(tx, y, l, 13);
    y += 19;
  }
  const bar = 500 * SCALE;
  const by = height - 62;
  const outline = `${path(ring)}Z`;
  const south = Math.max(...ring.map(([, lat]) => Y(lat)));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">
<rect width="${width}" height="${height}" fill="#f7f7f5"/>
${text(50, 46, 'Bangkok Prototype 01: reconstruction readiness', 27, BOLD)}
${text(50, 74, 'Din Daeng to Makkasan, audited 2026-12-29. Real map coordinates, but the position error of the lines has never been measured.', 15)}
<clipPath id="in"><path d="${outline}"/></clipPath>
<clipPath id="frame"><rect x="40" y="95" width="630" height="${height - 180}"/></clipPath>
<g clip-path="url(#frame)" fill="none" stroke-linejoin="round" stroke-linecap="round">${faint}</g>
<path d="${outline}" fill="#ffffff" stroke="none"/>
<g clip-path="url(#in)" fill="none" stroke-linejoin="round" stroke-linecap="round">
${drawn}
</g>
<path d="${outline}" fill="none" stroke="#333" stroke-width="2" stroke-dasharray="8 5"/>
${badges}
${text(X(100.5519), south - 2, 'South edge: approved 2026-12-29,', 13, BOLD)}
${text(X(100.5519), south + 14, 'coordinates approximate', 13)}
<path d="M50 ${by}h${r1(bar)}M50 ${by - 5}v10M${r1(50 + bar)} ${by - 5}v10" stroke="#222" stroke-width="2"/>
${text(50 + bar + 10, by + 5, '500 m, north is up', 13)}
${table}
${side}
${text(50, height - 22, 'Roads © OpenStreetMap contributors, ODbL 1.0. Planning map: not a survey, and no road on it is approved for modelling.', 13, 'fill="#555"')}
</svg>
`;
}
