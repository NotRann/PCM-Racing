import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import type { VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';
import type { FloatingOrigin } from './floatingOrigin';

/**
 * Untextured stand-in with the simulated vehicle's real dimensions. It shows what the physics is
 * doing; it is not vehicle art.
 */
export class VehicleProxy {
  readonly root = new Group();
  private readonly frontWheels: Group[] = [];
  private readonly resources: (BufferGeometry | Material)[] = [];

  constructor(spec: VehicleSpec) {
    const { length, width, height } = spec.dimensions;
    const paint = new MeshPhysicalNodeMaterial({
      color: new Color(0.45, 0.035, 0.03),
      metalness: 0.1,
      roughness: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    });
    const glass = new MeshStandardNodeMaterial({
      color: 0x11161a,
      roughness: 0.08,
      metalness: 0.6,
    });
    const rubber = new MeshStandardNodeMaterial({ color: 0x141414, roughness: 0.9 });
    this.resources.push(paint, glass, rubber);

    const clearance = spec.wheelRadius * 0.6;
    const bodyHeight = (height - clearance) * 0.52;
    this.box(width, bodyHeight, length, paint, 0, clearance + bodyHeight / 2, 0);
    const cabinHeight = height - clearance - bodyHeight;
    const cabinY = clearance + bodyHeight + cabinHeight / 2;
    this.box(width * 0.84, cabinHeight, length * 0.46, glass, 0, cabinY, length * 0.03);
    this.box(width * 0.8, 0.04, length * 0.4, paint, 0, height, length * 0.03);

    const wheel = new CylinderGeometry(spec.wheelRadius, spec.wheelRadius, 0.21, 20);
    wheel.rotateZ(Math.PI / 2);
    this.resources.push(wheel);
    for (const [side, axle] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const hub = new Group();
      hub.position.set((side * spec.trackWidth) / 2, spec.wheelRadius, (axle * spec.wheelbase) / 2);
      const mesh = new Mesh(wheel, rubber);
      mesh.castShadow = true;
      hub.add(mesh);
      this.root.add(hub);
      if (axle < 0) this.frontWheels.push(hub);
    }
    this.root.rotation.order = 'YXZ';
  }

  update(state: VehicleState, origin: FloatingOrigin): void {
    this.root.position.set(...origin.toRender(state.position));
    this.root.rotation.set(state.pitch, -state.heading, -state.roll);
    this.frontWheels.forEach((w) => (w.rotation.y = -state.steerAngle));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.resources.forEach((r) => r.dispose());
  }

  private box(
    w: number,
    h: number,
    d: number,
    material: Material,
    x: number,
    y: number,
    z: number,
  ): void {
    const geometry = new BoxGeometry(w, h, d);
    this.resources.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }
}
