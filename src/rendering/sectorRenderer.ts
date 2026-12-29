import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LOD,
  LineBasicNodeMaterial,
  LineSegments,
  Mesh,
  PlaneGeometry,
  type Material,
  type Scene,
} from 'three/webgpu';
import { buildSectorMeshes, type MeshData, type MeshDetail } from '../roads/sectorMesh';
import { SECTOR_SIZE, parseSectorId, sectorOrigin, type SectorId } from '../world/sectorGrid';
import type { SectorConsumer } from '../world/sectorStreamer';
import type { SectorTile } from '../world/worldFormat';
import type { FloatingOrigin } from './floatingOrigin';
import { areaGeometry, buildingGeometry } from './cityMesh';
import type { WorldMaterials } from './materials';
import type { PropLibrary, PropMeshes } from './props';

interface RenderedSector {
  root: Group;
  geometries: BufferGeometry[];
  origin: { x: number; z: number };
  props: PropMeshes['meshes'];
  /** Parts that still have to be built, in order. */
  jobs: (() => void)[];
}

/** Distance from the sector centre at which reduced geometry takes over. */
const REDUCED_DETAIL_DISTANCE = 700;
const HYSTERESIS = 0.08;

/**
 * Turns active sector tiles into GPU meshes. Geometry is merged per material and street
 * furniture is instanced, so the number of draw calls hardly depends on what a sector contains.
 */
export class SectorRenderer implements SectorConsumer {
  private readonly sectors = new Map<SectorId, RenderedSector>();
  private readonly groundGeometry: BufferGeometry;
  private readonly boundaryGeometry: BufferGeometry;
  private readonly boundaryMaterial = new LineBasicNodeMaterial({ color: 0xffa630 });
  private boundariesVisible = false;

  constructor(
    private readonly scene: Scene,
    private readonly materials: WorldMaterials,
    private readonly origin: FloatingOrigin,
    private readonly library: PropLibrary,
    /** Scales the distance at which small things appear. */
    private readonly detail: number,
  ) {
    this.groundGeometry = createGroundGeometry();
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

    const ground = new Mesh(this.groundGeometry, this.materials.ground);
    ground.position.y = tile.groundElevation;
    ground.receiveShadow = true;
    root.add(ground);

    // Building everything at once would stop the picture, so the parts follow over some frames.
    const jobs: (() => void)[] = [];
    const props: PropMeshes['meshes'] = [];
    if (tile.roads.length > 0 || tile.junctions.length > 0 || tile.scenery) {
      const lod = new LOD();
      lod.position.set(SECTOR_SIZE / 2, 0, SECTOR_SIZE / 2);
      root.add(lod);
      jobs.push(
        () => lod.addLevel(this.createDetailLevel(tile, 'full', geometries), 0),
        () => {
          const reduced = this.createDetailLevel(tile, 'reduced', geometries);
          lod.addLevel(reduced, REDUCED_DETAIL_DISTANCE, HYSTERESIS);
        },
      );
    }
    if (tile.scenery) {
      const s = tile.scenery;
      const add = (geometry: BufferGeometry | null, material: Material, shadow: boolean) => {
        if (!geometry) return;
        geometries.push(geometry);
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        root.add(mesh);
      };
      jobs.push(
        () => {
          add(buildingGeometry(s.buildings, tile.groundElevation), this.materials.wall, true);
          for (const kind of ['green', 'bare', 'track', 'water'] as const) {
            add(areaGeometry(s.areas, kind, tile.groundElevation), this.materials[kind], false);
          }
        },
        () => {
          const furniture = this.library.populate(s, tile.groundElevation, root);
          props.push(...furniture.meshes);
          geometries.push(...furniture.geometries);
        },
      );
    }

    const boundary = new LineSegments(this.boundaryGeometry, this.boundaryMaterial);
    boundary.name = 'boundary';
    boundary.visible = this.boundariesVisible;
    root.add(boundary);

    const sector = { root, geometries, props, jobs, origin: sectorOrigin(parseSectorId(tile.id)) };
    this.place(sector);
    this.scene.add(root);
    this.sectors.set(tile.id, sector);
  }

  deactivateSector(id: SectorId): void {
    const sector = this.sectors.get(id);
    if (!sector) return;
    sector.jobs.length = 0;
    this.scene.remove(sector.root);
    sector.geometries.forEach((g) => g.dispose());
    this.sectors.delete(id);
  }

  /** Number of parts that are still to be built. */
  get pending(): number {
    let n = 0;
    for (const s of this.sectors.values()) n += s.jobs.length;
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
      for (const p of props) p.mesh.visible = distance < p.range * this.detail;
    }
  }

  /** Call after the floating origin has moved. */
  reposition(): void {
    this.sectors.forEach((s) => this.place(s));
  }

  dispose(): void {
    [...this.sectors.keys()].forEach((id) => this.deactivateSector(id));
    this.groundGeometry.dispose();
    this.boundaryGeometry.dispose();
    this.boundaryMaterial.dispose();
  }

  private place({ root, origin }: RenderedSector): void {
    root.position.set(origin.x - this.origin.x, 0, origin.z - this.origin.z);
  }

  private createDetailLevel(
    tile: SectorTile,
    detail: MeshDetail,
    geometries: BufferGeometry[],
  ): Group {
    const group = new Group();
    // LOD measures distance from its own position, so it sits at the sector centre.
    group.position.set(-SECTOR_SIZE / 2, 0, -SECTOR_SIZE / 2);
    const meshes = buildSectorMeshes(tile, detail);
    const add = (data: MeshData | null, material: Material, castShadow: boolean) => {
      if (!data) return;
      const geometry = toGeometry(data);
      geometries.push(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    add(meshes.pavement, this.materials.pavement, true);
    add(meshes.slab, this.materials.slab, false);
    add(meshes.metal, this.materials.metal, false);
    add(meshes.paint, this.materials.paint, true);
    add(meshes.concrete, this.materials.concrete, true);
    add(meshes.markings, this.materials.markings, false);
    return group;
  }
}

function toGeometry(data: MeshData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  if (data.colors) geometry.setAttribute('color', new BufferAttribute(data.colors, 3));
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
