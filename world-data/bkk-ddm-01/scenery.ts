import { buildCorridors, type Corridor } from '../../src/roads/corridor';
import { compileCorridors, type CorridorUse, type TileSet } from '../../src/roads/compileCorridors';
import type { WorldParameters } from '../../src/world/data/assumptions/world-parameters';
import { SECTOR_SIZE, sectorAt, sectorId } from '../../src/world/sectorGrid';
import type { AreaKind, BuildingStyle, PropKind } from '../../src/world/worldFormat';
import { MAIN_ROADS, PLAZA, SHOWCASE, longId, shortId, stationOn } from './roads';
import { distanceOutside, readJson, toPlan, type SourceData } from './sources';
import { addInfill } from './infill';
import { lifeOf, walkways, type LifeData, type Side } from './life';
import { CELL, Occupancy, hash, type Plan } from './occupancy';
import type { RoadField } from './expansion/field';
import type { CitySource } from './expansion/source';
import { beside } from './world';

/**
 * Surroundings: mapped footprints, streets, water and trees where they exist, and invented street
 * furniture spread by rule (ASM-031). Nothing here can be driven on.
 */
interface Context {
  streets: { osm: number; kind: string; layer: number; line: number[][] }[];
  areas: { osm: number; kind: string; line: number[][] }[];
  canals: { osm: number; kind: string; line: number[][] }[];
  rails: { osm: number; layer: number; line: number[][] }[];
  trees: [number, number][];
}
interface BuildingFeature {
  id: string;
  properties: { category: string; massing: string; footprint: number | null; zone: string };
  geometry:
    { type: 'Polygon'; coordinates: number[][][] } | { type: 'Point'; coordinates: number[] };
}
interface Metadata {
  buildings: Record<string, { height?: { value: number | null } }>;
}
/** The wider network, where the world has one. */
export interface Wider {
  /** Streets on the ground that belong to it, with their kind. */
  streets: { id: number; kind: string; corridor: Corridor }[];
  /** Streets that are on the map but shut. */
  closed: { id: string; line: Plan[]; width: number }[];
  service: { osm: number; line: Plan[] }[];
  city: CitySource;
  /** Metres from the middle of the world within which the horizon has blocks. */
  drive: RoadField;
  main: RoadField;
}
export interface SceneryCount {
  mapped: number;
  /** Outlines moved back from a road, and left out because they stand on one. */
  moved: number;
  left: number;
  invented: number;
}
interface Input {
  wider?: Wider;
  corridors: Map<string, Corridor>;
  uses: CorridorUse[];
  tiles: TileSet;
  data: SourceData;
  p: WorldParameters;
}

const STREET_WIDTH: Record<string, number> = {
  primary: 13,
  primary_link: 7,
  secondary: 11,
  secondary_link: 6.5,
  tertiary: 8,
  tertiary_link: 6,
  service: 4.2,
};
/** Steps for each metre in the files: a centimetre is enough for a whole city. */
let fine = 1000;
const r3 = (v: number) => Math.round(v * fine) / fine;

export function addScenery({ corridors, uses, tiles, data, p, wider }: Input): {
  signs: string[][];
  life: LifeData;
  count: SceneryCount;
  closed: Map<string, Corridor>;
} {
  fine = wider ? 100 : 1000;
  const context = wider ? contextOf(wider) : readJson<Context>('world-data/bkk-ddm-01/osm-context.json'); // prettier-ignore
  const plan = wider ? (q: readonly number[]): Plan => [q[0], q[1]] : toPlan;
  const roads = new Occupancy();
  const structures = new Occupancy();
  for (const u of uses) {
    if (u.street) {
      roads.add(u.corridor, 1, p.deckDepth, 0.6);
      structures.add(u.corridor, 1.2, p.deckDepth, 0.6);
      continue;
    }
    roads.add(u.corridor, u.structure ? 1.2 : 1.5, p.deckDepth);
    if (u.structure) structures.add(u.corridor, 1.4, p.deckDepth);
  }
  const reach = (q: Plan) => (wider ? 0 : distanceOutside(data.boundary, q));
  const near: Plan[] = [];
  for (const [short, row] of Object.entries(MAIN_ROADS)) {
    const c = corridors.get(longId(short));
    if (!c || row.use !== 'drivable') continue;
    for (let s = 0; s < c.curve.length; s += 60) {
      const q = c.curve.sample(s).position;
      near.push([q.x, -q.z]);
    }
  }
  const distanceToDrive = (e: number, n: number) =>
    wider
      ? wider.main.distance(e, n, 140)
      : near.reduce((a, q) => Math.min(a, Math.hypot(q[0] - e, q[1] - n)), Infinity);
  /** Close enough for ledges and equipment on the walls. */
  const isNear = (e: number, n: number) =>
    wider ? wider.main.distance(e, n, 80) < 62 || wider.drive.distance(e, n, 30) < 17 : distanceToDrive(e, n) < 240; // prettier-ignore
  const isClose = (e: number, n: number) => (wider ? distanceToDrive(e, n) < 110 : distanceToDrive(e, n) < 420); // prettier-ignore

  // Points along the finished stretch.
  const finished: Plan[] = [];
  const show = corridors.get(longId(SHOWCASE.road));
  if (show) {
    for (let s = show.fromSource(SHOWCASE.from); s <= show.fromSource(SHOWCASE.to); s += 12) {
      const q = show.curve.sample(s).position;
      finished.push([q.x, -q.z]);
    }
  }
  const distanceToShowcase = (e: number, n: number) =>
    finished.reduce((a, q) => Math.min(a, Math.hypot(q[0] - e, q[1] - n)), Infinity);

  const prop = (
    kind: PropKind,
    e: number,
    n: number,
    y: number,
    heading: number,
    size: number,
    variant: number,
  ) => {
    const { scenery, origin } = tiles.scenery(e, -n);
    (scenery.props[kind] ??= []).push(
      r3(e - origin.x), r3(y), r3(-n - origin.z), r3(heading), r3(size), variant,
    ); // prettier-ignore
  };

  // Minor streets, drawn as plain strips.
  const drawn: Minor[] = context.streets
    .filter((s) => s.layer === 0 && s.line.length > 1)
    .map((s) => {
      const line = s.line.map(plan);
      const width = STREET_WIDTH[s.kind] ?? p.minorStreetWidth;
      return { kind: s.kind, osm: s.osm, line, width };
    })
    .filter((s) => reach(s.line[0]) < 330);
  const shut = (wider?.closed ?? []).map((s, i): Minor => ({ kind: 'residential', osm: -1e6 - i, line: s.line, width: s.width })); // prettier-ignore
  drawn.push(...shut);
  const minorCorridors = buildCorridors(
    drawn.map((s) => ({
      id: `OSM-WAY-${s.osm}`,
      line: s.line,
      heights: [[0, 0]],
      laneWidth: s.width,
      lanes: [{ index: 1, from: 0, to: 1e6, taperIn: 0, taperOut: 0 }],
      rightLanes: 0.5,
      start: { kind: 'free' },
      end: { kind: 'free' },
    })),
    { shoulderLeft: 0, shoulderRight: 0, edgeGap: 0, lineSmoothing: 2.5, profileSmoothing: 1, settle: 0 }, // prettier-ignore
  );
  const lifts: Record<string, number> = { service: 0.02, residential: 0.028, tertiary: 0.04 };
  compileCorridors(
    drawn.map((s, i) => ({
      corridor: minorCorridors.get(`OSM-WAY-${s.osm}`)!,
      use: 'scenery',
      structure: false,
      surface: s.kind === 'service' ? 'concrete' : 'asphalt',
      lift: (lifts[s.kind] ?? 0.045) + (i % 5) * 0.0015,
      markings: false,
    })),
    tiles,
    { groundElevation: 0, deck: 0, columnSpacing: 1e6, columnWidth: 1, lampSpacing: 0, wallBelow: 1e6, compact: wider !== undefined }, // prettier-ignore
  );
  const streets = new Occupancy();
  for (const c of minorCorridors.values()) streets.add(c, 0.6, 0);
  const minor = [...drawn];
  for (const s of wider?.streets ?? []) {
    minor.push({ kind: s.kind, osm: -s.id, line: [], width: 0 });
    minorCorridors.set(`OSM-WAY-${-s.id}`, s.corridor);
    streets.add(s.corridor, 0.6, 0);
  }
  const free = (e: number, n: number) =>
    roads.at(e, n) === Infinity && streets.at(e, n) === Infinity;
  addAreas(context, tiles, data, plan, wider !== undefined);
  const count: SceneryCount = { mapped: 0, moved: 0, left: 0, invented: 0 };
  const density0 = p.sceneryDensity;
  let filled = 0;
  const built = addBuildings({
    tiles, data, p, structures, prop, isNear, isClose, distanceToShowcase, streets, wider, count,
  }); // prettier-ignore
  // Buildings that no map shows, along the mapped streets (ASM-037).
  if (density0 > 0 && p.infill > 0) {
    const taken = new Occupancy();
    for (const a of context.areas) {
      if (a.kind === 'bare') continue;
      cover(taken, a.line.map(plan));
    }
    for (const c of context.canals) along(taken, c.line.map(plan), c.kind === 'canal' ? 7 : 4);
    for (const r of context.rails) along(taken, r.line.map(plan), r.layer < 2 ? 14 : 6);
    addInfill({
      streets: minor, corridors: minorCorridors, share: p.infill,
      free: (e, n) => (!wider || wider.drive.distance(e, n, 2) > 0.6) && roads.open(e, n) && streets.open(e, n) && built.open(e, n) && taken.open(e, n),
      put: (ring, seed, height, style) => {
        const e = ring.reduce((t, q) => t + q[0], 0) / ring.length;
        const n = ring.reduce((t, q) => t + q[1], 0) / ring.length;
        cover(built, ring);
        const { scenery, origin } = tiles.scenery(e, -n);
        const near = p.facadeDetail > 0 && ring.some((q) => distanceToShowcase(...q) < 50);
        scenery.buildings.push({
          id: `FILL-${++filled}`,
          ring: ring.flatMap((q) => [r3(q[0] - origin.x), r3(-q[1] - origin.z)]),
          height: r3(height), style, seed: r3(seed), known: false, invented: true,
          ...(isNear(e, n) ? { near: true } : {}),
          ...(near ? { detail: true } : {}),
        });
        count.invented++;
        if (!isClose(e, n)) return;
        if (seed > 0.45 && height < 26 && style !== 'house') {
          prop('tank', e + 1, n + 1, height, seed * 6, 0.8 + seed * 0.4, Math.floor(seed * 7) % 2);
        }
        if (style === 'shophouse') addShopSigns(ring, height, seed, streets, prop);
      },
    }); // prettier-ignore
  }
  // Trees: mapped ones first, then green areas and the edges of larger streets.
  const density = p.sceneryDensity;
  const tree = (e: number, n: number) => {
    if (!free(e, n) || built.at(e, n) !== Infinity) return;
    const a = hash(e, n);
    const kind = a < 0.12 ? 'palm' : a < 0.24 ? 'bush' : 'tree';
    const shape = [0, 0, 1, 4, 5, 2, 2, 5, 1, 3, 4, 0][Math.floor(hash(e, 7) * 12)];
    // Beside a road only trees whose crown begins above a car: the wide one hangs to the ground.
    const low = kind === 'tree' && shape >= 4 && wider && wider.drive.distance(e, n, 8) < 7;
    prop(kind, e, n, 0, a * 40, 0.7 + hash(n, e) * 0.65, low ? 0 : shape);
  };
  context.trees.map(plan).forEach(([e, n]) => tree(e, n));
  for (const a of context.areas.filter((x) => x.kind === 'green')) {
    const ring = a.line.map(plan);
    const es = ring.map((q) => q[0]);
    const ns = ring.map((q) => q[1]);
    const step = 9 / Math.sqrt(Math.max(0.05, density));
    for (let e = Math.min(...es); e < Math.max(...es); e += step) {
      for (let n = Math.min(...ns); n < Math.max(...ns); n += step) {
        const q: Plan = [e + hash(e, n, 1) * step * 0.8, n + hash(e, n, 2) * step * 0.8];
        if (density > 0 && distanceOutside(ring, q) === 0 && hash(e, n, 3) < 0.75) tree(...q);
      }
    }
  }
  for (const u of uses.filter((x) => !x.structure && density > 0 && x.street?.edges !== false)) {
    const c = u.corridor;
    for (let s = 10; s < c.curve.length - 5; s += 17 / density) {
      for (const side of [0, 1]) {
        const q = beside(c, s + side * 6, c.paved(s)[side] + (side ? 2.4 : -2.4));
        if (q.y > 0.7) continue;
        if (hash(q.x, q.z) < 0.6) tree(q.x, -q.z);
      }
    }
  }
  let life: Pick<LifeData, 'walks' | 'spots'> = { walks: [], spots: [] };
  const detours = new Occupancy();
  if (density > 0 && p.streetDetail > 0) {
    life = walkways(addStreetLife({ minor, corridors: minorCorridors, tiles, roads, streets, built, distanceToShowcase, distanceToDrive, betweenRoads: (e, n) => wider !== undefined && wider.main.distance(e, n, 8) < 5, detours, prop })); // prettier-ignore
    // The outlines are rastered, so a stool may still end up half in a wall.
    life.spots = life.spots.filter(({ at: [x, , z] }) =>
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].every(([a, b]) => built.open(x + a, b - z)),
    ); // prettier-ignore
  }
  // Tufts and weeds close to the finished stretch, thick in green areas and thin elsewhere.
  if (density > 0 && p.plantDetail > 0) {
    const greens = context.areas
      .filter((x) => x.kind === 'green')
      .map((x) => x.line.map(plan))
      .filter((ring) => ring.some((q) => distanceToShowcase(...q) < 160));
    // Open ground, or ground below a high deck.
    const under0 = (e: number, n: number) => roads.at(e, n) > 5 && streets.open(e, n) && built.open(e, n); // prettier-ignore
    const done = new Set<string>();
    for (const [ce, cn] of finished) {
      for (let de = -62; de <= 62; de += 2.1) {
        for (let dn = -62; dn <= 62; dn += 2.1) {
          const [ie, in_] = [Math.round((ce + de) / 2.1), Math.round((cn + dn) / 2.1)];
          if (done.has(`${ie} ${in_}`)) continue;
          done.add(`${ie} ${in_}`);
          const e = ie * 2.1 + hash(ie, in_, 1) * 2.1;
          const n = in_ * 2.1 + hash(ie, in_, 2) * 2.1;
          if (under0(e, n) && hash(ie, in_, 8) < 0.02) {
            prop('debris', e, n, 0, hash(ie, in_, 5) * 6.3, 0.9 + hash(ie, in_, 6) * 0.9, Math.floor(hash(ie, in_, 9) * 3)); // prettier-ignore
          }
          const lush = greens.some((ring) => distanceOutside(ring, [e, n]) === 0);
          if (hash(ie, in_, 3) > (lush ? 0.6 : 0.07)) continue;
          if (streets.at(e, n) !== Infinity || built.at(e, n) !== Infinity) continue;
          // Nothing grows on a road, and little in the dark below a deck.
          const under = roads.at(e, n);
          if (under < 5 || (under < Infinity && hash(ie, in_, 4) > 0.2)) continue;
          prop('grass', e, n, 0, hash(ie, in_, 5) * 6.3, 0.55 + hash(ie, in_, 6) * 0.8, 0);
        }
      }
    }
  }
  /** On another road that runs beside this one. */
  const inRoad = (e: number, n: number, y = 0) =>
    wider !== undefined && (wider.main.covers(e, n, y) || (y < 1 && wider.drive.covers(e, n, y)));
  addLamps(uses, structures, p, prop, inRoad);
  if (density > 0) {
    addPoles(
      minor,
      minorCorridors,
      tiles,
      (e, n) => roads.at(e, n) === Infinity && !inRoad(e, n),
      distanceToDrive,
      detours,
      prop,
    );
    addBillboards(corridors, free, built, prop);
  }
  addRails(context, tiles, data, p, plan, wider !== undefined, wider ? uses.map((u) => u.corridor) : [], wider); // prettier-ignore
  addFootbridge(corridors.get(longId('0001'))!, prop);
  const ground = uses.filter((u) => u.use === 'scenery' && !u.structure).map((u) => u.corridor);
  return {
    count,
    closed: new Map(
      (wider?.closed ?? []).map((s, i) => [s.id, minorCorridors.get(`OSM-WAY-${-1e6 - i}`)!]),
    ),
    signs: addSigns(corridors, structures, prop),
    life: {
      ...life,
      rides:
        p.streetDetail > 0 && !wider
          ? lifeOf(minor, ground, distanceToDrive, (e, n) => built.open(e, n) && roads.at(e, n) > 4)
          : [],
    },
  };
}

interface Minor {
  kind: string;
  osm: number;
  line: Plan[];
  width: number;
}

/** Lateral offset of a point `out` metres beyond the edge of a street. */
const edgeOf = (c: Corridor, s: number, side: number, out: number): number => {
  const [l, r] = c.paved(s);
  return side < 0 ? l - out : r + out;
};

function contextOf({ city, service }: Wider): Context {
  return {
    streets: service.map((s) => ({ osm: s.osm, kind: 'service', layer: 0, line: s.line })),
    areas: city.areas.map((a) => ({ osm: a.osm, kind: a.kind, line: a.line })),
    canals: city.canals.map((a) => ({ osm: a.osm, kind: a.kind, line: a.line })),
    rails: city.rails.map((a) => ({ osm: a.osm, layer: a.layer, line: a.line })),
    trees: city.trees,
  };
}

/** Marks everything inside an outline. */
function cover(o: Occupancy, ring: Plan[]): void {
  const ns = ring.map((q) => q[1]);
  const [low, high] = [least(ns), -least(ns.map((v) => -v))];
  for (let n = Math.floor(low / CELL) * CELL + CELL / 2; n <= high + CELL; n += CELL) {
    const cuts: number[] = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j];
      const [bx, by] = ring[i];
      if (ay > n !== by > n) cuts.push(ax + ((bx - ax) * (n - ay)) / (by - ay));
    }
    cuts.sort((x, y) => x - y);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      for (let e = cuts[k] - 0.8; e <= cuts[k + 1] + CELL; e += CELL) o.fill(Math.min(e, cuts[k + 1] + 0.8), n); // prettier-ignore
    }
  }
  // Thin outlines may lie between two rows.
  for (let i = 0; i < ring.length; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / CELL) || 1;
    for (let k = 0; k < steps; k++) o.fill(p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps); // prettier-ignore
  }
}

const least = (v: readonly number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);

/** The part of an outline inside a rectangle (Sutherland and Hodgman). */
function within(ring: readonly Plan[], x0: number, y0: number, x1: number, y1: number): Plan[] {
  let out: Plan[] = [...ring];
  for (const [axis, limit, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]] as const) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const [a, b] = [input[i], input[(i + 1) % input.length]];
      const [da, db] = [(a[axis] - limit) * sign, (b[axis] - limit) * sign];
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  } // prettier-ignore
  return out;
}

function along(o: Occupancy, line: Plan[], reach: number): void {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (let d = 0; d <= l; d += CELL) {
      for (let k = -reach; k <= reach; k += CELL) {
        o.fill(a[0] + ((b[0] - a[0]) * d - (b[1] - a[1]) * k) / l, a[1] + ((b[1] - a[1]) * d + (b[0] - a[0]) * k) / l); // prettier-ignore
      }
    }
  }
}

type AddProp = (
  kind: PropKind,
  e: number,
  n: number,
  y: number,
  heading: number,
  size: number,
  variant: number,
) => void;

function addAreas(
  context: Context,
  tiles: TileSet,
  data: SourceData,
  toPlan: (q: readonly number[]) => Plan,
  everywhere: boolean,
): void {
  // prettier-ignore
  for (const a of context.areas) {
    const ring = a.line.map(toPlan).slice(0, -1);
    if (ring.length < 3) continue;
    const box = [least(ring.map((q) => q[0])), least(ring.map((q) => q[1])), -least(ring.map((q) => -q[0])), -least(ring.map((q) => -q[1]))]; // prettier-ignore
    if (everywhere && Math.max(box[2] - box[0], box[3] - box[1]) > 700) {
      // Larger than a sector: cut up, so that each part comes with the sector it lies in.
      const S = SECTOR_SIZE;
      for (let i = Math.floor(box[0] / S); i * S < box[2]; i++) {
        for (let k = Math.floor(box[1] / S); k * S < box[3]; k++) {
          const part = within(ring, i * S, k * S, (i + 1) * S, (k + 1) * S);
          if (part.length < 3) continue;
          const id = sectorId(sectorAt((i + 0.5) * S, -(k + 0.5) * S));
          if (!tiles.tiles.has(id)) continue;
          const { scenery, origin } = tiles.scenery((i + 0.5) * S, -(k + 0.5) * S);
          scenery.areas.push({
            kind: a.kind as AreaKind,
            ring: part.flatMap((q) => [r3(q[0] - origin.x), r3(-q[1] - origin.z)]),
          });
        }
      }
      continue;
    }
    const e = ring.reduce((s, q) => s + q[0], 0) / ring.length;
    const n = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    const { scenery, origin } = tiles.scenery(e, -n);
    scenery.areas.push({
      kind: a.kind as AreaKind,
      ring: ring.flatMap((q) => [r3(q[0] - origin.x), r3(-q[1] - origin.z)]),
    });
  }
  const strip = (line: Plan[], width: number, kind: AreaKind) => {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (!everywhere && distanceOutside(data.boundary, a) > 400) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const o: Plan = [(-(b[1] - a[1]) / l) * (width / 2), ((b[0] - a[0]) / l) * (width / 2)];
      const { scenery, origin } = tiles.scenery(a[0], -a[1]);
      scenery.areas.push({
        kind,
        ring: [
          [a[0] + o[0], a[1] + o[1]],
          [a[0] - o[0], a[1] - o[1]],
          [b[0] - o[0], b[1] - o[1]],
          [b[0] + o[0], b[1] + o[1]],
        ].flatMap((q) => [r3(q[0] - origin.x), r3(-q[1] - origin.z)]),
      });
    }
  };
  for (const c of context.canals) strip(c.line.map(toPlan), c.kind === 'canal' ? 9 : 4, 'water');
  for (const r of context.rails) if (r.layer < 2) strip(r.line.map(toPlan), 3.4, 'track');
}

/** Height and look of a building for which nothing is recorded: a placeholder by outline size. */
export function guessBuilding(
  category: string,
  massing: string,
  area: number,
  seed: number,
  p: WorldParameters,
): { height: number; style: BuildingStyle } {
  const storeys = (n: number) => n * p.storeyHeight + 1;
  if (massing === 'Very tall') return { height: storeys(32 + seed * 10), style: 'apartment' };
  if (massing === 'High-rise') return { height: storeys(18 + seed * 8), style: 'apartment' };
  if (massing === 'Mid-rise') return { height: storeys(7 + seed * 3), style: 'apartment' };
  if (/Office/.test(category)) return { height: storeys(16 + seed * 10), style: 'glass' };
  if (/Hotel/.test(category)) return { height: storeys(8 + seed * 10), style: 'office' };
  if (/high-rise/.test(category)) return { height: storeys(20), style: 'apartment' };
  if (/Industrial|roof|carport/.test(category))
    return { height: 6 + seed * 2, style: 'industrial' };
  if (/Shopping|Commercial/.test(category)) {
    return { height: storeys(4 + seed * 4), style: area > 900 ? 'office' : 'shophouse' };
  }
  if (/Institutional/.test(category)) return { height: storeys(4 + seed * 4), style: 'office' };
  const scale = p.buildingHeight / 9.5;
  if (area < 45) return { height: (3.6 + seed * 3) * scale, style: 'house' };
  if (area < 140) {
    const n = 2 + Math.floor(seed * 2.6);
    return { height: storeys(n) * scale, style: seed > 0.45 ? 'shophouse' : 'house' };
  }
  if (area < 700) {
    return { height: storeys(3 + Math.floor(seed * 3)) * scale, style: 'shophouse' };
  }
  if (area < 2500) return { height: storeys(4 + seed * 3) * scale, style: 'apartment' };
  return { height: storeys(3 + seed * 3) * scale, style: seed > 0.5 ? 'office' : 'industrial' };
}

const STYLE: [RegExp, BuildingStyle][] = [
  [/Office/, 'glass'],
  [/Hotel|Institutional|Shopping|Parking/, 'office'],
  [/high-rise|mid-rise/, 'apartment'],
  [/Industrial|roof/, 'industrial'],
];

function addBuildings(o: {
  tiles: TileSet;
  data: SourceData;
  p: WorldParameters;
  structures: Occupancy;
  prop: AddProp;
  isNear: (e: number, n: number) => boolean;
  isClose: (e: number, n: number) => boolean;
  distanceToShowcase: (e: number, n: number) => number;
  streets: Occupancy;
  wider?: Wider;
  count: SceneryCount;
}): Occupancy {
  const { tiles, p, structures, prop } = o;
  const { features } = readJson<{ features: BuildingFeature[] }>(
    'references/buildings/BKK-DDM-BUILDINGS.geojson',
  );
  const { buildings } = readJson<Metadata>('references/buildings/BKK-DDM-BUILDING-METADATA.json');
  const covered = new Occupancy();
  const recorded = features.map((f) => ({ ...f, known: buildings[f.id]?.height?.value ?? null, plan: null as Plan[] | null })); // prettier-ignore
  const all = [...recorded, ...mappedBuildings(o.wider, p)];
  for (const [index, f] of all.entries()) {
    const { known } = f;
    let ring: Plan[];
    if (f.plan) ring = f.plan;
    else if (f.geometry.type === 'Point') {
      // Skyline towers are mapped as points; a square stands in for the outline.
      const [e, n] = toPlan(f.geometry.coordinates);
      const h = Math.sqrt(f.properties.footprint ?? 900) / 2;
      ring = [[e - h, n - h], [e + h, n - h], [e + h, n + h], [e - h, n + h]]; // prettier-ignore
    } else ring = f.geometry.coordinates[0].slice(0, -1).map(toPlan);
    if (ring.length < 3) continue;
    let area = 0;
    let e = 0;
    let n = 0;
    ring.forEach((q, i) => {
      const w = ring[(i + 1) % ring.length];
      area += (q[0] * w[1] - w[0] * q[1]) / 2;
      e += q[0] / ring.length;
      n += q[1] / ring.length;
    });
    if (area < 0) ring.reverse();
    area = Math.abs(area);
    if (area < 9) continue;
    // The researched buildings come first; the same outline is in the wider file as well.
    if (index >= recorded.length && !covered.open(e, n)) continue;
    if (o.wider) {
      const held = standBack(ring, o.wider.drive);
      if (!held) {
        o.count.left++;
        continue;
      }
      if (held !== ring) o.count.moved++;
      ring = held;
    }
    o.count.mapped++;
    const seed = hash(e, n);
    const guess = guessBuilding(f.properties.category, f.properties.massing, area, seed, p);
    let height = known ?? guess.height;
    const style = known
      ? (STYLE.find(([re]) => re.test(f.properties.category))?.[1] ??
        (known > 24 ? 'apartment' : guess.style))
      : guess.style;

    // Keep clear of the elevated roads: lower what fits below a deck, leave out what does not.
    let under = Infinity;
    const inside: Plan[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / CELL) || 1;
      for (let k = 0; k < steps; k++) {
        inside.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
      }
    }
    const es = ring.map((q) => q[0]);
    const ns = ring.map((q) => q[1]);
    for (let x = Math.min(...es) + 1; x < Math.max(...es); x += CELL) {
      for (let y = Math.min(...ns) + 1; y < Math.max(...ns); y += CELL) {
        if (distanceOutside(ring, [x, y]) === 0) inside.push([x, y]);
      }
    }
    for (const q of inside) under = Math.min(under, structures.at(...q));
    if (height > under - 1) {
      if (known || under < 4.5) continue;
      height = under - 1.2;
    }
    for (const q of inside) covered.fill(...q);
    const { scenery, origin } = tiles.scenery(e, -n);
    scenery.buildings.push({
      id: f.id,
      ring: ring.flatMap((q) => [r3(q[0] - origin.x), r3(-q[1] - origin.z)]),
      height: r3(height),
      style,
      seed: r3(seed),
      known: known !== null,
      ...(o.isNear(e, n) ? { near: true } : {}),
      ...(p.facadeDetail > 0 && ring.some((q) => o.distanceToShowcase(...q) < SHOWCASE.buildings)
        ? { detail: true }
        : {}),
    });

    if (p.sceneryDensity > 0 && height < 26 && area > 40 && o.isClose(e, n)) {
      if (seed > 0.35) {
        const q = inside[inside.length - 1];
        prop('tank', q[0], q[1], height, seed * 6, 0.8 + seed * 0.5, Math.floor(seed * 7) % 2);
      }
      if (style === 'shophouse') addShopSigns(ring, height, seed, o.streets, prop);
    }
  }
  return covered;
}

/** What the kinds of the wider file are called in the records of the core. */
const CATEGORY: Record<string, string> = {
  roof: 'roof', industrial: 'Industrial', office: 'Office', shop: 'Commercial', hotel: 'Hotel',
  flat: 'mid-rise', house: 'House', holy: 'Institutional', unknown: 'Unknown',
}; // prettier-ignore

function mappedBuildings(wider: Wider | undefined, p: WorldParameters) {
  return (wider?.city.buildings ?? []).map((b) => {
    const known = b.height > 2 ? b.height : b.storeys > 0 ? b.storeys * p.storeyHeight + 1 : null;
    // The file leaves out the last point, which is the first one again.
    const { ring } = b;
    return {
      id: `OSM-${b.id < 0 ? 'R' : 'W'}${Math.abs(b.id)}`,
      // An office tower only where the map says so; most outlines with that tag are low.
      properties: { category: b.kind === 'office' ? 'Institutional' : CATEGORY[b.kind], massing: '', footprint: null, zone: '' }, // prettier-ignore
      geometry: { type: 'Polygon' as const, coordinates: [] as number[][][] },
      known,
      plan: ring,
    };
  });
}

/** Moves the corners of an outline off the roads. The same outline when it was clear already. */
function standBack(ring: Plan[], roads: RoadField): Plan[] | null {
  const GAP = 0.55;
  if (ring.every((q) => roads.distance(q[0], q[1], 2) > GAP) && clearSides(ring, roads))
    return ring;
  let out: Plan[] = ring;
  for (let round = 0; round < 2; round++) {
    const next: Plan[] = [];
    for (const q of out) {
      const r = roads.clear(q, GAP + 0.1);
      if (!r || Math.hypot(r[0] - q[0], r[1] - q[1]) > 5) return null;
      next.push(r);
    }
    out = next;
    if (clearSides(out, roads)) return areaOf(out) > 0.55 * Math.abs(areaOf(ring)) ? out : null;
    // Long walls get a corner in the middle, which can then move as well.
    out = out.flatMap((q, i): Plan[] => {
      const b = out[(i + 1) % out.length];
      return Math.hypot(b[0] - q[0], b[1] - q[1]) > 6 ? [q, [(q[0] + b[0]) / 2, (q[1] + b[1]) / 2]] : [q]; // prettier-ignore
    });
  }
  return null;
}

const areaOf = (ring: Plan[]) => Math.abs(ring.reduce((s, q, i) => { const w = ring[(i + 1) % ring.length]; return s + (q[0] * w[1] - w[0] * q[1]) / 2; }, 0)); // prettier-ignore

function clearSides(ring: Plan[], roads: RoadField): boolean {
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5);
    for (let k = 0; k < n; k++) {
      if (roads.distance(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 1) <= 0.1) return false; // prettier-ignore
    }
    return true;
  });
}

/** Hanging boards on walls that face a street. */
function addShopSigns(
  ring: Plan[],
  height: number,
  seed: number,
  streets: Occupancy,
  prop: AddProp,
): void {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 3.5) continue;
    const out: Plan = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    for (let d = 2; d < l - 1; d += 4.2) {
      const q: Plan = [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l];
      const open = [2.5, 4.5, 6.5].some(
        (k) => streets.at(q[0] + out[0] * k, q[1] + out[1] * k) !== Infinity,
      );
      if (!open || hash(q[0], q[1], seed) > 0.6) continue;
      const v = Math.floor(hash(q[1], q[0]) * 12);
      const y = Math.min(height - 1.2, 3.4 + hash(q[0], 5) * 2.4);
      prop('sign', q[0], q[1], y, Math.atan2(out[0], out[1]), 0.8 + hash(q[1], 3) * 0.7, v);
    }
  }
}

function addLamps(
  uses: CorridorUse[],
  structures: Occupancy,
  p: WorldParameters,
  prop: AddProp,
  inRoad: (e: number, n: number, y: number) => boolean,
): void {
  for (const { corridor: c, structure: whole, street } of uses) {
    if (street && !street.edges) continue;
    const holes = [...c.openings];
    for (let s = p.lampSpacing / 2; s < c.curve.length; s += p.lampSpacing) {
      if (holes.some((h) => s > h.from - 2 && s < h.to + 2)) continue;
      if (c.id === PLAZA.road && s > PLAZA.booths - 60 && s < PLAZA.booths + 40) continue;
      const structure = whole || c.curve.sample(s).position.y > 0.7;
      const q = beside(c, s, c.paved(s)[0] - (structure ? 0.18 : 1));
      if (inRoad(q.x, -q.z, q.y)) continue;
      const base = structure ? q.y + 0.9 : 0;
      const head = beside(c, s, c.paved(s)[0] + 2);
      const top = base + p.lampHeight;
      if ([q, head].some((w) => structures.pierces(w.x, -w.z, base + 1.5, top))) continue;
      prop('lamp', q.x, -q.z, base, q.heading, p.lampHeight / 10, structure ? 0 : 1); // prettier-ignore
    }
  }
}

/**
 * Footways, yard walls and what stands on them along the streets beside the finished stretch.
 * Mapped are only the streets; all of this is spread by rule (ASM-034).
 */
function addStreetLife(o: {
  minor: Minor[];
  corridors: Map<string, Corridor>;
  tiles: TileSet;
  roads: Occupancy;
  streets: Occupancy;
  built: Occupancy;
  distanceToShowcase: (e: number, n: number) => number;
  distanceToDrive: (e: number, n: number) => number;
  betweenRoads: (e: number, n: number) => boolean;
  detours: Occupancy;
  prop: AddProp;
}): Side[] {
  const { tiles, prop } = o;
  const sides: Side[] = [];
  const WIDTH = 1.5;
  const HEIGHT = 0.14;
  const open = (q: { x: number; z: number }) =>
    o.roads.at(q.x, -q.z) === Infinity && o.built.at(q.x, -q.z) === Infinity;
  const flush = (
    line: { x: number; z: number }[],
    kind: 'footway' | 'yard-wall',
    width: number,
    height: number,
  ) => {
    if (line.length > 1) {
      const middle = line[Math.floor(line.length / 2)];
      const { scenery, origin } = tiles.scenery(middle.x, middle.z);
      (scenery.strips ??= []).push({
        kind,
        width,
        height,
        path: line.flatMap((q) => [r3(q.x - origin.x), 0, r3(q.z - origin.z)]),
      });
    }
    line.length = 0;
  };
  for (const m of o.minor) {
    if (m.kind === 'service') continue;
    const c = o.corridors.get(`OSM-WAY-${m.osm}`)!;
    for (const side of [-1, 1]) {
      // Many side streets have no footway; which of them is not mapped (ASM-034).
      if (m.osm < 0 && m.kind === 'residential' && hash(m.osm % 9973, side, 77) > 0.3) continue;
      const edge = 0;
      const walk: { x: number; z: number }[] = [];
      const wall: { x: number; z: number }[] = [];
      let last = 0;
      const row: Side = { osm: m.osm, side, edge, steps: [], spots: [] };
      sides.push(row);
      const at = (s: number, lateral: number) => beside(c, s, edgeOf(c, s, side, lateral));
      for (let s = 3; s < c.curve.length - 3; s += 3) {
        const q = beside(c, s, edgeOf(c, s, side, 0.25 + WIDTH / 2));
        const near = o.distanceToShowcase(q.x, -q.z) < SHOWCASE.streets || (m.osm < 0 && q.y < 0.3) || o.distanceToDrive(q.x, -q.z) < 85; // prettier-ignore
        const outer = beside(c, s, edgeOf(c, s, side, WIDTH));
        // Streets already count half a metre more than they are wide.
        const crossing = o.streets.at(outer.x, -outer.z) !== Infinity;
        // No footway between the two directions of a divided road.
        const beyond = m.osm < 0 && m.kind !== 'residential' ? beside(c, s, edgeOf(c, s, side, 7)) : null; // prettier-ignore
        const middle = beyond !== null && o.betweenRoads(beyond.x, -beyond.z);
        const step: Side['steps'][number] = { s, kind: !near || middle || !open(q) ? 'block' : crossing ? 'cross' : 'walk', lateral: 1.12, at }; // prettier-ignore
        row.steps.push(step);
        if (step.kind !== 'walk') {
          flush(walk, 'footway', WIDTH, HEIGHT);
          flush(wall, 'yard-wall', 0.12, 1.9);
          continue;
        }
        walk.push(q);
        // Leaves, grit and rubbish collect along the kerb.
        if (hash(q.x, 41) < 0.34) {
          const spot = beside(
            c,
            s + hash(q.z, 43) * 2,
            edgeOf(c, s, side, -0.12 - hash(q.x, 44) * 0.3),
          );
          prop('debris', spot.x, -spot.z, 0.05, hash(q.x, 42) * 6.3, 0.8 + hash(q.z, 45) * 0.5, Math.floor(hash(q.z, 46) * 3)); // prettier-ignore
        }
        const yard = beside(c, s, edgeOf(c, s, side, WIDTH + 0.45));
        const deeper = beside(c, s, edgeOf(c, s, side, WIDTH + 3));
        const walled = hash(Math.floor(s / 27), m.osm % 1e4, side) < 0.55;
        if (walled && open(yard) && open(deeper)) wall.push(yard);
        else flush(wall, 'yard-wall', 0.12, 1.9);
        if (s - last < 6) continue;
        const h = hash(q.x, q.z, 11);
        const away = q.heading + (side > 0 ? 0 : Math.PI);
        const place = (kind: PropKind, spot: { x: number; z: number }, turn: number, variant = 0) =>
          prop(kind, spot.x, -spot.z, HEIGHT, turn, 0.95 + hash(spot.x) * 0.1, variant);
        if (h < 0.16) {
          // Motorcycles stand side by side, across the kerb.
          const count = 2 + Math.floor(hash(q.z, 3) * 4);
          for (let k = 0; k < count && s + k * 0.75 < c.curve.length - 3; k++) {
            const spot = beside(c, s + k * 0.75, edgeOf(c, s, side, 0.95));
            place('motorcycle', spot, away - Math.PI / 2 + hash(spot.x, 4) * 0.25, Math.floor(hash(spot.z, 5) * 16)); // prettier-ignore
          }
          last = s + 3;
          row.spots.push({ s: s - 1.6, lateral: 0.4, turn: 'street', kind: hash(q.x, 21) < 0.5 ? 'stand' : 'phone' }); // prettier-ignore
          detour(row, s - 1.5, s + count * 0.75 + 1.5, -0.6);
        } else if (h < 0.23) {
          place('stall', beside(c, s, edgeOf(c, s, side, 1.05)), away + Math.PI / 2);
          last = s + 4;
          // Local axes of the cart: the cook stands behind it, guests sit in front.
          row.spots.push({ s, lateral: 1.05, turn: 'cook', kind: 'cook' });
          for (const [k, seat] of [-1.1, 1.25].entries()) {
            if (hash(q.x, q.z, 31 + k) < 0.6) row.spots.push({ s, lateral: 1.05, turn: 'guest', kind: 'sit', across: seat }); // prettier-ignore
          }
          detour(row, s - 3.4, s + 3.4, -0.65);
        } else if (h < 0.4) {
          for (let k = 0; k < 3; k++) place('planter', beside(c, s + k * 0.7, edgeOf(c, s, side, WIDTH - 0.05)), h * 40 + k); // prettier-ignore
          last = s;
          detour(row, s - 1, s + 2.4, 0.72);
        } else if (h < 0.46) {
          place('bin', beside(c, s, edgeOf(c, s, side, 0.55)), away);
          last = s;
          detour(row, s - 1, s + 1, 1.2);
        } else if (h < 0.475 && open(deeper)) {
          prop('shrine', deeper.x, -deeper.z, 0, away - Math.PI / 2, 1, 0);
          last = s + 6;
        } else if (h > 0.9) {
          const kinds = ['stand', 'phone', 'wait'] as const;
          const k = Math.floor(hash(q.z, 23) * 3);
          row.spots.push({ s, lateral: 0.36, turn: k === 2 ? 'street' : hash(q.x, 25) < 0.5 ? 'along' : 'house', kind: kinds[k] }); // prettier-ignore
          if (hash(q.x, 27) < 0.4) row.spots.push({ s: s + 0.75, lateral: 0.36, turn: 'back', kind: 'stand' }); // prettier-ignore
        }
      }
      flush(walk, 'footway', WIDTH, HEIGHT);
      flush(wall, 'yard-wall', 0.12, 1.9);
    }
  }
  for (const r of sides) {
    for (const t of r.steps) {
      const aside = r.detours?.find((d) => t.s >= d.from && t.s <= d.to);
      if (aside) t.lateral = aside.lateral;
      if (t.lateral < 0) o.detours.fill(t.at(t.s, t.lateral).x, -t.at(t.s, t.lateral).z);
    }
  }
  return sides;
}

/** Moves the walking line aside for a stretch; steps still to come take it over as well. */
function detour(row: Side, from: number, to: number, lateral: number): void {
  row.detours ??= [];
  row.detours.push({ from, to, lateral });
}

function addPoles(
  minor: Minor[],
  corridors: Map<string, Corridor>,
  tiles: TileSet,
  free: (e: number, n: number) => boolean,
  distanceToDrive: (e: number, n: number) => number,
  detours: Occupancy,
  prop: AddProp,
): void {
  for (const m of minor) {
    const c = corridors.get(`OSM-WAY-${m.osm}`)!;
    if (c.curve.length < 45) continue;
    const middle = c.curve.sample(c.curve.length / 2).position;
    const own = m.osm < 0 && m.osm > -1e6;
    if (!own && distanceToDrive(middle.x, -middle.z) > (m.osm < 0 ? 100 : 480)) continue;
    if (m.kind !== 'service') {
      let last: { x: number; z: number } | null = null;
      for (let s = 6; s < c.curve.length - 4; s += 32) {
        const q = beside(c, s, edgeOf(c, s, -1, 0.7));
        if (!free(q.x, -q.z) || q.y > 0.3) {
          last = null;
          continue;
        }
        prop('pole', q.x, -q.z, 0, q.heading, 1, Math.floor(hash(q.x, q.z) * 3));
        if (last) {
          const { scenery, origin } = tiles.scenery(last.x, last.z);
          scenery.cables.push(
            r3(last.x - origin.x), 8.1, r3(last.z - origin.z),
            r3(q.x - origin.x), 8.1, r3(q.z - origin.z), 0.55 + hash(q.x) * 0.5,
          ); // prettier-ignore
        }
        last = { x: q.x, z: q.z };
      }
    }
    // Parked cars at the kerb, but not where cars have to pass each other.
    if (own && m.kind !== 'tertiary') continue;
    for (let s = 12; s < c.curve.length - 8; s += 7.5) {
      if (hash(middle.x, s) > 0.13) continue;
      const q = beside(c, s, edgeOf(c, s, -1, -0.95));
      // People who step off the footway need this place.
      if ([-3, 0, 3].some((d) => !detours.open(beside(c, s + d, edgeOf(c, s, -1, -0.95)).x, -beside(c, s + d, edgeOf(c, s, -1, -0.95)).z))) continue; // prettier-ignore
      prop('car', q.x, -q.z, 0.04, q.heading, 1, Math.floor(hash(q.x, s) * 16));
    }
  }
}

/** Large boards beside the expressway. Places and contents are invented. */
function addBillboards(
  corridors: Map<string, Corridor>,
  free: (e: number, n: number) => boolean,
  built: Occupancy,
  prop: AddProp,
): void {
  let v = 0;
  for (const [short, step] of [
    ['0001', 330],
    ['0002', 410],
    ['0005', 380],
    ['0006', 360],
  ] as const) {
    const c = corridors.get(longId(short))!;
    for (let s = 170; s < c.curve.length - 60; s += step) {
      for (const away of [15, 19, 24, 30]) {
        const q = beside(c, s, c.paved(s)[0] - away);
        const clear = [[0, 0], [3, 3], [-3, 3], [3, -3], [-3, -3]].every(
          ([a, b]) => free(q.x + a, -q.z + b) && built.at(q.x + a, -q.z + b) === Infinity,
        ); // prettier-ignore
        if (!clear) continue;
        prop('billboard', q.x, -q.z, Math.max(9, q.y + 5), q.heading, 1, v++ % 8);
        break;
      }
    }
  }
}

/** No steeper than trains can climb; the lower neighbour is lifted. */
function climb(rows: [number, number][]): void {
  for (const dir of [1, -1]) {
    for (let k = 1; k < rows.length; k++) {
      const i = dir > 0 ? k : rows.length - 1 - k;
      const j = i - dir;
      rows[i][1] = Math.max(rows[i][1], rows[j][1] - Math.abs(rows[i][0] - rows[j][0]) * 0.035);
    }
  }
}

/** Railways pass over every road below them, with room for a deck and a train between. */
function railHeights(line: Plan[], usual: number, wider?: Wider): [number, number][] {
  if (!wider) return [[0, usual]];
  const STEP = 10;
  const rows: [number, number][] = [];
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 0; d < l; d += STEP) {
      const top = wider.main.highest(a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l, 6); // prettier-ignore
      rows.push([s + d, Math.max(usual, top !== null && top > 3 ? top + 7.6 : 0)]);
    }
    s += l;
  }
  climb(rows);
  return rows.length > 0 ? rows : [[0, usual]];
}

/** The elevated airport railway: mapped line, assumed height (ASM-020). */
function addRails(
  context: Context,
  tiles: TileSet,
  data: SourceData,
  p: WorldParameters,
  toPlan: (q: readonly number[]) => Plan,
  everywhere: boolean,
  around: Corridor[],
  wider?: Wider,
): void {
  const lines = context.rails.filter((r) => r.layer >= 2 && r.line.length > 1);
  const specs = lines
    .map((r) => ({ id: `OSM-RAIL-${r.osm}`, line: r.line.map(toPlan) }))
    .filter((r) => everywhere || r.line.some((q) => distanceOutside(data.boundary, q) < 300))
    .map((r) => ({
      ...r,
      heights: railHeights(r.line, 8.1 + p.railDeckAbove, wider),
      laneWidth: 4.4,
      lanes: [{ index: 1, from: 0, to: 1e6, taperIn: 0, taperOut: 0 }],
      rightLanes: 0.5,
      start: { kind: 'free' as const },
      end: { kind: 'free' as const },
    }));
  // Mapped pieces of one line meet at one height.
  for (let round = 0; wider && round < 12; round++) {
    const ends = new Map<string, number>();
    const at = (q: Plan) => `${Math.round(q[0])},${Math.round(q[1])}`;
    const each = (f: (key: string, row: [number, number]) => void) => {
      for (const { line, heights } of specs) {
        f(at(line[0]), heights[0]);
        f(at(line[line.length - 1]), heights[heights.length - 1]);
      }
    };
    each((k, row) => ends.set(k, Math.max(ends.get(k) ?? 0, row[1])));
    each((k, row) => (row[1] = ends.get(k)!));
    specs.forEach((q) => climb(q.heights));
  }
  const corridors = buildCorridors(specs, {
    shoulderLeft: 0.2, shoulderRight: 0.2, edgeGap: 0, lineSmoothing: 10, profileSmoothing: 5, settle: 0,
  }); // prettier-ignore
  compileCorridors(
    [...corridors.values()].map((corridor) => ({
      corridor,
      use: 'scenery',
      structure: true,
      surface: 'concrete',
      lift: 0,
      markings: false,
    })),
    tiles,
    { groundElevation: p.groundLevel, deck: p.deckDepth, columnSpacing: 30, columnWidth: 1.7, lampSpacing: 0, wallBelow: 4, around }, // prettier-ignore
  );
}

function addFootbridge(c: Corridor, prop: AddProp): void {
  const [e, n] = toPlan([100.5519418, 13.7708295]);
  const s = stationOn(
    c.curve.points.map((q) => [q.x, -q.z] as const),
    [e, n],
  ).station;
  const q = beside(c, s, 0);
  prop('footbridge', e, n, 0, q.heading, 88, 0);
}

/** Direction boards. Wording follows the confirmed movements; design and places are the game's. */
function addSigns(
  corridors: Map<string, Corridor>,
  structures: Occupancy,
  prop: AddProp,
): string[][] {
  const boards: [road: string, joint: string | number, text: string[]][] = [
    ['0002', '0021', ['ทางพิเศษศรีรัช', 'Si Rat Expressway', 'Phaya Thai', 'left']],
    ['0002', 760, ['ดินแดง', 'Din Daeng', 'Vibhavadi Rangsit', 'ahead']],
    ['0002', '0018', ['ดินแดง', 'Din Daeng', 'Vibhavadi Rangsit', 'ahead']],
    ['0001', 860, ['เพลินจิต', 'Phloen Chit', 'Chaloem Mahanakhon', 'ahead']],
    ['0001', 330, ['ด่านเก็บค่าผ่านทาง', 'Toll Plaza', '250 m', 'ahead']],
    ['0001', '0019', ['เพลินจิต', 'Phloen Chit', 'Chaloem Mahanakhon', 'ahead']],
    ['0005', '0014', ['ดินแดง  เพลินจิต', 'Din Daeng  Phloen Chit', 'Chaloem Mahanakhon', 'left']],
    ['0005', 960, ['อโศก  พระราม 9', 'Asok  Rama IX', 'Si Rat', 'ahead']],
    ['0006', '0022', ['ดินแดง  เพลินจิต', 'Din Daeng  Phloen Chit', 'Chaloem Mahanakhon', 'left']],
    ['0006', 900, ['พญาไท', 'Phaya Thai', 'Si Rat', 'ahead']],
    ['0020', 110, ['ดินแดง', 'Din Daeng', 'Right 2 lanes', 'split']],
    ['0015', 60, ['พญาไท', 'Phaya Thai', 'Keep left: right lanes closed', 'left']],
  ];
  boards.forEach(([road, joint, text], i) => {
    const c = corridors.get(longId(road))!;
    let s =
      typeof joint === 'number'
        ? c.fromSource(joint)
        : (c.openings.find((o) => shortId(o.road) === joint)?.from ?? 200) - 95;
    // Move back until no deck is in the way of the frame.
    for (let k = 0; k < 12; k++) {
      const hit = [0, 0.25, 0.5, 0.75, 1].some((t) => {
        const [l, r] = c.paved(s);
        const w = beside(c, s, l + (r - l) * t);
        return structures.pierces(w.x, -w.z, w.y + 1, w.y + 9);
      });
      if (!hit) break;
      s -= 12;
    }
    const [l, r] = c.paved(s);
    const q = beside(c, s, (l + r) / 2);
    prop('gantry', q.x, -q.z, q.y, q.heading, r - l + 0.9, i);
    text.push(road);
  });
  return boards.map((b) => b[2]);
}
