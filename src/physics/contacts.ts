import type { Obstacle, WallSegment } from './types';

/** Contact of a box on the ground plane. The normal points towards the box. */
export interface Contact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  depth: number;
}

export interface Box {
  x: number;
  z: number;
  heading: number;
  halfLength: number;
  halfWidth: number;
}

const outline = (b: Box, middles: boolean): [number, number][] => {
  const fx = Math.sin(b.heading);
  const fz = -Math.cos(b.heading);
  const list: [number, number][] = [
    [1, 1], [1, -1], [-1, 1], [-1, -1],
    ...(middles ? ([[1, 0], [-1, 0], [0, 1], [0, -1], [0.5, 1], [0.5, -1], [-0.5, 1], [-0.5, -1]] as [number, number][]) : []),
  ]; // prettier-ignore
  return list.map(([f, r]) => [
    b.x + fx * f * b.halfLength - fz * r * b.halfWidth,
    b.z + fz * f * b.halfLength + fx * r * b.halfWidth,
  ]);
};

/** Deepest contact between a box and one wall, or null. */
export function wallContact(box: Box, w: WallSegment): Contact | null {
  const dx = w.bx - w.ax;
  const dz = w.bz - w.az;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return null;
  // Normal on the side where the centre of the box is, so a fast car cannot slip through.
  let nx = -dz / l;
  let nz = dx / l;
  const centre = (box.x - w.ax) * nx + (box.z - w.az) * nz;
  if (centre < 0) {
    nx = -nx;
    nz = -nz;
  }
  let best: Contact | null = null;
  for (const [x, z] of outline(box, true)) {
    const t = ((x - w.ax) * dx + (z - w.az) * dz) / (l * l);
    if (t < 0 || t > 1) continue;
    const depth = w.half - ((x - w.ax) * nx + (z - w.az) * nz);
    if (depth > 0 && depth < 3 && (!best || depth > best.depth)) best = { x, z, nx, nz, depth };
  }
  if (best) return best;
  // A wall end that sticks into the box.
  const fx = Math.sin(box.heading);
  const fz = -Math.cos(box.heading);
  for (const [x, z] of [
    [w.ax, w.az],
    [w.bx, w.bz],
  ]) {
    const f = (x - box.x) * fx + (z - box.z) * fz;
    const r = -(x - box.x) * fz + (z - box.z) * fx;
    const df = box.halfLength + w.half - Math.abs(f);
    const dr = box.halfWidth + w.half - Math.abs(r);
    if (df <= 0 || dr <= 0) continue;
    const c: Contact =
      df < dr
        ? { x, z, nx: -fx * Math.sign(f), nz: -fz * Math.sign(f), depth: df }
        : { x, z, nx: fz * Math.sign(r), nz: -fx * Math.sign(r), depth: dr };
    if (!best || c.depth > best.depth) best = c;
  }
  return best;
}

/** Contact of two boxes by separating axes; the normal points from `other` to `box`. */
export function boxContact(box: Box, other: Obstacle): Contact | null {
  let depth = Infinity;
  let nx = 0;
  let nz = 0;
  const dx = box.x - other.x;
  const dz = box.z - other.z;
  const corners = outline(box, false);
  const others = outline(other, false);
  for (const h of [box.heading, other.heading]) {
    for (const [ax, az] of [
      [Math.sin(h), -Math.cos(h)],
      [Math.cos(h), Math.sin(h)],
    ]) {
      const reach = (list: [number, number][], x: number, z: number) =>
        Math.max(...list.map((p) => Math.abs((p[0] - x) * ax + (p[1] - z) * az)));
      const d = dx * ax + dz * az;
      const overlap = reach(corners, box.x, box.z) + reach(others, other.x, other.z) - Math.abs(d);
      if (overlap <= 0) return null;
      if (overlap < depth) {
        depth = overlap;
        nx = d < 0 ? -ax : ax;
        nz = d < 0 ? -az : az;
      }
    }
  }
  // The corners that lie deepest inside the other box carry the contact.
  const inside = (b: Box, [x, z]: [number, number]) => {
    const fx = Math.sin(b.heading);
    const fz = -Math.cos(b.heading);
    const f = (x - b.x) * fx + (z - b.z) * fz;
    const r = -(x - b.x) * fz + (z - b.z) * fx;
    return Math.abs(f) <= b.halfLength + 0.02 && Math.abs(r) <= b.halfWidth + 0.02;
  };
  const touching = [
    ...corners.filter((c) => inside(other, c)),
    ...others.filter((c) => inside(box, c)),
  ];
  const points = touching.length > 0 ? touching : [[(box.x + other.x) / 2, (box.z + other.z) / 2]];
  return {
    x: points.reduce((s, q) => s + q[0], 0) / points.length,
    z: points.reduce((s, q) => s + q[1], 0) / points.length,
    nx,
    nz,
    depth,
  };
}
