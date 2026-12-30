import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  LOD,
  LineBasicNodeMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  PlaneGeometry,
  type Material,
  type Object3D,
  type Object3DEventMap,
  type Scene,
} from 'three/webgpu';
import { SECTOR_SIZE, parseSectorId, sectorOrigin, type SectorId } from '../world/sectorGrid';
import type { SectorConsumer } from '../world/sectorStreamer';
import type { SectorTile } from '../world/worldFormat';
import type { FloatingOrigin } from './floatingOrigin';
import type { PackedMesh } from './packedMesh';
import type { WorldMaterials } from './materials';
import type { PropLibrary, PropMeshes } from './props';
import { FINE, FLAT, LARGE_CASTER, SIGNS } from './skyLighting';
import { AREA_KINDS, type SectorBuild } from './sectorBuild';
import { SectorBuilder } from './sectorBuilder';

interface RenderedSector {
  root: Group;
  geometries: BufferGeometry[];
  origin: { x: number; z: number };
  ground: number;
  props: PropMeshes['meshes'];
  /** Parts that still have to be built, in order. */
  jobs: (() => void)[];
  /** True until the second thread has answered. */
  waiting: boolean;
}

/** Distance from the sector centre at which reduced geometry takes over. */
const REDUCED_DETAIL_DISTANCE = 480;
/** More than any streaming radius loads. */
const MOST_SECTORS = 256;
const HYSTERESIS = 0.08;
/** Things fixed to walls are drawn up to this distance from their sector, metres. */
const FITTINGS_RANGE = 136;

/**
 * Turns active sector tiles into GPU meshes. Geometry is merged per material and street
 * furniture is instanced, so the number of draw calls hardly depends on what a sector contains.
 */
export class SectorRenderer implements SectorConsumer {
  private readonly sectors = new Map<SectorId, RenderedSector>();
  private readonly groundGeometry: BufferGeometry;
  private readonly ground: InstancedMesh;
  private readonly boundaryGeometry: BufferGeometry;
  private readonly boundaryMaterial = new LineBasicNodeMaterial({ color: 0xffa630 });
  private boundariesVisible = false;
  private readonly builder = new SectorBuilder();

  constructor(
    private readonly scene: Scene,
    private readonly materials: WorldMaterials,
    private readonly origin: FloatingOrigin,
    private readonly library: PropLibrary,
    /** Scales the distance at which small things appear. */
    private readonly detail: number,
    private readonly reliefRange: number,
  ) {
    this.groundGeometry = createGroundGeometry();
    this.ground = new InstancedMesh(this.groundGeometry, materials.ground, MOST_SECTORS);
    this.ground.layers.set(FLAT);
    this.ground.receiveShadow = true;
    this.ground.frustumCulled = false;
    this.ground.count = 0;
    scene.add(this.ground);
    this.boundaryGeometry = createBoundaryGeometry();
  }

  get showBoundaries(): boolean {
    return this.boundariesVisible;
  }

  set showBoundaries(visible: boolean) {
    this.boundariesVisible = visible;
    for (const s of this.sectors.values()) {
      const lines = s.root.getObjectByName('boundary');
      if (lines) lines.visible = visible;
    }
  }

  activateSector(tile: SectorTile): void {
    const root = new Group();
    root.name = `sector ${tile.id}`;
    const geometries: BufferGeometry[] = [];

    const props: PropMeshes['meshes'] = [];
    const boundary = new LineSegments(this.boundaryGeometry, this.boundaryMaterial);
    boundary.name = 'boundary';
    boundary.visible = this.boundariesVisible;
    root.add(boundary);

    const sector: RenderedSector = {
      root, geometries, props, jobs: [], waiting: true, ground: tile.groundElevation,
      origin: sectorOrigin(parseSectorId(tile.id)),
    }; // prettier-ignore
    this.place(sector);
    this.scene.add(root);
    this.sectors.set(tile.id, sector);
    this.layGround();
    this.builder.build(tile, (build) => {
      // It may have been left again in the meantime.
      if (this.sectors.get(tile.id) !== sector) return;
      sector.waiting = false;
      sector.jobs = this.uploads(tile, build, sector);
    });
  }

  /** The mesh data is ready; what is left is spread over some frames. */
  private uploads(tile: SectorTile, build: SectorBuild, sector: RenderedSector): (() => void)[] {
    const { root, geometries, props } = sector;
    const jobs: (() => void)[] = [];
    const add = (data: PackedMesh | null, material: Material, shadow: boolean) => {
      if (!data) return null;
      const geometry = toGeometry(data);
      geometries.push(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      if (shadow && material !== this.materials.paint) mesh.layers.enable(LARGE_CASTER);
      return mesh;
    };
    const { roads } = build;
    if (roads) {
      const lod = new LOD();
      lod.position.set(SECTOR_SIZE / 2, 0, SECTOR_SIZE / 2);
      root.add(lod);
      const m = this.materials;
      const level = (meshes: Record<string, PackedMesh | null>) => {
        const group = new Group();
        // LOD measures distance from its own position, so it sits at the sector centre.
        group.position.set(-SECTOR_SIZE / 2, 0, -SECTOR_SIZE / 2);
        const parts = [
          add(meshes.pavement, m.pavement, false), add(meshes.slab, m.slab, false),
          add(meshes.metal, m.metal, false), add(meshes.paint, m.paint, false),
          add(meshes.concrete, m.concrete, true), add(meshes.markings, m.markings, false),
          add(meshes.shade, m.shade, false),
        ]; // prettier-ignore
        for (const p of parts) if (p) group.add(p);
        parts[2]?.layers.set(FINE);
        parts[3]?.layers.set(FINE);
        parts[3]?.layers.enable(SIGNS);
        for (const i of [0, 5]) parts[i]?.layers.set(FLAT);
        parts[6]?.layers.set(FINE);
        return group;
      };
      jobs.push(
        () => lod.addLevel(level(roads.full), 0),
        () => lod.addLevel(level(roads.reduced), REDUCED_DETAIL_DISTANCE, HYSTERESIS),
      );
    }
    const s = tile.scenery;
    if (!s) return jobs;
    const put = (mesh: Mesh | null) => mesh && root.add(mesh);
    jobs.push(
      () => {
        put(add(build.buildings, this.materials.wall, true));
        const relief = add(build.relief, this.materials.relief, true);
        if (relief) {
          relief.layers.set(FINE);
          root.add(relief);
          props.push({ mesh: relief, range: this.reliefRange, fixed: true });
        }
        AREA_KINDS.forEach((k, i) => {
          const area = add(build.areas[i], this.materials[k], false);
          area?.layers.set(FINE);
          put(area);
        });
      },
      () => {
        put(add(build.walls, this.materials.facade, true));
        const fittings = add(build.fittings, this.materials.fittings, true);
        if (!fittings) return;
        fittings.layers.set(FINE);
        root.add(fittings);
        props.push({ mesh: fittings, range: FITTINGS_RANGE + 8 });
      },
      () => {
        this.library.field.add(tile.id, sector.origin, s.props);
        const furniture = this.library.populate(s, tile.groundElevation, root);
        props.push(...furniture.meshes);
        geometries.push(...furniture.geometries);
      },
    );
    return jobs;
  }

  deactivateSector(id: SectorId): void {
    const sector = this.sectors.get(id);
    if (!sector) return;
    sector.jobs.length = 0;
    this.library.field.remove(id);
    this.scene.remove(sector.root);
    // The renderer keeps what it drew until the object says that it is gone; its geometry alone does
    // not free it, and one mesh would hold the whole sector.
    sector.root.traverse((o) =>
      (o as Object3D<Object3DEventMap & { dispose: object }>).dispatchEvent({ type: 'dispose' }),
    );
    sector.geometries.forEach((g) => g.dispose());
    this.sectors.delete(id);
    this.layGround();
  }

  get threaded(): boolean {
    return this.builder.threaded;
  }

  /** Number of parts that are still to be built. */
  get pending(): number {
    let n = 0;
    for (const s of this.sectors.values()) n += s.jobs.length + (s.waiting ? 1 : 0);
    return n;
  }

  /** Builds waiting parts, nearest sectors first, until the time is used up. */
  buildSome(x: number, z: number, budgetMs: number): void {
    const end = performance.now() + budgetMs;
    const waiting = [...this.sectors.values()].filter((s) => s.jobs.length > 0);
    if (waiting.length === 0) return;
    const distance = ({ origin }: RenderedSector) =>
      Math.hypot(origin.x + SECTOR_SIZE / 2 - x, origin.z + SECTOR_SIZE / 2 - z);
    waiting.sort((a, b) => distance(a) - distance(b));
    for (const s of waiting) {
      while (s.jobs.length > 0) {
        s.jobs.shift()!();
        if (performance.now() >= end) return;
      }
    }
  }

  /** Hides small things in sectors that are far away. Camera in world coordinates. */
  updateDetail(x: number, z: number): void {
    for (const { origin, props } of this.sectors.values()) {
      const dx = Math.max(origin.x - x, 0, x - origin.x - SECTOR_SIZE);
      const dz = Math.max(origin.z - z, 0, z - origin.z - SECTOR_SIZE);
      const distance = Math.hypot(dx, dz);
      for (const p of props)
        p.mesh.visible = distance < (p.fixed ? p.range : p.range * this.detail);
    }
  }

  /** Call after the floating origin has moved. */
  reposition(): void {
    this.sectors.forEach((s) => this.place(s));
    this.layGround();
  }

  /** The ground of all sectors in one call: they differ only in place and height. */
  private layGround(): void {
    const matrix = new Matrix4();
    let n = 0;
    for (const { origin, ground } of this.sectors.values()) {
      if (n >= MOST_SECTORS) break;
      matrix.makeTranslation(origin.x - this.origin.x, ground, origin.z - this.origin.z);
      this.ground.setMatrixAt(n++, matrix);
    }
    this.ground.count = n;
    this.ground.visible = n > 0;
    this.ground.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    [...this.sectors.keys()].forEach((id) => this.deactivateSector(id));
    this.builder.dispose();
    this.ground.removeFromParent();
    this.ground.dispose();
    this.groundGeometry.dispose();
    this.boundaryGeometry.dispose();
    this.boundaryMaterial.dispose();
  }

  private place({ root, origin }: RenderedSector): void {
    root.position.set(origin.x - this.origin.x, 0, origin.z - this.origin.z);
  }
}

export function toGeometry(data: PackedMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 4, true));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  if (data.colors) geometry.setAttribute('color', new BufferAttribute(data.colors, 4, true));
  if (data.info) geometry.setAttribute('info', new BufferAttribute(data.info, 3));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function createGroundGeometry(): BufferGeometry {
  const geometry = new PlaneGeometry(SECTOR_SIZE, SECTOR_SIZE);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(SECTOR_SIZE / 2, 0, SECTOR_SIZE / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * SECTOR_SIZE, uv.getY(i) * SECTOR_SIZE);
  }
  return geometry;
}

function createBoundaryGeometry(): BufferGeometry {
  const s = SECTOR_SIZE;
  const h = 24;
  const points: number[] = [];
  for (const [ax, az, bx, bz] of [
    [0, 0, s, 0],
    [0, 0, 0, s],
  ]) {
    points.push(ax, 0.3, az, bx, 0.3, bz, ax, h, az, bx, h, bz);
    for (let t = 0; t <= 1; t += 1 / 16) {
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      points.push(x, 0.3, z, x, h, z);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return geometry;
}
