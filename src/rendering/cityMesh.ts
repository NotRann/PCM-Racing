import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three/webgpu';
import type { Area, AreaKind, Building, BuildingStyle } from '../world/worldFormat';
import { WALL_LAYERS } from './textures';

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

class Builder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  info: number[] = [];
  indices: number[] = [];

  vertex(p: number[], n: number[], u: number, v: number, c: number[], info: number[]): number {
    this.positions.push(...p);
    this.normals.push(...n);
    this.uvs.push(u, v);
    this.colors.push(...c);
    this.info.push(...info);
    return this.positions.length / 3 - 1;
  }

  geometry(): BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const g = new BufferGeometry();
    const set = (name: string, data: number[], size: number) =>
      g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    set('position', this.positions, 3);
    set('normal', this.normals, 3);
    set('uv', this.uvs, 2);
    set('color', this.colors, 3);
    set('info', this.info, 3);
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

/** Walls, roofs and roof edges of a sector's buildings in one mesh. */
export function buildingGeometry(list: readonly Building[], ground: number): BufferGeometry | null {
  const out = new Builder();
  for (const b of list) {
    const n = b.ring.length / 2;
    const tints = TINTS[b.style];
    const tint = tints[Math.floor(b.seed * 997) % tints.length].map(
      (v) => v * (0.82 + ((b.seed * 53) % 1) * 0.3),
    );
    const shop = b.style === 'shophouse' || (b.style === 'office' && b.seed > 0.6) ? 3.3 : NO_SHOP;
    const info = [layerOf(wallLayer(b)), b.seed, shop];
    const top = ground + b.height;
    const edge = b.style === 'industrial' || b.style === 'house' ? 0 : 0.9;
    // Storeys are cut so that a whole number fits; the pattern starts anew at each wall.
    const at = (i: number) => [b.ring[(i % n) * 2], b.ring[(i % n) * 2 + 1]];
    let run = b.seed * 40;
    for (let i = 0; i < n; i++) {
      const [ax, az] = at(i);
      const [bx, bz] = at(i + 1);
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      // Rings run counter-clockwise seen from above, with z pointing south.
      const normal = [-(bz - az) / l, 0, (bx - ax) / l];
      const bays = Math.max(1, Math.round(l / 3.2)) * 3.2;
      const u0 = Math.floor(run / 12.8) * 12.8;
      const wall = [
        out.vertex([ax, ground, az], normal, u0, 0, tint, info),
        out.vertex([bx, ground, bz], normal, u0 + bays, 0, tint, info),
        out.vertex([bx, top + edge, bz], normal, u0 + bays, b.height + edge, tint, info),
        out.vertex([ax, top + edge, az], normal, u0, b.height + edge, tint, info),
      ];
      out.indices.push(wall[0], wall[1], wall[2], wall[0], wall[2], wall[3]);
      if (edge > 0) {
        const back = normal.map((v) => -v);
        const roof = [layerOf('roof'), b.seed, NO_SHOP];
        const v = [
          out.vertex([ax, top, az], back, 0, 0, tint, roof),
          out.vertex([bx, top, bz], back, l, 0, tint, roof),
          out.vertex([bx, top + edge, bz], back, l, 1, tint, roof),
          out.vertex([ax, top + edge, az], back, 0, 1, tint, roof),
        ];
        out.indices.push(v[0], v[2], v[1], v[0], v[3], v[2]);
      }
      run += l + 13;
    }
    const contour = Array.from({ length: n }, (_, i) => new Vector2(...at(i)));
    const cover = b.style === 'industrial' || b.style === 'house';
    const roofTint = cover
      ? [[0.42, 0.17, 0.1], [0.3, 0.33, 0.36], [0.46, 0.44, 0.4]][Math.floor(b.seed * 91) % 3]
      : [0.52, 0.5, 0.47]; // prettier-ignore
    const roofInfo = [layerOf(cover ? 'corrugated' : 'roof'), b.seed, NO_SHOP];
    const first = out.positions.length / 3;
    for (const q of contour) {
      out.vertex([q.x, top, q.y], [0, 1, 0], q.x, q.y, roofTint, roofInfo);
    }
    for (const [i, j, k] of ShapeUtils.triangulateShape(contour, [])) {
      const [p, q, r] = [contour[i], contour[j], contour[k]];
      const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y) > 0;
      out.indices.push(first + i, first + (up ? j : k), first + (up ? k : j));
    }
  }
  return out.geometry();
}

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
): BufferGeometry | null {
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
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  const normals = new Float32Array(positions.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  const uvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length / 3; i++) {
    uvs[i * 2] = positions[i * 3];
    uvs[i * 2 + 1] = positions[i * 3 + 2];
  }
  g.setAttribute('uv', new BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}
