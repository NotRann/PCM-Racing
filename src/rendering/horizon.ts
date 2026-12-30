import { BufferAttribute, Mesh, PlaneGeometry, type Scene } from 'three/webgpu';
import { backdropMesh } from './cityMesh';
import type { FloatingOrigin } from './floatingOrigin';
import type { WorldMaterials } from './materials';
import { pack } from './packedMesh';
import { toGeometry } from './sectorRenderer';
import { FINE } from './skyLighting';

/** The city beyond the loaded sectors: one mesh, one call. */
export class Horizon {
  private readonly mesh: Mesh | null = null;
  private readonly land: Mesh | null = null;

  constructor(scene: Scene, materials: WorldMaterials, blocks: readonly number[]) {
    const data = backdropMesh(blocks, 0);
    if (!data) return;
    const g = toGeometry(pack(data));
    g.setAttribute('centre', new BufferAttribute(data.centres, 2));
    this.mesh = new Mesh(g, materials.horizon);
    this.mesh.frustumCulled = false;
    // Too far for the picture of the surroundings, not worth a call in mirrors and wet roads.
    this.mesh.layers.set(FINE);
    scene.add(this.mesh);
    // Ground below them, a little lower than that of the loaded sectors.
    const plane = new PlaneGeometry(26000, 26000);
    plane.rotateX(-Math.PI / 2);
    this.land = new Mesh(plane, materials.ground);
    this.land.position.y = -0.7;
    this.land.layers.set(FINE);
    scene.add(this.land);
  }

  follow(origin: FloatingOrigin): void {
    this.mesh?.position.set(-origin.x, 0, -origin.z);
  }

  dispose(): void {
    for (const m of [this.mesh, this.land]) {
      m?.removeFromParent();
      m?.geometry.dispose();
    }
  }
}
