import type { AuditData } from './audit';
import { EXCLUDED_MARK } from './exclusion';
import type { Inputs, Reconciled } from './reconciliation';
import { TARGETS } from './vertical';

type P = [number, number];
const r1 = (v: number) => String(Math.round(v * 10) / 10);
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const INK = '#222222';
const SOFT = '#5f6368';
const text = (x: number, y: number, s: string, size = 14, extra = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" ${extra}>${esc(s)}</text>`;
const BOLD = 'font-weight="700"';
const MID = 'text-anchor="middle"';
const n4 = (id: string) => id.slice(-4);

/** The road surfaces at Makkasan, one panel for each long road, with what crosses it. */
export function renderStack(input: Inputs, r: Reconciled): string {
  const BLUE = '#2a78d6';
  const ORANGE = '#eb6834';
  const W = 1500;
  const left = 80;
  const right = 1470;
  const panels: [string, string, number, number][] = [
    ['LOC-BKK-DDM-0001', '0001, southbound. Lowest expressway level', 1200, 2400],
    ['LOC-BKK-DDM-0005', '0005, Si Rat eastbound. Middle level', 345, 1545],
    ['LOC-BKK-DDM-0014', '0014, ramp from Si Rat. Highest level', 0, 700],
  ];
  const H = 270;
  let out = '';
  panels.forEach(([road, title, from, to], k) => {
    const top = 190 + k * (H + 92);
    const bottom = top + H;
    const X = (at: number) => left + ((at - from) / 1200) * (right - left);
    const Y = (z: number) => bottom - (z / 22) * H;
    const s = r.profiles.find((p) => p.road === road)!.stations.filter((q) => q.at >= from && q.at <= to); // prettier-ignore
    out += text(left, top - 26, title, 18, BOLD);
    for (let z = 0; z <= 20; z += 5)
      out += `<path d="M${left} ${r1(Y(z))}H${r1(X(to))}" stroke="${z ? '#e3e5e7' : '#8a9096'}"/>${text(left - 10, Y(z) + 5, String(z), 13, `text-anchor="end" fill="${SOFT}"`)}`;
    for (let at = Math.ceil(from / 200) * 200; at <= to; at += 200)
      out += text(X(at), bottom + 20, `${at} m`, 13, `${MID} fill="${SOFT}"`);
    // Package 6: its band and its middle.
    const est = s.filter((q) => q.low !== null);
    out += `<path d="M${est.map((q) => `${r1(X(q.at))} ${r1(Y(q.high!))}`).join('L')}L${[...est]
      .reverse()
      .map((q) => `${r1(X(q.at))} ${r1(Y(q.low!))}`)
      .join('L')}Z" fill="${ORANGE}" opacity="0.13"/>`;
    const lineOf = (v: (q: (typeof s)[number]) => number | null) => {
      let pen = false;
      return s
        .map((q) => {
          const z = v(q);
          if (z === null) {
            pen = false;
            return '';
          }
          const c = `${pen ? 'L' : 'M'}${r1(X(q.at))} ${r1(Y(z))}`;
          pen = true;
          return c;
        })
        .join('');
    };
    out += `<path d="${lineOf((q) => q.estimate)}" fill="none" stroke="${ORANGE}" stroke-width="2" stroke-dasharray="7 5"/>`;
    out += `<path d="${lineOf((q) => q.raw)}" fill="none" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="2 3"/>`;
    out += `<path d="${lineOf((q) => q.adjusted)}" fill="none" stroke="${BLUE}" stroke-width="3"/>`;
    // Unknown heights: Chaturathit Road below, the rail link above.
    const unknown = (at: number, z0: number, z1: number, label: string, y: number) =>
      `<rect x="${r1(X(at) - 9)}" y="${r1(Y(z1))}" width="18" height="${r1(Y(z0) - Y(z1))}" fill="url(#hatch)" stroke="${SOFT}"/>${text(X(at), y, label, 12.5, MID)}`;
    const floor = (at: number) =>
      s.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a)).adjusted ?? 0;
    const groups: number[][] = [];
    const streets = input.published.crossings
      .filter((c) => c.upper.road === road && /00(3[7-9]|4[0-5])$/.test(c.lower.road))
      .map((c) => c.upper.roadAt!)
      .filter((at) => at >= from && at <= to)
      .sort((a, b) => a - b);
    for (const at of streets) {
      const g = groups.at(-1);
      if (g && at - g[g.length - 1] < 70) g.push(at);
      else groups.push([at]);
    }
    for (const g of groups)
      out += unknown((g[0] + g[g.length - 1]) / 2, 0, floor(g[0]) - 0.6, 'Chaturathit Road', bottom + 38); // prettier-ignore
    const rail = input.published.rails.find(
      (c, i) => c.road === road && input.rails[i].railLayer === '4',
    );
    if (rail && rail.roadAt! <= to)
      out += unknown(rail.roadAt!, floor(rail.roadAt!) + 0.6, 21.5, 'Airport Rail Link', top - 4);
    // Crossing road surfaces, labels spread so that they do not touch.
    const marks = r.vertical.crossings
      .flatMap((c) =>
        c.lower.road === road
          ? [{ at: c.lower.roadAt!, z: c.upper.adjustedZ!, id: n4(c.upper.road), d: c.surfaceDifference!, up: true }] // prettier-ignore
          : c.upper.road === road
            ? [{ at: c.upper.roadAt!, z: c.lower.adjustedZ!, id: n4(c.lower.road), d: c.surfaceDifference!, up: false }] // prettier-ignore
            : [],
      )
      .filter((m) => m.at >= from && m.at <= to)
      .sort((a, b) => a.at - b.at);
    for (const up of [true, false]) {
      let last = -Infinity;
      let row = 0;
      let base = 0;
      for (const m of marks.filter((q) => q.up === up)) {
        const near = X(m.at) - last < 128;
        row = near ? row + 1 : 0;
        base = near ? (up ? Math.min(base, Y(m.z)) : Math.max(base, Y(m.z))) : Y(m.z);
        last = X(m.at);
        const y = base + (up ? -8 - row * 17 : 20 + row * 17);
        out += `<path d="M${r1(X(m.at) - 13)} ${r1(Y(m.z))}h26" stroke="${INK}" stroke-width="5"/>`;
        out += text(X(m.at) + (up ? 16 : 0), y, `${m.id}: ${m.d.toFixed(1)} m ${up ? 'above' : 'below'}`, 12.5, `stroke="#fff" stroke-width="3" paint-order="stroke"${up ? '' : ' text-anchor="end"'}`); // prettier-ignore
      }
    }
  });
  const ky = 118;
  const key = [
    `<path d="M${left} ${ky}h36" stroke="${BLUE}" stroke-width="3"/>${text(left + 44, ky + 5, 'Published Z, adjusted')}`,
    `<path d="M285 ${ky}h36" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="2 3"/>${text(329, ky + 5, 'Published Z, as it came')}`,
    `<rect x="520" y="${ky - 9}" width="36" height="18" fill="${ORANGE}" opacity="0.13"/><path d="M520 ${ky}h36" stroke="${ORANGE}" stroke-width="2" stroke-dasharray="7 5"/>${text(564, ky + 5, 'Package 6 estimate and its range')}`,
    `<path d="M810 ${ky}h26" stroke="${INK}" stroke-width="5"/>${text(846, ky + 5, 'Surface of a crossing road')}`,
    `<rect x="1055" y="${ky - 9}" width="18" height="18" fill="url(#hatch)" stroke="${SOFT}"/>${text(1083, ky + 5, 'Something crosses here, height unknown')}`,
  ].join('');
  const height = 190 + 3 * (H + 92) + 40;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" font-family="Arial, Helvetica, sans-serif" fill="${INK}">
<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff"/><path d="M0 0v7" stroke="${SOFT}" stroke-width="2"/></pattern></defs>
<rect width="${W}" height="${height}" fill="#ffffff"/>
${text(left, 44, 'Makkasan: road surfaces and what crosses them', 27, BOLD)}
${text(left, 72, 'Metres above an unnamed zero, against metres along the road. The whole stack may sit higher or lower: datum and accuracy are unknown, so no error band can be drawn for the published values.', 14)}
${text(left, 94, 'Numbers are distances between road surfaces. They are not clearances. The estimate counts from the street, so the two scales may differ by the street level.', 14)}
${text(1470, 44, EXCLUDED_MARK, 20, `${BOLD} fill="#c8321f" text-anchor="end"`)}
${key}
${out}
${text(left, height - 18, 'Heights: Expressway Authority of Thailand, Ministry of Transport (data as of December 2022), rights unconfirmed. Not a survey.', 13, `fill="${SOFT}"`)}
</svg>
`;
}

const LAT = 110_605;
const LON = 108_151;
const SCALE = 0.52;
const WEST = 100.5418;
const NORTH = 13.7735;
const project = ([lon, lat]: P): P => [50 + (lon - WEST) * LON * SCALE, 120 + (NORTH - lat) * LAT * SCALE]; // prettier-ignore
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
function mapFrame(
  lines: AuditData['lines'],
  ring: P[],
  title: string,
  sub: string,
  inside: string,
  names: string,
  side: string,
  foot: string,
) {
  // prettier-ignore
  const [w, h] = [1500, 1650];
  const outline = `${path(ring.map(project))}Z`;
  const faint = lines.features
    .filter((f) => !TARGETS.includes(f.id))
    .map(
      (f) =>
        `<path d="${path(f.geometry.coordinates.map(project))}" stroke="#d3d6d9" stroke-width="1.5"/>`,
    ) // prettier-ignore
    .join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif" fill="${INK}">
<rect width="${w}" height="${h}" fill="#f7f7f5"/>
<clipPath id="in"><path d="${outline}"/></clipPath><clipPath id="frame"><rect x="40" y="100" width="900" height="1470"/></clipPath>
<g clip-path="url(#frame)"><path d="${outline}" fill="#fff"/>
<g clip-path="url(#in)" fill="none" stroke-linejoin="round">${faint}
${inside}</g>
<path d="${outline}" fill="none" stroke="#333" stroke-width="2" stroke-dasharray="8 5"/></g>
${names}
${text(50, 46, title, 27, BOLD)}
${text(50, 74, sub, 15)}
<path d="M50 1590h${r1(200 * SCALE)}M50 1585v10M${r1(50 + 200 * SCALE)} 1585v10" stroke="${INK}" stroke-width="2"/>${text(62 + 200 * SCALE, 1595, '200 m, north is up', 13)}
${side}
${text(50, h - 18, foot, 13, `fill="${SOFT}"`)}
</svg>
`;
}
/** Where each road number stands: distance along the road, and a shift in pixels. */
const LABEL: Record<string, [number, number, number]> = {
  '0001': [1130, 34, 0], '0002': [2400, -34, 0], '0005': [480, 0, 26], '0006': [1660, 0, -18],
  '0014': [330, -30, 14], '0015': [150, -8, -16], '0017': [150, -14, 22], '0018': [360, 30, 6],
  '0019': [150, -8, 24], '0020': [130, 0, 26], '0021': [250, 28, 14], '0022': [230, 8, 24],
}; // prettier-ignore
const labels = (lines: AuditData['lines']) =>
  TARGETS.map((id) => {
    const [at, dx, dy] = LABEL[n4(id)];
    const line = lines.features.find((f) => f.id === id)!.geometry.coordinates as P[];
    const [x, y] = project(slice(line, at, at + 1)[0]);
    return text(x + dx, y + dy, n4(id), 15, `${MID} ${BOLD} stroke="#fff" stroke-width="4" paint-order="stroke"`); // prettier-ignore
  }).join('');

export function renderGeometryMap(
  input: Inputs,
  r: Reconciled,
  lines: AuditData['lines'],
  ring: P[],
) {
  // prettier-ignore
  const KEEP = '#2a78d6';
  const OPEN = '#c8321f';
  let inside = '';
  for (const p of r.positions) {
    const line = lines.features.find((f) => f.id === p.road)!.geometry.coordinates as P[];
    inside += `<path d="${path(line.map(project))}" stroke="${KEEP}" stroke-width="5"/>\n`;
  }
  for (const p of r.positions) {
    const line = lines.features.find((f) => f.id === p.road)!.geometry.coordinates as P[];
    for (const u of p.unresolved) {
      const d = path(slice(line, u.from - 5, u.to + 5).map(project));
      inside += `<path d="${d}" stroke="#fff" stroke-width="9"/><path d="${d}" stroke="${OPEN}" stroke-width="5" stroke-dasharray="9 5"/>\n`;
    }
  }
  const tx = 960;
  let y = 130;
  let side = text(tx, y, 'Selected line and its uncertainty', 19, BOLD);
  y += 14;
  const head = ['Road', 'Median', '95 %', 'About', 'Shift', 'Decision'];
  const cols = [0, 62, 132, 192, 256, 316];
  head.forEach((h, i) => (side += text(tx + cols[i], y + 16, h, 13, `fill="${SOFT}"`)));
  y += 24;
  for (const p of r.positions) {
    y += 27;
    const open = p.strategy !== 'RETAIN OSM';
    [n4(p.road), `${p.relative.median} m`, `${p.relative.p95} m`, `${p.uncertaintyMetres} m`, `${p.systematicOffset.metres} m`].forEach((c, i) => (side += text(tx + cols[i], y, c, 14, i ? '' : BOLD))); // prettier-ignore
    side += `<circle cx="${tx + 322}" cy="${y - 5}" r="6" fill="${open ? OPEN : KEEP}"/>${text(tx + 334, y, open ? 'map line, open in places' : 'keep the map line', 13)}`; // prettier-ignore
  }
  y += 44;
  const para = (title: string, body: string[]) => {
    side += text(tx, y, title, 16, BOLD);
    body.forEach((b, i) => (side += text(tx, y + 22 + i * 19, b, 14)));
    y += 22 + body.length * 19 + 24;
  };
  para('Reading the table', ['Median and 95 %: distance to the published line.', 'About: likely largest error on the compared part, if the', 'published lines are as good as their map scale suggests.', 'Shift: mean offset of the whole road. Absolute accuracy', 'is unknown for every road.']); // prettier-ignore
  para('Colours', []);
  y -= 22;
  side += `<path d="M${tx} ${y}h38" stroke="${KEEP}" stroke-width="5"/>${text(tx + 50, y + 5, 'Map line kept as the working line')}`;
  y += 26;
  side += `<path d="M${tx} ${y}h38" stroke="${OPEN}" stroke-width="5" stroke-dasharray="9 5"/>${text(tx + 50, y + 5, 'No line can be defended here')}`;
  y += 26;
  side += `<path d="M${tx} ${y}h38" stroke="#c3c7cb" stroke-width="2"/>${text(tx + 50, y + 5, 'Not part of the 12 roads')}`;
  y += 44;
  para('Open stretches', r.positions.flatMap((p) => p.unresolved.map((u) => `${n4(p.road)}, ${u.from} to ${u.to} m: ${/no published/.test(u.why) ? 'no published line' : /beyond/.test(u.why) ? 'published line ends' : u.why.replace('The two lines lie ', '').replace(' apart', '')}`))); // prettier-ignore
  para('Published lines', ['They are not drawn: the right to show them is', 'unconfirmed.']);
  return mapFrame(lines, ring, `${EXCLUDED_MARK}: which line to build from, as of package 10.3`, `The 12 roads of the Makkasan slice, checked ${input.lanes.checked}. Agreement of two sources, not accuracy.`, inside, labels(lines), side, 'Roads © OpenStreetMap contributors, ODbL 1.0. Compared with: Expressway Authority of Thailand, Ministry of Transport (data as of December 2022). Not a survey.'); // prettier-ignore
}

/** Light to dark: more lanes, darker. */
const LANES: Record<number, string> = { 2: '#8fbdf0', 3: '#4b93e3', 4: '#1f62b8', 5: '#0f3468' };
export function renderLaneMap(input: Inputs, lines: AuditData['lines'], ring: P[]) {
  const RED = '#c8321f';
  let inside = '';
  for (const s of input.lanes.segments) {
    const line = lines.features.find((f) => f.id === s.road)!.geometry.coordinates as P[];
    const d = path(slice(line, s.from, s.to).map(project));
    const w = 3 + (s.throughLanes ?? 3) * 1.4;
    inside += `<path d="${d}" stroke="${s.throughLanes ? LANES[s.throughLanes] : RED}" stroke-width="${r1(w)}"/>\n`;
    if (s.confidence === 'ESTIMATED')
      inside += `<path d="${d}" stroke="#fff" stroke-width="2.5" stroke-dasharray="4 5"/>\n`;
  }
  const tx = 960;
  let y = 130;
  let side = text(tx, y, 'Lanes, stretch by stretch', 19, BOLD);
  y += 8;
  for (const s of input.lanes.segments) {
    y += 25;
    const first = s.id.endsWith('-1');
    if (first) side += text(tx, y, n4(s.road), 14, BOLD);
    side += text(tx + 52, y, `${s.from} to ${s.to} m`, 13.5);
    const c = s.throughLanes ? LANES[s.throughLanes] : RED;
    side += `<rect x="${tx + 184}" y="${y - 13}" width="24" height="17" rx="2" fill="${c}"/>${text(tx + 196, y, s.throughLanes ? String(s.throughLanes) : '?', 13, `${MID} ${BOLD} fill="${s.throughLanes === 2 ? INK : '#fff'}"`)}`; // prettier-ignore
    const note = s.confidence === 'UNKNOWN' ? 'not counted' : `${s.extraLanes ? `+ up to ${s.extraLanes} joining or leaving` : ''}${s.confidence === 'ESTIMATED' ? `${s.extraLanes ? ', ' : ''}estimated` : ''}`; // prettier-ignore
    side += text(tx + 220, y, note, 13.5);
  }
  y += 48;
  side += text(tx, y, 'Lines', 16, BOLD);
  [2, 3, 4, 5].forEach((n, i) => (side += `<path d="M${tx + i * 100} ${y + 24}h34" stroke="${LANES[n]}" stroke-width="${3 + n * 1.4}"/>${text(tx + 42 + i * 100, y + 29, `${n} lanes`, 13.5)}`)); // prettier-ignore
  y += 52;
  side += `<path d="M${tx} ${y}h34" stroke="${LANES[3]}" stroke-width="7"/><path d="M${tx} ${y}h34" stroke="#fff" stroke-width="2.5" stroke-dasharray="4 5"/>${text(tx + 46, y + 5, 'Count is an estimate', 13.5)}`;
  side += `<path d="M${tx + 230} ${y}h34" stroke="${RED}" stroke-width="7"/>${text(tx + 276, y + 5, 'Not counted', 13.5)}`;
  y += 40;
  ['Only lanes that run through are drawn. Joining and leaving', 'lanes come on top. Shoulders and hatching are not lanes.', 'Counted from still moments of video by one reader.'].forEach((l, i) => (side += text(tx, y + i * 19, l, 13.5))); // prettier-ignore
  return mapFrame(lines, ring, 'Lanes on the 12 roads', `Checked ${input.lanes.checked}. Distances run along each road in the direction of travel.`, inside, labels(lines), side, 'Roads © OpenStreetMap contributors, ODbL 1.0. Counts: videos named in the lane report. Not a survey.'); // prettier-ignore
}
