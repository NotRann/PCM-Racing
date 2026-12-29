import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  MeshBasicNodeMaterial,
  Vector4,
  type Node,
} from 'three/webgpu';
import {
  Fn,
  abs,
  atan,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mod,
  positionLocal,
  screenUV,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  uniform,
  vec2,
  vec3,
  viewportSharedTexture,
} from 'three/tsl';
import { clamp } from '../core/math';

/** Written by tools/vehicles/export.py: the shape of the glass and where the wipers stand. */
export interface ScreenShape {
  x: number[];
  y: number[];
  columns: number;
  rows: number;
  /** z of the outer surface, row by row from the bottom. */
  z: number[];
  /** Angles in degrees, 0 to the right, measured on the glass. */
  wipers: { pivot: number[]; length: number; rest: number; sweep: number[] }[];
}

/** Share of the stroke at a point of the cycle: 0 parked, 1 fully turned. */
export function wiperStroke(phase: number, active: number): number {
  const half = active / 2;
  if (phase < half) return phase / half;
  return phase < active ? 2 - phase / half : 0;
}

/** Wiper speed by rain: seconds per cycle and the share of it spent moving. */
export function wiperMode(rain: number): { period: number; active: number } | null {
  if (rain < 0.03) return null;
  if (rain < 0.3) return { period: 4.2, active: 0.34 };
  return rain < 0.7 ? { period: 1.5, active: 0.93 } : { period: 0.95, active: 1 };
}

const POINTS = 13;

/** Wiper blades and the water on the windscreen. Both follow the same clock. */
export class Windscreen {
  readonly material: MeshBasicNodeMaterial;
  readonly blades = new BufferGeometry();
  private readonly uniforms = {
    rain: uniform(0),
    /** Water on the glass, which stays for a while after rain. */
    water: uniform(0),
    phase: uniform(0),
    period: uniform(1),
    active: uniform(1),
    wiping: uniform(0),
    /** Distance the running drops have moved, metres; upwards at speed. */
    flow: uniform(0),
    light: uniform(1),
  };
  private readonly slope: number;
  private mode: { period: number; active: number } | null = null;

  constructor(
    private readonly shape: ScreenShape,
    refraction: boolean,
  ) {
    const { rows, columns, z, y } = shape;
    const middle = Math.floor(columns / 2);
    const rise = y[1] - y[0];
    this.slope = Math.hypot(rise, z[(rows - 1) * columns + middle] - z[middle]) / rise;
    this.material = this.createMaterial(refraction);
    const n = shape.wipers.length * POINTS * 4;
    const position = new BufferAttribute(new Float32Array(n * 3), 3);
    position.setUsage(DynamicDrawUsage);
    this.blades.setAttribute('position', position);
    const normal = new Float32Array(n * 3);
    const surface = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      normal.set([0, 0.75, -0.66], i * 3);
      surface.set([2, 0.9], i * 2);
    }
    this.blades.setAttribute('normal', new BufferAttribute(normal, 3));
    this.blades.setAttribute('surface', new BufferAttribute(surface, 2));
    const index: number[] = [];
    for (let w = 0; w < shape.wipers.length; w++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const a = (w * POINTS + i) * 4;
        for (let k = 0; k < 4; k++) {
          const b = (k + 1) % 4;
          index.push(a + k, a + b, a + 4 + b, a + k, a + 4 + b, a + 4 + k);
        }
      }
    }
    this.blades.setIndex(index);
    this.pose(0);
    this.blades.computeBoundingSphere();
    this.blades.boundingSphere!.radius += 0.8;
  }

  private createMaterial(refraction: boolean): MeshBasicNodeMaterial {
    const u = this.uniforms;
    const { shape, slope } = this;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    // Metres on the glass, from its lower edge.
    const p = vec2(positionLocal.x, positionLocal.y.sub(shape.y[0]).mul(slope));
    type F = Node<'float'>;
    const random = (q: Node<'vec2'>, k: number) =>
      fract(sin(dot(q, vec2(127.1, 311.7)).add(k)).mul(43758.5453));

    // Seconds since a blade last passed; long where no blade reaches.
    let age: F = float(60);
    for (const w of shape.wipers) {
      const at = p.sub(vec2(w.pivot[0], (w.pivot[1] - shape.y[0]) * slope));
      const from = (w.sweep[0] * Math.PI) / 180;
      const to = (w.sweep[1] * Math.PI) / 180;
      const share = float(from)
        .sub(atan(at.y, at.x))
        .div(from - to);
      const r = length(at);
      const reached = step(0, share).mul(step(share, 1)).mul(step(0.07, r)).mul(step(r, w.length));
      const out = share.mul(u.active).mul(0.5);
      const back = u.active.sub(out);
      const since = min(fract(u.phase.sub(out)), fract(u.phase.sub(back))).mul(u.period);
      age = min(age, mix(float(60), since, reached.mul(u.wiping))) as unknown as F;
    }

    /** Returns the tilt of the water surface and its cover: x, y, share. */
    const drops = Fn(([cell, density, seed]: [F, F, F]) => {
      const q = p.div(cell).add(seed.mul(7.31));
      const id = floor(q);
      const k = seed.mul(13);
      const h = random(id, 1.7).add(k).fract();
      const at = vec2(random(id, 5.1), random(id, 9.7)).mul(0.5).add(0.25);
      const size = h.mul(0.2).add(0.1);
      const d = fract(q).sub(at).div(size);
      const r = length(d);
      const there = step(random(id, 21.3), density);
      const inside = smoothstep(1, 0.82, r).mul(there);
      return vec3(d.mul(inside), inside);
    });
    /** Drops that run over the glass and leave a trail of small ones. */
    const runs = Fn(() => {
      const width = float(0.05);
      const column = floor(p.x.div(width));
      const h = fract(sin(column.mul(91.7)).mul(4375.5));
      const pace = h.mul(1.1).add(0.6);
      const travel = p.y.sub(u.flow.mul(pace)).add(h.mul(3));
      const span = float(0.85);
      const y = mod(travel, span);
      const turn = floor(travel.div(span));
      const there = step(
        fract(sin(column.mul(3.1).add(turn.mul(17.3))).mul(951.1)),
        u.rain.mul(0.75),
      );
      const wobble = sin(p.y.mul(21).add(h.mul(9))).mul(0.006);
      const dx = p.x.sub(column.add(0.5).mul(width)).sub(wobble);
      const head = vec2(dx.div(0.0065), y.sub(0.5).div(0.011));
      const r = length(head);
      const inside = smoothstep(1, 0.8, r);
      const tail = smoothstep(0.0042, 0.002, abs(dx))
        .mul(step(y, 0.5))
        .mul(smoothstep(0.12, 0.5, y));
      const cover = max(inside, tail.mul(0.55)).mul(there);
      return vec3(vec2(head.x.mul(inside).add(dx.div(0.0042).mul(tail).mul(0.6)), head.y.mul(inside)).mul(there), cover); // prettier-ignore
    });

    const grown = exp(age.mul(u.rain).mul(-0.9)).oneMinus().mul(u.water);
    const layers = [
      drops(float(0.02), grown.mul(0.75), float(0.13)),
      drops(float(0.011), grown.mul(0.85), float(0.57)),
      drops(float(0.034), grown.mul(0.3), float(0.81)),
    ];
    const late = smoothstep(0.25, 1.1, age);
    const run = runs().mul(late).mul(u.water);
    let tilt = run.xy as unknown as Node<'vec2'>;
    let cover = run.z as unknown as F;
    for (const l of layers) {
      tilt = tilt.add(l.xy) as unknown as Node<'vec2'>;
      cover = max(cover, l.z) as unknown as F;
    }
    // A blade leaves a thin film that breaks up within a moment.
    const film = exp(age.mul(-3.2)).mul(u.water).mul(u.wiping);
    const bend = tilt.mul(-0.045).add(vec2(sin(p.y.mul(160)).mul(film).mul(0.0022), 0));
    const steep = tilt.dot(tilt).clamp(0, 1);
    const rim = smoothstep(0.35, 1, steep);
    if (refraction) {
      const behind = viewportSharedTexture(screenUV.add(vec2(bend.x, bend.y))).rgb;
      const glint = smoothstep(0.75, 0.95, tilt.y.mul(0.8).add(sqrt(steep.oneMinus()).mul(0.45)));
      m.colorNode = behind.mul(rim.mul(-0.55).add(1)).add(vec3(0.75, 0.82, 0.9).mul(glint).mul(u.light).mul(0.25)); // prettier-ignore
      m.opacityNode = max(cover, film.mul(0.75)).clamp(0, 1);
    } else {
      m.colorNode = select(tilt.y.greaterThan(0), vec3(0.62, 0.68, 0.74), vec3(0.05)).mul(u.light);
      m.opacityNode = cover.mul(rim.mul(0.4).add(0.14)).add(film.mul(0.06));
    }
    return m;
  }

  /** `light` is the brightness outside, for the highlights in the drops. */
  update(dt: number, rain: number, speed: number, light: number): void {
    const u = this.uniforms;
    u.rain.value = rain;
    u.light.value = light;
    const wet = rain > 0.02;
    u.water.value = clamp(u.water.value + (wet ? dt * (0.3 + rain) : -dt / 25), 0, 1);
    // Wind along the glass beats gravity from about 45 km/h.
    u.flow.value += dt * clamp((speed - 12.5) * 0.045, -0.35, 1.1);
    if (Math.abs(u.flow.value) > 400) u.flow.value = 0;
    // A cycle that has begun is finished, so the blades always return to rest.
    if (!this.mode || u.phase.value >= this.mode.active) this.mode = wiperMode(rain);
    if (this.mode) {
      const next = u.phase.value + dt / this.mode.period;
      if (next >= 1) this.mode = wiperMode(rain);
      u.phase.value = this.mode ? next % 1 : 0;
      if (this.mode) {
        u.period.value = this.mode.period;
        u.active.value = this.mode.active;
      }
    }
    u.wiping.value = this.mode ? 1 : 0;
    this.pose(this.stroke);
  }

  /** Water on the glass, 0-1. */
  get wetness(): number {
    return this.uniforms.water.value;
  }

  /** 0 parked, 1 fully turned. */
  get stroke(): number {
    return this.mode ? wiperStroke(this.uniforms.phase.value, this.mode.active) : 0;
  }

  /** z of the glass at a place given in the vehicle's frame. */
  private surface(x: number, y: number): number {
    const s = this.shape;
    const a = clamp((x - s.x[0]) / (s.x[1] - s.x[0]), 0, 1) * (s.columns - 1);
    const b = clamp((y - s.y[0]) / (s.y[1] - s.y[0]), 0, 1) * (s.rows - 1);
    const i = Math.min(s.columns - 2, Math.floor(a));
    const k = Math.min(s.rows - 2, Math.floor(b));
    const at = (r: number, c: number) => s.z[r * s.columns + c];
    const near = at(k, i) + (at(k, i + 1) - at(k, i)) * (a - i);
    const far = at(k + 1, i) + (at(k + 1, i + 1) - at(k + 1, i)) * (a - i);
    return near + (far - near) * (b - k);
  }

  private pose(stroke: number): void {
    const { shape, slope } = this;
    const position = this.blades.getAttribute('position') as BufferAttribute;
    const at = new Vector4();
    shape.wipers.forEach((w, n) => {
      const angle = ((w.sweep[0] + (w.sweep[1] - w.sweep[0]) * stroke) * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      for (let i = 0; i < POINTS; i++) {
        const r = (w.length * i) / (POINTS - 1);
        // The arm is a little stouter than the rubber.
        const half = i < 5 ? 0.0075 : 0.005;
        for (let k = 0; k < 4; k++) {
          const across = k === 0 || k === 3 ? -half : half;
          const lift = k < 2 ? 0.004 : i < 5 ? 0.03 : 0.022;
          const x = w.pivot[0] + dx * r - dy * across;
          const y = w.pivot[1] + (dy * r + dx * across) / slope;
          at.set(x, y, this.surface(x, y), 0);
          // Away from the glass: up and towards the nose.
          position.setXYZ((n * POINTS + i) * 4 + k, at.x, at.y + lift * 0.8, at.z - lift * 0.55);
        }
      }
    });
    position.needsUpdate = true;
  }

  dispose(): void {
    this.material.dispose();
    this.blades.dispose();
  }
}
