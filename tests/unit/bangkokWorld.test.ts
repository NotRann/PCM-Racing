import { describe, expect, it } from 'vitest';
import { checkBangkok } from '../../scripts/worlds';
import { WallIndex } from '../../src/physics/wallIndex';
import { WheelPhysics } from '../../src/physics/wheelPhysics';
import { crossings } from '../../src/roads/compileCorridors';
import { RoadSurfaceIndex } from '../../src/roads/roadSurfaceIndex';
import { buildSectorMeshes } from '../../src/roads/sectorMesh';
import { LaneTrack } from '../../src/traffic/simulation';
import { CONCEPT_COUPE } from '../../src/vehicles/catalog';
import { validateWorld } from '../../src/world/validateWorld';
import { parseManifest, parseSectorTile } from '../../src/world/worldFormat';
import { MAIN_ROADS, longId, shortId } from '../../world-data/bkk-ddm-01/roads';
import { readJson } from '../../world-data/bkk-ddm-01/sources';
import { buildBangkokWorld, confirmedLinks } from '../../world-data/bkk-ddm-01/world';

const world = buildBangkokWorld();
const surface = new RoadSurfaceIndex();
const walls = new WallIndex();
for (const tile of world.tiles.values()) {
  surface.activateSector(tile);
  walls.activateSector(tile);
}
const drivable = Object.keys(MAIN_ROADS).filter((k) => MAIN_ROADS[k].use === 'drivable');

describe('Bangkok world', () => {
  it('passes its own rules and the tile checks', () => {
    expect(checkBangkok(world)).toEqual([]);
    expect(validateWorld(world.manifest, world.tiles)).toEqual([]);
    expect(() => parseManifest(JSON.parse(JSON.stringify(world.manifest)))).not.toThrow();
    for (const [id, t] of world.tiles) {
      expect(() => parseSectorTile(JSON.parse(JSON.stringify(t)), id)).not.toThrow();
    }
  });

  it('does not claim to be verified', () => {
    expect(world.manifest.geographicStatus).toBe('unverified');
    expect(world.manifest.attribution.join()).toContain('OpenStreetMap');
    const statuses = world.evidence.roads.flatMap((r) => [
      r.line.status, r.height.status, r.clearance.status, ...r.stretches.map((s) => s.lanes.status),
    ]); // prettier-ignore
    expect(statuses).not.toContain('VERIFIED');
  });

  it('holds the twelve roads and keeps all ordinary streets closed', () => {
    expect(drivable).toEqual(
      expect.arrayContaining(['0001', '0002', '0005', '0006', '0014', '0015', '0017', '0018', '0019', '0020', '0021', '0022']),
    ); // prettier-ignore
    expect(drivable).toHaveLength(12);
    const open = new Set(world.traffic.lanes.map((l) => shortId(l.roadId)));
    expect([...open].sort()).toEqual([...drivable].sort());
    for (const r of world.evidence.roads) {
      const n = Number(shortId(r.id));
      if (n >= 23 && n <= 62) expect(r.use, r.id).toBe('scenery');
    }
  });

  it('shows the lane counts of the research', () => {
    const { segments } = readJson<{
      segments: { id: string; road: string; from: number; to: number; throughLanes: number; extraLanes: number; confidence: string }[];
    }>('references/verification/BKK-DDM-LANE-SEGMENTS.json'); // prettier-ignore
    for (const s of segments) {
      const c = world.corridors.get(s.road)!;
      const u = (s.from + s.to) / 2;
      const b = c.boundaries(c.fromSource(u));
      const lanes = b.filter((v, i) => i > 0 && b[i - 1] - v > c.spec.laneWidth * 0.5).length;
      const want = s.throughLanes + s.extraLanes;
      if (s.confidence !== 'HIGH CONFIDENCE') continue;
      // Tapers and handed-over lanes make a stretch differ by one near its ends.
      expect(Math.abs(lanes - want), `${s.id}: ${lanes} built, ${want} read`).toBeLessThanOrEqual(
        1,
      );
    }
  });

  it('has a road surface without holes or steps under every lane', () => {
    let worst = 0;
    for (const lane of world.traffic.lanes) {
      const track = new LaneTrack(lane);
      for (let s = 0; s < track.length; s += 3) {
        const p = track.place(s);
        for (const o of [-1.2, 0, 1.2]) {
          const x = p.x + Math.cos(p.heading) * o;
          const z = p.z + Math.sin(p.heading) * o;
          const hit = surface.sample(x, z, p.y + 1);
          worst = Math.max(worst, Math.abs((hit?.height ?? -99) - p.y));
        }
      }
    }
    expect(worst).toBeLessThan(0.15);
  });

  it('keeps every lane clear of barriers', () => {
    for (const lane of world.traffic.lanes) {
      const track = new LaneTrack(lane);
      for (let s = 2; s < track.length - 4; s += 4) {
        const p = track.place(s);
        expect(walls.near(p.x, p.z, p.y, 0.8), `${lane.id} at ${s.toFixed(0)}`).toEqual([]);
      }
    }
  });

  it('separates decks by the assumed clear height', () => {
    expect(world.crossings.length).toBeGreaterThan(20);
    expect(world.crossings[0].separation).toBeGreaterThan(6.9);
    expect(crossings([...world.corridors.values()]).length).toBeGreaterThan(20);
  });

  it('changes heights without touching lines, lanes or connections', () => {
    const other = buildBangkokWorld({ deckDepth: 1.6, columnSpacing: 40 });
    expect(other.traffic.lanes.map((l) => [l.id, l.next])).toEqual(
      world.traffic.lanes.map((l) => [l.id, l.next]),
    );
    const plan = (w: typeof world) =>
      w.corridors.get(longId('0019'))!.curve.points.map((p) => [p.x.toFixed(2), p.z.toFixed(2)]);
    expect(plan(other)).toEqual(plan(world));
  });

  it('changes lane width without changing which roads connect', () => {
    const other = buildBangkokWorld({ laneWidth: 3.1 });
    const links = (w: typeof world) =>
      new Set(
        w.traffic.lanes.flatMap((l) => l.next.map((n) => `${l.roadId}>${w.traffic.lanes.find((m) => m.id === n)!.roadId}`)),
      ); // prettier-ignore
    expect(links(other)).toEqual(links(world));
    for (const l of links(world)) expect(confirmedLinks()).toContain(l);
  });

  it('builds meshes that face the right way, within the triangle budget', () => {
    let triangles = 0;
    for (const tile of world.tiles.values()) {
      const m = buildSectorMeshes(tile, 'full');
      for (const part of Object.values(m)) triangles += part ? part.indices.length / 3 : 0;
      const roads = tile.roads.filter((r) => !r.roadId.startsWith('OSM'));
      const p = buildSectorMeshes({ ...tile, roads }, 'full').pavement;
      if (!p) continue;
      for (let i = 0; i < p.indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => p.indices[i + k] * 3);
        const up =
          (p.positions[b + 2] - p.positions[a + 2]) * (p.positions[c] - p.positions[a]) -
          (p.positions[b] - p.positions[a]) * (p.positions[c + 2] - p.positions[a + 2]);
        expect(up).toBeGreaterThan(-0.01);
      }
    }
    expect(triangles).toBeLessThan(1_500_000);
  });

  /** Follows lanes with a simple driver, as a player would. */
  const follow = (route: string[], seconds: number) => {
    const physics = new WheelPhysics(surface, {
      walls: (x, z, y, r) => walls.near(x, z, y, r),
      obstacles: () => [],
      push: () => undefined,
    });
    const tracks = route.map((id) => new LaneTrack(world.traffic.lanes.find((l) => l.id === id)!));
    const start = tracks[0].place(12);
    physics.addVehicle('a', CONCEPT_COUPE, { position: start, heading: start.heading });
    let k = 0;
    let impact = 0;
    let off = 0;
    const roads = new Set<string>();
    for (let i = 0; i < seconds * 120; i++) {
      const s = physics.interpolatedState('a', 1);
      let spot = tracks[k].locate(s.position.x, s.position.y, s.position.z)!;
      if (spot.s > tracks[k].length - 2 && k < tracks.length - 1) {
        spot = tracks[++k].locate(s.position.x, s.position.y, s.position.z)!;
      }
      if (k === tracks.length - 1 && spot.s > tracks[k].length - 40) break;
      const reach = 7 + s.speed * 0.45;
      const t = tracks[k];
      const aim =
        spot.s + reach < t.length || k === tracks.length - 1
          ? t.place(Math.min(t.length, spot.s + reach))
          : tracks[k + 1].place(spot.s + reach - t.length);
      const angle = Math.atan2(aim.x - s.position.x, -(aim.z - s.position.z)) - s.heading;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      const speed = Math.min(20, t.limitAt(Math.min(t.length, spot.s + 25)));
      physics.setControls('a', {
        throttle: s.speed < speed ? 0.5 : 0,
        brake: s.speed > speed + 1 ? 0.35 : 0,
        handbrake: 0,
        steer: Math.max(-1, Math.min(1, turn * 1.5)),
        selector: 'drive',
      });
      physics.stepAll(1 / 120);
      impact = Math.max(impact, s.impact ?? 0);
      off = Math.max(off, Math.abs(spot.offset));
      if (s.roadId) roads.add(shortId(s.roadId));
    }
    return { state: physics.interpolatedState('a', 1), impact, off, roads: [...roads], last: k };
  };

  it.each([
    ['Si Rat to Chaloem Mahanakhon south', ['0005-4', '0014-1', '0020-1', '0018-1', '0002-4-2']],
    ['Si Rat east to the south', ['0006-4', '0022-1', '0020-3', '0019-1', '0001-4-2']],
    ['through the toll plaza', ['0001-2']],
    ['northbound main road', ['0002-2']],
  ])('can be driven: %s', (_name, route) => {
    const r = follow(route, 260);
    expect(r.last).toBe(route.length - 1);
    expect(r.impact).toBe(0);
    expect(r.off).toBeLessThan(1.6);
    expect(r.state.position.y).toBeGreaterThan(-0.1);
    for (const id of route) expect(r.roads).toContain(id.slice(0, 4));
  });

  it('stops a car at a closed end', () => {
    const c = world.corridors.get(longId('0002'))!;
    const end = c.fromSource(MAIN_ROADS['0002'].range![1]);
    const from = c.curve.sample(end - 70);
    const heading = Math.atan2(from.tangent.x, -from.tangent.z);
    const physics = new WheelPhysics(surface, {
      walls: (x, z, y, r) => walls.near(x, z, y, r),
      obstacles: () => [],
      push: () => undefined,
    });
    physics.addVehicle('a', CONCEPT_COUPE, {
      position: { ...from.position, y: from.position.y + 0.12 },
      heading,
    });
    physics.setControls('a', { throttle: 1, brake: 0, handbrake: 0, steer: 0, selector: 'drive' });
    for (let i = 0; i < 1200; i++) physics.stepAll(1 / 120);
    const { position } = physics.interpolatedState('a', 1);
    expect(c.curve.project(position.x, position.z).s).toBeLessThan(end);
  });
}, 60_000);
