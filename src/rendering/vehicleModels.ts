import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  Matrix4,
  type Mesh,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { paintFor } from './carMaterial';
import { merged } from './shapes';

/** Names stored in the models' `extras`; written by tools/vehicles/export.py. */
export interface ModelFacts {
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  /** z of each axle, the first one steers. */
  axles: number[];
  /** Distance of the wheel centres from the middle. */
  track: number;
  /** Axles with twin tyres. */
  doubleAxles?: number[];
  /** Hip point of the driver, where the cabin can be seen: x, y, z. */
  seat?: number[];
  /** Driver's eye: x, y, z. */
  eye?: number[];
}

export interface VehicleModel {
  facts: ModelFacts;
  parts: Map<string, BufferGeometry>;
  /** Extra data of single parts. */
  extras: Map<string, Record<string, unknown>>;
}

const cache = new Map<string, Promise<VehicleModel>>();

/**
 * Reads one of the project's own vehicles. Its vertex colour holds the kind of surface and the
 * ambient shadow; here they become the attribute `surface`.
 */
export function loadVehicleModel(baseUrl: string, name: string): Promise<VehicleModel> {
  return loadModel(`${baseUrl}assets/vehicles/${name}.glb`);
}

/** Any model written by the project's own tools. */
export function loadModel(url: string): Promise<VehicleModel> {
  let model = cache.get(url);
  if (!model) {
    model = read(url);
    cache.set(url, model);
    // A failed download may be tried again.
    model.catch(() => cache.delete(url));
  }
  return model;
}

async function read(url: string): Promise<VehicleModel> {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const parts = new Map<string, BufferGeometry>();
  const extras = new Map<string, Record<string, unknown>>();
  scene.children.forEach((o) => {
    const source = (o as Mesh).geometry;
    const at = source.getAttribute('position');
    const look = source.getAttribute('color');
    const uv = source.getAttribute('uv');
    const n = at.count;
    const position = new Float32Array(n * 3);
    const surface = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      position.set([at.getX(i) * o.scale.x, at.getY(i) * o.scale.y, at.getZ(i) * o.scale.z], i * 3);
      surface.set([Math.round((look.getX(i) * 255) / 8), look.getY(i)], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    const normal = source.getAttribute('normal');
    const normals = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      normals.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 3);
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    g.setAttribute('surface', new BufferAttribute(surface, 2));
    if (uv) g.setAttribute('uv', uv);
    g.setIndex(source.index);
    g.computeBoundingSphere();
    parts.set(o.name, g);
    extras.set(o.name, o.userData);
    source.dispose();
  });
  return { facts: scene.userData as ModelFacts, parts, extras };
}

/** Where each wheel stands: x, z, whether it is mirrored and whether the axle has twin tyres. */
export function wheelSpots(f: ModelFacts): { x: number; z: number; twin: boolean }[] {
  return f.axles.flatMap((z) =>
    [1, -1].map((side) => ({ x: side * f.track, z, twin: !!f.doubleAxles?.includes(z) })),
  );
}

/** Body and standing wheels in one piece, for the distance and for parked vehicles. */
export function wholeVehicle(model: VehicleModel, level: 1 | 2): BufferGeometry {
  const list = [bare(model.parts.get(`body-${level}`)!)];
  if (model.parts.has('wheel-1')) {
    for (const { x, z, twin } of wheelSpots(model.facts)) {
      const name = level === 2 ? 'wheel-2' : twin ? 'wheel-double-1' : 'wheel-1';
      const g = bare(model.parts.get(name)!);
      const m = new Matrix4().makeTranslation(x, model.facts.wheelRadius, z);
      // Half a turn about the vertical axis, so that the outside still faces out.
      if (x < 0) m.multiply(new Matrix4().makeRotationY(Math.PI));
      list.push(g.applyMatrix4(m));
    }
  }
  return merged(list);
}

function bare(source: BufferGeometry): BufferGeometry {
  const g = source.clone();
  g.deleteAttribute('uv');
  return g;
}

/** A geometry with its own instance data but the same vertex buffers. */
export function shareGeometry(source: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
  if (source.index) g.setIndex(source.index);
  g.boundingSphere = source.boundingSphere?.clone() ?? null;
  return g;
}

export function addPaint(g: BufferGeometry, count: number, tint: (i: number) => number): void {
  const paint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) paint.set(paintFor(tint(i)).toArray(), i * 3);
  g.setAttribute('paint', new InstancedBufferAttribute(paint, 3));
  g.setAttribute('lower', new InstancedBufferAttribute(paint.slice(), 3));
  g.setAttribute('lights', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
}
