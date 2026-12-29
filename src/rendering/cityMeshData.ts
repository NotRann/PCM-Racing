/** Plain arrays of a mesh, as they travel between a worker and the main thread. */
export interface CityMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  info: Float32Array;
  indices: Uint32Array;
}
