import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three/webgpu';
import { exp, float, smoothstep, uv, vec3 } from 'three/tsl';
import { TRAFFIC_CLASSES, type TrafficKind, type TrafficVehicle } from '../traffic/simulation';
import { carMaterial, paintFor, partIndex } from './carMaterial';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldUniforms } from './materials';
import { box, merged } from './shapes';
import { SHADOW_ONLY } from './skyLighting';
import {
  loadVehicleModel,
  shareGeometry,
  wheelSpots,
  wholeVehicle,
  type VehicleModel,
} from './vehicleModels';

const MOST = 90;
const NEAR_MOST = 24;
/** Metres at which the finest and the middle model give way, before the quality setting. */
export const TRAFFIC_LEVELS = [38, 130] as const;
/** Upper and lower colours of invented taxi liveries. */
const TAXIS: [number, number][] = [
  [0xd8b400, 0x0d6b3a], [0xd9489a, 0xd9489a], [0xd86a10, 0xd86a10], [0x2a7fc2, 0xb9c4cc], [0xd8b400, 0x0d6b3a],
]; // prettier-ignore

/** Which level a vehicle is drawn with; keeps the present one a little longer to avoid flicker. */
export function trafficLevel(
  distance: number,
  present: number | undefined,
  detail: number,
): number {
  const slack = (edge: number, inside: boolean) => edge * detail * (inside ? 1.08 : 1);
  if (distance < slack(TRAFFIC_LEVELS[0], present === 0)) return 0;
  return distance < slack(TRAFFIC_LEVELS[1], present !== undefined && present <= 1) ? 1 : 2;
}

interface Batch {
  mesh: InstancedMesh;
  data: InstancedBufferAttribute[];
  count: number;
  most: number;
}

interface Fleet {
  model: VehicleModel;
  bodies: Batch[];
  /** Middle model that throws the shadow of the two finer levels. */
  shadow: Batch;
  wheels: Batch;
  twins: Batch | null;
}

export type TrafficModels = Map<TrafficKind, VehicleModel>;

const KINDS = Object.keys(TRAFFIC_CLASSES) as TrafficKind[];

export async function loadTrafficModels(baseUrl: string): Promise<TrafficModels> {
  const list = await Promise.all(
    KINDS.map(
      async (kind) =>
        [kind, await loadVehicleModel(baseUrl, kind === 'taxi' ? 'sedan' : kind)] as const,
    ),
  );
  return new Map(list);
}

/** Draws all traffic with one call per class and level of detail. */
export class TrafficRenderer {
  private readonly fleets = new Map<TrafficKind, Fleet>();
  private readonly level = new Map<string, number>();
  private readonly glow: InstancedMesh;
  private readonly materials: Material[] = [];
  private readonly geometries: BufferGeometry[] = [];

  constructor(
    private readonly scene: Scene,
    uniforms: WorldUniforms,
    models: TrafficModels,
    private readonly detail: number,
  ) {
    const material = carMaterial(uniforms);
    this.materials.push(material);
    const batch = (g: BufferGeometry, most: number, shadow: boolean): Batch => {
      const data = ['paint', 'lower', 'lights'].map((name) => {
        const a = new InstancedBufferAttribute(new Float32Array(most * 3), 3);
        a.setUsage(DynamicDrawUsage);
        g.setAttribute(name, a);
        return a;
      });
      const mesh = new InstancedMesh(g, material, most);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      // Instances move all the time; what cannot be seen is left out in update().
      mesh.frustumCulled = false;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.geometries.push(g);
      scene.add(mesh);
      return { mesh, data, count: 0, most };
    };
    for (const kind of KINDS) {
      const model = models.get(kind)!;
      const sign = (g: BufferGeometry) =>
        kind === 'taxi' ? merged([g, roofSign(model.facts.height)]) : g;
      const near = model.parts.get('body-0')!;
      const plain = near.clone();
      plain.deleteAttribute('uv');
      const twin = model.parts.get('wheel-double-0');
      const middle = sign(wholeVehicle(model, 1));
      const shadow = batch(shareGeometry(middle), MOST, true);
      shadow.mesh.layers.set(SHADOW_ONLY);
      this.fleets.set(kind, {
        model,
        shadow,
        bodies: [
          batch(kind === 'taxi' ? sign(plain) : shareGeometry(near), NEAR_MOST, false),
          batch(middle, MOST, false),
          batch(sign(wholeVehicle(model, 2)), MOST, false),
        ],
        // The body's own shadow covers the wheels.
        wheels: batch(shareGeometry(model.parts.get('wheel-0')!), NEAR_MOST * 4, false),
        twins: twin ? batch(shareGeometry(twin), NEAR_MOST * 2, false) : null,
      });
    }
    this.glow = this.lampLight(uniforms);
  }

  /** Light of the lamps on the road: a pool in front of each vehicle and a red one behind. */
  private lampLight(uniforms: WorldUniforms): InstancedMesh {
    const night = uniforms.night as unknown as ReturnType<typeof float>;
    const wet = uniforms.wetness as unknown as ReturnType<typeof float>;
    const m = new MeshBasicNodeMaterial({
      transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }); // prettier-ignore
    const p = uv();
    // v runs from 9 m behind the middle of the car to 24 m ahead of it.
    const ahead = p.y.mul(33).sub(9);
    const across = p.x.sub(0.5).mul(9);
    const beam = smoothstep(2, 7, ahead)
      .mul(exp(ahead.div(-9)))
      .mul(exp(across.div(ahead.mul(0.11).add(0.9)).pow(2).negate()));
    const back = smoothstep(-1.6, -2.6, ahead)
      .mul(exp(ahead.add(2.4).div(1.9)))
      .mul(exp(across.div(1.1).pow(2).negate()));
    m.colorNode = vec3(1, 0.9, 0.72)
      .mul(beam)
      .mul(0.34)
      .add(vec3(1, 0.03, 0.015).mul(back).mul(wet.mul(0.4).add(0.07)))
      .mul(night);
    const g = new PlaneGeometry(9, 33);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.05, -7.5);
    const mesh = new InstancedMesh(g, m, MOST * 2);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 1;
    this.materials.push(m);
    this.geometries.push(g);
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * `eye` and `ahead` are the camera's place and direction in the world. Vehicles well behind it
   * are left out unless a mirror shows them.
   */
  update(
    vehicles: Iterable<TrafficVehicle>,
    origin: FloatingOrigin,
    headlights: boolean,
    eye: Vector3,
    ahead: Vector3,
    all: boolean,
  ): void {
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler(0, 0, 0, 'YXZ');
    const at = new Vector3();
    const one = new Vector3(1, 1, 1);
    const local = new Matrix4();
    const spin = new Quaternion();
    const half = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
    const right = new Vector3(1, 0, 0);
    const blink = performance.now() % 760 < 380;
    let pools = 0;
    const seen = new Set<string>();
    for (const f of this.fleets.values()) {
      for (const b of [...f.bodies, f.shadow, f.wheels, f.twins]) if (b) b.count = 0;
    }
    for (const v of vehicles) {
      const dx = v.position.x - eye.x;
      const dy = v.position.y - eye.y;
      const dz = v.position.z - eye.z;
      // Shadows of vehicles just behind the camera still fall into view.
      if (!all && dx * ahead.x + dy * ahead.y + dz * ahead.z < -22) continue;
      const fleet = this.fleets.get(v.kind)!;
      let level = trafficLevel(Math.hypot(dx, dy, dz), this.level.get(v.id), this.detail);
      if (level === 0 && fleet.bodies[0].count >= NEAR_MOST) level = 1;
      this.level.set(v.id, level);
      seen.add(v.id);
      const body = fleet.bodies[level];
      if (body.count >= body.most) continue;
      at.set(...origin.toRender(v.position));
      q.setFromEuler(e.set(v.pitch, -v.heading, 0));
      m.compose(at, q, one);
      const [upper, lower] = livery(v);
      const add = (b: Batch, matrix: Matrix4) => {
        const i = b.count++;
        b.mesh.setMatrixAt(i, matrix);
        b.data[0].setXYZ(i, upper.r, upper.g, upper.b);
        b.data[1].setXYZ(i, lower.r, lower.g, lower.b);
        b.data[2].setXYZ(i, v.braking ? 1 : 0, blink ? v.indicator : 0, headlights ? 1 : 0);
      };
      add(body, m);
      if (level < 2) add(fleet.shadow, m);
      if (headlights && level < 2) this.glow.setMatrixAt(pools++, m);
      if (level > 0) continue;
      const { wheelRadius } = fleet.model.facts;
      for (const { x, z, twin } of wheelSpots(fleet.model.facts)) {
        const b = twin ? fleet.twins! : fleet.wheels;
        if (b.count >= b.most) continue;
        spin.setFromAxisAngle(right, -(v.wheelTurn % (Math.PI * 2)));
        if (x < 0) spin.multiply(half);
        at.set(x, wheelRadius, z);
        add(b, local.compose(at, spin, one).premultiply(m));
      }
    }
    for (const id of this.level.keys()) if (!seen.has(id)) this.level.delete(id);
    for (const f of this.fleets.values()) {
      for (const b of [...f.bodies, f.shadow, f.wheels, f.twins]) {
        if (!b) continue;
        b.mesh.count = b.count;
        b.mesh.visible = b.count > 0;
        if (b.count === 0) continue;
        // Only the part in use goes to the graphics card.
        b.mesh.instanceMatrix.clearUpdateRanges();
        b.mesh.instanceMatrix.addUpdateRange(0, b.count * 16);
        b.mesh.instanceMatrix.needsUpdate = true;
        for (const a of b.data) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, b.count * 3);
          a.needsUpdate = true;
        }
      }
    }
    this.glow.count = pools;
    this.glow.visible = pools > 0;
    this.glow.instanceMatrix.needsUpdate = true;
  }

  /** Vehicles drawn in the last frame at each level of detail. */
  get levels(): number[] {
    const sum = [0, 0, 0];
    for (const f of this.fleets.values()) f.bodies.forEach((b, i) => (sum[i] += b.count));
    return sum;
  }

  dispose(): void {
    for (const f of this.fleets.values()) {
      for (const b of [...f.bodies, f.shadow, f.wheels, f.twins]) b?.mesh.removeFromParent();
    }
    this.glow.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}

function livery(v: TrafficVehicle): [Color, Color] {
  if (v.kind === 'taxi') {
    const [a, b] = TAXIS[Math.floor(v.tint * TAXIS.length)];
    return [new Color(a), new Color(b)];
  }
  if (v.kind === 'bus') {
    const c = [0xb02318, 0xc9a227, 0x1c4f92, 0xe6e2d8][Math.floor(v.tint * 4)];
    return [new Color(0xe6e2d8), new Color(c)];
  }
  const c = paintFor(v.tint);
  return [c, c];
}

function roofSign(height: number): BufferGeometry {
  const g = box([0.62, 0.13, 0.2], [0, height + 0.05, -0.05], [1, 1, 1]);
  const n = g.getAttribute('position').count;
  g.deleteAttribute('uv');
  g.deleteAttribute('color');
  g.deleteAttribute('glow');
  const surface = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) surface.set([partIndex('plate'), 1], i * 2);
  g.setAttribute('surface', new BufferAttribute(surface, 2));
  // The bodies have an index, so this needs one too.
  g.setIndex(Array.from({ length: n }, (_, i) => i));
  return g;
}
