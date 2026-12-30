import { Matrix4, PerspectiveCamera, Plane, Vector3, Vector4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { TROPICAL_CITY, lightAt } from '../../src/environment/lightingProfiles';
import {
  BENCHMARK_CASES,
  BenchmarkRunner,
  benchmarkText,
  isSoftware,
  loadPlan,
  median,
  medianResult,
  planFrom,
  savePlan,
  summarise,
  type BenchmarkCase,
  type ConfigResult,
  type FrameSample,
} from '../../src/gameplay/benchmark';
import { BLEND, levelsAt } from '../../src/rendering/detailFade';
import {
  clipProjection,
  mirrorMatrix,
  reflectionStrength,
} from '../../src/rendering/roadReflection';
import { shadowDue } from '../../src/rendering/skyLighting';

describe('lighting through the evening', () => {
  const at = (height: number) => lightAt(TROPICAL_CITY, height);

  it('changes without steps', () => {
    for (let h = -14; h < 60; h += 0.1) {
      const [a, b] = [at(h), at(h + 0.1)];
      expect(Math.abs(b.exposure - a.exposure)).toBeLessThan(0.08);
      expect(Math.abs(b.sunIntensity - a.sunIntensity)).toBeLessThan(0.5);
      expect(Math.abs(b.lamps - a.lamps)).toBeLessThan(0.1);
      a.zenith.forEach((v, i) => expect(Math.abs(b.zenith[i] - v)).toBeLessThan(0.05));
    }
  });

  it('has warm light before sunset, blue light after it, and lamps at dusk', () => {
    const golden = at(6);
    expect(golden.sun[0]).toBeGreaterThan(golden.sun[2] * 1.4);
    expect(golden.lamps).toBeLessThan(0.3);
    const blue = at(-6);
    expect(blue.sunIntensity).toBe(0);
    expect(blue.zenith[2]).toBeGreaterThan(blue.zenith[0]);
    expect(blue.lamps).toBeGreaterThan(0.6);
    expect(at(40).lamps).toBe(0);
  });
});

describe('reflection in wet roads', () => {
  it('mirrors points in the road, twice gives the same point', () => {
    const plane = new Plane().setFromNormalAndCoplanarPoint(new Vector3(0.1, 1, 0).normalize(), new Vector3(3, 7, 2)); // prettier-ignore
    const m = mirrorMatrix(plane);
    const p = new Vector3(5, 12, -4);
    const q = p.clone().applyMatrix4(m);
    expect(plane.distanceToPoint(q)).toBeCloseTo(-plane.distanceToPoint(p), 9);
    expect(q.applyMatrix4(m).distanceTo(p)).toBeLessThan(1e-9);
  });

  it('cuts off what is below the road in all ways of storing depth', () => {
    // Kept is what lies above a plane one metre below the camera.
    const plane = new Vector4(0, 1, 0, 1);
    const camera = new PerspectiveCamera(60, 1.6, 0.1, 500);
    camera.updateProjectionMatrix();
    const near = 0.1;
    const far = 500;
    const p = camera.projectionMatrix.elements;
    const versions: ['reversed' | 'zero-to-one' | 'symmetric', number, number][] = [
      ['symmetric', p[10], p[14]],
      ['zero-to-one', -far / (far - near), (-far * near) / (far - near)],
      ['reversed', near / (far - near), (far * near) / (far - near)],
    ];
    for (const [depth, a, b] of versions) {
      const m = new Matrix4().copy(camera.projectionMatrix);
      m.elements[10] = a;
      m.elements[14] = b;
      const inside = (y: number) => {
        const c = new Vector4(0.3, y, -8, 1).applyMatrix4(m);
        const z = c.z / c.w;
        return depth === 'reversed' ? z <= 1 : z >= (depth === 'symmetric' ? -1 : 0);
      };
      clipProjection(m, plane, depth);
      expect(inside(-0.9), depth).toBe(true);
      expect(inside(2), depth).toBe(true);
      expect(inside(-1.1), depth).toBe(false);
    }
  });

  it('appears only on wet roads', () => {
    expect(reflectionStrength(0)).toBe(0);
    expect(reflectionStrength(0.2)).toBe(0);
    expect(reflectionStrength(1)).toBe(1);
  });
});

describe('sharing work between frames and levels of detail', () => {
  it('draws two levels around a change and one elsewhere', () => {
    expect(levelsAt(10, [40, 90])).toEqual([0]);
    expect(levelsAt(40 + BLEND / 2, [40, 90])).toEqual([0, 1]);
    expect(levelsAt(60, [40, 90])).toEqual([1]);
    expect(levelsAt(500, [40, 90])).toEqual([2]);
  });

  it('never renews both far shadow maps in one frame', () => {
    const counts = [0, 0, 0];
    for (let f = 0; f < 8; f++) {
      const due = [0, 1, 2].filter((i) => shadowDue(i, f));
      expect(due.length).toBeLessThanOrEqual(2);
      due.forEach((i) => counts[i]++);
    }
    expect(counts).toEqual([8, 4, 2]);
  });
});

const sample = (frameMs: number, more: Partial<FrameSample> = {}): FrameSample => ({
  frameMs, cpuMs: 4, gpuMs: null, drawCalls: 200, triangles: 1e6, gpuBytes: 200 * 1048576, heapBytes: null, ...more,
}); // prettier-ignore

describe('benchmark', () => {
  it('works out the mean, the slowest hundredth and long frames', () => {
    const r = summarise('road', [...Array(198).fill(sample(10)), sample(100), sample(100)], 1.5);
    expect(r.frameMs).toBeCloseTo(10.9);
    expect(r.fps).toBeCloseTo(1000 / 10.9);
    expect(r.low1).toBeCloseTo(10);
    expect(r.spikes).toBe(2);
    expect(r.worstMs).toBe(100);
    expect(r.gpuMs).toBeNull();
    expect(r.gpuMB).toBeCloseTo(200);
    expect(summarise('road', [], 0).fps).toBe(0);
  });

  it('takes the median of the runs, so one disturbed run does not count', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    const run = (ms: number) => summarise('road', [sample(ms, { gpuMs: ms / 2 })], 1);
    const r = medianResult([run(10), run(80), run(12)]);
    expect(r.frameMs).toBe(12);
    expect(r.gpuMs).toBe(6);
    expect(r.id).toBe('road');
  });

  it('goes through every case in every run, waiting until the world has loaded', () => {
    const prepared: string[] = [];
    let busy = 0;
    let loads = 0;
    const runner = new BenchmarkRunner(
      {
        prepare: (c: BenchmarkCase) => {
          prepared.push(c.id);
          busy = 5;
        },
        busy: () => busy-- > 0,
        sample,
        advance: () => void loads++,
        sectors: () => ({ loads, lastLoadMs: 30 }),
      },
      2,
      1,
    );
    let out = null;
    let frames = 0;
    while (!out && frames++ < 1e5) out = runner.frame(20);
    expect(prepared).toEqual([...BENCHMARK_CASES, ...BENCHMARK_CASES].map((c) => c.id));
    expect(out!.map((r) => r.id)).toEqual(BENCHMARK_CASES.map((c) => c.id));
    expect(out![0].frames).toBe(50);
    const flight = out!.find((r) => r.id === 'flight')!;
    expect(flight.frames).toBe(100);
    expect(flight.sectors!.loaded).toBeGreaterThan(90);
    expect(flight.sectors!.loadMs).toBe(30);
  });

  it('reads its settings from the address and keeps them over a reload', () => {
    expect(planFrom(new URLSearchParams('quality=low'))).toBeNull();
    const all = planFrom(new URLSearchParams('benchmark'))!;
    expect(all.configs).toHaveLength(6);
    expect(all.runs).toBe(3);
    const one = planFrom(new URLSearchParams('benchmark=high&backends=webgl&runs=1&seconds=2'))!;
    expect(one).toEqual({ configs: [{ quality: 'high', backend: 'webgl' }], runs: 1, seconds: 2, results: [] }); // prettier-ignore
    expect(planFrom(new URLSearchParams('benchmark=nonsense&runs=-4&seconds=x'))!.runs).toBe(3);
    const kept = new Map<string, string>();
    const store = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    };
    savePlan(store, one);
    expect(loadPlan(store)).toEqual(one);
    savePlan(store, null);
    expect(loadPlan(store)).toBeNull();
  });

  it('says so when no graphics card was used', () => {
    const result: ConfigResult = {
      quality: 'high', askedBackend: 'webgl', backend: 'WebGL 2', width: 1920, height: 1080, runs: 1,
      device: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
      cases: [summarise('road', [sample(500)], 1)],
    }; // prettier-ignore
    const about = { build: 'x', browser: 'y', threads: 4, screen: 'z' };
    expect(isSoftware(result.device)).toBe(true);
    expect(isSoftware('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe(false);
    expect(benchmarkText([result], about)).toContain('SOFTWARE RENDERING');
    const real = benchmarkText([{ ...result, device: 'NVIDIA GeForce RTX 3060' }], about);
    expect(real).not.toContain('SOFTWARE');
    expect(real).toContain('2.0 fps');
    const none = { ...result, askedBackend: 'webgpu', cases: [] };
    expect(benchmarkText([none], about)).toContain('not available');
  });
});
