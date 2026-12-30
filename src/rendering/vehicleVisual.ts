import {
  CanvasTexture,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  Object3D,
  PointLight,
  Quaternion,
  SRGBColorSpace,
  SpotLight,
  Vector3,
  type Material,
  type Texture,
} from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';
import { carMaterial, carState } from './carMaterial';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldUniforms } from './materials';
import { contactMatrix, createContact } from './contactShadow';
import { Mirrors } from './mirrors';
import { canvas } from './textures';
import { loadVehicleModel, wheelSpots, type VehicleModel } from './vehicleModels';
import { Windscreen, type ScreenShape } from './windscreen';

/** What the driver has switched on, and what the instruments show. */
export interface VehicleSignals {
  brake: number;
  headlights: boolean;
  /** -1 left, 0 off, 1 right. */
  indicator: number;
  /** Road-wheel angle is multiplied by this to turn the steering wheel. */
  steeringRatio: number;
  paint: string;
  /** Rain on the glass, 0-1. */
  rain?: number;
  /** Brightness outside, 0-1. */
  light?: number;
  /** Clock time in hours. */
  hours?: number;
  /** Seconds since the last frame. */
  dt?: number;
}

export interface VisualOptions {
  /** Lines of the mirrors' pictures; 0 turns working mirrors off. */
  mirrorHeight: number;
  /** Drops on the windscreen bend the picture behind them. */
  refraction: boolean;
  /** Surfaces of the cabin. */
  cabin: { grain: Texture; weave: Texture };
  /** Picture of the surroundings for paint and glass. */
  surroundings?: Texture;
}

export interface VehicleVisual {
  readonly root: Object3D;
  /** True when the model has seats, a dashboard and a steering wheel to look at. */
  readonly hasInterior: boolean;
  /** Mirrors that show the world, if the vehicle has them. */
  readonly mirrors: Mirrors | null;
  /** Glass with wipers, if the vehicle has it. */
  readonly windscreen?: Windscreen;
  /** Hip point of the driver in a cabin that can be seen from outside. */
  readonly seat?: Object3D;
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
  options: VisualOptions,
): Promise<VehicleVisual> {
  if (spec.id === 'concept-coupe')
    return new ConceptVisual(await loadConcept(baseUrl), spec, uniforms);
  if (spec.id === 'double-cab-pickup') {
    return new PickupVisual(
      await loadVehicleModel(baseUrl, 'pickup-hero'),
      spec,
      uniforms,
      options,
    );
  }
  return new GenericVisual(await loadVehicleModel(baseUrl, 'sedan'), spec, uniforms, options);
}

/** Head lamps as one wide beam that lights the road, plus the pose shared by all visuals. */
class Chassis {
  readonly root = new Group();
  /** Moves with the springs; wheels stay on the road. */
  readonly body = new Group();
  private readonly beam = new SpotLight(0xfff1dc, 0, 130, 0.52, 0.75, 1.55);

  private readonly owned: { dispose(): void }[] = [];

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
    const contact = createContact();
    this.owned.push(contact.geometry, contact.material);
    const patch = new Mesh(contact.geometry, contact.material);
    patch.applyMatrix4(contactMatrix(new Matrix4(), spec.dimensions));
    this.root.add(patch);
  }

  dispose(): void {
    this.owned.forEach((o) => o.dispose());
  }

  pose(state: VehicleState, origin: FloatingOrigin, headlights: boolean): void {
    this.root.position.set(...origin.toRender(state.position));
    this.root.rotation.set(state.pitch, -state.heading, -state.roll);
    this.lamp.intensity = 30 * this.uniforms.night.value;
    this.beam.intensity = headlights ? 260 * (0.25 + this.uniforms.night.value) : 0;
  }
}

/** The licensed concept car: see docs/ASSETS.md for its author and what was changed. */
class ConceptVisual implements VehicleVisual {
  readonly hasInterior = true;
  readonly mirrors = null;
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
      // Small parts lie within the shadow of the body.
      let part: Object3D | null = o;
      while (part && !/^(body|wheel-)/.test(part.name)) part = part.parent;
      o.castShadow = part !== null;
      o.receiveShadow = true;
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
    this.chassis.dispose();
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

/** Round instruments and warning lamps of the pickup. */
class Cluster {
  readonly material: MeshStandardNodeMaterial;
  private readonly picture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private last = '';

  constructor(private readonly spec: VehicleSpec) {
    const { c, ctx } = canvas(1024, 396);
    this.ctx = ctx;
    this.picture = new CanvasTexture(c);
    this.picture.colorSpace = SRGBColorSpace;
    this.picture.anisotropy = 4;
    this.material = new MeshStandardNodeMaterial({
      color: 0x020202, roughness: 0.3, emissive: 0xffffff, emissiveMap: this.picture,
    }); // prettier-ignore
  }

  draw(s: VehicleState, signals: VehicleSignals, blink: boolean): void {
    const kph = Math.abs(s.speed) * 3.6;
    const gear = s.gear === 0 ? 'N' : s.gear < 0 ? 'R' : `D${s.gear}`;
    const minutes = Math.floor((signals.hours ?? 12) * 60) % 1440;
    const lamps = `${blink ? signals.indicator : 0}${signals.headlights}${signals.brake > 0.05}`;
    const key = `${kph.toFixed(0)} ${Math.round(s.engineRpm / 40)} ${gear} ${minutes} ${lamps}`;
    if (key === this.last) return;
    this.last = key;
    const { ctx } = this;
    ctx.fillStyle = '#040506';
    ctx.fillRect(0, 0, 1024, 396);
    const most = Math.ceil(this.spec.engine.redlineRpm / 1000);
    this.dial(
      222,
      most,
      1,
      s.engineRpm / 1000,
      this.spec.engine.redlineRpm / 1000 - 0.4,
      'x1000 rpm',
    );
    this.dial(802, 200, 20, kph, Infinity, 'km/h');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 86px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.fillText(kph.toFixed(0), 512, 196);
    ctx.font = '500 26px Arial, sans-serif';
    ctx.fillStyle = '#9fb0ba';
    ctx.fillText('km/h', 512, 228);
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 58px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.fillText(gear, 512, 304);
    ctx.font = '500 28px Arial, sans-serif';
    ctx.fillStyle = '#9fb0ba';
    const pad = (n: number) => String(n).padStart(2, '0');
    ctx.fillText(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`, 512, 358);
    const arrow = (x: number, way: number, on: boolean) => {
      ctx.fillStyle = on ? '#2bdc4e' : '#12201a';
      ctx.beginPath();
      ctx.moveTo(x + way * 26, 60);
      ctx.lineTo(x, 36);
      ctx.lineTo(x, 50);
      ctx.lineTo(x - way * 22, 50);
      ctx.lineTo(x - way * 22, 70);
      ctx.lineTo(x, 70);
      ctx.lineTo(x, 84);
      ctx.fill();
    };
    arrow(428, -1, blink && signals.indicator < 0);
    arrow(596, 1, blink && signals.indicator > 0);
    // Dipped beam.
    ctx.strokeStyle = signals.headlights ? '#2bdc4e' : '#12201a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(516, 60, 16, -Math.PI / 2, Math.PI / 2);
    for (const y of [48, 60, 72]) {
      ctx.moveTo(506, y);
      ctx.lineTo(486, y + 6);
    }
    ctx.stroke();
    this.picture.needsUpdate = true;
  }

  private dial(x: number, most: number, step: number, value: number, red: number, unit: string) {
    const { ctx } = this;
    const y = 204;
    const angle = (v: number) => Math.PI * (0.75 + 1.5 * Math.min(1.02, v / most));
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#3b444a';
    ctx.beginPath();
    ctx.arc(x, y, 178, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let v = 0; v <= most + 1e-6; v += step / 2) {
      const a = angle(v);
      const main = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      ctx.strokeStyle = v >= red ? '#ff4030' : '#e4eaee';
      ctx.lineWidth = main ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 168, y + Math.sin(a) * 168);
      ctx.lineTo(x + Math.cos(a) * (main ? 146 : 156), y + Math.sin(a) * (main ? 146 : 156));
      ctx.stroke();
      if (!main) continue;
      ctx.fillStyle = v >= red ? '#ff6a5a' : '#e4eaee';
      ctx.font = '600 30px Arial, sans-serif';
      ctx.fillText(String(Math.round(v)), x + Math.cos(a) * 120, y + Math.sin(a) * 120);
    }
    ctx.fillStyle = '#8fa0aa';
    ctx.font = '500 21px Arial, sans-serif';
    ctx.fillText(unit, x, y + 88);
    const a = angle(value);
    ctx.strokeStyle = '#ff5a2a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * 24, y - Math.sin(a) * 24);
    ctx.lineTo(x + Math.cos(a) * 158, y + Math.sin(a) * 158);
    ctx.stroke();
    ctx.fillStyle = '#1a1e21';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.textBaseline = 'alphabetic';
  }

  dispose(): void {
    this.material.dispose();
    this.picture.dispose();
  }
}

/** Screen in the middle of the dashboard: a compass and the time, nothing that would be invented. */
class CentreScreen {
  readonly material: MeshStandardNodeMaterial;
  private readonly picture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private last = '';

  constructor() {
    const { c, ctx } = canvas(512, 290);
    this.ctx = ctx;
    this.picture = new CanvasTexture(c);
    this.picture.colorSpace = SRGBColorSpace;
    this.material = new MeshStandardNodeMaterial({
      color: 0x010101, roughness: 0.12, emissive: 0xffffff, emissiveMap: this.picture,
    }); // prettier-ignore
  }

  draw(heading: number, hours: number): void {
    const degrees = Math.round(((heading * 180) / Math.PI / 3 + 240) % 120) * 3;
    const minutes = Math.floor(hours * 60) % 1440;
    const key = `${degrees} ${minutes}`;
    if (key === this.last) return;
    this.last = key;
    const { ctx } = this;
    ctx.fillStyle = '#0a0e11';
    ctx.fillRect(0, 0, 512, 290);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#33434d';
    ctx.lineWidth = 2;
    for (let d = degrees - 75; d <= degrees + 75; d += 3) {
      const mark = Math.round(d / 15) * 15 === d;
      const x = 256 + (d - degrees) * 3.1;
      ctx.beginPath();
      ctx.moveTo(x, 150);
      ctx.lineTo(x, mark ? 122 : 136);
      ctx.stroke();
      const name = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(((d % 360) + 360) % 360) / 45];
      if (!name) continue;
      ctx.fillStyle = name === 'N' ? '#ff7a4a' : '#dfe7eb';
      ctx.font = '600 34px Arial, sans-serif';
      ctx.fillText(name, x, 94);
    }
    ctx.fillStyle = '#ff7a4a';
    ctx.beginPath();
    ctx.moveTo(256, 154);
    ctx.lineTo(246, 172);
    ctx.lineTo(266, 172);
    ctx.fill();
    const pad = (n: number) => String(n).padStart(2, '0');
    ctx.fillStyle = '#eef3f6';
    ctx.font = '600 58px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    ctx.fillText(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`, 256, 226);
    ctx.fillStyle = '#7f919b';
    ctx.font = '500 20px Arial, sans-serif';
    ctx.fillText(`${((degrees % 360) + 360) % 360}°`, 256, 34);
    this.picture.needsUpdate = true;
  }

  dispose(): void {
    this.material.dispose();
    this.picture.dispose();
  }
}

/** The project's own double-cab pickup with a complete right-hand-drive cabin. */
class PickupVisual implements VehicleVisual {
  readonly hasInterior = true;
  readonly root: Object3D;
  readonly mirrors: Mirrors | null;
  private readonly chassis: Chassis;
  private readonly state = carState();
  private readonly wheelMesh: InstancedMesh;
  private readonly wheelSpots: ReturnType<typeof wheelSpots>;
  private readonly wheelRadius: number;
  private readonly steering = new Group();
  private readonly cluster: Cluster;
  private readonly centre: CentreScreen;
  readonly windscreen: Windscreen;
  readonly seat = new Object3D();
  private readonly glass: MeshPhysicalNodeMaterial;
  private readonly glassMeshes: Mesh[] = [];
  private readonly clearGlass: Mesh;
  private readonly lens: Mesh;
  private readonly rainGlass: Mesh;
  private readonly owned: { dispose(): void }[] = [];

  constructor(
    model: VehicleModel,
    spec: VehicleSpec,
    uniforms: WorldUniforms,
    options: VisualOptions,
  ) {
    this.chassis = new Chassis(spec, uniforms);
    this.root = this.chassis.root;
    const { facts, parts, extras } = model;
    const outside = carMaterial(uniforms, { own: this.state, surroundings: options.surroundings });
    const inside = carMaterial(uniforms, { own: this.state, cabin: options.cabin });
    this.glass = new MeshPhysicalNodeMaterial({
      color: 0x0b1011, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false,
    }); // prettier-ignore
    const lens = new MeshPhysicalNodeMaterial({
      color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false,
    }); // prettier-ignore
    this.cluster = new Cluster(spec);
    this.centre = new CentreScreen();
    this.owned.push(this.centre);
    if (options.surroundings) this.glass.envMap = lens.envMap = options.surroundings;
    this.owned.push(outside, inside, this.glass, lens, this.cluster);
    const add = (name: string, material: Material, shadow = true) => {
      const mesh = new Mesh(parts.get(name)!, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.chassis.body.add(mesh);
      return mesh;
    };
    add('body', outside);
    add('interior', inside, false);
    this.lens = add('lens', lens, false);
    this.glassMeshes.push(add('glass', this.glass, false), this.lens);
    this.clearGlass = add('windscreen', this.glass, false);
    this.glassMeshes.push(this.clearGlass);
    this.glassMeshes.forEach((g) => (g.renderOrder = 2));
    add('display', this.cluster.material, false);
    add('centre-display', this.centre.material, false);

    this.windscreen = new Windscreen(extras.get('windscreen') as unknown as ScreenShape, options.refraction); // prettier-ignore
    this.owned.push(this.windscreen);
    this.rainGlass = new Mesh(parts.get('windscreen')!, this.windscreen.material);
    this.rainGlass.renderOrder = 3;
    // Seen from both sides: the driver looks at the back of the outer surface.
    this.windscreen.material.side = DoubleSide;
    this.glass.side = DoubleSide;
    this.chassis.body.add(this.rainGlass);
    const blades = new Mesh(this.windscreen.blades, outside);
    blades.castShadow = false;
    this.chassis.body.add(blades);

    const column = extras.get('steering-wheel') as { at: number[]; tilt: number };
    this.steering.position.set(...(column.at as [number, number, number]));
    this.steering.rotation.order = 'XYZ';
    this.steering.rotation.x = (-column.tilt * Math.PI) / 180;
    this.steering.add(new Mesh(parts.get('steering-wheel')!, inside));
    this.chassis.body.add(this.steering);
    // The figure's hands are where its own wheel is; see driving() in tools/people/make.py.
    this.seat.position.set(column.at[0], column.at[1] - 0.285, column.at[2] + 0.405);
    this.chassis.body.add(this.seat);

    const { driverEye: eye } = spec;
    this.mirrors =
      options.mirrorHeight > 0
        ? new Mirrors(
            this.chassis.body,
            [
              { geometry: parts.get('mirror-inner')!, towards: [0, -0.035, 1], flatness: 0.8 },
              { geometry: parts.get('mirror-right')!, towards: [0.13, -0.035, 1], flatness: 0.62 },
              { geometry: parts.get('mirror-left')!, towards: [-0.16, -0.035, 1], flatness: 0.36 },
            ],
            new Vector3(eye.right, eye.up, -eye.forward),
            options.mirrorHeight,
          )
        : null;
    if (this.mirrors) this.owned.push(this.mirrors);
    else for (const n of ['inner', 'left', 'right']) add(`mirror-${n}`, outside, false);

    // Four wheels in one call.
    this.wheelSpots = wheelSpots(facts);
    this.wheelRadius = facts.wheelRadius;
    this.wheelMesh = new InstancedMesh(parts.get('wheel')!, outside, 4);
    this.wheelMesh.castShadow = true;
    this.wheelMesh.frustumCulled = false;
    this.root.add(this.wheelMesh);
    this.owned.push(this.wheelMesh);
  }

  update(s: VehicleState, signals: VehicleSignals, origin: FloatingOrigin, inside: boolean): void {
    this.chassis.pose(s, origin, signals.headlights);
    // The physics lists the left wheel of an axle first, this model the right one.
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const one = new Vector3(1, 1, 1);
    this.wheelSpots.forEach(({ x, z }, i) => {
      const w = s.wheels?.[i ^ 1];
      const roll = (w?.rotation ?? 0) % (Math.PI * 2);
      const steer = i < 2 ? -s.steerAngle : 0;
      // On the left the wheel is turned round, so it rolls the other way in its own frame.
      const euler = new Euler(x < 0 ? roll : -roll, steer + (x < 0 ? Math.PI : 0), 0, 'YXZ');
      const at = new Vector3(x, this.wheelRadius + (w?.travel ?? 0), z);
      this.wheelMesh.setMatrixAt(i, matrix.compose(at, turn.setFromEuler(euler), one));
    });
    this.wheelMesh.instanceMatrix.needsUpdate = true;
    this.steering.children[0].rotation.z = -s.steerAngle * signals.steeringRatio;
    const blink = signals.indicator !== 0 && performance.now() % 700 < 350;
    this.state.paint.value.set(signals.paint);
    this.state.lights.value.set(
      signals.brake > 0.05 ? 1 : 0, blink ? signals.indicator : 0, signals.headlights ? 1 : 0,
    ); // prettier-ignore
    this.cluster.draw(s, signals, blink);
    this.centre.draw(s.heading, signals.hours ?? 12);
    this.centre.material.emissiveIntensity = signals.headlights ? 0.5 : 1.3;
    this.cluster.material.emissiveIntensity = signals.headlights ? 0.9 : 2.2;
    this.glass.opacity = inside ? 0.06 : 0.55;
    // Drops are drawn with their own pass over the clear glass.
    this.clearGlass.visible = !inside;
    // The driver sees neither the lamps' lenses nor what lies in front of them.
    this.lens.visible = !inside;
    this.rainGlass.visible = inside && (signals.rain ?? 0) + this.windscreen.wetness > 0.01;
    this.windscreen.update(
      signals.dt ?? 0,
      signals.rain ?? 0,
      Math.abs(s.speed),
      signals.light ?? 1,
    );
  }

  dispose(): void {
    this.chassis.dispose();
    this.root.removeFromParent();
    this.owned.forEach((o) => o.dispose());
  }
}

/** Exterior of one of the traffic models, for vehicles that have no cabin yet. */
class GenericVisual implements VehicleVisual {
  readonly hasInterior = false;
  readonly root: Object3D;
  readonly mirrors = null;
  private readonly chassis: Chassis;
  private readonly wheels: { spin: Mesh; steer: Group; y: number; flip: number }[] = [];
  private readonly material: MeshPhysicalNodeMaterial;
  private readonly state = carState();

  constructor(
    model: VehicleModel,
    spec: VehicleSpec,
    uniforms: WorldUniforms,
    options: VisualOptions,
  ) {
    this.chassis = new Chassis(spec, uniforms);
    this.root = this.chassis.root;
    this.material = carMaterial(uniforms, { own: this.state, surroundings: options.surroundings });
    for (const name of ['body-0', 'glass-0']) {
      const part = model.parts.get(name);
      if (!part) continue;
      const mesh = new Mesh(part, this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.chassis.body.add(mesh);
    }
    const { wheelRadius } = model.facts;
    wheelSpots(model.facts).forEach(({ x, z }) => {
      const steer = new Group();
      steer.position.set(x, wheelRadius, z);
      const spin = new Mesh(model.parts.get('wheel-0')!, this.material);
      spin.castShadow = true;
      steer.add(spin);
      this.root.add(steer);
      this.wheels.push({ spin, steer, y: wheelRadius, flip: x < 0 ? Math.PI : 0 });
    });
  }

  update(s: VehicleState, signals: VehicleSignals, origin: FloatingOrigin): void {
    this.chassis.pose(s, origin, signals.headlights);
    this.wheels.forEach(({ spin, steer, y, flip }, i) => {
      const w = s.wheels?.[i ^ 1];
      steer.position.y = y + (w?.travel ?? 0);
      if (i < 2) steer.rotation.y = -s.steerAngle;
      const turn = (w?.rotation ?? 0) % (Math.PI * 2);
      spin.rotation.set(flip ? turn : -turn, flip, 0, 'YXZ');
    });
    const blink = performance.now() % 700 < 350 ? signals.indicator : 0;
    this.state.lights.value.set(signals.brake > 0.05 ? 1 : 0, blink, signals.headlights ? 1 : 0);
    this.state.paint.value.set(signals.paint);
  }

  dispose(): void {
    this.chassis.dispose();
    this.root.removeFromParent();
    this.material.dispose();
  }
}
