import {
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardNodeMaterial,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three/webgpu';

/** Physically based materials shared by all sectors. Texture coordinates are in metres. */
export interface WorldMaterials {
  pavement: MeshStandardNodeMaterial;
  concrete: MeshStandardNodeMaterial;
  markings: MeshStandardNodeMaterial;
  ground: MeshStandardNodeMaterial;
  dispose(): void;
}

export function createWorldMaterials(anisotropy: number): WorldMaterials {
  const asphaltMap = noiseTexture(256, 0.8, 0.2, 1);
  const concreteMap = noiseTexture(256, 0.86, 0.14, 2);
  const gridMap = testGridTexture();
  for (const texture of [asphaltMap, concreteMap, gridMap]) texture.anisotropy = anisotropy;
  asphaltMap.repeat.set(1 / 4, 1 / 4);
  concreteMap.repeat.set(1 / 6, 1 / 6);
  gridMap.repeat.set(1 / 32, 1 / 32);

  const materials = {
    pavement: new MeshStandardNodeMaterial({
      color: new Color(0.105, 0.107, 0.112),
      map: asphaltMap,
      roughness: 0.88,
    }),
    concrete: new MeshStandardNodeMaterial({
      color: new Color(0.42, 0.41, 0.385),
      map: concreteMap,
      roughness: 0.8,
      // Barrier ends are open until road furniture gets proper end pieces.
      side: DoubleSide,
    }),
    markings: new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 }),
    ground: new MeshStandardNodeMaterial({ map: gridMap, roughness: 1 }),
  };
  return {
    ...materials,
    dispose() {
      Object.values(materials).forEach((m) => m.dispose());
      [asphaltMap, concreteMap, gridMap].forEach((t) => t.dispose());
    },
  };
}

function tiled<T extends Texture>(texture: T): T {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Deterministic grain, so a build always looks the same. */
function noiseTexture(size: number, base: number, spread: number, seed: number): DataTexture {
  const data = new Uint8Array(size * size * 4);
  let state = seed * 2654435761;
  for (let i = 0; i < size * size; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const v = Math.round((base + spread * (state / 2 ** 32)) * 255);
    data.set([v, v, v, 255], i * 4);
  }
  return tiled(new DataTexture(data, size, size, RGBAFormat));
}

/** 32 m tile with 8 m minor lines: obviously a test surface, and useful for judging scale. */
function testGridTexture(): CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.fillStyle = '#6f7a68';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#7b8673';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect((i * size) / 4, 0, 1, size);
    ctx.fillRect(0, (i * size) / 4, size, 1);
  }
  ctx.fillStyle = '#939d8b';
  ctx.fillRect(0, 0, 3, size);
  ctx.fillRect(0, 0, size, 3);
  return tiled(new CanvasTexture(canvas));
}
