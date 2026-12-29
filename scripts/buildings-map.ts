import type { Point } from './area';

const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

export interface Shape {
  id?: string;
  points: Point[];
  closed: boolean;
  fill?: string;
  stroke?: string;
  width?: number;
  dash?: string;
  title?: string;
}
export interface Mark {
  id?: string;
  at: Point;
  fill: string;
  radius?: number;
  label?: string;
  title?: string;
}
interface MapInput {
  title: string;
  subtitle: string;
  ring: Point[];
  shapes: Shape[];
  marks?: Mark[];
  legend: { colour: string; label: string; line?: boolean }[];
  hatch?: boolean;
}

const HALVES = [
  {
    title: 'North: Vibhavadi Rangsit and Din Daeng',
    west: -500,
    east: 1180,
    south: 1650,
    north: 3520,
  },
  {
    title: 'South: Din Daeng junction to Phetchaburi',
    west: -960,
    east: 1080,
    south: -320,
    north: 1760,
  },
];
const SCALE = 0.66;

/** The area in two halves. Everything carries its id, so tests can compare map and data. */
export function renderBuildingMap(input: MapInput): string {
  const width = 2550;
  const height = 1660;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
    '<defs><pattern id="u" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#ededed"/><path d="M0 0V5" stroke="#9a9a9a" stroke-width="1.2"/></pattern></defs>',
    `<rect width="${width}" height="${height}" fill="#f7f7f5"/>`,
    `<text x="40" y="42" font-size="26" font-weight="700">${escape(input.title)}</text>`,
    `<text x="40" y="70" font-size="15">${escape(input.subtitle)}</text>`,
  ];
  const drawnShapes = new Set<string>();
  const drawnMarks = new Set<string>();
  let x0 = 40;
  HALVES.forEach((h, k) => {
    const [w, tall] = [(h.east - h.west) * SCALE, (h.north - h.south) * SCALE];
    const y0 = 120;
    const at = ([e, n]: Point): Point => [x0 + (e - h.west) * SCALE, y0 + (h.north - n) * SCALE];
    const visible = ([e, n]: Point) => e > h.west && e < h.east && n > h.south && n < h.north;
    const path = (points: Point[], closed: boolean) => {
      let [px, py] = [0, 0];
      return `${points
        .map((p, i) => {
          const [x, y] = at(p).map((v) => Math.round(v * 10));
          const step = i === 0 ? `M${x / 10} ${y / 10}l` : `${(x - px) / 10} ${(y - py) / 10}`;
          [px, py] = [x, y];
          return step;
        })
        .join(' ')}${closed ? 'z' : ''}`;
    };
    out.push(
      `<text x="${x0}" y="${y0 - 10}" font-size="17" font-weight="700">${h.title}</text>`,
      `<clipPath id="c${k}"><rect x="${x0}" y="${y0}" width="${w}" height="${tall}"/></clipPath>`,
      `<rect x="${x0}" y="${y0}" width="${w}" height="${tall}" fill="#fff" stroke="#999"/>`,
      `<g clip-path="url(#c${k})">`,
    );
    for (const s of input.shapes) {
      if (!s.points.some(visible)) continue;
      const tag = s.id && !drawnShapes.has(s.id) ? ` data-id="${s.id}"` : '';
      if (s.id) drawnShapes.add(s.id);
      out.push(
        `<path${tag} d="${path(s.points, s.closed)}" fill="${s.fill ?? 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width ?? 1}"` : ''}${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}${s.title ? `><title>${escape(s.title)}</title></path>` : '/>'}`,
      );
    }
    out.push(`<path d="${path(input.ring, true)}" fill="none" stroke="#2e7d32" stroke-width="3"/>`);
    for (const m of input.marks ?? []) {
      if (!visible(m.at)) continue;
      const [x, y] = at(m.at);
      const tag = m.id && !drawnMarks.has(m.id) ? ` data-id="${m.id}"` : '';
      if (m.id) drawnMarks.add(m.id);
      out.push(
        `<circle${tag} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${m.radius ?? 4}" fill="${m.fill}" stroke="#222" stroke-width=".8">${m.title ? `<title>${escape(m.title)}</title>` : ''}</circle>`,
      );
    }
    for (const m of (input.marks ?? []).filter((m) => m.label && visible(m.at))) {
      const [x, y] = at(m.at);
      const late = x > x0 + w - 190;
      const where = `x="${(late ? x - 8 : x + 8).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="13" font-weight="700"${late ? ' text-anchor="end"' : ''}`;
      out.push(
        `<text ${where} stroke="#fff" stroke-width="4" stroke-linejoin="round">${escape(m.label!)}</text>`,
        `<text ${where}>${escape(m.label!)}</text>`,
      );
    }
    out.push(
      '</g>',
      `<path d="M${x0 + 14} ${y0 + tall - 14}h${200 * SCALE}" stroke="#111" stroke-width="4"/>`,
      `<text x="${x0 + 14}" y="${y0 + tall - 22}" font-size="13">200 m</text>`,
    );
    x0 += w + 30;
  });
  input.legend.forEach((l, i) => {
    const [x, y] = [40 + Math.floor(i / 9) * 330, 1400 + (i % 9) * 24];
    out.push(
      l.line
        ? `<path d="M${x} ${y - 5}h28" stroke="${l.colour}" stroke-width="4"/>`
        : `<rect x="${x}" y="${y - 13}" width="28" height="16" fill="${l.colour}" stroke="#555" stroke-width=".7"/>`,
      `<text x="${x + 38}" y="${y}" font-size="14">${escape(l.label)}</text>`,
    );
  });
  out.push(
    `<text x="40" y="${height - 16}" font-size="13">Map data © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright), as of 2026-12-29. Drawn from REF-BKK-DDM-0003 and -0022. North is up.</text>`,
    '</svg>',
  );
  return `${out.join('\n')}\n`;
}

/** Tall landmarks around the area, by true direction and distance. */
export function renderSkyline(input: {
  ring: Point[];
  roads: Point[][];
  towers: { id: string; at: Point; name: string | null; floors: number | null }[];
  views: { at: Point; heading: number; label: string }[];
}): string {
  const scale = 0.21;
  const [w, e, s, n] = [-2500, 2900, -1900, 4500];
  const [width, height] = [(e - w) * scale + 80, (n - s) * scale + 250];
  const at = ([x, y]: Point): Point => [40 + (x - w) * scale, 100 + (n - y) * scale];
  const path = (p: Point[]) =>
    `M${p
      .map((q) =>
        at(q)
          .map((v) => v.toFixed(1))
          .join(' '),
      )
      .join('L')}`;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
    `<rect width="${width}" height="${height}" fill="#f7f7f5"/>`,
    '<text x="40" y="38" font-size="22" font-weight="700">Bangkok Prototype 01: skyline towers and driving views</text>',
    '<text x="40" y="62" font-size="13">Tagged towers of 30 floors or 100 m and more. A view cone shows direction only: whether a tower is hidden by others is not checked.</text>',
    `<rect x="40" y="100" width="${(e - w) * scale}" height="${(n - s) * scale}" fill="#fff" stroke="#999"/>`,
  ];
  for (const v of input.views) {
    const cone = [-25, 25].map((d): Point => {
      const a = ((v.heading + d) * Math.PI) / 180;
      return [v.at[0] + 1500 * Math.sin(a), v.at[1] + 1500 * Math.cos(a)];
    });
    out.push(`<path d="${path([v.at, ...cone])}Z" fill="#1e88e5" fill-opacity=".10"/>`);
  }
  out.push(
    ...input.roads.map(
      (r) => `<path d="${path(r)}" fill="none" stroke="#c62828" stroke-width="1.6"/>`,
    ),
    `<path d="${path(input.ring)}Z" fill="none" stroke="#2e7d32" stroke-width="2.5"/>`,
  );
  const taken: Point[] = [];
  for (const t of [...input.towers].sort(
    (a, b) => Number(Boolean(b.name)) - Number(Boolean(a.name)),
  )) {
    const [x, y] = at(t.at);
    const r = 3 + (t.floors ?? 30) / 14;
    out.push(
      `<circle data-id="${t.id}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${t.name ? '#6a1b9a' : '#b39ddb'}" stroke="#222" stroke-width=".7"/>`,
    );
    if (!t.name || taken.some(([a, b]) => Math.abs(a - x) < 165 && Math.abs(b - y) < 13)) continue;
    taken.push([x, y]);
    const late = x > width - 230;
    const where = `x="${(late ? x - r - 3 : x + r + 3).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="11"${late ? ' text-anchor="end"' : ''}`;
    out.push(
      `<text ${where} stroke="#fff" stroke-width="3">${escape(t.name)}</text>`,
      `<text ${where}>${escape(t.name)}</text>`,
    );
  }
  for (const v of input.views) {
    const [x, y] = at(v.at);
    out.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#1e88e5" stroke="#fff"/>`,
      `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" font-size="11" font-weight="700" text-anchor="middle" fill="#0d47a1">${v.label}</text>`,
    );
  }
  const y = height - 100;
  out.push(
    `<circle cx="52" cy="${y}" r="6" fill="#6a1b9a"/><text x="68" y="${y + 4}" font-size="12">Named tower (dot size follows the floor count)</text>`,
    `<circle cx="52" cy="${y + 20}" r="6" fill="#b39ddb"/><text x="68" y="${y + 24}" font-size="12">Tower without a name in OSM</text>`,
    `<circle cx="452" cy="${y}" r="6" fill="#1e88e5"/><text x="468" y="${y + 4}" font-size="12">Viewpoint and its 50° forward cone</text>`,
    `<path d="M446 ${y + 20}h14" stroke="#c62828" stroke-width="2"/><text x="468" y="${y + 24}" font-size="12">Expressway carriageways in the study area</text>`,
    `<path d="M52 ${y + 52}h${500 * scale}" stroke="#111" stroke-width="3"/><text x="52" y="${y + 47}" font-size="11">500 m</text>`,
    `<text x="40" y="${height - 14}" font-size="11">Map data © OpenStreetMap contributors, ODbL 1.0, as of 2026-12-29 (REF-BKK-DDM-0022 and -0023). North is up.</text>`,
    '</svg>',
  );
  return `${out.join('\n')}\n`;
}
