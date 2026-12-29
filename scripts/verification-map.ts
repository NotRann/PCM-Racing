import { EXCLUDED_MARK } from './exclusion';
import type { AuditData } from './audit';
import type { VerificationData } from './verification';

const BANDS: [number, string, string][] = [
  [2, '#2f7ebf', 'Up to 2 m apart'],
  [5, '#e0a100', '2 to 5 m apart'],
  [Infinity, '#c8321f', 'More than 5 m apart'],
];
const NONE = '#6b7177';
const LAT = 110_605;
const LON = 108_151;
const SCALE = 0.345;
const WEST = 100.5418;
const NORTH = 13.7806;
type P = [number, number];
const r1 = (v: number) => String(Math.round(v * 10) / 10);
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const text = (x: number, y: number, s: string, size = 14, extra = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" ${extra}>${esc(s)}</text>`;
const BOLD = 'font-weight="700"';
const project = ([lon, lat]: P): P => [
  50 + (lon - WEST) * LON * SCALE,
  120 + (NORTH - lat) * LAT * SCALE,
];
const path = (pts: P[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');

/** The part of a line between two distances, in metres along it. */
function slice(line: P[], from: number, to: number): P[] {
  const out: P[] = [];
  let done = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot((b[0] - a[0]) * LON, (b[1] - a[1]) * LAT);
    const lo = Math.max(from, done);
    const hi = Math.min(to, done + length);
    if (hi > lo && length > 0) {
      const at = (d: number): P => {
        const t = (d - done) / length;
        return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      };
      if (!out.length) out.push(at(lo));
      out.push(at(hi));
    }
    done += length;
  }
  return out;
}
const band = (v: number | null) => (v === null ? -1 : BANDS.findIndex(([m]) => Math.abs(v) <= m));

export function renderPositionMap(
  data: VerificationData,
  lines: AuditData['lines'],
  ring: P[],
): string {
  const { comparison, positions } = data;
  const byRoad = new Map(comparison.comparisons.map((c) => [c.road, c]));
  const width = 1500;
  const height = 1400;
  const layers = { streets: '', none: '', some: '' };
  for (const road of lines.features) {
    const line = road.geometry.coordinates;
    const c = byRoad.get(road.id);
    const main = /^(expressway|ramp)$/.test(road.properties.role);
    const whole = path(line.map(project));
    if (!main) {
      layers.streets += `<path d="${whole}" stroke="#c3c7cb" stroke-width="1.5"/>\n`;
      continue;
    }
    layers.none += `<path d="${whole}" stroke="${NONE}" stroke-width="2.5" stroke-dasharray="6 5"/>\n`;
    if (!c) continue;
    // One stroke for each run of points in the same band.
    let start = 0;
    c.samples.forEach(([at, v], i) => {
      const next = c.samples[i + 1];
      if (next && band(next[1]) === band(v) && next[0] - at <= 11) return;
      const k = band(v);
      if (k >= 0) {
        const part = slice(line, c.samples[start][0] - 5, at + 5).map(project);
        layers.some += `<path d="${path(part)}" stroke="#fff" stroke-width="8"/><path d="${path(part)}" stroke="${BANDS[k][1]}" stroke-width="5"/>\n`;
      }
      start = i + 1;
    });
  }
  const outline = `${path(ring.map(project))}Z`;

  // Table: one bar for each compared road.
  const tx = 700;
  const bar = (m: number) => m * 26;
  let side = text(tx, 128, 'Distance between the two lines, road by road', 19, BOLD);
  side += text(tx, 150, 'Bar: 95 % of the points. White mark: the median. Metres.', 13);
  const bx = tx + 215;
  const y0 = 178;
  const rowH = 27;
  const rows = comparison.comparisons;
  for (const m of [1, 5, 10])
    side += `<path d="M${bx + bar(m)} ${y0 - 8}V${y0 + rows.length * rowH}" stroke="${m === 1 ? '#111' : '#b8bcc0'}" stroke-dasharray="${m === 1 ? '' : '3 4'}"/>${text(bx + bar(m), y0 - 12, `${m} m`, 12, 'text-anchor="middle"')}`;
  rows.forEach((c, i) => {
    const y = y0 + i * rowH;
    const p = positions.roads.find((r) => r.road === c.road)!;
    const high = p.classification === 'HIGH CONFIDENCE';
    side += text(tx, y + 14, c.road.slice(-4), 13.5, BOLD);
    side += text(tx + 46, y + 14, p.classification.toLowerCase(), 12.5);
    side += `<rect x="${bx}" y="${y + 2}" width="${r1(bar(c.offset.p95))}" height="16" rx="2" fill="${high ? '#4a5a6a' : '#a9b2ba'}"/>`;
    side += `<path d="M${r1(bx + bar(c.offset.median))} ${y + 2}v16" stroke="#fff" stroke-width="3"/>`;
    side += text(bx + bar(c.offset.p95) + 8, y + 15, `${c.offset.median} / ${c.offset.p95}`, 12);
    side += text(tx + 640, y + 14, `${Math.round((c.matched / c.stations) * 100)} % matched`, 12);
  });
  let y = y0 + rows.length * rowH + 42;
  const para = (title: string, body: string[]) => {
    side += text(tx, y, title, 19, BOLD);
    body.forEach((l, i) => (side += text(tx, y + 24 + i * 19, l, 14)));
    y += 48 + body.length * 19;
  };
  const u = comparison.uncertainty.indicativeMetres;
  para('No road is shown to be within 1 m', [
    'The map line is compared with the line that the expressway authority publishes.',
    'The typical gap is over 1 m on every road with enough points.',
    'Nothing here says which line is right: the authority gives no accuracy.',
    `Its map scale suggests about ${u} m. That is our reading, not its claim.`,
  ]);
  para('High confidence means', [
    'at least 20 points, 90 % of the road matched, and 95 % of the points within 5 m.',
  ]);
  side += text(tx, y, 'Colours', 19, BOLD);
  const key: [string, string, string][] = [
    ...BANDS.map(([, c, l]): [string, string, string] => [c, l, '']),
    [NONE, 'Expressway or ramp with no line to compare', '6 5'],
    ['#c3c7cb', 'Street: no usable published line', ''],
  ];
  key.forEach(([c, label, dash], i) => {
    const ky = y + 22 + i * 25;
    side += `<path d="M${tx} ${ky}h38" stroke="${c}" stroke-width="${i > 3 ? 2 : 5}" stroke-dasharray="${dash}"/>${text(tx + 50, ky + 5, label, 14)}`;
  });
  y += 172;
  const { crossings, phetchaburiRoadToEdge: d } = comparison.boundary;
  para('South edge: approved, corners still approximate', [
    `It lies ${d.low} to ${d.high} m south of Phetchaburi Road in the published layer. Approved: about 100 m.`,
    `At the edge the two lines differ by ${crossings.map((c) => `${Math.abs(c.eastwardDifference)} m on ${c.road.slice(-4)}`).join(' and ')}.`,
  ]);
  const by = height - 62;
  const len = 500 * SCALE;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">
<rect width="${width}" height="${height}" fill="#f7f7f5"/>
${text(50, 46, `${EXCLUDED_MARK}: how well two sources agree on road positions`, 27, BOLD)}
${text(50, 74, `Checked ${comparison.compared}. Colours show agreement, not accuracy.`, 15)}
<clipPath id="in"><path d="${outline}"/></clipPath>
<path d="${outline}" fill="#fff"/>
<g clip-path="url(#in)" fill="none" stroke-linejoin="round">
${layers.streets}${layers.none}${layers.some}</g>
<path d="${outline}" fill="none" stroke="#333" stroke-width="2" stroke-dasharray="8 5"/>
<path d="M50 ${by}h${r1(len)}M50 ${by - 5}v10M${r1(50 + len)} ${by - 5}v10" stroke="#222" stroke-width="2"/>
${text(60 + len, by + 5, '500 m, north is up', 13)}
${side}
${text(50, height - 22, 'Roads © OpenStreetMap contributors, ODbL 1.0. Compared with: Expressway Authority of Thailand, Ministry of Transport (data as of December 2022). Not a survey.', 13, 'fill="#555"')}
</svg>
`;
}
