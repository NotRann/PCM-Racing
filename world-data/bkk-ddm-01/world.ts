import {
  TileSet,
  compileCorridors,
  crossings,
  padTiles,
  type Conflict,
  type CorridorUse,
} from '../../src/roads/compileCorridors';
import { buildCorridors, table, type Corridor, type CorridorSpec } from '../../src/roads/corridor';
import type { TrafficLane, TrafficNetwork } from '../../src/traffic/network';
import { ASSUMPTIONS } from '../../src/world/data/assumptions/assumption-registry';
import type { EvidenceStatus, Evidenced } from '../../src/world/data/assumptions/assumption-schema';
import type { RoadEvidence, WorldEvidence } from '../../src/world/data/assumptions/world-evidence';
import {
  assumptionIdOf,
  worldParameters,
  type WorldParameters,
} from '../../src/world/data/assumptions/world-parameters';
import type { SectorId } from '../../src/world/sectorGrid';
import { SECTOR_SIZE, parseSectorId, sectorOrigin } from '../../src/world/sectorGrid';
import {
  WORLD_FORMAT_VERSION,
  type SectorTile,
  type SpawnPoint,
  type WallKind,
  type WorldManifest,
} from '../../src/world/worldFormat';
import { LEFT_OUT, MAIN_ROADS, PLAZA, corridorSpec, longId, shortId, COURSES } from './roads';
import { backdrop } from './infill';
import type { LifeData } from './life';
import type { RoadMap } from '../../src/navigation/roadMap';
import { coreUse, expand, finish, roadMap, widerSpawns, type Expansion } from './expansion';
import { openParapets } from './expansion/surface';
import { addScenery, type SceneryCount } from './scenery';
import { loadSources, readJson, type SourceData } from './sources';

export const WORLD_ID = 'bkk-ddm-01';
const REVIEWED = '2026-12-29';

export interface BangkokWorld {
  manifest: WorldManifest;
  tiles: Map<SectorId, SectorTile>;
  traffic: TrafficNetwork;
  evidence: WorldEvidence;
  life: LifeData;
  /** BACKDROP_STRIDE numbers for each block. */
  backdrop: number[];
  /** For tests and reports. */
  corridors: Map<string, Corridor>;
  crossings: Conflict[];
  /** Metres added to or taken from the estimate to keep decks apart, by road. */
  heightChanges: Map<string, number>;
  /** The wider network, unless the build left it out. */
  expansion: Expansion | null;
  map: RoadMap | null;
  scenery: SceneryCount;
}

/** Middle and reach of the blocks on the horizon, metres. */
const WIDE_HORIZON: [[number, number], number] = [[1900, -830], 11500];
const NARROW_HORIZON: [[number, number], number] = [[0, 0], 6400];

const structural = (id: string, role: string) => role === 'expressway' || role === 'ramp' || shortId(id) in MAIN_ROADS; // prettier-ignore

/** Street vehicles stay off every lane the player and the traffic use, except far below or above. */
function meetsLanes(path: number[], { lanes }: TrafficNetwork): boolean {
  for (let i = 0; i < path.length; i += 3) {
    const [ax, y, az] = path.slice(i, i + 3);
    const j = (i + 3) % path.length;
    const steps = Math.ceil(Math.hypot(path[j] - ax, path[j + 2] - az) / 2) || 1;
    for (let k = 0; k < steps; k++) {
      const x = ax + ((path[j] - ax) * k) / steps;
      const z = az + ((path[j + 2] - az) * k) / steps;
      for (const { points: p } of lanes) {
        for (let q = 0; q < p.length; q += 3) {
          if (Math.abs(p[q] - x) < 3 && Math.abs(p[q + 2] - z) < 3 && Math.abs(p[q + 1] - y) < 3) return true;
        }
      }
    }
  }
  return false;
} // prettier-ignore

/** `wide`: with the network of the streets around the researched core. */
export function buildBangkokWorld(
  overrides: Partial<WorldParameters> = {},
  { wide = false }: { wide?: boolean } = {},
): BangkokWorld {
  const p = worldParameters(overrides);
  const data = loadSources();
  const specs = [...data.roads.values()]
    .filter((r) => !LEFT_OUT.includes(shortId(r.id)))
    .map((r) => corridorSpec(r, data.roads, p));
  const { corridors, found, changes } = separate(specs, p);

  const expansion = wide ? expand(data, corridors, (open) => trafficNetwork(corridors, p, open).lanes, p) : null; // prettier-ignore
  const coreUses = [...corridors.values()].map((corridor, i): CorridorUse => {
    const { role } = data.records.get(corridor.id)!;
    const isStructure = structural(corridor.id, role);
    return {
      corridor,
      use: MAIN_ROADS[shortId(corridor.id)]?.use ?? (role === 'ramp' ? 'closed' : 'scenery'),
      structure: isStructure || corridor.spec.heights.some((h) => h[1] > 1.2),
      surface: 'asphalt',
      lift: isStructure ? 0.12 : 0.05 + (i % 9) * 0.004,
      markings: true,
    };
  });
  const uses = expansion
    ? [...coreUses.flatMap((u) => coreUse(u, expansion) ?? []), ...expansion.uses]
    : coreUses;
  if (expansion) openParapets(uses, [...expansion.coreLanes, ...expansion.lanes.lanes], expansion.net); // prettier-ignore
  const tiles = new TileSet(p.groundLevel);
  compileCorridors(uses, tiles, {
    groundElevation: p.groundLevel,
    deck: p.deckDepth,
    columnSpacing: p.columnSpacing,
    columnWidth: p.columnWidth,
    lampSpacing: p.lampSpacing,
    wallBelow: 4,
    compact: expansion !== null,
  });
  addClosures(corridors, tiles, p, expansion?.open ?? new Set());
  addPlaza(corridors.get(PLAZA.road)!, tiles, p);
  const { signs, life, count, closed } = addScenery({ corridors, uses, tiles, data, p, wider: expansion?.wider }); // prettier-ignore
  if (expansion) finish(expansion, tiles, closed, life);
  padTiles(tiles);

  const sorted = [...tiles.tiles.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  // The lanes of the wider world lie in the tiles.
  const traffic = expansion ? { worldId: WORLD_ID, lanes: expansion.coreLanes } : trafficNetwork(corridors, p); // prettier-ignore
  life.rides = life.rides.filter((r) => !meetsLanes(r.path, traffic));
  const manifest: WorldManifest = {
    formatVersion: WORLD_FORMAT_VERSION,
    worldId: WORLD_ID,
    title: expansion ? 'Bangkok: inner districts around Makkasan' : 'Bangkok Prototype 01: Din Daeng to Makkasan', // prettier-ignore
    geographicStatus: 'unverified',
    notice: expansion
      ? 'Road lines and connections from OpenStreetMap; lanes from the map, from videos or by rule; heights by rule. Widths, columns, building fronts, street furniture and signal times are assumptions. A part of central Bangkok. Not a survey, not for navigation.'
      : 'Road lines from OpenStreetMap, lanes read from videos, heights estimated. Widths, columns, buildings and street furniture are assumptions. Not a survey, not for navigation.',
    attribution: ['© OpenStreetMap contributors, ODbL 1.0'],
    sectorSize: SECTOR_SIZE,
    sectors: sorted.map((t) => ({ id: t.id, bytes: JSON.stringify(t).length })),
    spawns: [...spawns(corridors), ...(expansion ? widerSpawns(expansion) : [])],
    courses: COURSES,
    evidence: 'evidence.json',
    traffic: 'traffic.json',
    life: 'life.json',
    backdrop: 'backdrop.json',
    ...(expansion && { map: 'network.json' }),
    signs,
  };
  return {
    manifest,
    tiles: new Map(sorted.map((t) => [t.id, t])),
    traffic,
    life,
    backdrop:
      p.backdrop > 0
        ? backdrop(recordedTowers(tiles), ...(expansion ? WIDE_HORIZON : NARROW_HORIZON))
        : [],
    evidence: evidence(data, coreUses, found, changes, p),
    corridors,
    crossings: found,
    heightChanges: changes,
    expansion,
    map: expansion && roadMap(expansion, corridors),
    scenery: count,
  };
}

/** Tall buildings whose height is recorded, so that they stay in view from far away. */
function recordedTowers(tiles: TileSet) {
  return [...tiles.tiles.values()].flatMap((t) => {
    const origin = sectorOrigin(parseSectorId(t.id));
    return (t.scenery?.buildings ?? [])
      .filter((b) => b.known && b.height > 40)
      .map((b) => {
        const xs = b.ring.filter((_, i) => i % 2 === 0);
        const zs = b.ring.filter((_, i) => i % 2 === 1);
        const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
        const size = (v: number[]) => Math.max(...v) - Math.min(...v);
        return {
          e: mid(xs) + origin.x,
          n: -(mid(zs) + origin.z),
          width: Math.min(60, Math.sqrt(size(xs) * size(zs)) * 0.85),
          height: b.height,
          seed: b.seed,
        };
      });
  });
}

/**
 * Keeps decks apart. The estimate gives heights at crossings only for the centre lines, and rounding
 * the profile takes some of that away again, so the upper road is raised or the scenery street below
 * is lowered where they come too close. The research file is not touched.
 */
function separate(specs: CorridorSpec[], p: WorldParameters) {
  const least = p.deckDepth + p.minClearHeight;
  const changes = new Map<string, number>();
  const settings = {
    shoulderLeft: p.shoulderLeft,
    shoulderRight: p.shoulderRight,
    edgeGap: p.edgeGap,
    lineSmoothing: p.lineSmoothing,
    profileSmoothing: p.profileSmoothing,
    settle: p.rampSettle,
  };
  const wanted = new Map(specs.map((s) => [s.id, s]));
  const drivable = (id: string) => MAIN_ROADS[shortId(id)]?.use === 'drivable';
  const relevant = (all: Map<string, Corridor>) =>
    crossings([...all.values()]).filter(
      // Roads closer than this in height run side by side or merge; they do not cross.
      (c) => c.separation > 2.4 && (drivable(c.upper) || drivable(c.lower)),
    );
  let corridors = buildCorridors(specs, settings);
  let found: Conflict[];
  for (let round = 0; round < 12; round++) {
    found = relevant(corridors);
    const tight = found.filter((c) => c.separation < least - 0.02);
    if (tight.length === 0) break;
    for (const c of tight) {
      const lower = corridors.get(c.lower)!.curve.project(c.x, c.z).s;
      // A street that already lies on the ground cannot give way.
      const scenery =
        !(shortId(c.lower) in MAIN_ROADS) &&
        corridors.get(c.lower)!.curve.sample(lower).position.y > 0.3;
      const id = scenery ? c.lower : c.upper;
      const spec = wanted.get(id)!;
      const corridor = corridors.get(id)!;
      const at = corridor.toSource(corridor.curve.project(c.x, c.z).s);
      const amount = (least - c.separation) * (scenery ? -1.15 : 1.1);
      const length = corridor.source[corridor.source.length - 1];
      const old = spec.heights;
      const steps = Math.ceil(length / 6);
      let most = 0;
      spec.heights = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
        const s = (i / steps) * length;
        const before = table(old, s);
        const after = Math.max(0, before + amount * Math.exp(-(((s - at) / 55) ** 2) / 2));
        most = Math.max(most, Math.abs(after - before));
        return [s, after];
      });
      changes.set(id, (changes.get(id) ?? 0) + most * Math.sign(amount));
    }
    corridors = buildCorridors(specs, settings);
  }
  found = relevant(corridors);
  return { corridors, found, changes };
}

/** World position beside a corridor; `lateral` is positive to the right. */
export function beside(c: Corridor, s: number, lateral: number) {
  const { position: q, tangent: t } = c.curve.sample(s);
  const h = Math.hypot(t.x, t.z) || 1;
  return {
    x: q.x - (t.z / h) * lateral,
    y: q.y + 0.12,
    z: q.z + (t.x / h) * lateral,
    heading: Math.atan2(t.x, -t.z),
  };
}

function addWall(
  tiles: TileSet,
  kind: WallKind,
  points: { x: number; y: number; z: number }[],
  height: number,
  thickness: number,
): void {
  const { scenery, origin } = tiles.scenery(points[0].x, points[0].z);
  scenery.walls.push({
    kind,
    path: points.flatMap((q) => [round(q.x - origin.x), round(q.y), round(q.z - origin.z)]),
    height,
    thickness,
  });
}
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Barriers across every end of the drivable area (ASM-032). None is a real closure. */
function addClosures(
  corridors: Map<string, Corridor>,
  tiles: TileSet,
  p: WorldParameters,
  open: ReadonlySet<string>,
): void {
  // prettier-ignore
  for (const [short, row] of Object.entries(MAIN_ROADS)) {
    const c = corridors.get(longId(short));
    if (!c || row.use !== 'drivable' || !row.range) continue;
    for (const [k, u] of row.range.entries()) {
      if (open.has(`${short}${k ? '>' : '<'}`)) continue;
      const s = c.fromSource(u);
      const [l, r] = c.paved(s);
      addWall(tiles, 'closure', [beside(c, s, l), beside(c, s, r)], 1, 0.5);
    }
  }
  // Road 0015: the right-hand lanes lead to the closed ramp 0016, so a slanting barrier ends them.
  const c = corridors.get(longId('0015'))!;
  const end = c.curve.length;
  const slope: { x: number; y: number; z: number }[] = [];
  for (let k = 0; k <= 8; k++) {
    const s = end - 48 + k * 6;
    const right = c.paved(s)[1];
    slope.push(beside(c, s, right + (c.boundaries(s)[2] + 0.35 - right) * (k / 8)));
  }
  addWall(tiles, 'works', slope, p.parapetHeight, 0.45);
}

function addPlaza(c: Corridor, tiles: TileSet, p: WorldParameters): void {
  const s = c.fromSource(PLAZA.booths);
  const half = p.islandLength / 2;
  const leftEdge = PLAZA.right - PLAZA.channels * p.channelWidth;
  const prop = (kind: 'booth' | 'cushion' | 'cone', at: number, lateral: number, variant = 0) => {
    const q = beside(c, at, lateral);
    const { scenery, origin } = tiles.scenery(q.x, q.z);
    (scenery.props[kind] ??= []).push(
      round(q.x - origin.x), round(q.y), round(q.z - origin.z), round(q.heading), 1, variant,
    ); // prettier-ignore
  };
  for (let k = 0; k <= PLAZA.channels; k++) {
    const lateral = leftEdge + k * p.channelWidth;
    addWall(
      tiles,
      'island',
      [beside(c, s - half, lateral), beside(c, s, lateral), beside(c, s + half, lateral)],
      0.28,
      1.1,
    );
    // The booth of a channel stands on the island to its right, at the driver's window.
    if (k > 0) prop('booth', s + 1, lateral, PLAZA.cashChannels.includes(k) ? 0 : 1);
    prop('cushion', s - half - 1.2, lateral);
  }
  for (const k of PLAZA.closedChannels) {
    const a = leftEdge + (k - 1) * p.channelWidth;
    addWall(
      tiles,
      'closure',
      [beside(c, s - half - 4, a), beside(c, s - half - 4, a + p.channelWidth)],
      1,
      0.45,
    );
  }
  const q = beside(c, s, leftEdge + (PLAZA.channels * p.channelWidth) / 2);
  const { scenery, origin } = tiles.scenery(q.x, q.z);
  scenery.canopies.push({
    x: round(q.x - origin.x),
    y: round(q.y + p.plazaRoof),
    z: round(q.z - origin.z),
    heading: round(q.heading),
    width: PLAZA.channels * p.channelWidth,
    length: 13,
  });
}

function spawns(corridors: Map<string, Corridor>): SpawnPoint[] {
  const at = (name: string, road: string, u: number, lane: number): SpawnPoint => {
    const c = corridors.get(longId(road))!;
    const s = c.fromSource(u);
    const b = c.boundaries(s);
    const q = beside(c, s, (b[lane - 1] + b[lane]) / 2);
    return {
      name,
      position: [round(q.x), round(q.y), round(q.z)],
      heading: Math.round(q.heading * 1e6) / 1e6,
    };
  };
  return [
    at('Phetchaburi, northbound', '0002', 660, 2),
    at('Din Daeng, southbound', '0001', 40, 2),
    at('Si Rat, eastbound', '0005', 380, 2),
    at('Si Rat, westbound', '0006', 200, 2),
    at('After the toll plaza', '0001', 760, 2),
    at('Ramp from Si Rat to the interchange', '0014', 60, 1),
  ];
}

/** `open`: ends of core roads, `0001<` and `0001>`, where the wider network carries on. */
export function trafficNetwork(
  corridors: Map<string, Corridor>,
  p: WorldParameters,
  open: ReadonlySet<string> = new Set(),
): TrafficNetwork {
  // prettier-ignore
  const lanes: TrafficLane[] = [];
  const kph = 1 / 3.6;
  for (const [short, row] of Object.entries(MAIN_ROADS)) {
    if (row.use !== 'drivable') continue;
    const c = corridors.get(longId(short))!;
    const from = row.range && !open.has(`${short}<`) ? c.fromSource(row.range[0]) + 8 : 0;
    const to =
      row.range && !open.has(`${short}>`) ? c.fromSource(row.range[1]) - 8 : c.curve.length;
    const steps = Math.ceil(to - from);
    const speed = (row.ramp ? p.rampSpeedKph : p.mainSpeedKph) * kph;
    for (let i = 1; i <= c.laneCount; i++) {
      let run: TrafficLane | null = null;
      let part = 0;
      for (let k = 0; k <= steps; k++) {
        const s = from + ((to - from) * k) / steps;
        const b = c.boundaries(k === 0 ? s + 0.2 : k === steps ? s - 0.2 : s);
        const width = b[i - 1] - b[i];
        // Lanes 1 and 2 of road 0015 are closed off before its end.
        const shut = short === '0015' && i <= 2 && s > c.curve.length - 62;
        if (width < c.spec.laneWidth * 0.85 || shut) {
          run = null;
          continue;
        }
        let lateral = (b[i - 1] + b[i]) / 2;
        if (short === '0001' && i <= 4) lateral = throughPlaza(c.toSource(s), lateral, i, p);
        const q = beside(c, s, lateral);
        if (!run) {
          run = {
            id: `${short}-${i}${part++ ? `-${part}` : ''}`,
            roadId: c.id,
            index: i,
            speed,
            points: [],
            stations: [],
            next: [],
            ends: false,
            leavesArea: false,
            slow: short === '0001' ? [[c.fromSource(PLAZA.booths), 5.5]] : [],
          };
          lanes.push(run);
        }
        // A point every 4 m, and the exact end: the newest point moves along until it is due.
        const kept = run.stations.length;
        if (kept > 1 && run.stations[kept - 1] - run.stations[kept - 2] < 3.9) {
          run.points.length -= 3;
          run.stations.pop();
        }
        run.points.push(round(q.x), round(q.y), round(q.z));
        run.stations.push(round(s));
      }
    }
  }
  const usable = lanes.filter((l) => l.stations.length > 5);
  const heading = (l: TrafficLane, atEnd: boolean) => {
    const o = atEnd ? l.points.length - 6 : 0;
    return Math.atan2(l.points[o + 3] - l.points[o], -(l.points[o + 5] - l.points[o + 2]));
  };
  for (const l of usable) {
    const e = l.points.slice(-3);
    const found = usable.filter((n) => {
      if (n.roadId === l.roadId) return false;
      const gap = Math.hypot(e[0] - n.points[0], e[1] - n.points[1], e[2] - n.points[2]);
      return gap < 1.7 && Math.cos(heading(l, true) - heading(n, false)) > 0.9;
    });
    l.next = found.map((n) => n.id);
    l.ends = found.length === 0;
    const c = corridors.get(l.roadId)!;
    const range = MAIN_ROADS[shortId(l.roadId)].range;
    l.leavesArea =
      l.ends && !!range && l.stations[l.stations.length - 1] > c.fromSource(range[1]) - 12;
  }
  return { worldId: WORLD_ID, lanes: usable };
}

/** Lanes 1 to 4 use the four middle booth channels. */
function throughPlaza(u: number, lateral: number, lane: number, p: WorldParameters): number {
  const channel = 8 - lane;
  const booth = PLAZA.right - PLAZA.channels * p.channelWidth + (channel - 0.5) * p.channelWidth;
  const ease = (a: number, b: number) => {
    const t = Math.min(1, Math.max(0, (u - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const w =
    ease(PLAZA.widens + 20, PLAZA.booths - 25) * (1 - ease(PLAZA.booths + 20, PLAZA.narrow));
  return lateral + (booth - lateral) * w;
}

interface LaneSegment {
  id: string;
  road: string;
  from: number;
  to: number;
  throughLanes: number;
  extraLanes: number;
  extraKind: string | null;
  confidence: string;
}

const toStatus = (confidence: string | null): EvidenceStatus =>
  ({
    'HIGH CONFIDENCE': 'HIGH_CONFIDENCE',
    high: 'HIGH_CONFIDENCE',
    ESTIMATED: 'ESTIMATED',
    estimated: 'ESTIMATED',
    medium: 'ESTIMATED',
    low: 'ESTIMATED',
    VERIFIED: 'VERIFIED',
  })[confidence ?? ''] as EvidenceStatus | undefined ?? 'UNKNOWN'; // prettier-ignore

function evidence(
  data: SourceData,
  uses: CorridorUse[],
  found: Conflict[],
  changes: Map<string, number>,
  p: WorldParameters,
): WorldEvidence {
  const segments = readJson<{ segments: LaneSegment[] }>(
    'references/verification/BKK-DDM-LANE-SEGMENTS.json',
  ).segments;
  const turns = readJson<{ turns: { id: string; status: string }[] }>(
    'references/audit/BKK-DDM-MOVEMENTS.json',
  ).turns;
  const value = <T>(
    v: T,
    unit: string | null,
    status: EvidenceStatus,
    sources: string[],
    method: string,
    uncertainty: string,
    notes?: string,
  ): Evidenced<T> => ({
    value: v,
    unit,
    status,
    sources,
    method,
    uncertainty,
    reviewed: REVIEWED,
    independent: true,
    ...(notes && { notes }),
  });
  const roads = uses.map(({ corridor: c, use }): RoadEvidence => {
    const record = data.records.get(c.id)!;
    const own = segments.filter((s) => s.road === c.id);
    const range = data.heightRange.get(c.id);
    const over = found.filter((f) => f.upper === c.id || f.lower === c.id);
    const tightest = Math.min(...over.map((f) => f.separation)) - p.deckDepth;
    const changed = changes.get(c.id);
    const direction = record.properties.direction;
    return {
      id: c.id,
      name: record.name?.en ?? (record.role === 'ramp' ? 'Ramp' : 'Unnamed street'),
      use,
      line: value(
        'OpenStreetMap line, smoothed',
        null,
        'ESTIMATED',
        ['REF-BKK-DDM-0003', assumptionIdOf('lineSmoothing'), assumptionIdOf('edgeGap')],
        'Mapped line, smoothed and moved sideways where roads would overlap',
        'The error of the map was never measured',
      ),
      direction:
        direction.value === null
          ? value(null, null, 'UNKNOWN', [], 'No record', 'Not known')
          : value(direction.value, null, toStatus(direction.confidence), direction.references, 'Map tag', 'Not driven for this check'), // prettier-ignore
      stretches:
        own.length > 0
          ? own.map((s) => ({
              from: round(c.fromSource(s.from)),
              to: round(c.fromSource(s.to)),
              lanes: value(
                s.throughLanes + s.extraLanes,
                'lanes',
                toStatus(s.confidence),
                ['REF-BKK-DDM-0031'],
                `Counted in drive videos (${s.id})`,
                'Nobody else has checked the reading; ends are known to about 50 m',
                s.extraKind ?? undefined,
              ),
            }))
          : [
              {
                from: 0,
                to: round(c.curve.length),
                lanes: value(
                  c.laneCount,
                  'lanes',
                  'PLACEHOLDER',
                  [assumptionIdOf('minorStreetWidth')],
                  'Map tag where present, or a usual number',
                  'Scenery; not checked',
                ),
              },
            ],
      height: value(
        range ? `${range.low} to ${range.high} m above the assumed street` : 'street level',
        'm',
        range ? 'ESTIMATED' : 'ASSUMED',
        [
          ...(range ? ['REF-BKK-DDM-0003'] : []),
          assumptionIdOf('groundLevel'),
          assumptionIdOf('profileSmoothing'),
          assumptionIdOf('minClearHeight'),
        ],
        'Package 6 design estimate',
        'No height was measured',
        changed ? `Changed by up to ${changed.toFixed(1)} m in the game to keep decks apart` : undefined, // prettier-ignore
      ),
      clearance:
        over.length > 0
          ? value(
              Math.round(tightest * 10) / 10,
              'm',
              'ASSUMED',
              [assumptionIdOf('minClearHeight'), assumptionIdOf('deckDepth')],
              'Smallest gap between two decks as built in the game',
              'A design value, not the height that stands there',
            )
          : value(null, null, 'UNKNOWN', [], 'No crossing', 'Not known'),
      moved: Math.round(c.moved * 10) / 10,
    };
  });
  return {
    roads,
    assumptions: [...ASSUMPTIONS],
    turns: {
      confirmed: turns.filter((t) => t.status === 'CONFIRMED').map((t) => t.id),
      closed: turns.filter((t) => t.status !== 'CONFIRMED').map((t) => t.id),
    },
  };
}

/** Pairs of roads joined by a confirmed turn, as `from>to`. */
export function confirmedLinks(): Set<string> {
  const { turns } = readJson<{ turns: { from: string; to: string; status: string }[] }>(
    'references/audit/BKK-DDM-MOVEMENTS.json',
  );
  return new Set(turns.filter((t) => t.status === 'CONFIRMED').map((t) => `${t.from}>${t.to}`));
}
