import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { Area, AreaKind, Building, BuildingStyle } from '../world/worldFormat';
import type { CityMesh } from './cityMeshData';
import { WALL_LAYERS } from './wallLayers';

type Layer = (typeof WALL_LAYERS)[number];
const layerOf = (name: Layer) => WALL_LAYERS.indexOf(name);

/** Paint colours, linear. Bangkok shop houses fade towards cream, grey, pale green and pink. */
const TINTS: Record<BuildingStyle, [number, number, number][]> = {
  shophouse: [
    [0.72, 0.66, 0.54], [0.62, 0.6, 0.55], [0.6, 0.66, 0.58], [0.74, 0.58, 0.5],
    [0.55, 0.6, 0.66], [0.78, 0.74, 0.62], [0.52, 0.49, 0.44],
  ],
  apartment: [[0.78, 0.75, 0.68], [0.68, 0.66, 0.62], [0.8, 0.77, 0.73], [0.66, 0.58, 0.48], [0.62, 0.65, 0.68]],
  office: [[0.7, 0.68, 0.63], [0.56, 0.56, 0.55], [0.76, 0.74, 0.7]],
  glass: [[0.5, 0.6, 0.66], [0.42, 0.5, 0.5], [0.56, 0.58, 0.6]],
  industrial: [[0.58, 0.6, 0.6], [0.42, 0.5, 0.56], [0.62, 0.56, 0.48]],
  house: [[0.72, 0.68, 0.58], [0.66, 0.7, 0.66], [0.74, 0.62, 0.52], [0.6, 0.6, 0.6]],
}; // prettier-ignore

const wallLayer = (b: Building): Layer => {
  if (b.style === 'shophouse') return b.seed * 7 - Math.floor(b.seed * 7) < 0.5 ? 'shop-plaster' : 'shop-grille'; // prettier-ignore
  if (b.style === 'apartment') return b.seed > 0.4 ? 'balcony' : 'slab-block';
  if (b.style === 'office') return b.seed > 0.5 ? 'ribbon' : 'slab-block';
  if (b.style === 'glass') return 'curtain';
  return b.style === 'industrial' ? 'corrugated' : 'house';
};

/** Height of the shop front where there is none; below every texture coordinate. */
const NO_SHOP = -1e6;
/** Storey of the wall patterns, metres. */
const STOREY = 3.3;

type Rgb = readonly number[];
type Ring = readonly (readonly number[])[];

const CONCRETE: Rgb = [0.5, 0.48, 0.44];
const STEEL: Rgb = [0.55, 0.56, 0.56];
const DARK: Rgb = [0.12, 0.12, 0.12];
const SHEETS: Rgb[] = [[0.42, 0.17, 0.1], [0.3, 0.33, 0.36], [0.46, 0.44, 0.4], [0.2, 0.3, 0.24], [0.5, 0.5, 0.5], [0.4, 0.24, 0.16]]; // prettier-ignore

class Builder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  info: number[] = [];
  indices: number[] = [];

  vertex(p: Rgb, n: Rgb, u: number, v: number, c: Rgb, info: Rgb): number {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(u, v);
    this.colors.push(c[0], c[1], c[2]);
    this.info.push(info[0], info[1], info[2]);
    return this.positions.length / 3 - 1;
  }

  /** Four corners anticlockwise from outside. */
  quad(q: Ring, n: Rgb, uv: Ring, c: Rgb, info: Rgb): void {
    const v = q.map((p, i) => this.vertex(p, n, uv[i][0], uv[i][1], c, info));
    this.indices.push(v[0], v[1], v[2]);
    if (q.length > 3) this.indices.push(v[0], v[2], v[3]);
  }

  build(): CityMesh | null {
    if (this.indices.length === 0) return null;
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: new Float32Array(this.colors),
      info: new Float32Array(this.info),
      indices: new Uint32Array(this.indices),
    };
  }
}

/** Metres above the ground from which one no longer sees the upper side of small parts. */
const HIGHEST_VIEW = 26;

/** Repeatable choices for one building. */
function chooser(seed: number): () => number {
  let s = Math.floor(seed * 1e6) + 101;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 2 ** 32;
  };
}

/** Upright walls over an outline; `u` starts anew at a whole pattern on each side. */
function prism(out: Builder, ring: Ring, y0: number, y1: number, tint: Rgb, info: Rgb, foot: number): void {
  let run = info[1] * 40;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05) continue;
    // Rings run counter-clockwise seen from above, with z pointing south.
    const normal = [-(bz - az) / l, 0, (bx - ax) / l];
    const bays = Math.max(1, Math.round(l / 3.2)) * 3.2;
    const u = Math.floor(run / 12.8) * 12.8;
    out.quad(
      [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], normal,
      [[u, y0 - foot], [u + bays, y0 - foot], [u + bays, y1 - foot], [u, y1 - foot]], tint, info,
    );
    run += l + 13;
  }
} // prettier-ignore

function lid(out: Builder, ring: Ring, y: number, tint: Rgb, info: Rgb, down = false): void {
  const contour = ring.map((q) => new Vector2(q[0], q[1]));
  const first = out.positions.length / 3;
  for (const q of contour) out.vertex([q.x, y, q.y], [0, down ? -1 : 1, 0], q.x, q.y, tint, info);
  for (const [i, j, k] of ShapeUtils.triangulateShape(contour, [])) {
    const [p, q, r] = [contour[i], contour[j], contour[k]];
    const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y) > 0 !== down;
    out.indices.push(first + i, first + (up ? j : k), first + (up ? k : j));
  }
}

/** Outer and inner face of the wall that runs around a flat roof. */
function parapet(out: Builder, ring: Ring, y: number, h: number, tint: Rgb, seed: number): void {
  const roof = [layerOf('roof'), seed, NO_SHOP];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.3) continue;
    const back = [(bz - az) / l, 0, -(bx - ax) / l];
    const [ix, iz] = [back[0] * 0.2, back[2] * 0.2];
    out.quad(
      [[bx + ix, y, bz + iz], [ax + ix, y, az + iz], [ax + ix, y + h, az + iz], [bx + ix, y + h, bz + iz]],
      back, [[0, 0], [l, 0], [l, h], [0, h]], tint, roof,
    );
    out.quad(
      [[ax, y + h, az], [bx, y + h, bz], [bx + ix, y + h, bz + iz], [ax + ix, y + h, az + iz]],
      [0, 1, 0], [[0, 0], [l, 0], [l, 0.2], [0, 0.2]], CONCRETE, roof,
    );
  }
} // prettier-ignore

/** The smallest upright box around an outline, along its longest side. */
interface Frame {
  x: number;
  z: number;
  /** Unit vector along the box. */
  e: readonly [number, number];
  length: number;
  width: number;
  /** Share of the box that the outline fills. */
  fill: number;
}

export function frameOf(ring: Ring): Frame {
  let best: Frame | null = null;
  let area = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % n]];
    area += (a[0] * b[1] - b[0] * a[1]) / 2;
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % n]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1) continue;
    const e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as const;
    const u = ring.map((q) => q[0] * e[0] + q[1] * e[1]);
    const v = ring.map((q) => -q[0] * e[1] + q[1] * e[0]);
    const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
    if (best && (u1 - u0) * (v1 - v0) >= best.length * best.width - 0.01) continue;
    const [mu, mv] = [(u0 + u1) / 2, (v0 + v1) / 2];
    best = {
      x: mu * e[0] - mv * e[1], z: mu * e[1] + mv * e[0], e, length: u1 - u0, width: v1 - v0,
      fill: Math.abs(area) / ((u1 - u0) * (v1 - v0)),
    }; // prettier-ignore
  }
  const f = best ?? {
    x: ring[0][0],
    z: ring[0][1],
    e: [1, 0] as const,
    length: 1,
    width: 1,
    fill: 1,
  };
  return f.length >= f.width ? f : { ...f, e: [-f.e[1], f.e[0]], length: f.width, width: f.length };
}

const spot = (f: Frame, u: number, v: number): [number, number] => [
  f.x + f.e[0] * u - f.e[1] * v,
  f.z + f.e[1] * u + f.e[0] * v,
];
const plot = (f: Frame, u: number, v: number, l: number, w: number): Ring =>
  // Anticlockwise from above.
  [spot(f, u + l / 2, v + w / 2), spot(f, u + l / 2, v - w / 2), spot(f, u - l / 2, v - w / 2), spot(f, u - l / 2, v + w / 2)]; // prettier-ignore

function crate(out: Builder, ring: Ring, y0: number, y1: number, tint: Rgb, layer: Layer, seed: number, top: Rgb = tint): void {
  prism(out, ring, y0, y1, tint, [layerOf(layer), seed, NO_SHOP], y0);
  lid(out, ring, y1, top, [layerOf(layer === 'corrugated' ? layer : 'roof'), seed, NO_SHOP]);
} // prettier-ignore

/** Shrinks an outline towards its middle by about `d` metres on each side. */
function inset(ring: Ring, f: Frame, d: number): Ring {
  const k = [Math.max(0.3, 1 - (2 * d) / f.length), Math.max(0.3, 1 - (2 * d) / f.width)];
  return ring.map((q) => {
    const [x, z] = [q[0] - f.x, q[1] - f.z];
    const u = (x * f.e[0] + z * f.e[1]) * k[0];
    const v = (-x * f.e[1] + z * f.e[0]) * k[1];
    return spot(f, u, v);
  });
}

/** Two slopes and two gables, or four slopes, with eaves. */
function pitched(out: Builder, f: Frame, y: number, rise: number, eaves: number, hip: boolean, tint: Rgb, wall: Rgb, seed: number): void {
  const cover = [layerOf('corrugated'), seed, NO_SHOP];
  const [l, w] = [f.length / 2 + eaves, f.width / 2 + eaves];
  const low = y - (eaves * rise) / (f.width / 2);
  const ridge = hip ? Math.max(0.1, l - w) : l;
  const p = (u: number, v: number, h: number) => { const q = spot(f, u, v); return [q[0], h, q[1]]; };
  const slope = Math.hypot(w, y + rise - low);
  for (const s of [1, -1]) {
    const n = [-f.e[1] * s * (y + rise - low) / slope, w / slope, f.e[0] * s * (y + rise - low) / slope];
    // Ribs run down the slope: the pattern's v follows it.
    out.quad(
      [p(-l * s, w * s, low), p(l * s, w * s, low), p(ridge * s, 0, y + rise), p(-ridge * s, 0, y + rise)],
      n, [[-l, 0], [l, 0], [ridge, slope], [-ridge, slope]], tint, cover,
    );
    const m = [f.e[0] * s, 0, f.e[1] * s];
    if (hip) {
      const d = Math.hypot(l - ridge, y + rise - low);
      const h = [f.e[0] * s * (y + rise - low) / d, (l - ridge) / d, f.e[1] * s * (y + rise - low) / d];
      out.quad([p(l * s, w * s, low), p(l * s, -w * s, low), p(ridge * s, 0, y + rise)], h, [[-w, 0], [w, 0], [0, d]], tint, cover);
    } else {
      const g = f.length / 2;
      out.quad([p(g * s, (f.width / 2) * s, y), p(g * s, (-f.width / 2) * s, y), p(g * s, 0, y + rise)], m, [[0, 0], [f.width, 0], [f.width / 2, rise]], wall, [layerOf('roof'), seed, NO_SHOP]);
    }
  }
} // prettier-ignore

/** Ledges, fins and frames that stand out from the walls. */
function ledges(out: Builder, ring: Ring, y0: number, y1: number, ground: number, depth: number, every: number, tint: Rgb, seed: number): void {
  const look = [layerOf('roof'), seed, NO_SHOP];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 3) continue;
    const o = [-(bz - az) / l, (bx - ax) / l];
    const [dx, dz] = [o[0] * depth, o[1] * depth];
    const from = Math.max(1, Math.ceil((y0 - ground + 0.4) / STOREY));
    for (let k = from; ground + k * STOREY < y1 - 0.5; k += every) {
      const y = ground + k * STOREY;
      const t = 0.16;
      out.quad([[ax + dx, y - t, az + dz], [bx + dx, y - t, bz + dz], [bx + dx, y, bz + dz], [ax + dx, y, az + dz]], [o[0], 0, o[1]], [[0, 0], [l, 0], [l, t], [0, t]], tint, look);
      // Nobody looks down on what is higher than the decks.
      if (y - ground < HIGHEST_VIEW) out.quad([[ax + dx, y, az + dz], [bx + dx, y, bz + dz], [bx, y, bz], [ax, y, az]], [0, 1, 0], [[0, 0], [l, 0], [l, depth], [0, depth]], tint, look);
      out.quad([[ax, y - t, az], [bx, y - t, bz], [bx + dx, y - t, bz + dz], [ax + dx, y - t, az + dz]], [0, -1, 0], [[0, 0], [l, 0], [l, depth], [0, depth]], tint.map((v) => v * 0.55), look);
    }
  }
} // prettier-ignore

/** Upright ribs at the corners and between bays. */
function fins(out: Builder, ring: Ring, y0: number, y1: number, depth: number, spacing: number, tint: Rgb, seed: number): void {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 4) continue;
    const e = [(bx - ax) / l, (bz - az) / l];
    const o = [-e[1], e[0]];
    const count = Math.max(1, Math.round(l / spacing));
    for (let k = 0; k <= count; k++) {
      const u = Math.min(l - 0.15, Math.max(0.15, (k * l) / count));
      const c = [ax + e[0] * u, az + e[1] * u];
      const w = 0.15;
      const at = (s: number, d: number) => [c[0] + e[0] * s + o[0] * d, c[1] + e[1] * s + o[1] * d];
      const look = [layerOf('roof'), seed, NO_SHOP];
      const h = y1 - y0;
      const face = (a: number[], b: number[], m: number[], shade: number) =>
        out.quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [m[0], 0, m[1]], [[0, 0], [0.3, 0], [0.3, h], [0, h]], tint.map((v) => v * shade), look);
      face(at(-w, depth), at(w, depth), o, 1);
      face(at(w, depth), at(w, 0), e, 0.8);
      face(at(-w, 0), at(-w, depth), e.map((v) => -v), 0.8);
    }
  }
} // prettier-ignore

/** A thin mast of two crossed plates. */
function mast(out: Builder, x: number, z: number, y: number, h: number, w: number, tint: Rgb): void {
  for (const [a, b] of [[1, 0], [0, 1]]) {
    for (const s of [1, -1]) {
      out.quad(
        [[x - a * w * s, y, z - b * w * s], [x + a * w * s, y, z + b * w * s], [x + a * w * s, y + h, z + b * w * s], [x - a * w * s, y + h, z - b * w * s]],
        [-b * s, 0, a * s], [[0, 0], [0.1, 0], [0.1, h], [0, h]], tint, [layerOf('roof'), 0.5, NO_SHOP],
      );
    }
  }
} // prettier-ignore

export interface BuildingMeshes {
  /** Bodies, roofs and what makes the outline against the sky. */
  bodies: CityMesh | null;
  /** Ledges, fins and small equipment, drawn from nearby only. */
  relief: CityMesh | null;
}

/**
 * Bodies and roofs of a sector's buildings. Outline and height come from the records; how a
 * building steps back, ends at the top and what stands on its roof follows rules (ASM-041).
 */
export function buildingMeshes(list: readonly Building[], ground: number): BuildingMeshes {
  const out = new Builder();
  const fine = new Builder();
  // What is never seen from close by gets no small parts.
  const nowhere = new Builder();
  for (const b of list) building(out, b.near ? fine : nowhere, b, ground);
  return { bodies: out.build(), relief: fine.build() };
}

export const buildingGeometry = (list: readonly Building[], ground: number): CityMesh | null =>
  buildingMeshes(list, ground).bodies;

function building(out: Builder, fine: Builder, b: Building, ground: number): void {
  const n = b.ring.length / 2;
  const ring: Ring = Array.from({ length: n }, (_, i) => [b.ring[i * 2], b.ring[i * 2 + 1]]);
  const pick = chooser(b.seed);
  const f = frameOf(ring);
  const area = f.length * f.width * f.fill;
  const boxy = f.fill > 0.86;
  const tints = TINTS[b.style];
  const shade = 0.74 + pick() * 0.36;
  // Old paint is greyer: half of the buildings have not seen a brush for years.
  const age = pick();
  const raw = tints[Math.floor(b.seed * 997) % tints.length];
  const grey = (raw[0] + raw[1] + raw[2]) / 3;
  const tint = raw.map((v) => (v + (grey - v) * age * 0.7) * shade);
  const trim = age > 0.55 ? CONCRETE.map((v) => v * (0.6 + age * 0.3)) : tint.map((v) => Math.min(0.85, v * 1.18));
  const top = ground + b.height;
  const roof = [layerOf('roof'), b.seed, NO_SHOP];
  const sheet = SHEETS[Math.floor(b.seed * 91) % SHEETS.length];
  const deck = CONCRETE.map((v) => v * (0.72 + pick() * 0.45));
  if (b.detail) {
    // Walls and roof edge come from facadeMesh.ts.
    lid(out, ring, top, deck, roof);
    if (b.style === 'house' || b.style === 'industrial') lidOf(out, b, f, top, boxy, sheet, tint, pick);
    else onRoof(out, fine, b, f, top, tint, sheet, area, pick);
    return;
  }
  const shop = b.style === 'shophouse' || (b.style === 'office' && b.seed > 0.6) ? STOREY : NO_SHOP;
  const info = [layerOf(wallLayer(b)), b.seed, shop];
  const tall = b.height > 34 && f.width > 11;
  if (!tall) {
    const flat = b.style !== 'house' && b.style !== 'industrial';
    const edge = flat ? 0.5 + pick() * 0.7 : 0;
    prism(out, ring, ground, top + edge, tint, info, ground);
    if (!flat) {
      lidOf(out, b, f, top, boxy, sheet, tint, pick);
      if (b.style === 'house' && b.height > 5 && boxy) ledges(fine, ring, ground, top, ground, 0.55, 1, trim, b.seed);
      return;
    }
    lid(out, ring, top, deck, roof);
    parapet(out, ring, top, edge, tint, b.seed);
    const depth = b.style === 'shophouse' ? 0.35 + pick() * 0.55 : b.style === 'apartment' ? 0.5 + pick() * 0.5 : 0.22;
    if (b.style !== 'glass') ledges(fine, ring, ground, top + 0.4, ground, depth, 1, trim, b.seed);
    if (b.style === 'shophouse' || pick() < 0.5) fins(fine, ring, ground + (shop > 0 ? 0 : 0), top + edge, b.style === 'shophouse' ? 0.24 : depth * 0.8, b.style === 'shophouse' ? 4.2 : 6.4, tint, b.seed);
    onRoof(out, fine, b, f, top, tint, sheet, area, pick);
    return;
  }
  // Tall: a podium for parking and shops, the shaft, and a crown that steps back.
  const wide = area > 750 && boxy && pick() < 0.7;
  const foot = wide ? ground + STOREY * (3 + Math.floor(pick() * 3)) : ground;
  const shaft = wide ? inset(ring, f, 2.5 + pick() * 3.5) : ring;
  const g: Frame = wide ? frameOf(shaft) : f;
  const crown = pick() < 0.65 ? STOREY * (1 + Math.floor(pick() * 3)) : 0;
  const shoulder = top - crown;
  if (wide) {
    prism(out, ring, ground, foot + 1, tint, [layerOf('ribbon'), b.seed, STOREY], ground);
    lid(out, ring, foot, deck, roof);
    parapet(out, ring, foot, 1, tint, b.seed);
    ledges(fine, ring, ground, foot + 0.6, ground, 0.4, 1, trim, b.seed);
  }
  prism(out, shaft, foot, shoulder + 0.9, tint, info, ground);
  lid(out, shaft, shoulder, deck, roof);
  parapet(out, shaft, shoulder, 0.9, tint, b.seed);
  const style = pick();
  if (b.style !== 'glass') ledges(fine, shaft, foot + 0.5, shoulder, ground, b.style === 'apartment' ? 0.7 : 0.3, 1, trim, b.seed);
  // Ribs over the whole height carry far, so they belong to the body.
  if (style < 0.6) fins(out, shaft, foot, shoulder + 0.9, 0.45 + style * 0.6, b.style === 'glass' ? 12 : 9.6, trim, b.seed);
  else if (boxy) {
    // Stair and lift shafts stand out of the long sides, blind from top to bottom.
    for (const s of [1, -1]) crate(out, plot(g, (style - 0.8) * g.length, s * (g.width / 2 + 0.4), Math.min(7, g.length * 0.2), 2.4), foot, shoulder + 2.4, trim, 'roof', b.seed, deck);
  }
  let peak = shoulder;
  let h: Frame = g;
  if (crown > 0) {
    const upper = inset(shaft, g, 1.8 + pick() * 2.2);
    h = frameOf(upper);
    prism(out, upper, shoulder, top + 0.6, tint, info, ground);
    lid(out, upper, top, deck, roof);
    peak = top;
  }
  // Lift machines, tanks and a frame that hides them.
  const [l, w] = [Math.min(h.length * 0.5, 14), Math.min(h.width * 0.55, 9)];
  const up = 3.2 + pick() * 3;
  crate(out, plot(h, (pick() - 0.5) * h.length * 0.3, 0, l, w), peak, peak + up, trim, 'roof', b.seed, deck);
  if (pick() < 0.5) crate(out, plot(h, 0, 0, l * 0.5, w * 0.5), peak + up, peak + up + 2.4, tint, 'roof', b.seed, deck);
  if (pick() < 0.4 && boxy) {
    const screen = inset(crown > 0 ? inset(shaft, g, 2.4) : shaft, h, 0.6);
    prism(out, screen, peak + 1.2, peak + 3.4, trim, [layerOf('corrugated'), b.seed, NO_SHOP], peak);
  }
  if (b.height > 70 && pick() < 0.6) {
    const q = spot(h, l * 0.2, 0);
    mast(out, q[0], q[1], peak + up, 7 + pick() * 9, 0.13, [0.6, 0.2, 0.16]);
  }
  units(fine, h, peak, 4, pick, b.seed);
} // prettier-ignore

/** Roofs of houses and halls. */
function lidOf(out: Builder, b: Building, f: Frame, top: number, boxy: boolean, sheet: Rgb, wall: Rgb, pick: () => number): void {
  const ring: Ring = Array.from({ length: b.ring.length / 2 }, (_, i) => [b.ring[i * 2], b.ring[i * 2 + 1]]);
  if (boxy && f.width > 2.5) {
    const hall = b.style === 'industrial';
    const rise = (f.width / 2) * (hall ? 0.16 + pick() * 0.1 : 0.4 + pick() * 0.3);
    pitched(out, f, top, Math.min(rise, 5), hall ? 0.35 : 0.75, !hall && pick() < 0.45 && f.length > f.width * 1.08, sheet, wall, b.seed);
    if (hall && f.length > 14) {
      for (let u = -f.length / 2 + 5; u < f.length / 2 - 4; u += 9) crate(out, plot(f, u, 0, 2.6, 1.1), top + rise - 0.2, top + rise + 0.7, STEEL, 'corrugated', b.seed);
    }
    return;
  }
  // An outline with corners gets a low roof that rises to the middle.
  const look = [layerOf('corrugated'), b.seed, NO_SHOP];
  const n = ring.length;
  let inside = f.fill > 0.62;
  for (let i = 0; i < n && inside; i++) {
    const [a, c] = [ring[i], ring[(i + 1) % n]];
    if ((c[0] - a[0]) * (f.z - a[1]) - (c[1] - a[1]) * (f.x - a[0]) > -0.2) inside = false;
  }
  if (!inside) {
    lid(out, ring, top, sheet, look);
    return;
  }
  const rise = Math.min(f.width * 0.16, 2.6);
  for (let i = 0; i < n; i++) {
    const [a, c] = [ring[i], ring[(i + 1) % n]];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const o = [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
    const reach = Math.max(1, (a[0] - f.x) * o[0] + (a[1] - f.z) * o[1]);
    const d = Math.hypot(rise, reach);
    out.quad([[a[0], top, a[1]], [c[0], top, c[1]], [f.x, top + rise, f.z]], [(o[0] * rise) / d, reach / d, (o[1] * rise) / d], [[0, 0], [l, 0], [l / 2, d]], sheet, look);
  }
} // prettier-ignore

/** What people put on flat roofs over the years. */
function onRoof(out: Builder, fine: Builder, b: Building, f: Frame, top: number, tint: Rgb, sheet: Rgb, area: number, pick: () => number): void {
  if (area < 28 || f.fill < 0.55) return;
  const [l, w] = [f.length / 2 - 0.6, f.width / 2 - 0.6];
  // Stair heads, one for every other unit of a row.
  const heads = b.style === 'shophouse' ? Math.max(1, Math.round(f.length / 9)) : 1;
  for (let i = 0; i < heads; i++) {
    if (pick() < 0.16) continue;
    const u = -l + ((i + 0.5) / heads) * 2 * l + (pick() - 0.5) * 1.5;
    const v = (pick() - 0.5) * w * 0.9;
    const h = 2.2 + pick() * 0.5;
    crate(out, plot(f, u, v, Math.min(3.1, l), Math.min(2.6, w)), top, top + h, tint, 'roof', b.seed, CONCRETE);
    if (pick() < 0.45) tank(fine, f, u, v, top + h, pick);
  }
  // A floor of sheet metal added later, over part of the roof.
  if (b.style !== 'office' && b.style !== 'glass' && f.fill > 0.8 && pick() < 0.62 && f.length > 7) {
    const long = Math.min(l * 2 - 1, 4 + pick() * f.length * 0.6);
    const deep = Math.min(w * 2 - 0.4, 3 + pick() * f.width * 0.5);
    const u = (pick() - 0.5) * (2 * l - long);
    const v = (pick() - 0.5) * (2 * w - deep);
    const h = 2.3 + pick() * 0.7;
    pick();
    prism(out, plot(f, u, v, long - 0.5, deep - 0.5), top, top + h, pick() < 0.5 ? tint : STEEL, [layerOf(pick() < 0.5 ? 'corrugated' : 'house'), b.seed, NO_SHOP], top); // prettier-ignore
    pitched(out, { ...f, x: spot(f, u, v)[0], z: spot(f, u, v)[1], length: long, width: deep, fill: 1 }, top + h, 0.35 + pick() * 0.5, 0.3, false, sheet, STEEL, b.seed);
  }
  if (b.style === 'office' || b.style === 'glass' || area > 500) {
    crate(out, plot(f, (pick() - 0.5) * l, (pick() - 0.5) * w * 0.5, Math.min(8, l), Math.min(5, w)), top, top + 3 + pick() * 1.5, tint, 'roof', b.seed, CONCRETE);
    // Cooling towers side by side.
    const count = 2 + Math.floor(pick() * 3);
    const v = (pick() < 0.5 ? 1 : -1) * w * 0.55;
    for (let i = 0; i < count; i++) {
      const u = -l * 0.7 + i * 3;
      if (u > l - 1.5) break;
      crate(out, plot(f, u, v, 2.3, 2.3), top + 0.4, top + 2.7, STEEL, 'corrugated', b.seed, DARK);
    }
  }
  units(fine, f, top, Math.min(7, 1 + Math.floor(area / 60)), pick, b.seed);
  const masts = pick() < 0.7 ? 1 + Math.floor(pick() * 2) : 0;
  for (let i = 0; i < masts; i++) {
    const q = spot(f, (pick() - 0.5) * 1.8 * l, (pick() - 0.5) * 1.8 * w);
    const h = 2 + pick() * 2.5;
    mast(fine, q[0], q[1], top, h, 0.03, STEEL);
    for (let k = 0; k < 3; k++) crate(fine, plot({ ...f, x: q[0], z: q[1] }, 0, 0, 0.9 - k * 0.2, 0.03), top + h - 0.15 - k * 0.22, top + h - 0.12 - k * 0.22, STEEL, 'roof', 0.5);
  }
} // prettier-ignore

/** Outdoor units of air conditioners and boxes for pumps. */
function units(out: Builder, f: Frame, y: number, count: number, pick: () => number, seed: number): void {
  for (let i = 0; i < count; i++) {
    const u = (pick() - 0.5) * (f.length - 2);
    const v = (pick() - 0.5) * (f.width - 2);
    const big = pick() < 0.3;
    crate(out, plot(f, u, v, big ? 1.8 : 0.9, big ? 1.1 : 0.4), y + 0.12, y + (big ? 1.5 : 0.8), [0.6, 0.6, 0.57], 'roof', seed);
  }
} // prettier-ignore

/** Eight-sided water tank on a stair head. */
function tank(out: Builder, f: Frame, u: number, v: number, y: number, pick: () => number): void {
  const q = spot(f, u, v);
  const r = 0.55 + pick() * 0.25;
  const ring = Array.from({ length: 8 }, (_, i) => [q[0] + r * Math.cos((-i * Math.PI) / 4), q[1] + r * Math.sin((-i * Math.PI) / 4)]);
  crate(out, ring, y, y + 1.5 + pick() * 0.5, pick() < 0.5 ? STEEL : [0.12, 0.2, 0.42], 'roof', 0.5);
} // prettier-ignore

/** Blocks on the horizon as one mesh; `centre` lets the material hide those that stand near. */
export function backdropMesh(list: readonly number[], ground: number): (CityMesh & { centres: Float32Array }) | null {
  const out = new Builder();
  const centres: number[] = [];
  const styles: BuildingStyle[] = ['shophouse', 'apartment', 'office', 'glass'];
  for (let i = 0; i < list.length; i += 8) {
    const [x, z, width, depth, height, heading, style, seed] = list.slice(i, i + 8);
    const f: Frame = { x, z, e: [Math.cos(heading), Math.sin(heading)], length: width, width: depth, fill: 1 };
    const b = { style: styles[style], seed } as Building;
    const tints = TINTS[b.style];
    const tint = tints[Math.floor(seed * 997) % tints.length].map((v) => v * (0.8 + ((seed * 53) % 1) * 0.3));
    const info = [layerOf(wallLayer(b)), seed, NO_SHOP];
    const tall = height > 34;
    const first = out.positions.length / 3;
    const crown = tall && seed * 7 - Math.floor(seed * 7) < 0.6 ? Math.min(12, height * 0.12) : 0;
    prism(out, plot(f, 0, 0, width, depth), ground, ground + height - crown, tint, info, ground);
    lid(out, plot(f, 0, 0, width, depth), ground + height - crown, CONCRETE, [layerOf('roof'), seed, NO_SHOP]);
    if (tall) crate(out, plot(f, (seed - 0.5) * width * 0.3, 0, width * (crown ? 0.66 : 0.34), depth * (crown ? 0.7 : 0.45)), ground + height - crown, ground + height + (crown ? 0 : 5), tint, 'roof', seed, CONCRETE);
    else if (width > 45) crate(out, plot(f, (seed - 0.5) * width * 0.4, 0, width * 0.3, depth * 0.7), ground + height, ground + height + 3 + seed * 5, tint, 'house', seed, CONCRETE);
    for (let k = first; k < out.positions.length / 3; k++) centres.push(x, z);
  }
  const mesh = out.build();
  return mesh && { ...mesh, centres: new Float32Array(centres) };
} // prettier-ignore

const AREA_HEIGHT: Record<AreaKind, number> = {
  green: 0.012,
  bare: 0.01,
  track: 0.03,
  water: 0.016,
};

export function areaGeometry(
  areas: readonly Area[],
  kind: AreaKind,
  ground: number,
): CityMesh | null {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const a of areas) {
    if (a.kind !== kind) continue;
    const contour: Vector2[] = [];
    for (let i = 0; i < a.ring.length; i += 2) contour.push(new Vector2(a.ring[i], a.ring[i + 1]));
    const first = positions.length / 3;
    for (const q of contour) positions.push(q.x, ground + AREA_HEIGHT[kind], q.y);
    for (const [i, j, k] of ShapeUtils.triangulateShape(contour, [])) {
      const [p, q, r] = [contour[i], contour[j], contour[k]];
      const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y) > 0;
      indices.push(first + i, first + (up ? j : k), first + (up ? k : j));
    }
  }
  if (indices.length === 0) return null;
  const count = positions.length / 3;
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    normals[i * 3 + 1] = 1;
    uvs.set([positions[i * 3], positions[i * 3 + 2]], i * 2);
  }
  const none = new Float32Array(0);
  return { positions: new Float32Array(positions), normals, uvs, colors: none, info: none, indices: new Uint32Array(indices) }; // prettier-ignore
}
