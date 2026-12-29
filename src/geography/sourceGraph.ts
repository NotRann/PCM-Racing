import type { SourceRoadFeature } from './overpassImport';
import type { GeoPoint } from './transverseMercator';
import { WorldProjection } from './worldProjection';

/**
 * Directed connectivity of imported source roads.
 *
 * Overpass `out tags geom` has no node ids, so ways are joined where they share an exactly equal
 * coordinate. Roads that merely cross or pass close to each other stay unconnected.
 */
export interface GraphEdge {
  feature: SourceRoadFeature;
  from: string;
  to: string;
  /** Horizontal metres. */
  length: number;
}

export interface Portal {
  vertex: string;
  point: GeoPoint;
  feature: SourceRoadFeature;
  /** Surface roads touching this point; empty when the road is cut off by the extract. */
  streets: SourceRoadFeature[];
}

export interface Movement {
  from: Portal;
  to: Portal;
  length: number;
  path: GraphEdge[];
}

export const vertexKey = (p: GeoPoint): string => `${p.lat},${p.lon}`;

const isExpressway = (f: SourceRoadFeature) => /^motorway(_link)?$/.test(f.highway);
const DRIVABLE =
  /^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$/;

export class ExpresswayGraph {
  readonly edges: GraphEdge[] = [];
  readonly entries: Portal[] = [];
  readonly exits: Portal[] = [];
  private readonly outgoing = new Map<string, GraphEdge[]>();

  constructor(features: readonly SourceRoadFeature[]) {
    const projection = new WorldProjection();
    const ways = features.filter(isExpressway);
    const uses = new Map<string, number>();
    const streets = new Map<string, SourceRoadFeature[]>();
    for (const way of ways) {
      for (const key of new Set(way.geometry.map(vertexKey))) {
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    for (const f of features) {
      if (!DRIVABLE.test(f.highway)) continue;
      for (const key of new Set(f.geometry.map(vertexKey))) {
        if (uses.has(key)) streets.set(key, [...(streets.get(key) ?? []), f]);
      }
    }

    const points = new Map<string, GeoPoint>();
    const incoming = new Map<string, GraphEdge[]>();
    for (const feature of ways) {
      const line =
        feature.oneway === 'backward' ? [...feature.geometry].reverse() : feature.geometry;
      let start = 0;
      let length = 0;
      for (let i = 1; i < line.length; i++) {
        const a = projection.toWorld(line[i - 1]);
        const b = projection.toWorld(line[i]);
        length += Math.hypot(b.x - a.x, b.z - a.z);
        const key = vertexKey(line[i]);
        if (i < line.length - 1 && uses.get(key) === 1 && !streets.has(key)) continue;
        const edge = { feature, from: vertexKey(line[start]), to: key, length };
        points.set(edge.from, line[start]);
        points.set(edge.to, line[i]);
        this.edges.push(edge);
        this.outgoing.set(edge.from, [...(this.outgoing.get(edge.from) ?? []), edge]);
        incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge]);
        start = i;
        length = 0;
      }
    }
    for (const [vertex, point] of points) {
      const out = this.outgoing.get(vertex) ?? [];
      const into = incoming.get(vertex) ?? [];
      const touching = streets.get(vertex) ?? [];
      if (out.length > 0 && (into.length === 0 || touching.length > 0)) {
        this.entries.push({ vertex, point, feature: out[0].feature, streets: touching });
      }
      if (into.length > 0 && (out.length === 0 || touching.length > 0)) {
        this.exits.push({ vertex, point, feature: into[0].feature, streets: touching });
      }
    }
  }

  /** Every exit reachable from an entry in the direction of travel, by shortest path. */
  movements(): Movement[] {
    return this.entries.flatMap((from) => {
      const best = new Map<string, { length: number; via?: GraphEdge }>([
        [from.vertex, { length: 0 }],
      ]);
      const open = new Set([from.vertex]);
      while (open.size > 0) {
        const vertex = [...open].reduce((a, b) =>
          best.get(a)!.length <= best.get(b)!.length ? a : b,
        );
        open.delete(vertex);
        for (const edge of this.outgoing.get(vertex) ?? []) {
          const length = best.get(vertex)!.length + edge.length;
          if (length < (best.get(edge.to)?.length ?? Infinity)) {
            best.set(edge.to, { length, via: edge });
            open.add(edge.to);
          }
        }
      }
      return this.exits
        .filter((e) => e.vertex !== from.vertex && best.has(e.vertex))
        .map((to) => {
          const path: GraphEdge[] = [];
          for (let e = best.get(to.vertex)!.via; e; e = best.get(e.from)!.via) path.unshift(e);
          return { from, to, length: best.get(to.vertex)!.length, path };
        });
    });
  }
}
