import { BufferAttribute, BufferGeometry, CylinderGeometry } from 'three/webgpu';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { merged } from './shapes';

/**
 * Generic bodies for traffic and test vehicles, shaped by a few numbers. They copy no make or
 * model. Vertex attribute `part` tells the material what it is.
 */
export const PART = { paint: 0, glass: 1, trim: 2, head: 3, tail: 4, rim: 5, plate: 6, tint: 7 };

export interface BodyShape {
  length: number;
  width: number;
  height: number;
  /** Height of the sill and of the window line. */
  sill: number;
  belt: number;
  /** Stations as shares of the length from the nose: hood starts, windscreen, roof, end of roof, rear deck. */
  hood: number;
  screen: number;
  roof: number;
  roofEnd: number;
  deck: number;
  /** Heights of bonnet at the nose and of the rear deck. */
  nose: number;
  tail: number;
  /** Inward lean of the side windows, metres. */
  lean: number;
  wheelRadius: number;
  /** Wheel centres from the middle, metres; negative is forward. */
  front: number;
  rear: number;
  /** Shares of the length at which window pillars stand. */
  pillars: number[];
  /** Pickups have an open bed; lorries a box; buses windows all along. */
  kind: 'car' | 'pickup' | 'van' | 'truck' | 'bus';
}

export const BODIES: Record<string, BodyShape> = {
  sedan: { length: 4.5, width: 1.76, height: 1.46, sill: 0.24, belt: 0.93, hood: 0.03, screen: 0.27, roof: 0.42, roofEnd: 0.7, deck: 0.86, nose: 0.68, tail: 0.98, lean: 0.2, wheelRadius: 0.31, front: -1.35, rear: 1.3, pillars: [0.43, 0.575, 0.735], kind: 'car' },
  hatchback: { length: 3.95, width: 1.7, height: 1.5, sill: 0.24, belt: 0.94, hood: 0.03, screen: 0.24, roof: 0.41, roofEnd: 0.84, deck: 0.965, nose: 0.72, tail: 0.98, lean: 0.17, wheelRadius: 0.3, front: -1.25, rear: 1.25, pillars: [0.42, 0.6, 0.79], kind: 'car' },
  pickup: { length: 5.3, width: 1.86, height: 1.8, sill: 0.42, belt: 1.2, hood: 0.025, screen: 0.24, roof: 0.35, roofEnd: 0.575, deck: 0.615, nose: 1.0, tail: 1.14, lean: 0.17, wheelRadius: 0.38, front: -1.55, rear: 1.54, pillars: [0.36, 0.485, 0.59], kind: 'pickup' },
  van: { length: 5.3, width: 1.92, height: 2.25, sill: 0.3, belt: 1.22, hood: 0.02, screen: 0.13, roof: 0.27, roofEnd: 0.965, deck: 0.99, nose: 1.0, tail: 1.2, lean: 0.12, wheelRadius: 0.34, front: -1.65, rear: 1.6, pillars: [0.27, 0.47, 0.73], kind: 'van' },
  truck: { length: 7.6, width: 2.3, height: 2.5, sill: 0.55, belt: 1.55, hood: 0.004, screen: 0.012, roof: 0.06, roofEnd: 0.235, deck: 0.24, nose: 1.35, tail: 0.95, lean: 0.06, wheelRadius: 0.45, front: -2.6, rear: 2.2, pillars: [0.08, 0.215], kind: 'truck' },
  bus: { length: 11.6, width: 2.5, height: 3.3, sill: 0.35, belt: 1.35, hood: 0.002, screen: 0.006, roof: 0.02, roofEnd: 0.985, deck: 0.995, nose: 1.3, tail: 1.35, lean: 0.05, wheelRadius: 0.48, front: -3.3, rear: 2.6, pillars: [0.03, 0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86, 0.97], kind: 'bus' },
}; // prettier-ignore

const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
};

function part(g: BufferGeometry, value: number): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const n = flat.getAttribute('position').count;
  flat.setAttribute('part', new BufferAttribute(new Float32Array(n).fill(value), 1));
  flat.deleteAttribute('uv');
  return flat;
}

/** Outer skin by cross-sections from nose to tail. The car faces -z and stands on y = 0. */
function skin(b: BodyShape, steps: number): BufferGeometry {
  const half = b.width / 2;
  const stations: number[] = [];
  for (let i = 0; i <= steps; i++) stations.push(i / steps);
  stations.push(b.hood, b.screen, b.roof, b.roofEnd, b.deck, ...b.pillars, ...b.pillars.map((p) => p + 0.022)); // prettier-ignore
  const sorted = [...new Set(stations)].sort((p, q) => p - q);
  const cabin = (t: number) => {
    const rise = ease(b.screen, b.roof, t) ** 0.8;
    const fall = 1 - ease(b.roofEnd, b.deck, t) ** 1.15;
    return Math.min(rise, fall);
  };
  const top = (t: number) => {
    const bonnet = b.nose + (b.belt - b.nose) * ease(0, b.screen, t) ** 0.7;
    const deck = b.tail;
    const low = t < (b.screen + b.deck) / 2 ? bonnet : deck;
    return low + (b.height - low) * cabin(t);
  };
  const rows = sorted.map((t) => {
    const z = (t - 0.5) * b.length;
    // Corners of the body are rounded in plan.
    const round = b.kind === 'car' ? 0.09 : 0.035;
    const taper =
      1 - 0.2 * (1 - Math.min(1, t / round)) ** 2 - 0.15 * (1 - Math.min(1, (1 - t) / round)) ** 2;
    const w = half * taper;
    const h = top(t);
    const c = cabin(t);
    const belt = Math.min(b.belt, h);
    const shoulder = c > 0.02 ? belt : h - 0.05;
    const roofHalf = c > 0.02 ? w - 0.03 - b.lean * c : w * 0.9;
    const lift = 0.1 * ((1 - Math.min(1, t / 0.05)) ** 2 + (1 - Math.min(1, (1 - t) / 0.06)) ** 2);
    const points: [number, number][] = [
      [w * 0.94, b.sill + lift],
      [w, b.sill + 0.16 + lift],
      [w, shoulder * 0.72],
      [w * 0.985, shoulder],
      [roofHalf, Math.max(shoulder + 0.004, h - 0.055)],
      [roofHalf * 0.82, h],
      [0, h + 0.018],
    ];
    return { t, z, c, h, points };
  });
  const positions: number[] = [];
  const parts: number[] = [];
  const tri = (list: number[][], kind: number) => {
    for (const p of list) {
      positions.push(...p);
      parts.push(kind);
    }
  };
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const e = rows[i];
    const middle = (a.t + e.t) / 2;
    const pillar = b.pillars.some((p) => middle > p && middle < p + 0.022);
    const slope = (e.h - a.h) / (e.z - a.z || 1);
    // Floor pan, so that light does not fall through the car.
    const [fa, fe] = [a.points[0], e.points[0]];
    tri(
      [
        [-fa[0], fa[1], a.z],
        [fa[0], fa[1], a.z],
        [fe[0], fe[1], e.z],
      ],
      PART.trim,
    );
    tri(
      [
        [-fa[0], fa[1], a.z],
        [fe[0], fe[1], e.z],
        [-fe[0], fe[1], e.z],
      ],
      PART.trim,
    );
    for (let k = 0; k < 6; k++) {
      let kind = PART.paint;
      const tall = Math.min(a.c, e.c) > 0.12;
      if (k === 3 && Math.max(a.c, e.c) > 0.1) {
        const dead = (b.kind === 'truck' && middle > 0.2) || (b.kind === 'van' && middle > 0.8);
        kind = tall && !pillar && !dead ? PART.glass : pillar ? PART.trim : PART.paint;
      }
      if (k >= 4 && Math.abs(slope) > 0.27 && (tall || Math.max(a.c, e.c) > 0.1)) kind = PART.glass;
      if (k === 0) kind = PART.trim;
      for (const side of [1, -1]) {
        const p = [a.points[k], e.points[k], e.points[k + 1], a.points[k + 1]].map((q, j) => [
          q[0] * side,
          q[1],
          j === 0 || j === 3 ? a.z : e.z,
        ]);
        const order = side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
        tri(
          order.map((j) => p[j]),
          kind,
        );
      }
    }
  }
  // Nose and tail panels.
  for (const [row, dir] of [
    [rows[0], -1],
    [rows[rows.length - 1], 1],
  ] as const) {
    const outline = [...row.points, ...[...row.points].reverse().map(([x, y]) => [-x, y] as [number, number])]; // prettier-ignore
    for (let i = 1; i < outline.length - 1; i++) {
      const p = [outline[0], outline[i], outline[i + 1]].map(([x, y]) => [x, y, row.z]);
      tri(dir < 0 ? [p[0], p[2], p[1]] : p, b.kind === 'bus' || b.kind === 'van' ? PART.paint : PART.paint); // prettier-ignore
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('part', new BufferAttribute(new Float32Array(parts), 1));
  const smooth = toCreasedNormals(g, 0.62);
  return smooth;
}

const block = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  kind: number,
): BufferGeometry => {
  // A box with softened look is not needed at this size; plain faces do.
  const [a, b, c] = [w / 2, h / 2, d / 2];
  const faces: number[][][] = [
    [[a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c]],
    [[-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c]],
    [[-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c]],
    [[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c]],
    [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]],
    [[a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c]],
  ]; // prettier-ignore
  const normals = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const position: number[] = [];
  const normal: number[] = [];
  faces.forEach((f, i) => {
    for (const j of [0, 1, 2, 0, 2, 3]) {
      position.push(f[j][0] + x, f[j][1] + y, f[j][2] + z);
      normal.push(...normals[i]);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  return part(g, kind);
};

/** `steps` is the number of cross-sections; parked cars make do with fewer. */
export function createBodyGeometry(b: BodyShape, steps = 44): BufferGeometry {
  const parts = [skin(b, steps)];
  const front = -b.length / 2;
  const back = b.length / 2;
  const w = b.width;
  const lampY = b.kind === 'car' ? b.nose - 0.05 : b.kind === 'truck' || b.kind === 'bus' ? 0.85 : b.nose - 0.12; // prettier-ignore
  for (const side of [1, -1]) {
    parts.push(
      block(w * 0.2, 0.11, 0.12, side * w * 0.345, lampY, front + 0.055, PART.head),
      block(w * 0.13, 0.17, 0.09, side * w * 0.4, b.kind === 'pickup' ? 0.95 : b.kind === 'truck' ? 0.75 : b.tail - 0.14, back - 0.035, PART.tail),
      block(0.16, 0.12, 0.09, side * (w / 2 + 0.09), b.belt + 0.05, front + b.length * (b.kind === 'truck' || b.kind === 'bus' ? 0.02 : b.screen + 0.085), PART.paint),
    ); // prettier-ignore
    // Dark wheel housings, a little proud of the body so that they read as openings.
    for (const z of b.kind === 'truck' ? [b.front, b.rear, b.rear + 1.1] : [b.front, b.rear]) {
      const arch = new CylinderGeometry(
        b.wheelRadius * 1.17,
        b.wheelRadius * 1.17,
        0.02,
        steps > 20 ? 18 : 8,
      );
      arch.rotateZ(Math.PI / 2);
      arch.translate(side * (w / 2 - 0.004), b.wheelRadius * 1.05, z);
      parts.push(part(arch, PART.trim));
    }
  }
  parts.push(
    block(w * 0.5, 0.13, 0.04, 0, lampY - 0.03, front + 0.0, PART.trim),
    block(w * 0.8, 0.2, 0.05, 0, b.sill + 0.17, front + 0.005, PART.trim),
    block(0.36, 0.12, 0.03, 0, b.sill + 0.2, front - 0.03, PART.plate),
    block(0.36, 0.13, 0.03, 0, b.kind === 'car' ? b.tail - 0.3 : 0.62, back + 0.005, PART.plate),
    block(w * 0.84, 0.16, 0.06, 0, b.sill + 0.16, back - 0.01, PART.trim),
  );
  if (b.kind === 'pickup') {
    const from = front + b.length * (b.deck + 0.02);
    parts.push(block(w * 0.8, 0.03, back - from - 0.12, 0, b.tail + 0.022, (from + back) / 2, PART.trim)); // prettier-ignore
  }
  if (b.kind === 'truck') {
    const from = front + b.length * 0.27;
    parts.push(
      block(w, 2.05, back - from, 0, 2.05, (from + back) / 2, PART.tint),
      block(w * 0.5, 0.25, back - from, 0, 0.85, (from + back) / 2, PART.trim),
    );
  }
  for (const p of parts) {
    if (p.getAttribute('uv')) p.deleteAttribute('uv');
  }
  return merged(parts);
}

/** One wheel, axle along x, centred on its hub. */
export function createWheelGeometry(radius: number, width = 0.21, plain = false): BufferGeometry {
  const lay = (g: BufferGeometry, kind: number) => {
    g.rotateZ(Math.PI / 2);
    return part(g, kind);
  };
  const parts = [
    lay(new CylinderGeometry(radius, radius, width, plain ? 10 : 18, 1), PART.trim),
    lay(
      new CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.012, plain ? 8 : 14, 1),
      PART.rim,
    ),
  ];
  if (plain) return merged(parts);
  parts.push(lay(new CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.03, 7, 1), PART.trim));
  for (let i = 0; i < 5; i++) {
    // Gaps between the spokes.
    const gap = new CylinderGeometry(radius * 0.13, radius * 0.13, width + 0.022, 6, 1);
    const a = (i / 5) * Math.PI * 2;
    gap.translate(Math.cos(a) * radius * 0.43, 0, Math.sin(a) * radius * 0.43);
    parts.push(lay(gap, PART.trim));
  }
  return merged(parts);
}
