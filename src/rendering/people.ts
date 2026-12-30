import {
  Color,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshStandardNodeMaterial,
  NearestFilter,
  RGBAFormat,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu';
import {
  Fn,
  attribute,
  cos,
  float,
  int,
  ivec2,
  max,
  mix,
  positionGeometry,
  normalGeometry,
  sin,
  smoothstep,
  step,
  textureLoad,
  transformNormalToView,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import type { Clip, Person } from '../life/streetLife';
import type { ShownVehicle } from '../traffic/simulation';
import { always, bandMask, levelsAt } from './detailFade';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldUniforms } from './materials';
import { FINE, SHADOW_ONLY } from './skyLighting';
import { loadModel, type VehicleModel } from './vehicleModels';

/** Kinds of surface, in the order of LOOK in tools/people/make.py. */
const LOOK = ['skin', 'hair', 'shirt', 'trousers', 'shoes', 'extra', 'visor', 'eyes', 'sole'] as const; // prettier-ignore

export const WALKERS = ['man', 'woman', 'elder', 'student', 'clerk'] as const;
const MODELS = [...WALKERS, 'cook', 'driver', 'passenger', 'rider', 'rider-visor'] as const;
type ModelName = (typeof MODELS)[number];

export interface PeopleModels {
  models: Map<ModelName, VehicleModel>;
  /** Three rows of four numbers for each bone in each frame. */
  moves: Float32Array;
  bones: number;
  clips: Record<Clip, [first: number, count: number]>;
}

export async function loadPeople(baseUrl: string): Promise<PeopleModels> {
  const folder = `${baseUrl}assets/people/`;
  const [moves, ...models] = await Promise.all([
    fetch(`${folder}moves.bin`).then((r) => {
      if (!r.ok) throw new Error(`moves.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    ...MODELS.map((n) => loadModel(`${folder}${n}.glb`)),
  ]);
  const facts = models[0].facts as unknown as { bones: number; clips: PeopleModels['clips'] };
  return {
    models: new Map(MODELS.map((n, i) => [n, models[i]])),
    moves: new Float32Array(moves),
    bones: facts.bones,
    clips: facts.clips,
  };
}

/** The two frames next to a place in a clip, and the share of the second. */
export function framesAt(
  [first, count]: readonly [number, number],
  phase: number,
): [a: number, b: number, share: number] {
  const t = (((phase % 1) + 1) % 1) * count;
  const i = Math.floor(t) % count;
  return [first + i, first + ((i + 1) % count), t - Math.floor(t)];
}

/** Metres at which the fine figure gives way, then the middle one, before the quality setting. */
export const PEOPLE_LEVELS = [22, 75] as const;
const MOST = [40, 90, 160] as const;

const SHIRTS = [0xe8e6df, 0x26303f, 0x9fb4c8, 0x7a1f22, 0xd8c9a4, 0x1b1c1f, 0x4c6b52, 0xc7762e, 0x8b8f94, 0xf0efe9, 0x3c5f8c, 0xc98a94].map((c) => new Color(c)); // prettier-ignore
const TROUSERS = [0x1d2433, 0x2b2c2f, 0x3b4a63, 0x6b604d, 0x121316, 0x4a4137, 0x7d8088].map((c) => new Color(c)); // prettier-ignore
const EXTRAS = [0x1c1d20, 0xb3271e, 0xe9e7e1, 0x2a4a7a, 0x4b3527, 0xd9a514, 0x5c2f55].map((c) => new Color(c)); // prettier-ignore

/** Numbers for each person drawn. */
const STRIDE = 22;

interface Batch {
  mesh: Mesh<InstancedBufferGeometry>;
  data: InstancedInterleavedBuffer;
  /** x, y, z, heading. */
  place: InterleavedBufferAttribute;
  /** Frame, next frame, share of it, size. */
  pose: InterleavedBufferAttribute;
  /** Shirt colour and skin tone; trousers and stripes; bag, cap or helmet and pitch. */
  one: InterleavedBufferAttribute;
  two: InterleavedBufferAttribute;
  three: InterleavedBufferAttribute;
  count: number;
  most: number;
}

export interface Sitting {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  look: number;
  passenger: boolean;
}

/** All people of the scene: one call for each figure and level of detail. */
export class PeopleRenderer {
  private readonly batches = new Map<string, Batch>();
  private readonly texture: DataTexture;
  private readonly moving: MeshStandardNodeMaterial;
  private readonly still: MeshStandardNodeMaterial;

  constructor(
    private readonly scene: Scene,
    uniforms: WorldUniforms,
    private readonly people: PeopleModels,
    private readonly detail: number,
  ) {
    const { moves, bones } = people;
    this.texture = new DataTexture(moves, bones * 3, moves.length / (bones * 12), RGBAFormat, FloatType); // prettier-ignore
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
    this.moving = personMaterial(uniforms, this.texture);
    this.still = personMaterial(uniforms, null);
    const edges = PEOPLE_LEVELS.map((d) => d * detail);
    const add = (name: ModelName, level: number, most: number, moving: boolean, last: number) => {
      const source = people.models.get(name)!.parts.get(`body-${level}`);
      if (!source) return;
      const from = level === 0 ? 0 : edges[level - 1];
      const to = level === last ? 0 : edges[level];
      const batch = this.batch(source, moving, most, from, to);
      batch.mesh.name = `${name}/${level}`;
      this.batches.set(batch.mesh.name, batch);
    };
    // One plain figure for each group throws the shadows of all of them.
    const shade = (key: string, name: ModelName, most: number, moving: boolean) => {
      const source = people.models.get(name)?.parts.get('body-1');
      if (!source) return;
      const batch = this.batch(source, moving, most, 0, 0);
      batch.mesh.name = key;
      batch.mesh.castShadow = true;
      batch.mesh.layers.set(SHADOW_ONLY);
      this.batches.set(key, batch);
    };
    shade('shade-walkers', 'man', MOST[0] + MOST[1], true);
    shade('shade-riders', 'rider', 60, false);
    for (const name of [...WALKERS, 'cook'] as const) {
      add(name, 0, MOST[0], true, 2);
      add(name, 1, MOST[1], true, 2);
    }
    add('man', 2, MOST[2], true, 2);
    for (const name of ['rider', 'rider-visor'] as const) {
      [0, 1, 2].forEach((l) => add(name, l, 60, false, 2));
    }
    for (const name of ['driver', 'passenger'] as const) {
      [0, 1].forEach((l) => add(name, l, 30, false, 1));
    }
  }

  private batch(source: BufferGeometry, moving: boolean, most: number, from: number, to: number): Batch {
    const g = new InstancedBufferGeometry();
    for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
    g.setIndex(source.index);
    // One buffer for all numbers of an instance: WebGPU allows no more than eight in a mesh.
    const data = new InstancedInterleavedBuffer(new Float32Array(most * STRIDE), STRIDE);
    data.setUsage(DynamicDrawUsage);
    const make = (name: string, at: number, size = 4) => {
      const a = new InterleavedBufferAttribute(data, size, at);
      g.setAttribute(name, a);
      return a;
    };
    const out = { data, place: make('place', 0), pose: make('pose', 4), one: make('one', 8), two: make('two', 12), three: make('three', 16) };
    const band = make('band', 20, 2);
    for (let i = 0; i < most; i++) band.setXY(i, from, to);
    g.instanceCount = 0;
    const mesh = new Mesh(g, moving ? this.moving : this.still);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.receiveShadow = true;
    mesh.layers.set(FINE);
    this.scene.add(mesh);
    return { mesh, ...out, count: 0, most };
  } // prettier-ignore

  /** Everything in world coordinates; `range` cuts off riders as it does people on foot. */
  update(
    walkers: readonly Person[],
    riders: Iterable<ShownVehicle>,
    seated: readonly Sitting[],
    origin: FloatingOrigin,
    eye: { x: number; y: number; z: number },
    ahead: { x: number; y: number; z: number },
    all: boolean,
    range: number,
  ): void {
    for (const b of this.batches.values()) b.count = 0;
    const edges = PEOPLE_LEVELS.map((d) => d * this.detail);
    const behind = (x: number, y: number, z: number) =>
      !all && (x - eye.x) * ahead.x + (y - eye.y) * ahead.y + (z - eye.z) * ahead.z < -8;
    for (const p of walkers) {
      if (behind(p.x, p.y, p.z)) continue;
      const name: ModelName = p.clip === 'cook' ? 'cook' : WALKERS[Math.floor(p.look * WALKERS.length)]; // prettier-ignore
      const frames = framesAt(this.people.clips[p.clip], p.phase);
      for (const l of levelsAt(p.distance, edges)) {
        this.put(l === 2 ? 'man/2' : `${name}/${l}`, p, origin, frames, p.look, 0);
      }
      if (p.distance < edges[1]) this.put('shade-walkers', p, origin, frames, p.look, 0);
    }
    for (const v of riders) {
      if (v.kind !== 'motorcycle') continue;
      const { x, y, z } = v.position;
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      if (d > range || behind(x, y, z)) continue;
      const name = v.tint < 0.5 ? 'rider' : 'rider-visor';
      const at = { x, y, z, heading: v.heading };
      if (d < edges[1]) this.put('shade-riders', at, origin, [0, 0, 0], 0, v.pitch, false);
      for (const l of levelsAt(d, edges)) {
        this.put(`${name}/${l}`, at, origin, [0, 0, 0], (v.tint * 7.3) % 1, v.pitch, false);
      }
    }
    for (const s of seated) {
      const d = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z);
      const name = s.passenger ? 'passenger' : 'driver';
      for (const l of levelsAt(d, edges.slice(0, 1))) {
        this.put(`${name}/${l}`, s, origin, [0, 0, 0], s.look, s.pitch, false);
      }
    }
    for (const b of this.batches.values()) {
      b.mesh.visible = b.count > 0;
      b.mesh.geometry.instanceCount = b.count;
      if (b.count === 0) continue;
      b.data.clearUpdateRanges();
      b.data.addUpdateRange(0, b.count * STRIDE);
      b.data.needsUpdate = true;
    }
  }

  private put(
    key: string,
    at: { x: number; y: number; z: number; heading: number },
    origin: FloatingOrigin,
    [a, b, share]: readonly [number, number, number],
    look: number,
    pitch: number,
    varied = true,
  ): void {
    const batch = this.batches.get(key);
    if (!batch || batch.count >= batch.most) return;
    const i = batch.count++;
    const more = (k: number) => (look * k) % 1;
    const [x, y, z] = origin.toRender(at);
    batch.place.setXYZW(i, x, y, z, at.heading);
    // Seats and machines fit one size only.
    batch.pose.setXYZW(i, a, b, share, varied ? 0.92 + more(31.7) * 0.15 : 1);
    const shirt = SHIRTS[Math.floor(more(13.3) * SHIRTS.length)];
    const legs = TROUSERS[Math.floor(more(17.9) * TROUSERS.length)];
    const extra = EXTRAS[Math.floor(more(23.1) * EXTRAS.length)];
    batch.one.setXYZW(i, shirt.r, shirt.g, shirt.b, more(29.3));
    batch.two.setXYZW(i, legs.r, legs.g, legs.b, more(37.7) < 0.22 ? 1 : 0);
    batch.three.setXYZW(i, extra.r, extra.g, extra.b, pitch);
  }

  /** People drawn in the last frame at each level of detail. */
  get levels(): number[] {
    const sum = [0, 0, 0];
    for (const [key, b] of this.batches) if (key.includes('/')) sum[Number(key.slice(-1))] += b.count; // prettier-ignore
    return sum;
  }

  dispose(): void {
    for (const b of this.batches.values()) {
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
    }
    this.batches.clear();
    this.texture.dispose();
    this.moving.dispose();
    this.still.dispose();
  }
}

/**
 * Cloth, skin and hair in one material. With `moves` the points follow two bones each, whose turns
 * are read from a picture; that keeps a hundred people in motion without work for the processor.
 */
function personMaterial(
  uniforms: WorldUniforms,
  moves: DataTexture | null,
): MeshStandardNodeMaterial {
  const wet = uniforms.wetness as unknown as ReturnType<typeof float>;
  const share = uniforms.skyShare as unknown as ReturnType<typeof float>;
  const night = uniforms.night as unknown as ReturnType<typeof float>;
  const m = new MeshStandardNodeMaterial();
  const place = attribute<'vec4'>('place', 'vec4');
  // Not `move`: that word is reserved in WebGPU's shading language.
  const move = attribute<'vec4'>('pose', 'vec4');
  const one = attribute<'vec4'>('one', 'vec4');
  const two = attribute<'vec4'>('two', 'vec4');
  const three = attribute<'vec4'>('three', 'vec4');
  const surface = attribute<'vec2'>('surface', 'vec2');

  type V3 = ReturnType<typeof vec3>;
  /** A point, or with w = 0 a direction, in the pose of the moment. */
  const posed = (v: V3, w: number): V3 => {
    if (!moves) return v;
    return Fn(() => {
      const packed = attribute<'vec2'>('uv', 'vec2');
      const second = int(packed.x.div(32).add(0.001));
      const first = int(packed.x.sub(float(second).mul(32)).add(0.5));
      const p = vec4(v, w);
      const bone = (b: ReturnType<typeof int>) => {
        const row = (r: number) => {
          const at = (frame: ReturnType<typeof float>) => textureLoad(moves, ivec2(b.mul(3).add(r), int(frame.add(0.5)))); // prettier-ignore
          return mix(at(move.x as never), at(move.y as never), move.z).dot(p);
        };
        return vec3(row(0), row(1), row(2));
      };
      return mix(bone(second), bone(first), packed.y);
    })() as unknown as V3;
  };
  const [ch, sh, cp, sp] = [cos(place.w), sin(place.w), cos(three.w), sin(three.w)];
  /** Turned as the vehicles are: nose up by the pitch, then round to the heading. */
  const turned = (q: V3): V3 => {
    const y = q.y.mul(cp).sub(q.z.mul(sp));
    const z = q.y.mul(sp).add(q.z.mul(cp));
    return vec3(q.x.mul(ch).sub(z.mul(sh)), y, q.x.mul(sh).add(z.mul(ch))) as unknown as V3;
  };
  m.positionNode = turned(posed(positionGeometry as unknown as V3, 1).mul(move.w) as unknown as V3).add(place.xyz); // prettier-ignore
  m.normalNode = transformNormalToView(varying(turned(posed(normalGeometry as unknown as V3, 0)))).normalize(); // prettier-ignore

  const is = (name: (typeof LOOK)[number]) => {
    const i = LOOK.indexOf(name);
    return step(i - 0.5, surface.x).mul(step(surface.x, i + 0.5));
  };
  const skin = mix(vec3(0.66, 0.44, 0.31), vec3(0.34, 0.19, 0.115), one.w);
  const hair = mix(vec3(0.011, 0.009, 0.008), vec3(0.05, 0.03, 0.02), step(0.86, one.w));
  // Some shirts have stripes across the body.
  const stripe = step(0.5, positionGeometry.y.mul(19).fract()).mul(two.w).mul(0.55);
  const shirt = mix(one.xyz, one.xyz.mul(0.25).add(0.02), stripe);
  const base = skin.mul(is('skin'))
    .add(hair.mul(is('hair')))
    .add(shirt.mul(is('shirt')))
    .add(two.xyz.mul(is('trousers')))
    .add(vec3(0.03, 0.026, 0.024).mul(is('shoes')))
    .add(three.xyz.mul(is('extra')))
    .add(vec3(0.012, 0.013, 0.015).mul(is('visor')))
    .add(vec3(0.012, 0.009, 0.008).mul(is('eyes')))
    .add(vec3(0.34, 0.33, 0.31).mul(is('sole'))); // prettier-ignore
  const cloth = max(is('shirt'), is('trousers'));
  m.colorNode = base
    .mul(surface.y.mul(0.5).add(0.5))
    .mul(mix(float(1), float(0.62), wet.mul(cloth)));
  m.roughnessNode = float(0.88)
    .sub(is('skin').mul(0.32))
    .sub(is('hair').mul(0.34))
    .sub(is('shoes').mul(0.35))
    .sub(is('extra').mul(moves ? 0.2 : 0.55))
    .sub(is('visor').mul(0.8));
  m.aoNode = surface.y.mul(0.6).add(0.4).mul(share);
  // A little light from shops and lamps, or nobody would be seen at night.
  m.emissiveNode = base
    .mul(night)
    .mul(0.03)
    .mul(smoothstep(0, 1, surface.y));
  m.maskNode = bandMask();
  m.maskShadowNode = always();
  return m;
}
