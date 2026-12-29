import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshStandardNodeMaterial,
  type Texture,
} from 'three/webgpu';
import {
  abs,
  attribute,
  clamp,
  color,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  mod,
  normalMap,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { canvas, createSurfaceTextures, createWallTextures, tiled, WALL_TILE } from './textures';

/** Values that change while driving, shared by all materials. */
export interface WorldUniforms {
  /** 0 dry, 1 soaked. */
  wetness: { value: number };
  /** 0 by day, 1 when lamps and windows are lit. */
  night: { value: number };
  /** Floating origin, so that patterns stay where they are when it moves. */
  originX: { value: number };
  originZ: { value: number };
}

/** Physically based materials shared by all sectors. Texture coordinates are in metres. */
export interface WorldMaterials {
  uniforms: WorldUniforms;
  pavement: MeshStandardNodeMaterial;
  slab: MeshStandardNodeMaterial;
  concrete: MeshStandardNodeMaterial;
  markings: MeshStandardNodeMaterial;
  metal: MeshStandardNodeMaterial;
  paint: MeshStandardNodeMaterial;
  ground: MeshStandardNodeMaterial;
  green: MeshStandardNodeMaterial;
  water: MeshStandardNodeMaterial;
  bare: MeshStandardNodeMaterial;
  track: MeshStandardNodeMaterial;
  wall: MeshStandardNodeMaterial;
  dispose(): void;
}

export interface MaterialOptions {
  anisotropy: number;
  /** Shows a measuring grid instead of a city ground, for the engineering world. */
  testGround: boolean;
  wallTextureSize: number;
  lampSpacing: number;
  jointSpacing: number;
}

const LAMP = new Color(1, 0.86, 0.68);
/** Lane width behind the wheel tracks; close enough for all roads. */
const TRACK_WIDTH = 3.3;

export function createWorldMaterials(o: MaterialOptions): WorldMaterials {
  const surface = createSurfaceTextures();
  const walls = createWallTextures(o.wallTextureSize);
  for (const t of Object.values(surface)) t.anisotropy = o.anisotropy;
  walls.color.anisotropy = walls.mask.anisotropy = o.anisotropy;
  const extra: Texture[] = [];

  const wetness = uniform(0);
  const night = uniform(0);
  const originX = uniform(0);
  const originZ = uniform(0);
  const plan = positionWorld.xz.add(vec2(originX, originZ));

  // --- Asphalt -----------------------------------------------------------------------------
  const pavement = new MeshStandardNodeMaterial();
  {
    const p = uv();
    const kind = attribute<'vec3'>('color', 'vec3');
    const fine = texture(surface.asphalt, p.div(1.1));
    const broad = texture(surface.asphalt, p.div(vec2(13, 47)));
    const crack = texture(surface.asphalt, p.div(vec2(14, 17)).add(broad.g.mul(0.02)));
    // Tyres polish two bands in every lane; oil darkens the middle.
    const lane = fract(p.x.div(TRACK_WIDTH));
    const band = (at: number, width: number) => exp(abs(lane.sub(at)).div(width).pow(2).negate());
    const tracks = band(0.27, 0.1).add(band(0.73, 0.1)).mul(kind.b).mul(broad.a.mul(0.7).add(0.5));
    const oil = band(0.5, 0.09).mul(kind.b).mul(broad.g);
    // Rectangular repairs, one in about sixteen cells.
    const cell = floor(vec2(p.x.div(TRACK_WIDTH), p.y.div(17)));
    const pick = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
    const within = fract(vec2(p.x.div(TRACK_WIDTH), p.y.div(17)));
    const box = step(0.06, within.x)
      .mul(step(within.x, 0.93))
      .mul(step(0.12, within.y))
      .mul(step(within.y, pick.mul(9).fract().mul(0.5).add(0.4)));
    const patch = step(0.94, pick).mul(box);
    const slabTone = fract(sin(floor(p.y.div(o.jointSpacing)).mul(91.7)).mul(4758.5)).sub(0.5);
    // Steel and rubber joints between deck spans.
    const along = abs(mod(p.y.add(o.jointSpacing / 2), o.jointSpacing).sub(o.jointSpacing / 2));
    const joint = smoothstep(0.17, 0.13, along).mul(kind.r);
    const rubber = smoothstep(0.05, 0.035, along).mul(kind.r);

    const tone = fine.r
      .mul(0.05)
      .add(0.062)
      .add(broad.g.sub(0.5).mul(0.05))
      .add(broad.a.sub(0.5).mul(0.03))
      .add(slabTone.mul(0.014).mul(kind.r))
      .sub(tracks.mul(0.012))
      .sub(oil.mul(0.026))
      .sub(patch.mul(0.03))
      .mul(crack.b.mul(-0.2).add(1));
    const base = vec3(tone.mul(1.0), tone.mul(0.985), tone.mul(0.95));
    const metalTone = mix(vec3(0.16, 0.155, 0.15), vec3(0.018), rubber);
    const dry = mix(base, metalTone, joint);
    // Water fills the low spots first.
    const low = smoothstep(
      0.62,
      0.36,
      broad.g.mul(0.75).add(fine.a.mul(0.12)).add(tracks.mul(-0.09)),
    );
    const film = clamp(wetness.mul(1.2), 0, 1);
    const puddle = smoothstep(0.35, 1, wetness).mul(low);
    pavement.colorNode = dry.mul(mix(float(1), float(0.52), film));
    const roughDry = float(0.93).sub(tracks.mul(0.1)).sub(fine.r.mul(0.06)).sub(joint.mul(0.4));
    pavement.roughnessNode = mix(mix(roughDry, float(0.36), film.mul(0.85)), float(0.045), puddle);
    pavement.metalnessNode = joint.mul(rubber.oneMinus()).mul(0.6);
    const bump = mix(float(0.85), float(0.12), max(puddle, film.mul(0.55)));
    pavement.normalNode = normalMap(texture(surface.asphaltNormal, p.div(1.1)), vec2(bump, bump));
    // Lamps stand every `lampSpacing` metres; their light is worked out here, not cast by lights.
    const reach = mod(p.y, o.lampSpacing).sub(o.lampSpacing / 2);
    const pool = exp(reach.div(11.5).pow(2).negate()).mul(0.95).add(0.05);
    const glow = pool.mul(kind.g).mul(night);
    pavement.emissiveNode = dry
      .mul(color(LAMP))
      .mul(glow)
      .mul(mix(float(1.15), float(1.5), puddle));
  }

  // --- Concrete ----------------------------------------------------------------------------
  const concreteLook = (
    material: MeshStandardNodeMaterial,
    tint: readonly number[],
    lit: number,
  ) => {
    const p = uv();
    const grain = texture(surface.concrete, p.div(2.3));
    const stain = texture(surface.concrete, plan.add(positionWorld.y.mul(1.7)).div(21));
    const drip = texture(surface.concrete, vec2(p.y.div(9), p.x.div(5)));
    const board = smoothstep(0.03, 0.0, abs(mod(p.y, 4).sub(2)).sub(1.98).negate()).mul(0.12);
    const tone = grain.r
      .mul(0.16)
      .add(0.9)
      .sub(stain.g.sub(0.35).mul(0.62))
      .sub(clamp(drip.a, 0, 1).mul(0.24))
      .sub(grain.b.mul(0.28))
      .sub(board);
    const wet = mix(float(1), float(0.62), wetness);
    const albedo = vec3(tint[0], tint[1], tint[2]).mul(clamp(tone, 0.2, 1.3));
    material.colorNode = albedo.mul(wet);
    material.roughnessNode = mix(float(0.9), float(0.45), wetness.mul(0.8)).sub(grain.r.mul(0.06));
    material.normalNode = normalMap(texture(surface.concreteNormal, p.div(2.3)), vec2(0.7, 0.7));
    material.emissiveNode = albedo.mul(color(LAMP)).mul(night).mul(lit);
  };
  const concrete = new MeshStandardNodeMaterial({ side: DoubleSide });
  concreteLook(concrete, [0.36, 0.345, 0.315], 0.16);
  const slab = new MeshStandardNodeMaterial();
  concreteLook(slab, [0.27, 0.262, 0.245], 0.1);

  // --- Paint, metal ------------------------------------------------------------------------
  const wear = texture(surface.asphalt, plan.div(2.1));
  const vertexTint = attribute<'vec3'>('color', 'vec3');
  const markings = new MeshStandardNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const worn = mix(vertexTint, vec3(0.1), smoothstep(0.6, 0.9, wear.r.mul(0.6).add(wear.a.mul(0.55))).mul(0.65)); // prettier-ignore
  markings.colorNode = worn.mul(mix(float(0.86), float(0.6), wetness));
  markings.roughnessNode = mix(float(0.62), float(0.2), wetness);
  // Glass beads throw lamp and head light back.
  markings.emissiveNode = worn.mul(color(LAMP)).mul(night).mul(0.75);

  const metal = new MeshStandardNodeMaterial({ metalness: 0.75, side: DoubleSide });
  metal.colorNode = vec3(0.42, 0.43, 0.43).mul(wear.g.mul(0.5).add(0.6));
  metal.roughnessNode = wear.g.mul(0.3).add(0.36);

  const paint = new MeshStandardNodeMaterial({ side: DoubleSide });
  paint.colorNode = vertexTint.mul(wear.g.mul(0.5).add(0.68));
  paint.roughnessNode = mix(float(0.62), float(0.28), wetness);
  paint.emissiveNode = vertexTint.mul(night).mul(0.14);

  // --- Ground ------------------------------------------------------------------------------
  const ground = new MeshStandardNodeMaterial({ roughness: 1 });
  if (o.testGround) {
    const grid = testGridTexture();
    grid.anisotropy = o.anisotropy;
    grid.repeat.set(1 / 32, 1 / 32);
    extra.push(grid);
    ground.map = grid;
  } else {
    // Yards, paving and dust between the buildings: no survey says which is where.
    const a = texture(surface.concrete, plan.div(47));
    const b = texture(surface.asphalt, plan.div(5.3));
    const c = texture(surface.concrete, plan.div(171));
    const paving = vec3(0.235, 0.222, 0.2);
    const dust = vec3(0.215, 0.185, 0.14);
    const weeds = vec3(0.085, 0.105, 0.045);
    const mixed = mix(mix(paving, dust, smoothstep(0.42, 0.62, a.g)), weeds, smoothstep(0.58, 0.72, c.g.mul(0.6).add(a.g.mul(0.42)))); // prettier-ignore
    ground.colorNode = mixed.mul(b.a.mul(0.5).add(0.72)).mul(mix(float(1), float(0.6), wetness));
    ground.roughnessNode = mix(float(0.96), float(0.5), wetness);
    ground.emissiveNode = mixed.mul(color(LAMP)).mul(night).mul(0.07);
  }
  const flat = (tint: readonly number[], scale: number, contrast: number) => {
    const m = new MeshStandardNodeMaterial({
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const a = texture(surface.asphalt, plan.div(scale));
    const b = texture(surface.concrete, plan.div(scale * 7.3));
    const tone = a.a.sub(0.5).mul(contrast).add(b.g.sub(0.5).mul(contrast)).add(1);
    m.colorNode = vec3(tint[0], tint[1], tint[2])
      .mul(tone)
      .mul(mix(float(1), float(0.65), wetness));
    m.roughnessNode = mix(float(0.97), float(0.6), wetness);
    return m;
  };
  const green = flat([0.075, 0.112, 0.034], 2.7, 1.1);
  const bare = flat([0.24, 0.19, 0.13], 6, 0.7);
  const track = flat([0.15, 0.135, 0.12], 1.4, 1.2);
  const water = new MeshStandardNodeMaterial({ metalness: 0 });
  water.colorNode = vec3(0.028, 0.036, 0.024);
  water.roughnessNode = float(0.07);
  water.normalNode = normalMap(texture(surface.concreteNormal, plan.div(6)), vec2(0.13, 0.13));

  // --- Buildings ---------------------------------------------------------------------------
  const wall = new MeshStandardNodeMaterial();
  {
    // u, v in metres from the wall's foot; info: layer, seed, height of the shop front.
    const p = uv();
    const info = attribute<'vec3'>('info', 'vec3');
    const tint = attribute<'vec3'>('color', 'vec3');
    const street = step(p.y, info.z);
    // Whole numbers only: a fraction below would flicker between two patterns.
    const layer = int(mix(info.x, float(8), street).add(0.5));
    const q = vec2(p.x.div(WALL_TILE.width), p.y.div(WALL_TILE.height));
    const look = texture(walls.color, q).depth(layer);
    const mask = texture(walls.mask, q).depth(layer);
    const room = floor(vec2(p.x.div(3.2), p.y.div(3.3)));
    const chance = fract(sin(dot(room, vec2(41.3, 289.1)).add(info.y.mul(917))).mul(9973.13));
    const stain = texture(surface.concrete, vec2(p.x.div(17), p.y.div(26)).add(info.y));
    const foot = smoothstep(0, 5, p.y).mul(0.22).add(0.78);
    const plain = look.rgb.mul(mix(tint, vec3(1), max(mask.r, mask.g).mul(0.85)));
    const dirt = stain.g
      .sub(0.4)
      .mul(0.55)
      .add(clamp(stain.a, 0, 1).mul(0.16))
      .oneMinus();
    const faced = plain.mul(mix(clamp(dirt, 0.4, 1.15), float(1), mask.r)).mul(foot);
    wall.colorNode = faced.mul(mix(float(1), float(0.75), wetness.mul(mask.r.oneMinus())));
    wall.roughnessNode = mix(float(0.88), float(0.12), mask.r);
    wall.metalnessNode = mask.r.mul(0.35);
    const lit = step(mix(float(0.66), float(0.45), street), chance).mul(mask.g);
    const warm = mix(vec3(1, 0.74, 0.42), vec3(0.78, 0.9, 1), step(0.55, fract(chance.mul(37))));
    wall.emissiveNode = warm
      .mul(lit)
      .mul(look.rgb.mul(1.6).add(0.12))
      .mul(night)
      .mul(mix(float(0.75), float(1.5), street))
      .add(
        faced
          .mul(color(LAMP))
          .mul(night)
          .mul(exp(p.y.div(-9)).mul(0.2)),
      );
  }

  const materials = {
    pavement, slab, concrete, markings, metal, paint, ground, green, water, bare, track, wall,
  }; // prettier-ignore
  return {
    ...materials,
    uniforms: { wetness, night, originX, originZ },
    dispose() {
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(surface).forEach((t) => t.dispose());
      walls.dispose();
      extra.forEach((t) => t.dispose());
    },
  };
}

/** 32 m tile with 8 m minor lines: obviously a test surface, and useful for judging scale. */
function testGridTexture(): CanvasTexture {
  const size = 512;
  const { c, ctx } = canvas(size, size);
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
  return tiled(new CanvasTexture(c));
}
