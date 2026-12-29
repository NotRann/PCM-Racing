import type { Point } from './area';
import { toLocal } from './area';
import type { FeatureType, VerticalFile } from './heights';

const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const text = (x: number, y: number, s: string, size = 13, extra = '') =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" ${extra}>${escape(s)}</text>`;
const BOLD = 'font-weight="700"';
const LAYERS: Record<number, string> = { 3: '#7b1fa2', 2: '#d32f2f', 1: '#ef8f00' };
const PLAIN = '#37474f';
const STREET = '#4a86c5';
const UNDER = '#00897b';
const FOOT = '#c2185b';

const colour = (type: FeatureType, layer: number | null) =>
  type === 'underpass'
    ? UNDER
    : type === 'footbridge'
      ? FOOT
      : type.startsWith('street')
        ? STREET
        : (LAYERS[layer ?? 0] ?? PLAIN);

interface Panel {
  title: string;
  x: number;
  y: number;
  scale: number;
  west: number;
  south: number;
  east: number;
  north: number;
}
const PANELS: Panel[] = [
  {
    title: 'Whole area',
    x: 40,
    y: 110,
    scale: 0.42,
    west: -900,
    south: -170,
    east: 1000,
    north: 3400,
  },
  {
    title: 'Detail A: Makkasan Junction',
    x: 880,
    y: 110,
    scale: 0.86,
    west: -780,
    south: 190,
    east: 320,
    north: 1290,
  },
  {
    title: 'Detail B: Din Daeng junction',
    x: 880,
    y: 1100,
    scale: 0.86,
    west: -450,
    south: 1290,
    east: 130,
    north: 1960,
  },
  {
    title: 'Detail C: Vibhavadi Rangsit',
    x: 1400,
    y: 1100,
    scale: 0.42,
    west: -80,
    south: 1880,
    east: 910,
    north: 3340,
  },
];

/** Structures coloured by OSM order. No colour stands for a height. */
export function renderHeightMap(input: {
  ring: Point[];
  file: VerticalFile;
  lines: Map<string, Point[][]>;
  context: Point[][];
  samples: Point[];
}): string {
  const { ring, file, lines, context, samples } = input;
  const [width, height] = [1860, 1960];
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
    `<rect width="${width}" height="${height}" fill="#f7f7f5"/>`,
    text(40, 42, 'Bangkok Prototype 01: structures and what is known about their height', 24, BOLD),
    text(
      40,
      68,
      'For review. No measured height exists anywhere on this map. Colours show OpenStreetMap order (which is above which), not metres. North is up.',
      14,
    ),
  ];
  PANELS.forEach((p, index) => {
    const overview = index === 0;
    const [w, h] = [(p.east - p.west) * p.scale, (p.north - p.south) * p.scale];
    const at = ([e, n]: Point): Point => [
      p.x + (e - p.west) * p.scale,
      p.y + (p.north - n) * p.scale,
    ];
    const visible = ([e, n]: Point) => e > p.west && e < p.east && n > p.south && n < p.north;
    const path = (line: Point[]) =>
      `M${line
        .map((q) =>
          at(q)
            .map((v) => v.toFixed(1))
            .join(' '),
        )
        .join('L')}`;
    out.push(
      text(p.x, p.y - 10, p.title, 16, BOLD),
      `<clipPath id="h${index}"><rect x="${p.x}" y="${p.y}" width="${w}" height="${h}"/></clipPath>`,
      `<rect x="${p.x}" y="${p.y}" width="${w}" height="${h}" fill="#fff" stroke="#999"/>`,
      `<g clip-path="url(#h${index})" fill="none">`,
      `<path d="${context
        .filter((c) => c.some(visible))
        .map(path)
        .join('')}" stroke="#dcdcdc"/>`,
      `<path d="${path(ring)}Z" fill="#2e7d32" fill-opacity=".06" stroke="#2e7d32" stroke-width="2.5"/>`,
    );
    const rank = (t: FeatureType, l: number | null) => (t.startsWith('street') ? -2 : (l ?? 0));
    const drawable = file.features
      .filter((f) => f.type !== 'vertical transition')
      .sort((a, b) => rank(a.type, a.tags.layer) - rank(b.type, b.tags.layer));
    for (const f of drawable) {
      const id = overview ? ` data-id="${f.id}"` : '';
      const thick = f.type.startsWith('street') ? 1.8 : f.type === 'footbridge' ? 3.5 : 2.8;
      const dash = f.type.includes('ramp') ? ' stroke-dasharray="7 3"' : '';
      out.push(
        `<path${id} d="${lines.get(f.id)!.map(path).join('')}" stroke="${colour(f.type, f.tags.layer)}" stroke-width="${thick}"${dash}><title>${escape(`${f.id} ${f.type}`)}</title></path>`,
      );
    }
    for (const q of samples) {
      const [x, y] = at(q);
      out.push(
        `<path d="M${(x - 4).toFixed(1)} ${y.toFixed(1)}h8m-4 -4v8" stroke="#9e9e9e" stroke-width="1.3"/>`,
      );
    }
    for (const r of file.relationships.filter((r) => r.kind !== 'ramp joins elevated road')) {
      const id = overview ? ` data-relation="${r.id}"` : '';
      for (const q of r.points) {
        const [x, y] = at(toLocal(q));
        const fill = r.kind === 'order unclear' ? '#ffeb3b' : '#fff';
        out.push(
          `<circle${id} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${overview ? 2.2 : 3.8}" fill="${fill}" stroke="#111" stroke-width="1.1"><title>${r.id} ${escape(r.kind)}</title></circle>`,
        );
      }
    }
    for (const f of file.features) {
      const [x, y] = at(toLocal(f.position));
      const s = overview ? 4 : 6;
      const id = overview ? ` data-id="${f.id}"` : '';
      if (f.type === 'vertical transition') {
        out.push(
          `<path${id} d="M${(x - s).toFixed(1)} ${(y + s).toFixed(1)}h${2 * s}l${-s} ${-2 * s}Z" fill="#111" stroke="#fff"/>`,
        );
      }
      if (f.heightLimit) {
        out.push(
          `<rect x="${(x - s).toFixed(1)}" y="${(y - s).toFixed(1)}" width="${2 * s}" height="${2 * s}" fill="#ffd600" stroke="#111"/>`,
        );
      }
    }
    out.push('</g>');
    const metres = overview ? 500 : 200;
    const [bx, by] = [p.x + 12, p.y + h - 14];
    out.push(
      `<path d="M${bx} ${by}h${metres * p.scale}" stroke="#111" stroke-width="3"/>`,
      text(bx, by - 6, `${metres} m`, 12),
    );
    const note = (e: number, n: number, s: string, anchor: string) => {
      const [x, y] = at([e, n]);
      const style = `${BOLD} text-anchor="${anchor}"`;
      out.push(
        text(x, y, s, 14, `${style} stroke="#fff" stroke-width="4" stroke-linejoin="round"`),
        text(x, y, s, 14, style),
      );
    };
    if (overview) {
      note(560, 3210, 'Din Daeng (tollway end)', 'end');
      note(-20, 1690, 'Din Daeng junction', 'start');
      note(-800, 980, 'Makkasan Junction', 'start');
      note(110, -60, 'Phetchaburi', 'start');
    }
  });
  let y = 1660;
  const row = (draw: string, label: string) => {
    out.push(`<g transform="translate(40 ${y - 4})">${draw}</g>`, text(110, y, label, 13));
    y += 23;
  };
  const line = (c: string, dash = '') =>
    `<path d="M0 0h56" stroke="${c}" stroke-width="3.5"${dash}/>`;
  out.push(text(40, 1640, 'Legend', 16, BOLD));
  row(line('#2e7d32'), 'Study boundary. Height evidence is insufficient everywhere inside it');
  row(line(LAYERS[3]), 'Bridge, OSM layer 3 (dashed: ramp)');
  row(line(LAYERS[2]), 'Bridge, OSM layer 2');
  row(line(LAYERS[1]), 'Bridge, OSM layer 1');
  row(line(PLAIN), 'Expressway, ramp or bridge with no layer tag: level unclear');
  row(line(STREET), 'Street with a structure above it, or with a height limit');
  row(line(UNDER), 'Underpass');
  y = 1660;
  const right = (draw: string, label: string) => {
    out.push(`<g transform="translate(880 ${y - 4})">${draw}</g>`, text(920, y, label, 13));
    y += 23;
  };
  out[out.length] = '';
  y = 1780;
  right(`<path d="M0 0h24" stroke="${FOOT}" stroke-width="4"/>`, 'Footbridge');
  right(
    '<circle cx="12" r="4.5" fill="#fff" stroke="#111"/>',
    'Crossing: order from OSM tags, separation UNKNOWN',
  );
  right(
    '<circle cx="12" r="4.5" fill="#ffeb3b" stroke="#111"/>',
    'Crossing: order unclear too (none at present)',
  );
  right(
    '<path d="M6 6h12l-6 -12Z" fill="#111"/>',
    'Bridge or tunnel tag starts or stops: possible meeting with the ground',
  );
  right(
    '<rect x="6" y="-6" width="12" height="12" fill="#ffd600" stroke="#111"/>',
    'Height limit in OSM: a sign or rule, not a measured clearance',
  );
  right(
    '<path d="M8 0h8m-4 -4v8" stroke="#9e9e9e" stroke-width="1.5"/>',
    'Surface-model sample: rejected as evidence. No survey benchmark was found',
  );
  out.push(
    text(
      40,
      height - 20,
      'Map data © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright), as of 2026-12-29. Drawn from REF-BKK-DDM-0003.',
      12,
    ),
    '</svg>',
  );
  return `${out.filter(Boolean).join('\n')}\n`;
}

/** Order along one carriageway. Sideways distance is real; the rows are order, not metres. */
export function renderOrderDiagram(input: {
  length: number;
  spine: { from: number; to: number; layer: number | null; bridge: boolean }[];
  crossings: {
    at: number;
    road: string;
    name: string;
    above: boolean;
    layer: number | null;
    street: boolean;
  }[];
}): string {
  const { length, spine } = input;
  const [width, left, right] = [1500, 170, 40];
  const x = (m: number) => left + (m / length) * (width - left - right);
  const row = (layer: number | null) => 320 - (layer ?? 0) * 60;
  // Dual carriageways cross twice a few metres apart; one label is enough.
  const crossings = [...input.crossings]
    .sort((a, b) => a.at - b.at)
    .filter(
      (c, i, all) => !all.slice(0, i).some((o) => o.road === c.road && Math.abs(o.at - c.at) < 60),
    );
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 700" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
    `<rect width="${width}" height="700" fill="#f7f7f5"/>`,
    text(
      40,
      40,
      'Order diagram: Chaloem Mahanakhon southbound (0001), Din Daeng to Makkasan',
      22,
      BOLD,
    ),
    text(
      40,
      66,
      'ILLUSTRATIVE. Rows are OpenStreetMap order only. They are not heights, and steps are not slopes. No height here is measured or estimated.',
      14,
      'fill="#b71c1c" font-weight="700"',
    ),
  ];
  for (const layer of [3, 2, 1, 0, -1]) {
    const y = row(layer);
    out.push(
      `<path d="M${left} ${y}H${width - right}" stroke="#ccc" stroke-dasharray="3 4"/>`,
      text(40, y + 4, layer ? `OSM layer ${layer}` : 'No layer tag', 13),
    );
  }
  for (const s of spine) {
    out.push(
      `<path d="M${x(s.from).toFixed(1)} ${row(s.layer)}H${x(s.to).toFixed(1)}" stroke="${LAYERS[s.layer ?? 0] ?? PLAIN}" stroke-width="8"/>`,
    );
  }
  const labels: string[] = [];
  const ends = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const c of crossings) {
    const cx = x(c.at);
    const cy = row(c.layer);
    const own = spine.find((s) => c.at >= s.from && c.at <= s.to) ?? spine[0];
    const label = `${c.road.replace('LOC-BKK-DDM-', '')} ${c.name || (c.road.startsWith('way') ? 'footbridge' : c.street ? 'street' : 'ramp')}`;
    const late = cx + label.length * 6.4 > width - 20;
    let lane = ends.findIndex((e) => cx > e);
    if (lane < 0) lane = ends.length - 1;
    // Labels at the right edge run backwards, so they take a row of their own.
    if (late) lane = 3;
    ends[lane] = cx + label.length * 6.4 + 14;
    const ly = 432 + lane * 21;
    out.push(
      `<path d="M${cx.toFixed(1)} ${Math.min(cy, row(own.layer))}V${ly - 11}" stroke="#aaa"/>`,
      `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="6" fill="${c.street ? STREET : (LAYERS[c.layer ?? 0] ?? PLAIN)}" stroke="#111"/>`,
    );
    labels.push(
      ...['stroke="#f7f7f5" stroke-width="4"', ''].map((style) =>
        text(
          late ? cx - 4 : cx + 2,
          ly,
          `${c.above ? '▲' : '▼'} ${label}`,
          11,
          `${style}${late ? ' text-anchor="end"' : ''}`,
        ),
      ),
    );
  }
  out.push(...labels);
  for (let m = 0; m <= length; m += 250) {
    out.push(
      `<path d="M${x(m).toFixed(1)} 340v8" stroke="#111"/>`,
      text(x(m), 100, `${m} m`, 11, 'text-anchor="middle"'),
    );
  }
  out.push(
    text(
      40,
      640,
      '▲ passes above 0001   ▼ passes below 0001   Thick line: 0001. Dots: roads crossing it, at their own OSM order. Distance is measured along the mapped line from the boundary.',
      13,
    ),
    text(
      40,
      670,
      'Map data © OpenStreetMap contributors, ODbL 1.0, as of 2026-12-29. Drawn from REF-BKK-DDM-0003.',
      12,
    ),
    '</svg>',
  );
  return `${out.join('\n')}\n`;
}
