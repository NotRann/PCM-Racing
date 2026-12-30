import type { Building } from '../world/worldFormat';
import type { CityMesh } from './cityMeshData';

/** What a part of a front is made of; the facade material knows how each looks. */
export const FACADE = {
  plaster: 0, glass: 1, frame: 2, shutter: 3, grille: 4, concrete: 5, awning: 6, sheet: 7, tile: 8, dark: 9,
} as const; // prettier-ignore
type Kind = keyof typeof FACADE;
type Rgb = readonly number[];

export interface FacadeMeshes {
  /** Walls with openings, always drawn. */
  walls: CityMesh | null;
  /** Everything fixed to them, drawn from nearby only. */
  fittings: CityMesh | null;
}

/** Faded paint of Bangkok fronts, linear. */
const PAINT: Rgb[] = [
  [0.64, 0.58, 0.46], [0.56, 0.54, 0.49], [0.5, 0.56, 0.48], [0.64, 0.47, 0.39], [0.44, 0.5, 0.56],
  [0.7, 0.66, 0.54], [0.44, 0.41, 0.36], [0.68, 0.66, 0.62], [0.6, 0.5, 0.3], [0.42, 0.5, 0.46],
]; // prettier-ignore
const FRAME: Rgb[] = [[0.42, 0.42, 0.41], [0.16, 0.1, 0.06], [0.5, 0.5, 0.48], [0.07, 0.08, 0.08]]; // prettier-ignore
const CLOTH: Rgb[] = [[0.05, 0.16, 0.4], [0.05, 0.27, 0.15], [0.46, 0.06, 0.04], [0.5, 0.36, 0.1], [0.36, 0.37, 0.38]]; // prettier-ignore
const LAUNDRY: Rgb[] = [[0.6, 0.6, 0.58], [0.1, 0.17, 0.36], [0.5, 0.12, 0.13], [0.55, 0.5, 0.2], [0.1, 0.1, 0.11]]; // prettier-ignore

/** Width of the concrete edge around a building, metres. */
const APRON = 0.7;

class Sheet {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly t: number[] = [];
  private readonly c: number[] = [];
  private readonly k: number[] = [];
  private readonly i: number[] = [];

  /** Corners anticlockwise from outside, with their place on the wall in metres. */
  face(
    corners: readonly (readonly number[])[],
    normal: readonly number[],
    uv: readonly (readonly number[])[],
    color: Rgb,
    kind: Kind,
    seed: number,
    open = 1,
  ): void {
    const first = this.p.length / 3;
    corners.forEach((q, j) => {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(normal[0], normal[1], normal[2]);
      this.t.push(uv[j][0], uv[j][1]);
      this.c.push(color[0], color[1], color[2]);
      this.k.push(FACADE[kind], seed, open);
    });
    for (let j = 2; j < corners.length; j++) this.i.push(first, first + j - 1, first + j);
  }

  build(): CityMesh | null {
    if (this.i.length === 0) return null;
    return {
      positions: new Float32Array(this.p), normals: new Float32Array(this.n), uvs: new Float32Array(this.t),
      colors: new Float32Array(this.c), info: new Float32Array(this.k), indices: new Uint32Array(this.i),
    }; // prettier-ignore
  }
}

/** Repeatable choices for one building. */
function chooser(seed: number): () => number {
  let s = Math.floor(seed * 1e6) + 7;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 2 ** 32;
  };
}

/** One wall seen from outside: u runs to the right, v up from the ground, d out of the wall. */
class Wall {
  constructor(
    private readonly a: readonly number[],
    private readonly along: readonly number[],
    readonly out: readonly number[],
    private readonly ground: number,
    readonly length: number,
    private readonly seed: number,
  ) {}

  at(u: number, v: number, d: number): number[] {
    return [
      this.a[0] + this.along[0] * u + this.out[0] * d,
      this.ground + v,
      this.a[1] + this.along[1] * u + this.out[1] * d,
    ];
  }

  /** Flat piece parallel to the wall. */
  rect(s: Sheet, u0: number, v0: number, u1: number, v1: number, d: number, c: Rgb, kind: Kind, seed = this.seed, open = 1) {
    if (u1 - u0 < 1e-3 || v1 - v0 < 1e-3) return;
    s.face(
      [this.at(u0, v0, d), this.at(u1, v0, d), this.at(u1, v1, d), this.at(u0, v1, d)],
      [this.out[0], 0, this.out[1]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], c, kind, seed, open,
    );
  } // prettier-ignore

  /** Piece across the wall: a reveal, a sill or the side of something, between depths d0 and d1. */
  side(s: Sheet, from: readonly [number, number], to: readonly [number, number], d0: number, d1: number, c: Rgb, kind: Kind, open = 1) {
    const [u0, v0] = from;
    const [u1, v1] = to;
    const l = Math.hypot(u1 - u0, v1 - v0) || 1;
    // Seen with the edge running left to right, the piece faces up.
    const nu = -(v1 - v0) / l;
    const nv = (u1 - u0) / l;
    s.face(
      [this.at(u0, v0, d1), this.at(u1, v1, d1), this.at(u1, v1, d0), this.at(u0, v0, d0)],
      [this.along[0] * nu, nv, this.along[1] * nu],
      [[u0 + d1, v0 + d1], [u1 + d1, v1 + d1], [u1 + d0, v1 + d0], [u0 + d0, v0 + d0]], c, kind, this.seed, open,
    );
  } // prettier-ignore

  /** Box fixed to the wall. */
  block(s: Sheet, u0: number, v0: number, u1: number, v1: number, d0: number, d1: number, c: Rgb, kind: Kind) {
    this.rect(s, u0, v0, u1, v1, d1, c, kind);
    this.side(s, [u0, v1], [u1, v1], d0, d1, c, kind);
    this.side(s, [u1, v0], [u0, v0], d0, d1, c, kind, 0.55);
    this.side(s, [u0, v0], [u0, v1], d0, d1, c, kind);
    this.side(s, [u1, v1], [u1, v0], d0, d1, c, kind);
  } // prettier-ignore
}

interface Opening {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  depth: number;
}

/** Wall surface of one storey with holes cut in it, and the four sides of every hole. */
function storey(s: Sheet, w: Wall, v0: number, v1: number, holes: Opening[], c: Rgb, kind: Kind): void {
  if (holes.length === 0) {
    w.rect(s, 0, v0, w.length, v1, 0, c, kind);
    return;
  }
  const low = Math.min(...holes.map((h) => h.v0));
  const high = Math.max(...holes.map((h) => h.v1));
  w.rect(s, 0, v0, w.length, low, 0, c, kind);
  w.rect(s, 0, high, w.length, v1, 0, c, kind);
  let u = 0;
  for (const h of holes) {
    w.rect(s, u, low, h.u0, high, 0, c, kind);
    w.rect(s, h.u0, low, h.u1, h.v0, 0, c, kind);
    w.rect(s, h.u0, h.v1, h.u1, high, 0, c, kind);
    u = h.u1;
    const d = -h.depth;
    w.side(s, [h.u0, h.v0], [h.u1, h.v0], d, 0, c, kind, 0.8);
    w.side(s, [h.u1, h.v1], [h.u0, h.v1], d, 0, c, kind, 0.4);
    w.side(s, [h.u1, h.v0], [h.u1, h.v1], d, 0, c, kind, 0.6);
    w.side(s, [h.u0, h.v1], [h.u0, h.v0], d, 0, c, kind, 0.6);
  }
  w.rect(s, u, low, w.length, high, 0, c, kind);
} // prettier-ignore

/** Panes with frames, set back in the hole. */
function pane(s: Sheet, w: Wall, h: Opening, parts: number, frame: Rgb, room: number): void {
  const d = -h.depth;
  const f = 0.055;
  const step = (h.u1 - h.u0) / parts;
  for (let i = 0; i < parts; i++) {
    const u = h.u0 + i * step;
    w.rect(s, u + f, h.v0 + f, u + step - f, h.v1 - f, d + 0.004, [1, 1, 1], 'glass', room, 0.7);
  }
  w.rect(s, h.u0, h.v0, h.u1, h.v1, d, frame, 'frame', room, 0.7);
}

function airConditioner(s: Sheet, w: Wall, u: number, v: number): void {
  w.block(s, u, v, u + 0.82, v + 0.58, 0.1, 0.42, [0.52, 0.52, 0.5], 'frame');
  w.rect(s, u + 0.08, v + 0.06, u + 0.54, v + 0.52, 0.425, [0.03, 0.03, 0.03], 'dark');
  w.block(s, u + 0.1, v - 0.04, u + 0.72, v, 0, 0.4, [0.16, 0.13, 0.11], 'frame');
}

/**
 * Fronts with real depth for buildings close to a finished section: openings, reveals, sun shades,
 * balconies, shop fronts and what people fix to them. The outline and height come from the world;
 * everything on the wall is invented by rule (ASM-033).
 */
export function facadeMeshes(list: readonly Building[], ground: number): FacadeMeshes {
  const walls = new Sheet();
  const fit = new Sheet();
  for (const b of list) if (b.detail) building(walls, fit, b, ground);
  return { walls: walls.build(), fittings: fit.build() };
}

function building(walls: Sheet, fit: Sheet, b: Building, ground: number): void {
  const pick = chooser(b.seed);
  const paint = PAINT[Math.floor(pick() * PAINT.length)].map((v) => v * (0.75 + pick() * 0.35));
  const frame = FRAME[Math.floor(pick() * FRAME.length)];
  const n = b.ring.length / 2;
  const at = (i: number) => [b.ring[(i % n) * 2], b.ring[(i % n) * 2 + 1]];
  const lengths = Array.from({ length: n }, (_, i) => Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1])); // prettier-ignore
  const longest = Math.max(...lengths);
  const parapet = b.style === 'industrial' || b.style === 'house' ? 0 : 0.95;
  for (let i = 0; i < n; i++) {
    const l = lengths[i];
    if (l < 0.05) continue;
    const a = at(i);
    const c = at(i + 1);
    const along = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
    const w = new Wall(a, along, [-along[1], along[0]], ground, l, b.seed);
    // Party walls of rows are blind; the long sides look at the street and the yard.
    const front = l > longest * 0.62 || (b.style !== 'shophouse' && l > 5);
    const street = b.style === 'shophouse' && front && l > 3;
    let v = 0;
    if (street) {
      const h = Math.min(3.7, b.height - 0.3);
      shopFront(walls, fit, w, h, paint, frame, pick);
      v = h;
    }
    // Raised edge of concrete and a gutter, so that no wall grows straight out of the grass. It runs
    // on past one end only, where it fills the corner with the next wall.
    w.block(walls, 0, 0, l + APRON, 0.11, 0, APRON, [0.3, 0.29, 0.27], 'concrete');
    w.side(walls, [0, 0.025], [l + APRON, 0.025], APRON, APRON + 0.26, [0.13, 0.125, 0.11], 'concrete', 0.6); // prettier-ignore
    const storeys = Math.max(1, Math.round((b.height - v) / 3.2));
    const high = (b.height - v) / storeys;
    if (b.style === 'industrial') {
      w.rect(walls, 0, 0, l, 1.1, 0, [0.4, 0.38, 0.35], 'concrete');
      w.rect(walls, 0, 1.1, l, b.height, 0.03, [0.42, 0.46, 0.48], 'sheet');
    } else if (b.height - v > 1.5) {
      const kind = b.style === 'apartment' || (b.style === 'shophouse' && b.seed > 0.62) ? 'balcony' : b.style === 'office' || b.style === 'glass' ? 'ribbon' : 'window'; // prettier-ignore
      for (let k = 0; k < storeys; k++) {
        floor(walls, fit, w, v + k * high, high, front ? kind : 'blind', paint, frame, pick);
      }
    } else w.rect(walls, 0, v, l, b.height, 0, paint, 'plaster');
    if (parapet > 0) {
      w.rect(walls, 0, b.height, l, b.height + parapet, 0, paint, 'plaster');
      // Back and top of the roof's edge.
      const back = new Wall(c, [-along[0], -along[1]], [along[1], -along[0]], ground, l, b.seed);
      back.rect(walls, 0, b.height, l, b.height + parapet, 0.16, paint, 'plaster');
      w.side(walls, [0, b.height + parapet], [l, b.height + parapet], -0.16, 0.05, [0.4, 0.38, 0.35], 'concrete'); // prettier-ignore
      w.rect(walls, 0, b.height + parapet - 0.12, l, b.height + parapet, 0.05, [0.4, 0.38, 0.35], 'concrete'); // prettier-ignore
    }
    if (front && l > 4) {
      // Rain pipe.
      const u = l - 0.35;
      w.block(fit, u, 0.3, u + 0.11, b.height, 0, 0.12, [0.36, 0.37, 0.38], 'frame');
    }
  }
  roofThings(fit, b, ground, paint, pick);
}

function shopFront(walls: Sheet, fit: Sheet, w: Wall, h: number, paint: Rgb, frame: Rgb, pick: () => number) {
  const units = Math.max(1, Math.round(w.length / 4));
  const unit = w.length / units;
  const holes: Opening[] = [];
  for (let i = 0; i < units; i++) {
    holes.push({ u0: i * unit + 0.22, u1: (i + 1) * unit - 0.22, v0: 0.14, v1: h - 0.62, depth: 0.3 });
  }
  storey(walls, w, 0, h, holes, paint, 'plaster');
  holes.forEach((o, i) => {
    const look = pick();
    const room = pick();
    if (look < 0.4) {
      const tone = 0.28 + pick() * 0.3;
      w.rect(walls, o.u0, o.v0, o.u1, o.v1, -o.depth, [tone, tone, tone * 0.98], 'shutter', room);
    } else if (look < 0.72) pane(walls, w, o, 3, frame, room);
    else {
      // Open shop: a dark room with a counter and shelves.
      const half = o.v0 + (o.v1 - o.v0) * 0.72;
      w.rect(walls, o.u0, o.v0, o.u1, half, -o.depth - 0.02, [0.03, 0.028, 0.025], 'dark', room, 0.4);
      w.rect(walls, o.u0, half, o.u1, o.v1, -o.depth, [0.45, 0.45, 0.44], 'shutter', room);
      w.block(fit, o.u0 + 0.3, 0.14, o.u1 - 0.9, 1.05, -0.28, 0.25, [0.35, 0.3, 0.24], 'frame');
      for (let k = 0; k < 4; k++) {
        const u = o.u0 + 0.35 + k * 0.5;
        w.block(fit, u, 1.05, u + 0.34, 1.25 + pick() * 0.2, -0.2, 0.15, CLOTH[Math.floor(pick() * 5)], 'frame'); // prettier-ignore
      }
    }
    if (pick() < 0.62) {
      // Awning that slopes down over the pavement.
      const cloth = pick() < 0.6 ? CLOTH[Math.floor(pick() * CLOTH.length)] : [0.4, 0.42, 0.43];
      const kind: Kind = pick() < 0.6 ? 'awning' : 'sheet';
      const reach = 1.3 + pick() * 0.7;
      const [u0, u1, top] = [i * unit + 0.1, (i + 1) * unit - 0.1, h - 0.5];
      const slope = 0.42;
      const nl = Math.hypot(1, slope / reach);
      const normal = [(w.out[0] * slope) / reach / nl, 1 / nl, (w.out[1] * slope) / reach / nl];
      const corners = [w.at(u0, top - slope, reach), w.at(u1, top - slope, reach), w.at(u1, top, 0.02), w.at(u0, top, 0.02)]; // prettier-ignore
      const uv = [[u0, 0], [u1, 0], [u1, reach], [u0, reach]]; // prettier-ignore
      fit.face(corners, normal, uv, cloth, kind, room);
      fit.face([...corners].reverse(), normal.map((q) => -q), [...uv].reverse(), cloth, kind, room, 0.5);
      w.rect(fit, u0, top - slope - 0.22, u1, top - slope, reach, cloth, kind, room);
    }
  });
  // Ledge above the shops.
  w.block(walls, 0, h - 0.16, w.length, h, 0, 0.35, [0.4, 0.38, 0.35], 'concrete');
} // prettier-ignore

function floor(
  walls: Sheet,
  fit: Sheet,
  w: Wall,
  v: number,
  h: number,
  kind: 'balcony' | 'ribbon' | 'window' | 'blind',
  paint: Rgb,
  frame: Rgb,
  pick: () => number,
): void {
  const top = v + h;
  if (kind === 'blind') {
    const holes = w.length > 4 && pick() < 0.5 ? [{ u0: w.length * 0.45, u1: w.length * 0.45 + 0.8, v0: v + 1.3, v1: v + 2.1, depth: 0.14 }] : []; // prettier-ignore
    storey(walls, w, v, top, holes, paint, 'plaster');
    holes.forEach((o) => pane(walls, w, o, 1, frame, pick()));
    return;
  }
  const bays = Math.max(1, Math.round(w.length / (kind === 'ribbon' ? 5 : 3.8)));
  const bay = w.length / bays;
  const holes: Opening[] = [];
  for (let i = 0; i < bays; i++) {
    const u = i * bay;
    if (kind === 'balcony') holes.push({ u0: u + 0.18, u1: u + bay - 0.18, v0: v + 0.12, v1: top - 0.42, depth: 1.05 }); // prettier-ignore
    else if (kind === 'ribbon') holes.push({ u0: u + 0.12, u1: u + bay - 0.12, v0: v + 0.95, v1: top - 0.45, depth: 0.22 }); // prettier-ignore
    else holes.push({ u0: u + bay * 0.17, u1: u + bay * 0.83, v0: v + 0.88, v1: top - 0.55, depth: 0.16 }); // prettier-ignore
  }
  storey(walls, w, v, top, holes, paint, 'plaster');
  holes.forEach((o) => {
    const room = pick();
    const { u0, u1, v0, v1, depth } = o;
    if (kind !== 'balcony') {
      pane(walls, w, o, kind === 'ribbon' ? 4 : pick() < 0.5 ? 3 : 2, frame, room);
      if (kind === 'window') {
        w.block(walls, u0 - 0.12, v0 - 0.1, u1 + 0.12, v0, 0, 0.09, [0.4, 0.38, 0.35], 'concrete');
        if (pick() < 0.45) w.rect(fit, u0 - 0.05, v0 - 0.02, u1 + 0.05, v1 + 0.05, 0.1, [0.2, 0.2, 0.19], 'grille', room); // prettier-ignore
        if (pick() < 0.42) airConditioner(fit, w, Math.max(0.05, u0 - 0.1), v0 - 0.85);
      }
      return;
    }
    // Back wall of the balcony with a door and a window.
    const d = -depth;
    w.rect(walls, u0, v0, u1, v1, d, paint, 'plaster', room, 0.45);
    const mid = u0 + (u1 - u0) * 0.46;
    w.rect(walls, u0 + 0.2, v0 + 0.02, mid, v0 + 2.05, d + 0.01, frame, 'frame', room, 0.5);
    w.rect(walls, u0 + 0.26, v0 + 0.08, mid - 0.06, v0 + 1.99, d + 0.015, [1, 1, 1], 'glass', room, 0.5); // prettier-ignore
    w.rect(walls, mid + 0.1, v0 + 0.95, u1 - 0.12, v0 + 2.05, d + 0.01, [1, 1, 1], 'glass', room, 0.5); // prettier-ignore
    if (pick() < 0.5) w.block(walls, u0, v0, u1, v0 + 0.95, -0.12, 0, paint, 'plaster');
    else {
      w.rect(walls, u0, v0, u1, v0 + 1.0, -0.03, [0.28, 0.28, 0.27], 'grille', room);
      w.block(walls, u0, v0 + 0.98, u1, v0 + 1.03, -0.06, 0, [0.3, 0.3, 0.29], 'frame');
    }
    if (pick() < 0.6) airConditioner(fit, w, u0 + 0.1, v0 + 1.55 > v1 - 0.6 ? v0 + 0.1 : v0 + 0.05);
    if (pick() < 0.4) {
      const count = 2 + Math.floor(pick() * 4);
      for (let k = 0; k < count; k++) {
        const u = u0 + 0.3 + k * 0.5;
        if (u + 0.4 > u1) break;
        const drop = 0.55 + pick() * 0.35;
        w.rect(fit, u, v1 - 0.25 - drop, u + 0.4, v1 - 0.25, -0.2, LAUNDRY[Math.floor(pick() * 5)], 'awning', room); // prettier-ignore
      }
    }
  });
  // Concrete shade over the openings, the mark of rows of the seventies.
  if (kind !== 'ribbon') w.block(walls, 0, top - 0.22, w.length, top - 0.12, 0, kind === 'balcony' ? 0.12 : 0.55, [0.42, 0.4, 0.36], 'concrete'); // prettier-ignore
}

/** Stair head, dishes and sheds that crowd flat roofs. */
function roofThings(fit: Sheet, b: Building, ground: number, paint: Rgb, pick: () => number): void {
  if (b.style === 'house' || b.style === 'industrial') return;
  const n = b.ring.length / 2;
  let x = 0;
  let z = 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    x += b.ring[i * 2] / n;
    z += b.ring[i * 2 + 1] / n;
    const j = (i + 1) % n;
    area += Math.abs(b.ring[i * 2] * b.ring[j * 2 + 1] - b.ring[j * 2] * b.ring[i * 2 + 1]) / 2;
  }
  void area;
  const l = Math.hypot(b.ring[2] - b.ring[0], b.ring[3] - b.ring[1]) || 1;
  const e = [(b.ring[2] - b.ring[0]) / l, (b.ring[3] - b.ring[1]) / l];
  const box = (
    u: number,
    v: number,
    w: number,
    d: number,
    h: number,
    c: Rgb,
    kind: Kind,
    foot = 0,
  ) => {
    const o = [x + e[0] * u - e[1] * v, z + e[1] * u + e[0] * v];
    const corner = (i: number, k: number) => [o[0] + (e[0] * i * w - e[1] * k * d) / 2, o[1] + (e[1] * i * w + e[0] * k * d) / 2]; // prettier-ignore
    const ring = [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)];
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const q = ring[(i + 1) % 4];
      const m = Math.hypot(q[0] - a[0], q[1] - a[1]);
      const along = [(q[0] - a[0]) / m, (q[1] - a[1]) / m];
      const wall = new Wall(a, along, [-along[1], along[0]], ground, m, b.seed);
      wall.rect(fit, 0, b.height + foot, m, b.height + foot + h, 0, c, kind);
    }
    fit.face(ring.map((q) => [q[0], ground + b.height + foot + h, q[1]]).reverse(), [0, 1, 0], ring.map((q) => [q[0], q[1]]), [0.38, 0.37, 0.34], 'concrete', b.seed); // prettier-ignore
  };
  const room = Math.min(l, 9) * 0.22;
  box(-room, 0, 2.6, 2.4, 2.3, paint, 'plaster');
  if (pick() < 0.6) box(room * 0.8, 0.4, 2.4, 2, 0.08, [0.4, 0.42, 0.43], 'sheet', 2.1);
  if (pick() < 0.7) box(room, -0.9, 0.9, 0.35, 0.7, [0.5, 0.5, 0.48], 'frame', 0.15);
}
