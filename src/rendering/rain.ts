import {
  BufferAttribute,
  BufferGeometry,
  LineBasicNodeMaterial,
  LineSegments,
  type Scene,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  distance,
  mod,
  positionWorld,
  step,
  time,
  uniform,
  vec3,
} from 'three/tsl';
import { randomSource } from './textures';

const DROPS = 5200;
const BOX = [34, 20, 34] as const;

/** Falling streaks in a box around the camera, moved entirely on the graphics card. */
export class Rain {
  private readonly lines: LineSegments;
  private readonly material: LineBasicNodeMaterial;
  private readonly geometry = new BufferGeometry();
  /** No rain closer than this: there is a roof over the driver. */
  private readonly clear = uniform(0);

  constructor(scene: Scene) {
    const random = randomSource(3);
    const positions = new Float32Array(DROPS * 6);
    const ends = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const p = [random() * BOX[0], random() * BOX[1], random() * BOX[2]];
      positions.set([...p, ...p], i * 6);
      ends[i * 2 + 1] = 1;
    }
    this.geometry.setAttribute('position', new BufferAttribute(positions, 3));
    this.geometry.setAttribute('end', new BufferAttribute(ends, 1));
    this.material = new LineBasicNodeMaterial({ transparent: true, depthWrite: false });
    const speed = vec3(1.1, -9.2, 0.6);
    const size = vec3(...BOX);
    const start = attribute<'vec3'>('position', 'vec3').add(speed.mul(time));
    const wrapped = mod(start.sub(cameraPosition), size).sub(size.mul(0.5)).add(cameraPosition);
    const tail = speed.mul(attribute<'float'>('end', 'float')).mul(-0.034);
    this.material.positionNode = wrapped.add(tail);
    this.material.colorNode = vec3(0.62, 0.68, 0.74);
    this.material.opacityNode = step(this.clear, distance(positionWorld, cameraPosition)).mul(0.2);
    this.lines = new LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  /** `amount` 0-1. */
  update(amount: number, inside = false): void {
    this.clear.value = inside ? 2.2 : 0;
    this.lines.visible = amount > 0.02;
    this.geometry.setDrawRange(0, Math.floor(DROPS * Math.min(1, amount)) * 2);
  }

  /** Mirrors look behind the camera, where the streaks would hang in the wrong place. */
  set hidden(hidden: boolean) {
    this.lines.layers.set(hidden ? 31 : 0);
  }

  dispose(): void {
    this.lines.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
