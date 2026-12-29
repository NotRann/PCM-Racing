import { contains, toGeo, toLocal, type Point, type RoadRecord } from './area';

interface AreaMap {
  ring: Point[];
  roads: { record: RoadRecord; points: Point[] }[];
  context: Point[][];
  /** Work package 3: numbered connection points, and toll plazas. */
  connections?: { id: string; point: Point; status: 'mapped' | 'mapped-doubtful' }[];
  tolls?: Point[];
}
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

const COLOURS = {
  expressway: '#c62828',
  ramp: '#e07b00',
  'surface-reached': '#1f5fbf',
  'surface-other': '#6f86a6',
} as const;
/** Verified is listed so the legend can say that none is. */
const STATUS = { verified: '#2e7d32', mapped: '#ffd54f', 'mapped-doubtful': '#d81b9a' } as const;
const OVERVIEW: Panel = {
  title: 'Whole area',
  x: 40,
  y: 110,
  scale: 0.42,
  west: -900,
  south: -170,
  east: 1000,
  north: 3400,
};
const DETAILS: Panel[] = [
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
    title: 'Detail C: Vibhavadi Rangsit ramps',
    x: 1400,
    y: 1100,
    scale: 0.42,
    west: -80,
    south: 1880,
    east: 910,
    north: 3340,
  },
  {
    title: 'Detail D: closed stub at Phetchaburi',
    x: 880,
    y: 1720,
    scale: 1.35,
    west: -210,
    south: -145,
    east: 130,
    north: 180,
  },
];

const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

/** A self-contained SVG for human review. Every inventoried road carries its id in `data-id`. */
export function renderAreaMap({ ring, roads, context, connections, tolls = [] }: AreaMap): string {
  const width = 1860;
  const height = 2210;
  const out: string[] = [];
  const text = (x: number, y: number, s: string, size = 13, extra = '') =>
    out.push(
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" ${extra}>${escape(s)}</text>`,
    );

  const panel = (p: Panel, overview: boolean) => {
    const w = (p.east - p.west) * p.scale;
    const h = (p.north - p.south) * p.scale;
    const at = ([e, n]: Point): Point => [
      p.x + (e - p.west) * p.scale,
      p.y + (p.north - n) * p.scale,
    ];
    const path = (line: Point[]) =>
      `M${line
        .map((q) =>
          at(q)
            .map((v) => v.toFixed(1))
            .join(' '),
        )
        .join('L')}`;
    const visible = (q: Point) =>
      q[0] > p.west && q[0] < p.east && q[1] > p.south && q[1] < p.north;
    const clipId = `clip${p.x}-${p.y}`;
    text(p.x, p.y - 10, p.title, 16, 'font-weight="700"');
    out.push(
      `<clipPath id="${clipId}"><rect x="${p.x}" y="${p.y}" width="${w}" height="${h}"/></clipPath>`,
    );
    out.push(`<rect x="${p.x}" y="${p.y}" width="${w}" height="${h}" fill="#fff" stroke="#999"/>`);
    out.push(`<g clip-path="url(#${clipId})" fill="none">`);
    const lines = context.filter((c) => c.some(visible)).map(path);
    out.push(`<path d="${lines.join('')}" stroke="#dcdcdc" stroke-width="1"/>`);
    out.push(
      `<path d="${path(ring)}Z" fill="#2e7d32" fill-opacity=".07" stroke="#2e7d32" stroke-width="2.5"/>`,
    );
    const order = ['surface-other', 'surface-reached', 'expressway', 'ramp'] as const;
    for (const role of order) {
      for (const { record, points } of roads.filter((r) => r.record.role === role)) {
        const dash = role === 'ramp' ? ' stroke-dasharray="7 3"' : '';
        const id = overview ? ` data-id="${record.id}"` : '';
        const heavy = role === 'expressway' || role === 'ramp' ? 2.6 : 1.8;
        out.push(
          `<path${id} d="${path(points)}" stroke="${COLOURS[role]}" stroke-width="${heavy}"${dash}>` +
            `<title>${escape(`${record.id} ${record.name.en ?? ''}`)}</title></path>`,
        );
      }
    }
    for (const { record, points } of roads) {
      const ends = [points[0], points.at(-1)!];
      if (record.role === 'ramp' && !connections) {
        for (const q of ends) {
          const [x, y] = at(q);
          out.push(
            `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${overview ? 2.5 : 4}" fill="#fff" stroke="#333" stroke-width="1.4"/>`,
          );
        }
      }
      ends.forEach((q, i) => {
        if (record.candidates[i ? 'end' : 'start'][0]?.road !== 'boundary') return;
        const [x, y] = at(q);
        if (record.deliberateChanges.length > 0) {
          const r = overview ? 5 : 8;
          const [cx, cy] = [x.toFixed(1), y.toFixed(1)];
          out.push(
            `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#d50000" stroke="#fff"/>`,
            `<path d="M${(x - r * 0.6).toFixed(1)} ${cy}h${(r * 1.2).toFixed(1)}" stroke="#fff" stroke-width="${r * 0.4}"/>`,
          );
          return;
        }
        out.push(
          `<rect x="${(x - 3).toFixed(1)}" y="${(y - 3).toFixed(1)}" width="6" height="6" fill="#111"/>`,
        );
      });
    }
    for (const c of connections ?? []) {
      const [x, y] = at(c.point);
      const id = overview ? ` data-connection="${c.id}"` : '';
      out.push(
        `<circle${id} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${overview ? 3.5 : 5.5}" fill="${STATUS[c.status]}" stroke="#222" stroke-width="1.2"><title>${c.id}</title></circle>`,
      );
    }
    for (const q of tolls) {
      const [x, y] = at(q);
      out.push(
        `<path d="M${x.toFixed(1)} ${(y - 6).toFixed(1)}l6 6l-6 6l-6 -6Z" fill="#00838f" stroke="#fff"/>`,
      );
    }
    out.push('</g>');
    if (!overview) {
      // Tags are tried at points along the road, then pushed sideways, until one is clear.
      // The first entries keep the scale bar clear.
      const placed: Point[] = [0, 30, 60, 90, 120, 150, 180].map((dx) => [p.x + dx, p.y + h - 18]);
      const wanted = roads.filter((r) => r.record.role !== 'surface-other');
      const rank = (r: RoadRecord) => (r.role === 'ramp' ? 0 : r.role === 'expressway' ? 1 : 2);
      for (const { record, points } of wanted.sort((a, b) => rank(a.record) - rank(b.record))) {
        const dense = points.flatMap((q, i): Point[] => {
          const r = points[i + 1];
          return r
            ? [0, 0.25, 0.5, 0.75].map((t): Point => [
                q[0] + t * (r[0] - q[0]),
                q[1] + t * (r[1] - q[1]),
              ])
            : [q];
        });
        const middle = dense.length / 2;
        const spots = dense
          .map((q, i) => ({ q, off: Math.abs(i - middle) }))
          .filter(({ q }) => visible(q) && contains(ring, q))
          .sort((a, b) => a.off - b.off)
          .map(({ q }) => at(q));
        const shifts: Point[] = [
          [0, 0],
          [30, 0],
          [-30, 0],
          [0, 18],
          [0, -18],
          [46, 14],
          [-46, 14],
          [60, -14],
          [-60, -14],
        ];
        let done = false;
        for (const [dx, dy] of shifts) {
          for (const [sx, sy] of spots) {
            const [x, y] = [sx + dx, sy + dy];
            if (x < p.x + 16 || x > p.x + w - 16 || y < p.y + 9 || y > p.y + h - 9) continue;
            if (placed.some(([a, b]) => Math.abs(a - x) < 33 && Math.abs(b - y) < 16)) continue;
            placed.push([x, y]);
            const colour = COLOURS[record.role];
            if (dx || dy)
              out.push(
                `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="${colour}" stroke-width="1"/>`,
              );
            out.push(
              `<rect x="${(x - 15).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="30" height="14" rx="3" fill="#fff" stroke="${colour}"/>`,
            );
            text(
              x,
              y + 4,
              record.id.slice(-4),
              11,
              `text-anchor="middle" fill="${colour}" font-weight="700"`,
            );
            done = true;
            break;
          }
          if (done) break;
        }
      }
    }
    if (!overview && connections) {
      for (const c of connections.filter(({ point }) => visible(point))) {
        const [x, y] = at(c.point);
        // Alternate sides, so that neighbouring numbers do not overlap.
        const [dx, dy] = Number(c.id.slice(-2)) % 2 === 0 ? [7, -5] : [-24, 15];
        for (const style of ['stroke="#fff" stroke-width="3"', 'fill="#4a148c"']) {
          text(x + dx, y + dy, `C${c.id.slice(-2)}`, 10, `font-weight="700" ${style}`);
        }
      }
    }
    const metres = overview ? 500 : 200;
    const [bx, by] = [p.x + 12, p.y + h - 14];
    out.push(`<path d="M${bx} ${by}h${metres * p.scale}" stroke="#111" stroke-width="3"/>`);
    text(bx, by - 6, `${metres} m`, 12);
    return at;
  };

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
    `<rect width="${width}" height="${height}" fill="#f7f7f5"/>`,
  );
  text(
    40,
    42,
    connections
      ? 'Bangkok Prototype 01: Din Daeng–Makkasan. Ramp connections shown by the map'
      : 'Bangkok Prototype 01: Din Daeng–Makkasan. Boundary and road inventory',
    24,
    'font-weight="700"',
  );
  text(
    40,
    68,
    'For review. Nothing is verified. Road ids are the last four digits of LOC-BKK-DDM-nnnn; C01 is CON-BKK-DDM-0001. North is up.',
    14,
  );
  const at = panel(OVERVIEW, true);
  const note = (e: number, n: number, s: string, anchor = 'start') => {
    const [x, y] = at([e, n]);
    const style = `font-weight="700" text-anchor="${anchor}"`;
    // Outline first, as its own element: not every viewer supports paint-order.
    text(x, y, s, 14, `${style} stroke="#fff" stroke-width="4" stroke-linejoin="round"`);
    text(x, y, s, 14, style);
  };
  note(560, 3210, 'START: Din Daeng', 'end');
  note(500, 3170, '(tollway, Vibhavadi Rangsit Rd)', 'end');
  note(-20, 1690, 'Din Daeng junction');
  note(-800, 980, 'Makkasan', 'start');
  note(-800, 935, 'Junction', 'start');
  note(110, -60, 'END: closed stub at Phetchaburi');
  note(790, 540, 'Si Rat', 'start');
  note(-880, 1390, 'Si Rat', 'start');
  for (let lat = 13.755; lat < 13.78; lat += 0.005) {
    const y = at(toLocal({ lon: 100.55, lat }))[1];
    out.push(`<path d="M${OVERVIEW.x - 6} ${y.toFixed(1)}h12" stroke="#666"/>`);
    text(OVERVIEW.x - 8, y - 4, lat.toFixed(3), 9, 'text-anchor="middle"');
  }
  for (let lon = 100.545; lon < 100.558; lon += 0.005) {
    const bottom = toGeo([0, OVERVIEW.south]).lat;
    const [x, y] = at(toLocal({ lon, lat: bottom }));
    out.push(`<path d="M${x.toFixed(1)} ${(y - 6).toFixed(1)}v12" stroke="#666"/>`);
    text(x, y + 18, lon.toFixed(3), 10, 'text-anchor="middle"');
  }
  DETAILS.forEach((p) => panel(p, false));

  let y = 1690;
  const legend = (draw: (y: number) => string, label: string) => {
    out.push(draw(y - 4));
    text(110, y, label, 13);
    y += 23;
  };
  text(40, y - 10, 'Legend', 16, 'font-weight="700"');
  y += 14;
  const line =
    (colour: string, dash = '') =>
    (v: number) =>
      `<path d="M40 ${v}h56" stroke="${colour}" stroke-width="3"${dash}/>`;
  legend(line('#2e7d32'), 'Study boundary');
  legend(line(COLOURS.expressway), 'Expressway or tollway carriageway');
  legend(line(COLOURS.ramp, ' stroke-dasharray="7 3"'), 'Ramp: no connection is verified');
  legend(
    line(COLOURS['surface-reached']),
    'Surface road sharing a map node with an expressway or ramp',
  );
  legend(
    line(COLOURS['surface-other']),
    'Other main street inside the boundary (not numbered on the map)',
  );
  const dot = (fill: string) => (v: number) =>
    `<circle cx="68" cy="${v}" r="5.5" fill="${fill}" stroke="#222" stroke-width="1.2"/>`;
  if (connections) {
    legend(dot(STATUS.verified), 'Connection VERIFIED: none yet');
    legend(dot(STATUS.mapped), 'Connection shown by the map, UNCONFIRMED');
    legend(dot(STATUS['mapped-doubtful']), 'Connection shown by the map, but a mapper doubted it');
    legend(
      (v) => `<path d="M68 ${v - 6}l6 6l-6 6l-6 -6Z" fill="#00838f"/>`,
      'Toll plaza shown by the map',
    );
  } else {
    legend(
      (v) => `<circle cx="68" cy="${v}" r="4" fill="#fff" stroke="#333" stroke-width="1.4"/>`,
      'Ramp end: apparent merge, split or street junction, unconfirmed',
    );
  }
  legend(
    (v) => `<rect x="65" y="${v - 3}" width="6" height="6" fill="#111"/>`,
    'Road continues outside the boundary',
  );
  legend(
    (v) =>
      `<circle cx="68" cy="${v}" r="7" fill="#d50000"/><path d="M64 ${v}h8" stroke="#fff" stroke-width="3"/>`,
    'Planned no-entry barrier (in the game only, not a real closure)',
  );
  legend(line('#dcdcdc'), 'Context, not in the inventory');
  text(
    40,
    height - 20,
    `Map data © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright), as of 2026-12-29. Drawn from ${connections ? 'REF-BKK-DDM-0003' : 'REF-BKK-DDM-0001'}.`,
    12,
  );
  out.push('</svg>');
  return `${out.join('\n')}\n`;
}
