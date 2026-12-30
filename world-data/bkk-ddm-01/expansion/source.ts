import { existsSync } from 'node:fs';
import { readJson, toPlan } from '../sources';

/** Plan coordinates: east and north in metres. */
export type Plan = [number, number];

export interface OsmWay {
  id: number;
  n: number[];
  t: Record<string, string>;
}
export interface Restriction {
  id: number;
  kind: string;
  except?: string;
  from: number[];
  via: string[];
  to: number[];
}
interface RoadFile {
  source: { endpoint: string; box: number[]; databaseFrom: string; databaseTo: string; sha256: string }; // prettier-ignore
  nodeIds: number[];
  nodes: number[];
  signals: number[];
  crossings: number[];
  barriers: number[];
  restrictions: Restriction[];
  ways: OsmWay[];
}
export interface RoadSource {
  source: RoadFile['source'];
  at: Map<number, Plan>;
  signals: Set<number>;
  crossings: Set<number>;
  barriers: Set<number>;
  restrictions: Restriction[];
  ways: OsmWay[];
}

const DIR = 'world-data/bkk-ddm-01/expansion/';
export const hasExpansion = (): boolean => existsSync(new URL('./osm-roads.json', import.meta.url));

export function loadRoads(): RoadSource {
  const f = readJson<RoadFile>(`${DIR}osm-roads.json`);
  const at = new Map<number, Plan>();
  let id = 0;
  f.nodeIds.forEach((step, i) => {
    id += step;
    at.set(id, toPlan([f.nodes[i * 2], f.nodes[i * 2 + 1]]));
  });
  return {
    source: f.source,
    at,
    signals: new Set(f.signals),
    crossings: new Set(f.crossings),
    barriers: new Set(f.barriers),
    restrictions: f.restrictions,
    ways: f.ways,
  };
}

interface Shape {
  osm: number;
  kind: string;
  layer?: number;
  line: number[];
}
interface CityFile {
  kinds: string[];
  trees: number[];
  areas: Shape[];
  canals: Shape[];
  rails: Shape[];
  footbridges: Shape[];
  buildings: number[][];
}
export interface CityShape {
  osm: number;
  kind: string;
  layer: number;
  line: Plan[];
}
export interface CityBuilding {
  id: number;
  kind: string;
  storeys: number;
  height: number;
  ring: Plan[];
}
export interface CitySource {
  trees: Plan[];
  areas: CityShape[];
  canals: CityShape[];
  rails: CityShape[];
  buildings: CityBuilding[];
}

/** Undoes the steps of 1e-6 degrees; `from` is where the outline begins in the list. */
function unfold(list: readonly number[], from: number): Plan[] {
  const out: Plan[] = [];
  let [x, y] = [0, 0];
  for (let i = from; i + 1 < list.length; i += 2) {
    x += list[i];
    y += list[i + 1];
    out.push(toPlan([x / 1e6, y / 1e6]));
  }
  return out;
}

export function loadCity(): CitySource {
  const f = readJson<CityFile>(`${DIR}osm-city.json`);
  const shape = (s: Shape): CityShape => ({
    osm: s.osm,
    kind: s.kind,
    layer: s.layer ?? 0,
    line: unfold(s.line, 0),
  });
  const trees: Plan[] = [];
  for (let i = 0; i < f.trees.length; i += 2) trees.push(toPlan([f.trees[i] / 1e6, f.trees[i + 1] / 1e6])); // prettier-ignore
  return {
    trees,
    areas: f.areas.map(shape),
    canals: f.canals.map(shape),
    rails: f.rails.map(shape),
    buildings: f.buildings.map((b) => ({
      id: b[0],
      kind: f.kinds[b[1]],
      storeys: b[2],
      height: b[3],
      ring: unfold(b, 4),
    })),
  };
}
