import { readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { PARTS } from '../../src/rendering/carMaterial';
import { FACADE, facadeMeshes } from '../../src/rendering/facadeMesh';
import { coveringAngle, mirroredEye } from '../../src/rendering/mirrors';
import { propLevel } from '../../src/rendering/propField';
import { QUALITY } from '../../src/rendering/quality';
import { buffersOf, buildSector } from '../../src/rendering/sectorBuild';
import { cascadeBreaks } from '../../src/rendering/skyLighting';
import { sprayRate } from '../../src/rendering/spray';
import { lampShares } from '../../src/rendering/streetLights';
import { TRAFFIC_LEVELS, trafficLevels } from '../../src/rendering/trafficRenderer';
import { wheelSpots } from '../../src/rendering/vehicleModels';
import {
  Windscreen,
  wiperMode,
  wiperStroke,
  type ScreenShape,
} from '../../src/rendering/windscreen';
import { TRAFFIC_CLASSES } from '../../src/traffic/simulation';
import { DOUBLE_CAB_PICKUP } from '../../src/vehicles/catalog';
import type { Building } from '../../src/world/worldFormat';
import { buildBangkokWorld } from '../../world-data/bkk-ddm-01/world';

interface Glb {
  nodes: { name: string; mesh: number; extras: Record<string, never> }[];
  scenes: { extras: { length: number; width: number; height: number; wheelRadius: number; axles: number[]; track: number; eye?: number[]; doubleAxles?: number[] } }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
} // prettier-ignore
function glb(name: string): Glb {
  const b = readFileSync(`public/assets/vehicles/${name}.glb`);
  expect(b.readUInt32LE(0)).toBe(0x46546c67);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Glb;
}
const triangles = (g: Glb, node: string) => {
  const n = g.nodes.find((x) => x.name === node)!;
  return g.accessors[g.meshes[n.mesh].primitives[0].indices].count / 3;
};

describe('vehicle models', () => {
  it.each(Object.entries(TRAFFIC_CLASSES).filter(([k]) => k !== 'taxi'))(
    '%s has three levels of detail and the size the traffic expects',
    (kind, spec) => {
      const g = glb(kind);
      const f = g.scenes[0].extras;
      expect(f.length).toBeCloseTo(spec.length, 1);
      expect(f.width).toBeCloseTo(spec.width, 1);
      // The size of a motorcycle in the simulation includes the person on it.
      if (kind === 'motorcycle') expect(f.height).toBeLessThan(spec.height);
      else expect(Math.abs(f.height - spec.height)).toBeLessThan(0.06);
      const [fine, middle, far] = [0, 1, 2].map((l) => triangles(g, `body-${l}`));
      expect(fine).toBeGreaterThan(kind === 'motorcycle' ? 6000 : 10_000);
      expect(fine).toBeLessThan(37_000);
      expect(middle).toBeLessThan(fine * 0.4);
      expect(far).toBeLessThan(middle * 0.45);
      if (kind !== 'motorcycle') expect(wheelSpots(f)).toHaveLength(4);
    },
  );

  it('gives the pickup a right-hand-drive cabin that matches the physics', () => {
    const g = glb('pickup-hero');
    const f = g.scenes[0].extras;
    for (const n of ['interior', 'steering-wheel', 'display', 'windscreen', 'mirror-inner', 'mirror-left', 'mirror-right', 'wheel', 'lens']) {
      expect(g.nodes.map((x) => x.name)).toContain(n);
    } // prettier-ignore
    const p = DOUBLE_CAB_PICKUP;
    expect(f.axles[1] - f.axles[0]).toBeCloseTo(p.wheelbase, 1);
    expect(f.wheelRadius).toBeCloseTo(p.wheelRadius, 2);
    expect(f.length).toBeCloseTo(p.dimensions.length, 1);
    expect(f.eye![0]).toBeCloseTo(p.driverEye.right, 2);
    expect(p.driverEye.right).toBeGreaterThan(0.3);
    const column = g.nodes.find((n) => n.name === 'steering-wheel')!.extras as unknown as { at: number[] }; // prettier-ignore
    expect(column.at[0]).toBeCloseTo(p.driverEye.right, 2);
  });

  it('uses the same list of surfaces as the tool that makes the models', () => {
    const kit = readFileSync('tools/vehicles/kit.py', 'utf8');
    const list = /PARTS = \[([^\]]+)\]/
      .exec(kit)![1]
      .match(/'(\w+)'/g)!
      .map((s) => s.slice(1, -1));
    expect(list).toEqual([...PARTS]);
  });
});

describe('level of detail', () => {
  it('changes with distance, with both levels drawn around the change', () => {
    const [near, far] = TRAFFIC_LEVELS;
    expect(trafficLevels(10, 1)).toEqual([0]);
    expect(trafficLevels(near, 1)).toEqual([0, 1]);
    expect(trafficLevels((near + far) / 2, 1)).toEqual([1]);
    expect(trafficLevels(far, 1)).toEqual([1, 2]);
    expect(trafficLevels(far * 2, 1)).toEqual([2]);
    expect(trafficLevels(near * 0.9, QUALITY.low.detail)).toEqual([1]);
  });

  it('leaves out small things that are far away', () => {
    const t = { range: 200, far: { from: 50 } };
    expect([10, 60, 201].map((d) => propLevel(d, t, 1))).toEqual([0, 1, null]);
  });

  it('nests the shadow maps outwards', () => {
    expect(cascadeBreaks(3, 260).map((v) => Math.round(v * 260))).toEqual([22, 76, 260]);
    for (const q of Object.values(QUALITY))
      expect(q.shadowMap * q.cascades).toBeLessThanOrEqual(6144);
  });

  it('fades street lamps before swapping them', () => {
    expect(lampShares([5, 40, 60], 2)).toEqual([1, 1]);
    expect(lampShares([5, 59, 60], 2)[1]).toBeLessThan(0.1);
    expect(lampShares([5], 2)).toEqual([1]);
  });
});

describe('mirrors', () => {
  const eye = new Vector3(0.38, 1.5, -0.12);
  const centre = new Vector3(1.05, 1.36, -0.75);

  it('look backwards from behind the glass', () => {
    const towards = new Vector3(0.1, 0, 1);
    const from = mirroredEye(eye, centre, towards, 1);
    expect(from.distanceTo(centre)).toBeCloseTo(eye.distanceTo(centre), 6);
    expect(from.z).toBeLessThan(centre.z);
  });

  it('cover the whole glass, and curved glass shows more', () => {
    const glass = new PlaneGeometry(0.2, 0.14);
    const angle = (flatness: number) => {
      const from = mirroredEye(
        new Vector3(0, 0, 0.8),
        new Vector3(),
        new Vector3(0, 0, 1),
        flatness,
      );
      const local = new Matrix4()
        .lookAt(from, new Vector3(), new Vector3(0, 1, 0))
        .setPosition(from);
      const fov = coveringAngle(local, glass, 0.2 / 0.14);
      const camera = new PerspectiveCamera(fov, 0.2 / 0.14, 0.1, 10);
      camera.updateProjectionMatrix();
      const p = new Vector3().fromBufferAttribute(glass.getAttribute('position'), 0);
      p.applyMatrix4(local.clone().invert()).applyMatrix4(camera.projectionMatrix);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThanOrEqual(1);
      return fov;
    };
    expect(angle(0.4)).toBeGreaterThan(angle(1) * 1.8);
  });
});

describe('rain on the glass', () => {
  const shape = glb('pickup-hero').nodes.find((n) => n.name === 'windscreen')!.extras as unknown as ScreenShape; // prettier-ignore

  it('sets the wipers by the rain', () => {
    expect(wiperMode(0)).toBeNull();
    expect(wiperMode(0.2)!.period).toBeGreaterThan(wiperMode(1)!.period);
    expect([0, 0.25, 0.5, 0.75].map((p) => wiperStroke(p, 1))).toEqual([0, 0.5, 1, 0.5]);
    expect(wiperStroke(0.9, 0.3)).toBe(0);
  });

  it('wets the glass, wipes it, and parks the blades when the rain ends', () => {
    const w = new Windscreen(shape, false);
    let most = 0;
    for (let i = 0; i < 300; i++) {
      w.update(1 / 60, 0.9, 20, 1);
      most = Math.max(most, w.stroke);
    }
    expect(w.wetness).toBe(1);
    expect(most).toBeGreaterThan(0.9);
    for (let i = 0; i < 60 * 40; i++) w.update(1 / 60, 0, 20, 1);
    expect(w.stroke).toBe(0);
    expect(w.wetness).toBe(0);
    w.dispose();
  });

  it('keeps the blades on the glass', () => {
    const w = new Windscreen(shape, false);
    for (let i = 0; i < 50; i++) {
      w.update(1 / 60, 1, 0, 1);
      const p = w.blades.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        expect(Number.isFinite(p.getZ(k))).toBe(true);
        expect(Math.abs(p.getX(k))).toBeLessThan(0.8);
      }
    }
    w.dispose();
  });

  it('throws up spray only at speed on a wet road', () => {
    expect(sprayRate(30, 0)).toBe(0);
    expect(sprayRate(3, 1)).toBe(0);
    expect(sprayRate(30, 1)).toBeGreaterThan(sprayRate(15, 1));
  });
});

describe('fronts of buildings', () => {
  const house = (style: Building['style'], detail = true): Building => ({
    id: 'x', ring: [0, 0, 0, 10, 16, 10, 16, 0], height: 13.2, style, seed: 0.37, known: false, detail,
  }); // prettier-ignore

  it.each(['shophouse', 'apartment', 'office', 'glass', 'house', 'industrial'] as const)(
    'stays inside the outline and height for %s, apart from what hangs out',
    (style) => {
      const { walls } = facadeMeshes([house(style)], 0);
      const p = walls!.positions;
      for (let i = 0; i < p.length; i += 3) {
        expect(p[i]).toBeGreaterThan(-1);
        expect(p[i]).toBeLessThan(17);
        expect(p[i + 1]).toBeGreaterThan(-0.01);
        expect(p[i + 1]).toBeLessThan(13.2 + 1);
      }
      expect(walls!.indices.length / 3).toBeLessThan(6000);
    },
  );

  it('sets windows back into the wall', () => {
    const { walls } = facadeMeshes([house('office')], 0);
    const { positions, info } = walls!;
    let glass = 0;
    for (let i = 0; i < info.length; i += 3) {
      if (info[i] !== FACADE.glass || Math.abs(positions[i + 2]) > 0.5) continue;
      glass++;
      expect(positions[i + 2]).toBeGreaterThan(0.1);
    }
    expect(glass).toBeGreaterThan(20);
  });

  it('is the same every time, and empty for ordinary buildings', () => {
    expect(facadeMeshes([house('shophouse')], 0)).toEqual(facadeMeshes([house('shophouse')], 0));
    expect(facadeMeshes([house('shophouse', false)], 0)).toEqual({ walls: null, fittings: null });
  });
});

describe('sector build', () => {
  const tile = buildBangkokWorld().tiles.get('-1_-3')!;

  it('yields plain numbers that can move between threads', () => {
    const build = buildSector(tile);
    const copy = structuredClone(build, { transfer: buffersOf(build) });
    expect(copy.walls!.indices.length).toBeGreaterThan(10_000);
    expect(copy.roads!.full.pavement!.positions.every(Number.isFinite)).toBe(true);
    expect(build.walls!.indices.length).toBe(0);
  });

  it('refers only to points that exist', () => {
    const b = buildSector(tile);
    for (const m of [b.walls, b.fittings, b.buildings, b.roads!.full.slab, b.roads!.full.metal]) {
      const most = [...m!.indices].reduce((a, i) => Math.max(a, i), 0);
      expect(most).toBeLessThan(m!.positions.length / 3);
      expect(m!.normals.length / 4).toBe(m!.positions.length / 3);
    }
  });
});
