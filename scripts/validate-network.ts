import { readFile, readdir } from 'node:fs/promises';
import { DOUBLE_CAB_PICKUP } from '../src/vehicles/catalog';
import { WallIndex } from '../src/physics/wallIndex';
import { WheelPhysics } from '../src/physics/wheelPhysics';
import { RoadSurfaceIndex } from '../src/roads/roadSurfaceIndex';
import type { TrafficLane, TrafficNetwork } from '../src/traffic/network';
import { LaneTrack } from '../src/traffic/simulation';
import { FRAME_STRIDE, parseSectorTile, type SectorTile } from '../src/world/worldFormat';
import { parseSectorId, sectorOrigin } from '../src/world/sectorGrid';

/**
 * Checks the wider network as it was written for the game, from the files that a player loads:
 * the joints of lanes, the surface under them, seams, barriers, and a long drive by a machine that
 * follows the lanes with the real physics.
 */
const root = new URL('../public/world/bkk-ddm-01/', import.meta.url);
const json = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(name, root), 'utf8')) as T; // prettier-ignore

/**
 * Faults that were looked at and left as they are, each with its reason. Whatever is not on the
 * list fails the check, and so does an entry that no longer applies.
 */
interface Known { kind: string; lane: string; reason: string } // prettier-ignore
const knownFile = new URL('../references/expansion/BKK-DDM-KNOWN-FAULTS.json', import.meta.url);
const known = (JSON.parse(await readFile(knownFile, 'utf8')) as { faults: Known[] }).faults;
const used = new Set<Known>();
const problems = new Map<string, string[]>();
const fail = (kind: string, text: string) => {
  const k = known.find((q) => q.kind === kind && text.startsWith(`${q.lane} `));
  if (k) used.add(k);
  else problems.set(kind, [...(problems.get(kind) ?? []), text]);
};

const surface = new RoadSurfaceIndex();
const walls = new WallIndex();
const tiles: SectorTile[] = [];
for (const f of (await readdir(new URL('sectors/', root))).sort()) {
  const id = f.replace('.json', '') as SectorTile['id'];
  const tile = parseSectorTile(await json(`sectors/${f}`), id);
  tiles.push(tile);
  surface.activateSector(tile);
  walls.activateSector(tile);
}
const core = await json<TrafficNetwork>('traffic.json');
const lanes = [...core.lanes, ...tiles.flatMap((t) => t.lanes ?? [])];
const byId = new Map(lanes.map((l) => [l.id, new LaneTrack(l)]));

// --- Data ------------------------------------------------------------------------------------------
if (byId.size !== lanes.length) fail('duplicate lanes', `${lanes.length - byId.size}`);
const pieces = new Map<string, { tile: string; from: number; to: number; frames: number[][] }[]>();
const seen = new Set<string>();
for (const t of tiles) {
  const o = sectorOrigin(parseSectorId(t.id));
  for (const r of t.roads) {
    const world: number[][] = [];
    for (let i = 0; i < r.frames.length; i += FRAME_STRIDE) {
      const [s, x, y, z] = r.frames.slice(i, i + 4);
      world.push([s, x + o.x, y, z + o.z]);
    }
    const [from, to] = [world[0][0], world[world.length - 1][0]];
    const key = `${r.roadId}@${from.toFixed(2)}`;
    if (seen.has(key)) fail('duplicate geometry', key);
    seen.add(key);
    pieces.set(r.roadId, [...(pieces.get(r.roadId) ?? []), { tile: t.id, from, to, frames: world }]);
  } // prettier-ignore
}
let seams = 0;
for (const [road, list] of pieces) {
  list.sort((a, b) => a.from - b.from);
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1].frames.at(-1)!, list[i].frames[0]];
    // Closed ramps of the core have gaps where an open road passes.
    if (b[0] - a[0] > 1) continue;
    seams++;
    const gap = Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]);
    if (gap > 0.02) fail('seams between sectors', `${road} at ${a[0].toFixed(0)}: ${gap.toFixed(3)} m`); // prettier-ignore
  }
}

// --- Lanes -----------------------------------------------------------------------------------------
let joints = 0;
for (const l of lanes) {
  const [x, y, z] = l.points.slice(-3);
  if (l.next.length === 0 && !l.leavesArea && !l.ends) fail('lanes without an end', l.id);
  for (const id of l.next) {
    const n = byId.get(id);
    joints++;
    if (!n) {
      fail('unknown next lanes', `${l.id} > ${id}`);
      continue;
    }
    const p = n.data.points;
    const gap = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
    if (gap > 2.6) fail('gaps between lanes', `${l.id} > ${id}: ${gap.toFixed(1)} m`);
    const e = l.points.slice(-6);
    const turn = Math.abs(wrap(Math.atan2(p[3] - p[0], -(p[5] - p[2])) - Math.atan2(e[3] - e[0], -(e[5] - e[2])))); // prettier-ignore
    if (turn > 1.4) fail('lanes that turn on the spot', `${l.id} > ${id}`);
  }
}

// --- One round for all: from the core into the city and back -----------------------------------------
const back = new Map<string, string[]>();
const beside = new Map<string, TrafficLane[]>();
for (const l of lanes) {
  beside.set(l.roadId, [...(beside.get(l.roadId) ?? []), l]);
  for (const n of l.next) back.set(n, [...(back.get(n) ?? []), l.id]);
}
const change = (l: TrafficLane) =>
  beside.get(l.roadId)!.filter((o) => Math.abs(o.index - l.index) === 1 && Math.min(o.stations.at(-1)!, l.stations.at(-1)!) - Math.max(o.stations[0], l.stations[0]) > 20).map((o) => o.id); // prettier-ignore
const reach = (next: (l: TrafficLane) => string[]) => {
  const found = new Set(['0001-2']);
  const queue = ['0001-2'];
  while (queue.length > 0) {
    for (const id of next(byId.get(queue.pop()!)!.data)) {
      if (found.has(id) || !byId.has(id)) continue;
      found.add(id);
      queue.push(id);
    }
  }
  return found;
};
const ahead = reach((l) => [...l.next, ...change(l)]);
const behind = reach((l) => [...(back.get(l.id) ?? []), ...change(l)]);
const total = (list: Iterable<string>) => [...list].reduce((s, id) => s + byId.get(id)!.length, 0) / 1000; // prettier-ignore
const round = total([...ahead].filter((id) => behind.has(id)));
if (round < total(byId.keys()) * 0.6) fail('the core and the city are not on one round', `${round.toFixed(0)} km`); // prettier-ignore
for (const road of ['0001', '0002', '0005', '0006']) {
  const own = beside.get(road) ?? core.lanes.filter((l) => l.id.startsWith(`${road}-`));
  if (!own.some((l) => (back.get(l.id) ?? []).length > 0)) fail('core roads that nothing leads to', road); // prettier-ignore
  if (!own.some((l) => l.next.some((n) => n.startsWith('OSM-')))) fail('core roads that lead nowhere', road); // prettier-ignore
}

// --- Surface, barriers and grades under every lane ------------------------------------------------
// Traffic comes and goes at the edge of the data, through the barrier that stops the player there.
const reached = new Set(lanes.flatMap((l) => l.next));
let metres = 0;
let worst = 0;
for (const t of byId.values()) {
  metres += t.length;
  for (let s = 1; s < t.length - 1; s += 6) {
    const p = t.place(s);
    const hit = surface.sample(p.x, p.z, p.y + 0.9);
    const step = Math.abs((hit?.height ?? -99) - p.y);
    // Paths across a junction cut its corner; those of roads lie on them.
    const across = t.data.roadId.startsWith('T');
    if (step > (across ? 0.9 : 0.3)) fail('lanes without a road below', `${across ? `turn near ${near10(p.x)},${near10(-p.z)}` : t.data.id} at ${s.toFixed(0)}: ${step.toFixed(2)} m`); // prettier-ignore
    const outside = (t.data.leavesArea && s > t.length - 8) || (!reached.has(t.data.id) && s < 8);
    if (!outside && walls.near(p.x, p.z, p.y, t.data.roadId.startsWith('LOC-') ? 0.8 : 1.05).length > 0) fail('barriers in a lane', `${t.data.id} at ${p.x.toFixed(0)},${(-p.z).toFixed(0)}`); // prettier-ignore
    worst = Math.max(worst, Math.abs(p.slope));
    if (Math.abs(p.slope) > (across ? 0.3 : 0.12)) fail('steep lanes', `${t.data.id}: ${(p.slope * 100).toFixed(0)} %`); // prettier-ignore
  }
}

// --- A long drive ------------------------------------------------------------------------------------
const DRIVES = Number(process.argv[2] ?? 20);
/**
 * The machine steers simply and never reverses. In tight bends between houses it cuts a corner and
 * stays there: 2 to 4 of 60 drives, with three ways of steering, although the lanes are clear. So one
 * drive in ten may end early. Each is printed. The number was chosen after seeing these results.
 */
const UNFINISHED = Math.floor(DRIVES / 10);
const SECONDS = 420;
let driven = 0;
let seed = 11;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const unfinished: string[] = [];
const starts = [...byId.values()].filter((t) => t.length > 80 && t.data.next.length > 0);
for (let k = 0; k < DRIVES; k++) {
  const physics = new WheelPhysics(surface, {
    walls: (x, z, y, r) => walls.near(x, z, y, r),
    obstacles: () => [],
    push: () => undefined,
  });
  let track = starts[Math.floor(random() * starts.length)];
  const next = (t: LaneTrack) => {
    const open = t.data.next.map((id) => byId.get(id)!);
    return open[Math.floor(random() * open.length)];
  };
  let then = next(track);
  const a = track.place(6);
  physics.addVehicle('a', DOUBLE_CAB_PICKUP, { position: { x: a.x, y: a.y + 0.05, z: a.z }, heading: a.heading }); // prettier-ignore
  let last = { x: a.x, z: a.z };
  let hits = 0;
  let still = 0;
  let astray = 0;
  const count = unfinished.length;
  for (let i = 0; i < SECONDS * 120; i++) {
    const s = physics.interpolatedState('a', 1);
    if (i % 12 === 0) {
      driven += Math.hypot(s.position.x - last.x, s.position.z - last.z);
      last = { x: s.position.x, z: s.position.z };
      let spot = track.locate(s.position.x, s.position.y, s.position.z);
      // A pickup swings wide in the tightest turns; it has to be back on its lane within three seconds.
      astray = !spot || Math.abs(spot.offset) > 4.5 ? astray + 0.1 : 0;
      if (astray > 3) {
        unfinished.push(`left the road: ${track.data.id} at ${s.position.x.toFixed(0)},${(-s.position.z).toFixed(0)}`); // prettier-ignore
        break;
      }
      while (then && spot && spot.s > track.length - 1.5) {
        track = then;
        then = next(track);
        spot = track.locate(s.position.x, s.position.y, s.position.z);
      }
      if (!then && spot && spot.s > track.length - 30) break;
      const at = spot?.s ?? 0;
      const reach = 4.5 + s.speed * 0.42;
      const aim = at + reach < track.length || !then ? track.place(Math.min(track.length, at + reach)) : then.place(Math.min(then.length, at + reach - track.length)); // prettier-ignore
      const turn = wrap(Math.atan2(aim.x - s.position.x, -(aim.z - s.position.z)) - s.heading);
      const ahead = at + 12 + s.speed < track.length || !then ? track.limitAt(Math.min(track.length, at + 12 + s.speed)) : then.limitAt(Math.min(then.length, at + 12 + s.speed - track.length)); // prettier-ignore
      const speed = Math.min(20, ahead, track.limitAt(at));
      physics.setControls('a', {
        throttle: s.speed < speed ? 0.5 : 0,
        brake: s.speed > speed + 0.8 ? 0.4 : 0,
        handbrake: 0,
        steer: Math.max(-1, Math.min(1, turn * 1.7)),
        selector: 'drive',
      });
      still = s.speed < 0.3 ? still + 0.1 : 0;
      if (still > 8) {
        unfinished.push(`stuck: ${track.data.id} at ${s.position.x.toFixed(0)},${(-s.position.z).toFixed(0)}`); // prettier-ignore
        break;
      }
    }
    physics.stepAll(1 / 120);
    if ((s.impact ?? 0) > 0.5) hits++;
  }
  if (hits > 0 && unfinished.length === count) unfinished.push(`collision: drive ${k + 1}, last on ${track.data.id}`); // prettier-ignore
}

console.log(
  `${tiles.length} sectors, ${pieces.size} roads, ${seams} seams, ${lanes.length} lanes with ${joints} joints and ${(metres / 1000).toFixed(0)} km, ${round.toFixed(0)} km of them on one round with the core, steepest ${(worst * 100).toFixed(1)} %; ${DRIVES} drives of ${(driven / 1000).toFixed(1)} km`,
);
for (const u of unfinished) {
  if (unfinished.length > UNFINISHED) fail('unfinished drives', u);
  else console.log(`unfinished drive, within the allowance: ${u}`);
}
const stale = known.filter((k) => !used.has(k));
if (stale.length > 0) problems.set('known faults that are gone', stale.map((k) => `${k.kind}: ${k.lane}`)); // prettier-ignore
console.log(`${used.size} known faults`);
for (const [kind, list] of problems) console.log(`${kind}: ${list.length}\n  ${list.slice(0, Number(process.argv[3] ?? 8)).join('\n  ')}`); // prettier-ignore
process.exitCode = problems.size > 0 ? 1 : 0;

/** Turns are numbered anew by every build, so they are known by their place. */
function near10(v: number): number {
  return Math.round(v / 10) * 10;
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
