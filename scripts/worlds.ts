import { compileNetwork } from '../src/roads/compileNetwork';
import type { RoadNetwork } from '../src/roads/model';
import { validateNetwork } from '../src/roads/validateNetwork';
import { validateTrafficNetwork } from '../src/traffic/network';
import {
  validateAssumptions,
  validateEvidenced,
} from '../src/world/data/assumptions/assumption-schema';
import type { SectorId } from '../src/world/sectorGrid';
import type { SectorTile, WorldManifest } from '../src/world/worldFormat';
import { WORLD_ID, buildBangkokWorld, confirmedLinks } from '../world-data/bkk-ddm-01/world';
import { MAIN_ROADS, longId } from '../world-data/bkk-ddm-01/roads';
import { engineeringTestNetwork } from '../world-data/engineering-test-01/network';

export interface BuiltWorld {
  manifest: WorldManifest;
  tiles: Map<SectorId, SectorTile>;
  /** Extra files beside the manifest. */
  files: Record<string, unknown>;
  summary: string;
}
export interface WorldSource {
  id: string;
  build(): BuiltWorld;
  /** Problems in the source data, before anything is written. */
  check(): string[];
}

const fromNetwork = (network: RoadNetwork): WorldSource => ({
  id: network.id,
  build: () => ({
    ...compileNetwork(network),
    files: {},
    summary: `${network.roads.length} roads`,
  }),
  check: () => validateNetwork(network).map((i) => `[${i.code}] ${i.subject}: ${i.message}`),
});

const bangkok: WorldSource = {
  id: WORLD_ID,
  build() {
    const { manifest, tiles, traffic, evidence, life, backdrop } = buildBangkokWorld();
    return {
      manifest,
      tiles,
      files: {
        'traffic.json': traffic,
        'evidence.json': evidence,
        'life.json': life,
        'backdrop.json': backdrop,
      },
      summary: `${evidence.roads.length} roads, ${traffic.lanes.length} traffic lanes`,
    };
  },
  check: () => checkBangkok(buildBangkokWorld()),
};

/** The EXAT layer: no permission to use it (owner decision). */
const EXCLUDED = ['REF-BKK-DDM-0033'];

/** Rules that the Bangkok world has to keep whatever values are chosen. */
export function checkBangkok(world: ReturnType<typeof buildBangkokWorld>): string[] {
  const out = validateTrafficNetwork(world.traffic, confirmedLinks());
  const { roads, assumptions } = world.evidence;
  out.push(...validateAssumptions(assumptions, EXCLUDED));
  const known = new Set(assumptions.map((a) => a.id));
  for (let i = 1; i <= 60; i++) known.add(`REF-BKK-DDM-${String(i).padStart(4, '0')}`);
  EXCLUDED.forEach((id) => known.delete(id));
  for (const r of roads) {
    for (const k of ['line', 'direction', 'height', 'clearance'] as const) {
      out.push(...validateEvidenced(`${r.id} ${k}`, r[k], known));
    }
    r.stretches.forEach((s) => out.push(...validateEvidenced(`${r.id} lanes`, s.lanes, known)));
  }
  const value = (id: string) => assumptions.find((a) => a.id === id)!.value;
  const least = value('ASM-009') + value('ASM-010');
  for (const c of world.crossings) {
    if (c.separation < least - 0.05) {
      out.push(`${c.upper} over ${c.lower}: only ${c.separation.toFixed(2)} m between surfaces`);
    }
  }
  for (const [short, row] of Object.entries(MAIN_ROADS)) {
    const c = world.corridors.get(longId(short));
    if (!c) continue;
    const limit = row.use === 'drivable' ? value('ASM-013') : 0.12;
    let worst = 0;
    for (let s = 0; s < c.curve.length; s += 5) {
      const { x, y, z } = c.curve.sample(s).tangent;
      worst = Math.max(worst, Math.abs(y) / Math.hypot(x, z));
    }
    if (worst > limit) out.push(`${c.id}: grade ${(worst * 100).toFixed(1)} %`);
  }
  return out;
}

/** Every world the build produces. */
export const WORLDS: WorldSource[] = [bangkok, fromNetwork(engineeringTestNetwork)];
export const OUTPUT_ROOT = new URL('../public/world/', import.meta.url);
