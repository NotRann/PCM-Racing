import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type Camera,
  type Scene,
} from 'three/webgpu';
import { attribute, float, length, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Vec3 } from '../core/math';
import type { FloatingOrigin } from './floatingOrigin';

export interface SprayingVehicle {
  position: Vec3;
  heading: number;
  speed: number;
  /** Distance from the middle to the rear axle, m. */
  rear: number;
  width: number;
}

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

/** Water thrown up per second by one vehicle: nothing on dry roads or at walking pace. */
export function sprayRate(speed: number, wetness: number): number {
  return Math.max(0, Math.abs(speed) - 7) * Math.max(0, wetness - 0.25) * 2.4;
}

const REACH = 70;

/** Mist behind wheels on a wet road, as soft discs that grow and fade. */
export class Spray {
  private readonly drops: Drop[] = [];
  private readonly mesh: InstancedMesh | null;
  private readonly fade: InstancedBufferAttribute;
  private readonly light = uniform(1);
  private carry = 0;

  constructor(
    scene: Scene,
    private readonly most: number,
  ) {
    this.fade = new InstancedBufferAttribute(new Float32Array(Math.max(1, most)), 1);
    this.fade.setUsage(DynamicDrawUsage);
    if (most === 0) {
      this.mesh = null;
      return;
    }
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const r = length(uv().sub(0.5)).mul(2);
    m.colorNode = vec3(0.6, 0.64, 0.68).mul(this.light);
    m.opacityNode = smoothstep(1, 0.1, r).mul(attribute<'float'>('fade', 'float')).mul(float(0.16));
    const g = new PlaneGeometry(1, 1);
    g.setAttribute('fade', this.fade);
    this.mesh = new InstancedMesh(g, m, most);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  get count(): number {
    return this.drops.length;
  }

  update(
    dt: number,
    wetness: number,
    light: number,
    vehicles: Iterable<SprayingVehicle>,
    eye: Vec3,
    camera: Camera,
    origin: FloatingOrigin,
  ): void {
    if (!this.mesh) return;
    this.light.value = light;
    if (wetness > 0.25 && dt > 0) {
      for (const v of vehicles) {
        if (Math.hypot(v.position.x - eye.x, v.position.z - eye.z) > REACH) continue;
        this.carry += sprayRate(v.speed, wetness) * dt;
        while (this.carry >= 1) {
          this.carry--;
          if (this.drops.length < this.most) this.throw(v);
        }
      }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.drops[i] = this.drops[this.drops.length - 1];
        this.drops.pop();
        continue;
      }
      const drag = Math.exp(-dt * 1.8);
      d.vx *= drag;
      d.vz *= drag;
      d.vy = d.vy * drag - dt * 0.5;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
    }
    this.mesh.count = this.drops.length;
    this.mesh.visible = this.drops.length > 0;
    if (!this.mesh.visible) return;
    const matrix = new Matrix4();
    const turn = new Quaternion().copy(camera.quaternion);
    const at = new Vector3();
    const size = new Vector3();
    this.drops.forEach((d, i) => {
      const t = d.age / d.life;
      at.set(...origin.toRender(d));
      this.mesh!.setMatrixAt(i, matrix.compose(at, turn, size.setScalar(d.size * (0.6 + t * 2.4))));
      this.fade.setX(i, Math.min(1, t * 6) * (1 - t));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }

  private throw(v: SprayingVehicle): void {
    const side = (Math.random() < 0.5 ? -1 : 1) * (v.width / 2 - 0.2);
    const fx = Math.sin(v.heading);
    const fz = -Math.cos(v.heading);
    const back = v.rear + 0.4 + Math.random() * 0.5;
    this.drops.push({
      x: v.position.x - fx * back - fz * side,
      y: v.position.y + 0.25 + Math.random() * 0.25,
      z: v.position.z - fz * back + fx * side,
      // The air behind a vehicle is dragged along with it.
      vx: fx * v.speed * 0.5 + (Math.random() - 0.5) * 1.4,
      vy: 0.7 + Math.random() * 0.9,
      vz: fz * v.speed * 0.5 + (Math.random() - 0.5) * 1.4,
      age: 0,
      life: 0.7 + Math.random() * 0.7,
      size: 0.5 + Math.random() * 0.4,
    });
  }

  dispose(): void {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
