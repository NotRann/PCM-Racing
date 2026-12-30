import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three/webgpu';
import type { Vec3 } from '../core/math';
import { SECTOR_SIZE } from '../world/sectorGrid';
import { PROP_STRIDE, type PropKind } from '../world/worldFormat';
import { paintFor } from './carMaterial';
import { levelsAt, setBand } from './detailFade';
import type { FloatingOrigin } from './floatingOrigin';
import { FINE, LARGE_CASTER, SHADOW_ONLY } from './skyLighting';

export interface PropPart {
  geometry: BufferGeometry;
  material: Material;
  shadow: boolean;
}

export interface PropTemplate {
  parts: PropPart[];
  range: number;
  far?: { from: number; parts: PropPart[] };
  /** Too small to matter in a mirror. */
  fine?: boolean;
  /** Other shapes of the same kind; the thing's own number picks one. */
  variants?: Omit<PropTemplate, 'variants'>[];
}

interface Level {
  parts: PropPart[];
  meshes: InstancedMesh[];
  matrices: Float32Array;
  paint: Float32Array | null;
  /** One number for each thing, 0 to 1, by its place. */
  own: Float32Array;
  count: number;
}

/** Whether, and how finely, a thing at this distance is drawn: null, 0 near, 1 far. */
export function propLevel(
  distance: number,
  template: { range: number; far?: { from: number } },
  detail: number,
): 0 | 1 | null {
  if (distance > template.range * detail) return null;
  return template.far && distance > template.far.from * detail ? 1 : 0;
}

/** Both levels near the change, where they are blended. */
export function propLevels(
  distance: number,
  template: { range: number; far?: { from: number } },
  detail: number,
): number[] {
  if (distance > template.range * detail) return [];
  return template.far ? levelsAt(distance, [template.far.from * detail], MOVED) : [0];
}

/** Their own number is the plan of the lights, not a colour. */
const LIT: ReadonlySet<PropKind> = new Set<PropKind>(['signal', 'signal-arm']);
const GROWN: ReadonlySet<PropKind> = new Set<PropKind>(['tree', 'palm', 'bush', 'grass']);

/** Repeatable number for a place, 0 to 1. */
const placeNumber = (x: number, z: number): number => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Metres the camera may move, and cosine it may turn, before the choice is made again. */
const MOVED = 5;
const TURNED = Math.cos(0.12);
/** Things this far behind the camera still throw shadows into view. */
const BEHIND = 45;

/**
 * All repeated street furniture and trees of the loaded city. Each kind and level of detail is one
 * draw call; what is far away or behind the camera is not sent to the graphics card at all.
 */
export class PropField {
  private readonly sectors = new Map<
    string,
    { origin: { x: number; z: number }; props: Partial<Record<PropKind, number[]>> }
  >();
  private readonly levels = new Map<string, Level[]>();
  private dirty = true;
  private readonly at = new Vector3(1e9, 0, 0);
  private readonly facing = new Vector3();
  private all = false;
  private origin = { x: NaN, z: NaN };

  constructor(
    private readonly scene: Scene,
    private readonly templates: Partial<Record<PropKind, PropTemplate>>,
    private readonly detail: number,
  ) {}

  add(
    id: string,
    origin: { x: number; z: number },
    props: Partial<Record<PropKind, number[]>>,
  ): void {
    this.sectors.set(id, { origin, props });
    this.dirty = true;
  }

  remove(id: string): void {
    if (this.sectors.delete(id)) this.dirty = true;
  }

  /** `all` keeps what is behind the camera, for the mirrors. */
  update(eye: Vector3, ahead: Vector3, all: boolean, origin: FloatingOrigin): void {
    const same =
      !this.dirty &&
      this.all === all &&
      origin.x === this.origin.x &&
      origin.z === this.origin.z &&
      this.at.distanceTo(eye) < MOVED &&
      (all || this.facing.dot(ahead) > TURNED);
    if (same) return;
    this.dirty = false;
    this.all = all;
    this.at.copy(eye);
    this.facing.copy(ahead);
    this.origin = { x: origin.x, z: origin.z };
    for (const kind of Object.keys(this.templates) as PropKind[]) {
      const t = this.templates[kind]!;
      const shapes = t.variants ?? [t];
      shapes.forEach((shape, i) => this.sort(kind, shape, i, shapes.length, eye, ahead, all));
    }
  }

  /** Lamp heads closest to a point, nearest first. */
  lamps(x: number, y: number, z: number, count: number): { at: Vec3; distance: number }[] {
    const found: { at: Vec3; distance: number }[] = [];
    for (const { origin, props } of this.sectors.values()) {
      const list = props.lamp;
      if (!list) continue;
      for (let i = 0; i < list.length; i += PROP_STRIDE) {
        const reach = 2.36 * list[i + 4];
        const at = {
          x: list[i] + origin.x + Math.cos(list[i + 3]) * reach,
          y: list[i + 1] + 9.6 * list[i + 4],
          z: list[i + 2] + origin.z + Math.sin(list[i + 3]) * reach,
        };
        // Lamps of another level light another road.
        const distance = Math.hypot(at.x - x, (at.y - y - 8) * 2.5, at.z - z);
        if (distance < 120) found.push({ at, distance });
      }
    }
    return found.sort((a, b) => a.distance - b.distance).slice(0, count);
  }

  private sort(
    kind: PropKind,
    template: PropTemplate,
    shape: number,
    shapes: number,
    eye: Vector3,
    ahead: Vector3,
    all: boolean,
  ): void {
    const mine = (list: readonly number[], i: number) =>
      shapes === 1 || Math.floor(list[i + 5]) % shapes === shape;
    // Sectors that lie wholly out of range are not looked at.
    const reach = template.range * this.detail + MOVED;
    const inRange = [...this.sectors.values()].filter(({ origin: o, props }) => {
      if (!props[kind]) return false;
      const dx = Math.max(o.x - eye.x, 0, eye.x - o.x - SECTOR_SIZE);
      const dz = Math.max(o.z - eye.z, 0, eye.z - o.z - SECTOR_SIZE);
      return Math.hypot(dx, dz) < reach + 90;
    });
    let total = 0;
    for (const { props } of inRange) {
      const list = props[kind] ?? [];
      for (let i = 0; i < list.length; i += PROP_STRIDE) if (mine(list, i)) total++;
    }
    const levels = this.reserve(kind, `${kind}/${shape}`, template, total);
    levels.forEach((l) => (l.count = 0));
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const place = new Vector3();
    const size = new Vector3();
    for (const { origin, props } of inRange) {
      const list = props[kind];
      if (!list) continue;
      for (let i = 0; i < list.length; i += PROP_STRIDE) {
        const dx = list[i] + origin.x - eye.x;
        const dy = list[i + 1] - eye.y;
        const dz = list[i + 2] + origin.z - eye.z;
        if (!mine(list, i)) continue;
        const which = propLevels(Math.hypot(dx, dy, dz), template, this.detail);
        if (which.length === 0) continue;
        if (!all && dx * ahead.x + dy * ahead.y + dz * ahead.z < -BEHIND) continue;
        turn.setFromAxisAngle(up, -list[i + 3]);
        place.set(
          list[i] + origin.x - this.origin.x,
          list[i + 1],
          list[i + 2] + origin.z - this.origin.z,
        );
        const own = placeNumber(list[i] + origin.x, list[i + 2] + origin.z);
        size.setScalar(list[i + 4]);
        // No two plants grow to the same shape.
        if (GROWN.has(kind)) {
          size.x *= 0.88 + own * 0.24;
          size.y *= 0.86 + ((own * 17) % 1) * 0.3;
          size.z *= 0.88 + ((own * 29) % 1) * 0.24;
        }
        matrix.compose(place, turn, size);
        if (levels.length > 2) which.push(2);
        for (const w of which) {
          const level = levels[w];
          const n = level.count++;
          matrix.toArray(level.matrices, n * 16);
          level.own[n] = own;
          if (level.paint && LIT.has(kind)) {
            const plan = list[i + 5];
            level.paint.set([Math.floor(plan / 10000), Math.floor(plan / 1000) % 10, plan % 1000], n * 3); // prettier-ignore
          } else if (level.paint) paintFor(list[i + 5] / 16 + 0.03).toArray(level.paint, n * 3);
        }
      }
    }
    for (const level of levels) {
      for (const mesh of level.meshes) {
        mesh.count = level.count;
        mesh.visible = level.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, level.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
        for (const name of ['paint', 'lower', 'own']) {
          const a = mesh.geometry.getAttribute(name) as InstancedBufferAttribute | undefined;
          if (a) a.needsUpdate = true;
        }
      }
    }
  }

  /** Meshes with room for `total` things of a kind; made anew only when they are too small. */
  private reserve(kind: PropKind, key: string, template: PropTemplate, total: number): Level[] {
    const present = this.levels.get(key);
    if (present && present[0].matrices.length >= total * 16) return present;
    present?.forEach(release);
    const room = Math.max(16, Math.ceil(total * 1.4));
    // Plain shapes throw the shadows of plants, near ones too: half the calls, a tenth of the work.
    const plain = kind === 'tree' || kind === 'palm';
    const make = (parts: PropPart[], distant = false, shade = false): Level => {
      const matrices = new Float32Array(room * 16);
      const lit = LIT.has(kind);
      const painted = kind === 'car' || kind === 'motorcycle' || lit;
      const paint = painted ? new Float32Array(room * 3) : null;
      const own = new Float32Array(room);
      const meshes = parts.map(({ geometry, material, shadow }) => {
        const g = geometry.clone();
        const edge = template.far ? template.far.from * this.detail : 0;
        setBand(g, room, distant ? edge : 0, distant || shade ? 0 : edge);
        const number = new InstancedBufferAttribute(own, 1);
        number.setUsage(DynamicDrawUsage);
        g.setAttribute('own', number);
        if (paint) {
          for (const name of lit ? ['paint'] : ['paint', 'lower']) {
            const a = new InstancedBufferAttribute(paint, 3);
            a.setUsage(DynamicDrawUsage);
            g.setAttribute(name, a);
          }
          if (!lit)
            g.setAttribute('lights', new InstancedBufferAttribute(new Float32Array(room * 3), 3));
        }
        const mesh = new InstancedMesh(g, material, room);
        mesh.instanceMatrix = new InstancedBufferAttribute(matrices, 16);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = plain ? shade : shadow;
        mesh.receiveShadow = true;
        if (template.fine) mesh.layers.set(FINE);
        if (shade) mesh.layers.set(SHADOW_ONLY);
        if (plain ? shade : distant) mesh.layers.enable(LARGE_CASTER);
        mesh.visible = false;
        mesh.name = `${key}${distant ? ' far' : shade ? ' shade' : ''}`;
        this.scene.add(mesh);
        return mesh;
      });
      return { parts, meshes, matrices, paint, own, count: 0 };
    };
    const levels = [
      make(template.parts),
      ...(template.far ? [make(template.far.parts, true)] : []),
      ...(template.far && plain ? [make(template.far.parts, false, true)] : []),
    ];
    this.levels.set(key, levels);
    return levels;
  }

  dispose(): void {
    for (const levels of this.levels.values()) levels.forEach(release);
    this.levels.clear();
  }
}

function release(level: Level): void {
  for (const mesh of level.meshes) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.dispose();
  }
}
