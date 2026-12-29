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
import type { WorldMaterials } from './materials';

interface RenderedSector {
  root: Group;
  geometries: BufferGeometry[];
  origin: { x: number; z: number };
}

/** Distance from the sector centre at which reduced geometry takes over. */
const REDUCED_DETAIL_DISTANCE = 850;
const HYSTERESIS = 0.08;

/**
 * Turns active sector tiles into GPU meshes. Geometry is merged per material, so a sector costs at
 * most four draw calls whatever it contains.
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

    if (tile.roads.length > 0 || tile.junctions.length > 0) {
      const lod = new LOD();
      lod.position.set(SECTOR_SIZE / 2, 0, SECTOR_SIZE / 2);
      lod.addLevel(this.createDetailLevel(tile, 'full', geometries), 0);
      lod.addLevel(
        this.createDetailLevel(tile, 'reduced', geometries),
        REDUCED_DETAIL_DISTANCE,
        HYSTERESIS,
      );
      root.add(lod);
    }

    const boundary = new LineSegments(this.boundaryGeometry, this.boundaryMaterial);
    boundary.name = 'boundary';
    boundary.visible = this.boundariesVisible;
    root.add(boundary);

    const sector = { root, geometries, origin: sectorOrigin(parseSectorId(tile.id)) };
    this.place(sector);
    this.scene.add(root);
    this.sectors.set(tile.id, sector);
  }

  deactivateSector(id: SectorId): void {
    const sector = this.sectors.get(id);
    if (!sector) return;
    this.scene.remove(sector.root);
    sector.geometries.forEach((g) => g.dispose());
    this.sectors.delete(id);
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
