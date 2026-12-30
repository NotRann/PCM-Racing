import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshStandardNodeMaterial,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  float,
  max,
  mix,
  normalViewGeometry,
  normalWorldGeometry,
  positionLocal,
  positionWorld,
  sin,
  step,
  texture,
  time,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { always, bandMask } from './detailFade';
import type { WorldUniforms } from './materials';
import { merged } from './shapes';
import { loadModel, type VehicleModel } from './vehicleModels';

const NAMES = ['tree-broad', 'tree-round', 'tree-young', 'tree-slim', 'palm', 'shrub'] as const;
export type PlantName = (typeof NAMES)[number];

export interface Plants {
  models: Record<PlantName, VehicleModel>;
  leaves: Texture;
  grass: Texture;
}

/** Trees, palm, shrub and grass made by tools/plants/make.py. */
export async function loadPlants(baseUrl: string): Promise<Plants> {
  const folder = `${baseUrl}assets/plants/`;
  const loader = new TextureLoader();
  const picture = async (name: string) => {
    const t = await loader.loadAsync(`${folder}${name}.webp`);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const [leaves, grass, ...models] = await Promise.all([
    picture('leaves'),
    picture('grass'),
    ...NAMES.map((n) => loadModel(`${folder}${n}.glb`)),
  ]);
  return {
    leaves,
    grass,
    models: Object.fromEntries(NAMES.map((n, i) => [n, models[i]])) as Plants['models'],
  };
}

/** Wood and leaves of one level in a single mesh; `surface.x` is 1 on wood. */
export function wholePlant(model: VehicleModel, level: 0 | 1): BufferGeometry {
  const parts = [];
  for (const [name, wood] of [
    [`trunk-${level}`, 1],
    [`leaves-${level}`, 0],
  ] as const) {
    const g = model.parts.get(name)?.clone();
    if (!g) continue;
    const surface = g.getAttribute('surface');
    for (let i = 0; i < surface.count; i++) surface.setX(i, wood);
    parts.push(g);
  }
  return merged(parts);
}

export function plantMaterial(
  leaves: Texture,
  bark: Texture,
  uniforms: WorldUniforms,
  brightness = 2.1,
): MeshStandardNodeMaterial {
  type F = ReturnType<typeof float>;
  const night = uniforms.night as unknown as F;
  const wet = uniforms.wetness as unknown as F;
  const sunLight = uniforms.sunLight as unknown as ReturnType<typeof vec3>;
  const sunWay = uniforms.sunWay as unknown as ReturnType<typeof vec3>;
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, alphaTest: 0.4 });
  const surface = attribute<'vec2'>('surface', 'vec2');
  const wood = step(0.5, surface.x);
  const open = surface.y;
  const t = texture(leaves, uv());
  // Each tree a little different, by its place.
  const at = positionWorld.xz.add(vec2(uniforms.originX as never, uniforms.originZ as never));
  const vary = sin(at.x.mul(0.23))
    .add(sin(at.y.mul(0.31).add(1.7)))
    .mul(0.25)
    .add(0.5);
  const tone = mix(vec3(0.95, 0.98, 0.78), vec3(1.3, 1.1, 0.68), vary);
  const leaf = t.rgb
    .mul(tone)
    .mul(mix(float(0.55), float(1), open))
    .mul(brightness);
  // Ridges run up the trunk.
  const ridge = texture(bark, uv().mul(vec2(0.32, 0.22))).r;
  const patches = texture(bark, uv().mul(vec2(0.16, 0.05)).add(0.4)).b;
  const trunk = mix(vec3(0.085, 0.07, 0.054), vec3(0.2, 0.18, 0.15), ridge.mul(0.6).add(patches.mul(0.4))).mul(open); // prettier-ignore
  const albedo = mix(leaf, trunk, wood);
  m.colorNode = albedo.mul(mix(float(1), float(0.7), wet));
  m.opacityNode = max(t.a.mul(1.25), wood);
  m.roughnessNode = mix(float(0.75), float(0.38), wet);
  m.aoNode = open.mul(0.5).add(0.5);
  // The normals describe the crown as a whole, so both sides of a leaf are lit alike.
  m.normalNode = normalViewGeometry;
  // Sunlight that comes through the leaves, strongest when one looks towards the sun.
  const view = positionWorld.sub(cameraPosition).normalize();
  const towards = view.dot(sunWay).clamp(0, 1).pow(4).mul(0.55);
  const behind = normalWorldGeometry.dot(sunWay).negate().clamp(0, 1).mul(0.16);
  m.emissiveNode = leaf
    .mul(vec3(1.15, 1.2, 0.5))
    .mul(sunLight)
    .mul(towards.add(behind).add(0.03))
    .mul(open.mul(open))
    .mul(0.2)
    .mul(wood.oneMinus())
    .add(albedo.mul(night).mul(0.02));
  const sway = sin(time.mul(1.3).add(at.x).add(positionLocal.y)).mul(0.012).mul(positionLocal.y).mul(wood.oneMinus()); // prettier-ignore
  m.positionNode = positionLocal.add(vec3(sway, 0, sway.mul(0.6)));
  m.maskNode = bandMask();
  m.maskShadowNode = always();
  return m;
}

/** Three crossed cards, 90 cm wide, that stand on the ground. */
export function grassTuft(): BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const t: number[] = [];
  const s: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + 0.2;
    const [x, z] = [Math.cos(a) * 0.45, Math.sin(a) * 0.45];
    const b = p.length / 3;
    p.push(-x, -0.03, -z, x, -0.03, z, x, 0.62, z, -x, 0.62, -z);
    for (let k = 0; k < 4; k++) n.push(0, 1, 0);
    t.push(0, 0, 1, 0, 1, 1, 0, 1);
    s.push(0, 0.45, 0, 0.45, 0, 1, 0, 1);
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new Float32BufferAttribute(t, 2));
  g.setAttribute('surface', new Float32BufferAttribute(s, 2));
  g.setIndex(index);
  return g;
}
