import {
  CanvasTexture,
  Color,
  Group,
  InstancedBufferAttribute,
  Matrix4,
  Mesh,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  Object3D,
  PointLight,
  SRGBColorSpace,
  SpotLight,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';
import { BODIES, createBodyGeometry, createWheelGeometry, type BodyShape } from './carBody';
import { carMaterial } from './carMaterial';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldUniforms } from './materials';
import { shareGeometry } from './props';
import { canvas } from './textures';

/** What the driver has switched on, and what the instruments show. */
export interface VehicleSignals {
  brake: number;
  headlights: boolean;
  /** -1 left, 0 off, 1 right. */
  indicator: number;
  /** Road-wheel angle is multiplied by this to turn the steering wheel. */
  steeringRatio: number;
  paint: string;
}

export interface VehicleVisual {
  readonly root: Object3D;
  /** True when the model has seats, a dashboard and a steering wheel to look at. */
  readonly hasInterior: boolean;
  update(
    state: VehicleState,
    signals: VehicleSignals,
    origin: FloatingOrigin,
    inside: boolean,
  ): void;
  dispose(): void;
}

let conceptModel: Promise<GLTF> | null = null;
const loadConcept = (baseUrl: string): Promise<GLTF> => {
  conceptModel ??= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(`${baseUrl}assets/vehicles/concept-coupe.glb`);
  // A failed download may be tried again.
  conceptModel.catch(() => (conceptModel = null));
  return conceptModel;
};

export async function createVehicleVisual(
  spec: VehicleSpec,
  uniforms: WorldUniforms,
  baseUrl: string,
): Promise<VehicleVisual> {
  if (spec.id === 'concept-coupe')
    return new ConceptVisual(await loadConcept(baseUrl), spec, uniforms);
  return new GenericVisual(spec, uniforms);
}

/** Head lamps as one wide beam that lights the road, plus the pose shared by all visuals. */
class Chassis {
  readonly root = new Group();
  /** Moves with the springs; wheels stay on the road. */
  readonly body = new Group();
  private readonly beam = new SpotLight(0xfff1dc, 0, 130, 0.52, 0.75, 1.55);

  /** Street light on the car itself; the road's own light is part of its surface. */
  private readonly lamp = new PointLight(0xffd2a0, 0, 16, 1.6);

  constructor(
    spec: VehicleSpec,
    private readonly uniforms: WorldUniforms,
  ) {
    this.lamp.position.set(-1.5, 6.5, 1);
    this.root.add(this.lamp);
    this.root.rotation.order = 'YXZ';
    this.root.add(this.body);
    this.beam.position.set(0, 0.72, -spec.dimensions.length / 2 + 0.1);
    this.beam.target.position.set(0, -0.6, -spec.dimensions.length / 2 - 24);
    this.body.add(this.beam, this.beam.target);
  }

  pose(state: VehicleState, origin: FloatingOrigin, headlights: boolean): void {
    this.root.position.set(...origin.toRender(state.position));
    this.root.rotation.set(state.pitch, -state.heading, -state.roll);
    this.lamp.intensity = 55 * this.uniforms.night.value;
    this.beam.intensity = headlights ? 260 * (0.25 + this.uniforms.night.value) : 0;
  }
}

/** The licensed concept car: see docs/ASSETS.md for its author and what was changed. */
class ConceptVisual implements VehicleVisual {
  readonly hasInterior = true;
  readonly root: Object3D;
  private readonly chassis: Chassis;
  private readonly wheels: { spin: Object3D; steer: Group; y: number }[] = [];
  private readonly steering = new Group();
  private readonly paint: MeshPhysicalNodeMaterial[] = [];
  private readonly head: MeshStandardNodeMaterial;
  private readonly tail: MeshStandardNodeMaterial;
  private readonly signal: MeshStandardNodeMaterial;
  private readonly glass: MeshPhysicalNodeMaterial;
  private readonly dashboard = new Dashboard();
  private readonly owned: { dispose(): void }[] = [];

  constructor(gltf: GLTF, spec: VehicleSpec, uniforms: WorldUniforms) {
    this.chassis = new Chassis(spec, uniforms);
    this.root = this.chassis.root;
    const lampOf = (color: number) => {
      const m = new MeshStandardNodeMaterial({ color: 0x0a0a0a, roughness: 0.3, emissive: color });
      m.emissiveIntensity = 0;
      this.owned.push(m);
      return m;
    };
    this.head = lampOf(0xdfeaff);
    this.tail = lampOf(0xff0a05);
    this.signal = lampOf(0xff6a00);
    // Real transmission would redraw the whole city for each pane.
    this.glass = new MeshPhysicalNodeMaterial({
      color: 0x11181a, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false,
    }); // prettier-ignore
    this.owned.push(this.glass, this.dashboard);

    // Wheelbase centre of the model, which the physics takes as the middle of the car.
    const scene = gltf.scene.clone(true);
    const pivots = new Map<string, number[]>();
    const nodes = [...scene.children];
    const middle =
      nodes.reduce((s, n) => s + ((n.userData.hub as number[] | undefined)?.[2] ?? 0), 0) / 8;
    for (const node of nodes) {
      const pivot = node.userData.hub as number[] | undefined;
      if (pivot) pivots.set(node.name, pivot);
      if (/^wheel-.*-caliper$/.test(node.name) || /^wheel-/.test(node.name)) continue;
      if (node.name === 'steering-wheel') {
        const m = new Matrix4().fromArray(node.userData.matrix as number[]);
        const seat = new Group();
        seat.applyMatrix4(m);
        seat.position.z -= middle;
        this.steering.add(node);
        seat.add(this.steering);
        this.chassis.body.add(seat);
        continue;
      }
      node.position.z -= middle;
      this.chassis.body.add(node);
    }
    ['front-left', 'front-right', 'rear-left', 'rear-right'].forEach((name) => {
      const [x, y, z] = pivots.get(`wheel-${name}`)!;
      const steer = new Group();
      steer.position.set(x, y, z - middle);
      const spin = new Group();
      spin.add(nodes.find((n) => n.name === `wheel-${name}`)!);
      steer.add(
        spin,
        nodes.find((n) => n.name === `wheel-${name}-caliper`)!,
      );
      this.root.add(steer);
      this.wheels.push({ spin, steer, y });
    });
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      this.dress(o, o.material as Material & { map?: Texture | null });
    });
  }

  private dress(mesh: Mesh, source: Material): void {
    const { name } = source;
    if (name === 'Glass') {
      mesh.material = this.glass;
      mesh.castShadow = false;
      mesh.renderOrder = 2;
    } else if (name === 'Headlight') mesh.material = this.head;
    else if (name === 'Brakelight') mesh.material = this.tail;
    else if (name === 'Signallight') mesh.material = this.signal;
    else if (name === 'Dashboard') mesh.material = this.dashboard.material;
    else if (name === 'Paint 1 Carmine') {
      const from = source as MeshPhysicalNodeMaterial;
      const m = new MeshPhysicalNodeMaterial({
        roughness: 0.34, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.045, aoMap: from.aoMap,
      }); // prettier-ignore
      this.paint.push(m);
      this.owned.push(m);
      mesh.material = m;
    } else if (name === 'Mirror') {
      const m = new MeshStandardNodeMaterial({ color: 0xc8ccd0, metalness: 1, roughness: 0.03 });
      this.owned.push(m);
      mesh.material = m;
    }
  }

  update(s: VehicleState, signals: VehicleSignals, origin: FloatingOrigin, inside: boolean): void {
    this.chassis.pose(s, origin, signals.headlights);
    this.wheels.forEach(({ spin, steer, y }, i) => {
      const w = s.wheels?.[i];
      steer.position.y = y + (w?.travel ?? 0);
      if (i < 2) steer.rotation.y = -s.steerAngle;
      spin.rotation.x = -((w?.rotation ?? 0) % (Math.PI * 2));
    });
    // The wheel turns about its own column, which is the y axis of its frame.
    this.steering.rotation.y = s.steerAngle * signals.steeringRatio;
    this.head.emissiveIntensity = signals.headlights ? 9 : 0.9;
    this.tail.emissiveIntensity = signals.brake > 0.05 ? 7 : signals.headlights ? 1.3 : 0;
    const blink = signals.indicator !== 0 && performance.now() % 700 < 350;
    this.signal.emissiveIntensity = blink ? 6 : 0;
    this.paint.forEach((m) => m.color.set(signals.paint));
    this.glass.opacity = inside ? 0.07 : 0.3;
    this.dashboard.draw(s);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.owned.forEach((o) => o.dispose());
  }
}

/** Live instruments, drawn on the car's own display. */
class Dashboard {
  readonly material: MeshStandardNodeMaterial;
  private readonly picture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private last = '';

  constructor() {
    const { c, ctx } = canvas(1024, 256);
    this.ctx = ctx;
    this.picture = new CanvasTexture(c);
    this.picture.colorSpace = SRGBColorSpace;
    this.picture.flipY = false;
    this.material = new MeshStandardNodeMaterial({
      color: 0x020202, roughness: 0.35, emissive: 0xffffff, emissiveMap: this.picture, emissiveIntensity: 1.5,
    }); // prettier-ignore
  }

  draw(s: VehicleState): void {
    const kph = Math.round(Math.abs(s.speed) * 3.6);
    const rpm = Math.round(s.engineRpm / 100);
    const gear = s.gear === 0 ? 'N' : s.gear < 0 ? 'R' : String(s.gear);
    const key = `${kph} ${rpm} ${gear}`;
    if (key === this.last) return;
    this.last = key;
    const { ctx } = this;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffb469';
    ctx.font = '700 205px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.fillText(String(kph), 512, 186);
    ctx.font = '600 38px Arial, sans-serif';
    ctx.fillText('km/h', 512, 230);
    ctx.font = '700 150px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.fillText(gear, 775, 180);
    ctx.textAlign = 'left';
    ctx.font = '600 34px Arial, sans-serif';
    ctx.fillText('rpm', 215, 230);
    for (let i = 0; i < 16; i++) {
      const on = rpm >= i * 5;
      ctx.fillStyle = i > 12 ? (on ? '#ff3b20' : '#3a0d07') : on ? '#ffb469' : '#33230f';
      const h = 26 + i * 6;
      ctx.fillRect(150 + i * 16, 180 - h, 11, h);
    }
    this.picture.needsUpdate = true;
  }

  dispose(): void {
    this.material.dispose();
    this.picture.dispose();
  }
}

const SHAPE_OF: Record<string, keyof typeof BODIES> = {
  'compact-sedan': 'sedan',
  'double-cab-pickup': 'pickup',
};

/** Exterior-only body for the engineering vehicles, sized from their technical data. */
class GenericVisual implements VehicleVisual {
  readonly hasInterior = false;
  readonly root: Object3D;
  private readonly chassis: Chassis;
  private readonly wheels: { spin: Mesh; steer: Group; y: number }[] = [];
  private readonly geometries: BufferGeometry[];
  private readonly material: MeshPhysicalNodeMaterial;
  private readonly lights = new InstancedBufferAttribute(new Float32Array(3), 3);
  private readonly paint = new InstancedBufferAttribute(new Float32Array(3), 3);

  constructor(spec: VehicleSpec, uniforms: WorldUniforms) {
    this.chassis = new Chassis(spec, uniforms);
    this.root = this.chassis.root;
    this.material = carMaterial(uniforms);
    const { length, width, height } = spec.dimensions;
    const shape: BodyShape = {
      ...BODIES[SHAPE_OF[spec.id] ?? 'sedan'],
      length,
      width,
      height,
      wheelRadius: spec.wheelRadius,
      front: -spec.wheelbase / 2,
      rear: spec.wheelbase / 2,
    };
    const dress = (g: BufferGeometry) => {
      const own = shareGeometry(g);
      own.setAttribute('paint', this.paint);
      own.setAttribute('lower', this.paint);
      own.setAttribute('lights', this.lights);
      return own;
    };
    const body = dress(createBodyGeometry(shape));
    const wheel = dress(createWheelGeometry(spec.wheelRadius));
    this.geometries = [body, wheel];
    const mesh = new Mesh(body, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.chassis.body.add(mesh);
    for (let i = 0; i < 4; i++) {
      const steer = new Group();
      const y = spec.wheelRadius;
      steer.position.set(
        (i % 2 ? 1 : -1) * (width / 2 - 0.1),
        y,
        ((i < 2 ? -1 : 1) * spec.wheelbase) / 2,
      );
      const spin = new Mesh(wheel, this.material);
      spin.castShadow = true;
      steer.add(spin);
      this.root.add(steer);
      this.wheels.push({ spin, steer, y });
    }
  }

  update(s: VehicleState, signals: VehicleSignals, origin: FloatingOrigin): void {
    this.chassis.pose(s, origin, signals.headlights);
    this.wheels.forEach(({ spin, steer, y }, i) => {
      steer.position.y = y + (s.wheels?.[i].travel ?? 0);
      if (i < 2) steer.rotation.y = -s.steerAngle;
      spin.rotation.x = -((s.wheels?.[i].rotation ?? 0) % (Math.PI * 2));
    });
    const blink = performance.now() % 700 < 350 ? signals.indicator : 0;
    this.lights.setXYZ(0, signals.brake > 0.05 ? 1 : 0, blink, signals.headlights ? 1 : 0);
    this.lights.needsUpdate = true;
    this.paint.set(new Color(signals.paint).toArray());
    this.paint.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.material.dispose();
  }
}
