import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type MeshPhysicalNodeMaterial,
  type Scene,
} from 'three/webgpu';
import { TRAFFIC_CLASSES, type TrafficKind, type TrafficVehicle } from '../traffic/simulation';
import { BODIES, PART, createBodyGeometry, createWheelGeometry } from './carBody';
import { carMaterial, paintFor } from './carMaterial';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldUniforms } from './materials';
import { box, merged } from './shapes';

const MOST = 90;
const WHEELS = 700;
/** Upper and lower colours of invented taxi liveries. */
const TAXIS: [number, number][] = [
  [0xd8b400, 0x0d6b3a], [0xd9489a, 0xd9489a], [0xd86a10, 0xd86a10], [0x2a7fc2, 0xb9c4cc], [0xd8b400, 0x0d6b3a],
]; // prettier-ignore

interface Fleet {
  mesh: InstancedMesh;
  paint: InstancedBufferAttribute;
  lower: InstancedBufferAttribute;
  lights: InstancedBufferAttribute;
}

/** Draws all traffic with one call per class and one for the wheels. */
export class TrafficRenderer {
  private readonly fleets = new Map<TrafficKind, Fleet>();
  private readonly wheels: InstancedMesh;
  private readonly material: MeshPhysicalNodeMaterial;
  private readonly geometries: BufferGeometry[] = [];

  constructor(scene: Scene, uniforms: WorldUniforms) {
    this.material = carMaterial(uniforms);
    const instanced = (g: BufferGeometry, count: number): Fleet => {
      const make = () => {
        const a = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
        a.setUsage(DynamicDrawUsage);
        return a;
      };
      const fleet = { paint: make(), lower: make(), lights: make() };
      g.setAttribute('paint', fleet.paint);
      g.setAttribute('lower', fleet.lower);
      g.setAttribute('lights', fleet.lights);
      const mesh = new InstancedMesh(g, this.material, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      // Instances move all the time, so the whole fleet is always drawn.
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.geometries.push(g);
      scene.add(mesh);
      return { mesh, ...fleet };
    };
    for (const kind of Object.keys(TRAFFIC_CLASSES) as TrafficKind[]) {
      const shape = BODIES[kind === 'taxi' ? 'sedan' : kind];
      let g = createBodyGeometry(shape);
      if (kind === 'taxi') g = merged([g, roofSign(shape.height)]);
      this.fleets.set(kind, instanced(g, MOST));
    }
    this.wheels = instanced(createWheelGeometry(1, 0.66), WHEELS).mesh;
    // The body's own shadow covers them.
    this.wheels.castShadow = false;
  }

  update(vehicles: Iterable<TrafficVehicle>, origin: FloatingOrigin, headlights: boolean): void {
    const count = new Map<TrafficKind, number>();
    let wheels = 0;
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler(0, 0, 0, 'YXZ');
    const at = new Vector3();
    const one = new Vector3(1, 1, 1);
    const local = new Matrix4();
    const size = new Vector3();
    const spin = new Quaternion();
    const blink = performance.now() % 760 < 380;
    const right = new Vector3(1, 0, 0);
    for (const v of vehicles) {
      const fleet = this.fleets.get(v.kind)!;
      const i = count.get(v.kind) ?? 0;
      if (i >= MOST) continue;
      count.set(v.kind, i + 1);
      at.set(...origin.toRender(v.position));
      q.setFromEuler(e.set(v.pitch, -v.heading, 0));
      m.compose(at, q, one);
      fleet.mesh.setMatrixAt(i, m);
      const [upper, lower] = livery(v);
      fleet.paint.setXYZ(i, upper.r, upper.g, upper.b);
      fleet.lower.setXYZ(i, lower.r, lower.g, lower.b);
      fleet.lights.setXYZ(i, v.braking ? 1 : 0, blink ? v.indicator : 0, headlights ? 1 : 0);
      const b = BODIES[v.kind === 'taxi' ? 'sedan' : v.kind];
      for (const z of v.kind === 'truck' ? [b.front, b.rear, b.rear + 1.1] : [b.front, b.rear]) {
        for (const side of [-1, 1]) {
          if (wheels >= WHEELS) break;
          size.set(b.wheelRadius * 1.02, b.wheelRadius, b.wheelRadius);
          spin.setFromAxisAngle(right, -(v.wheelTurn % (Math.PI * 2)));
          at.set(side * (b.width / 2 - b.wheelRadius * 0.31), b.wheelRadius, z);
          this.wheels.setMatrixAt(wheels++, local.compose(at, spin, size).premultiply(m));
        }
      }
    }
    for (const [kind, f] of this.fleets) {
      f.mesh.count = count.get(kind) ?? 0;
      f.mesh.visible = f.mesh.count > 0;
      for (const a of [f.mesh.instanceMatrix, f.paint, f.lower, f.lights]) a.needsUpdate = true;
    }
    this.wheels.count = wheels;
    this.wheels.visible = wheels > 0;
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const { mesh } of this.fleets.values()) mesh.removeFromParent();
    this.wheels.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.material.dispose();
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
  const g = box([0.62, 0.13, 0.2], [0, height + 0.08, -0.1], [1, 1, 1]);
  const n = g.getAttribute('position').count;
  g.deleteAttribute('uv');
  g.deleteAttribute('color');
  g.deleteAttribute('glow');
  g.setAttribute('part', new BufferAttribute(new Float32Array(n).fill(PART.plate), 1));
  return g;
}
