import type { MeshData } from '../roads/sectorMesh';
import type { CityMesh } from './cityMeshData';

/** A mesh in the shortest numbers that still look the same. */
export interface PackedMesh {
  positions: Float32Array;
  /** Four signed bytes each; the fourth only fills the space graphics chips want. */
  normals: Int8Array;
  uvs: Float32Array;
  /** Four bytes each. */
  colors: Uint8Array | null;
  info: Float32Array | null;
  indices: Uint16Array | Uint32Array;
}

/** Saves a quarter to a third of the memory of a mesh, in the browser and on the graphics card. */
export function pack(m: MeshData | CityMesh): PackedMesh {
  const n = m.positions.length / 3;
  const normals = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) normals[i * 4 + k] = Math.round(m.normals[i * 3 + k] * 127);
  }
  let colors: Uint8Array | null = null;
  if (m.colors && m.colors.length > 0) {
    colors = new Uint8Array(n * 4).fill(255);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        colors[i * 4 + k] = Math.round(Math.min(1, Math.max(0, m.colors[i * 3 + k])) * 255);
      }
    }
  }
  const info = 'info' in m && m.info.length > 0 ? m.info : null;
  const indices = n < 65_536 ? new Uint16Array(m.indices) : m.indices;
  return { positions: m.positions, normals, uvs: m.uvs, colors, info, indices };
}
