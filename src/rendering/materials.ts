import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  Vector3,
  type Node,
  type Texture,
} from 'three/webgpu';
import type { RoadReflection } from './roadReflection';
import {
  Break,
  Fn,
  If,
  Loop,
  abs,
  attribute,
  cameraPosition,
  clamp,
  color,
  dFdx,
  dFdy,
  distance,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  log2,
  max,
  min,
  mix,
  mod,
  normalMap,
  normalWorldGeometry,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  canvas,
  createSurfaceTextures,
  createWallTextures,
  tiled,
  type SurfaceMaps,
} from './textures';
import { bounded } from './bounded';
import { WALL_DEPTH, WALL_TILE } from './wallLayers';
import { always, goneAt } from './detailFade';
import { FACADE } from './facadeMesh';

/** Values that change while driving, shared by all materials. */
export interface WorldUniforms {
  /** 0 dry, 1 soaked. */
  wetness: { value: number };
  /** 0 by day, 1 when lamps and windows are lit. */
  night: { value: number };
  /** Floating origin, so that patterns stay where they are when it moves. */
  originX: { value: number };
  originZ: { value: number };
  /** Direction to the sun and its light, for what shines through leaves. */
  sunWay: { value: Vector3 };
  sunLight: { value: Color };
  /** Share of the sky's light on dull surfaces that also use `surroundings`. */
  skyShare: { value: number };
  /** Strength of the wind, 1 for a fresh breeze, and its own clock in seconds. */
  wind: { value: number };
  windTime: { value: number };
  /** Clock of the traffic lights, seconds. */
  signalTime: { value: number };
}

/** Physically based materials shared by all sectors. Texture coordinates are in metres. */
export interface WorldMaterials {
  uniforms: WorldUniforms;
  pavement: MeshStandardNodeMaterial;
  slab: MeshStandardNodeMaterial;
  concrete: MeshStandardNodeMaterial;
  markings: MeshStandardNodeMaterial;
  metal: MeshStandardNodeMaterial;
  shade: MeshBasicNodeMaterial;
  paint: MeshStandardNodeMaterial;
  ground: MeshStandardNodeMaterial;
  green: MeshStandardNodeMaterial;
  water: MeshStandardNodeMaterial;
  bare: MeshStandardNodeMaterial;
  track: MeshStandardNodeMaterial;
  wall: MeshStandardNodeMaterial;
  /** What stands out of ordinary walls and is only drawn nearby. */
  relief: MeshStandardNodeMaterial;
  /** Blocks beyond the loaded city. */
  horizon: MeshStandardNodeMaterial;
  facade: MeshPhysicalNodeMaterial;
  /** The same for what sticks out of the fronts and is only drawn nearby. */
  fittings: MeshPhysicalNodeMaterial;
  dispose(): void;
}

export interface MaterialOptions {
  anisotropy: number;
  /** Shows a measuring grid instead of a city ground, for the engineering world. */
  testGround: boolean;
  wallTextureSize: number;
  /** Samples along the line of sight into recessed windows; 0 leaves walls flat. */
  reliefSteps: number;
  reliefRange: number;
  lampSpacing: number;
  jointSpacing: number;
  drainSpacing: number;
  maps: SurfaceMaps;
  /** Picture of the surroundings in the water on the road, on the higher settings. */
  reflection: RoadReflection | null;
}

/** Metres within which windows of ordinary walls have depth. */
const RELIEF_RANGE = 260;
/** Metres from which the blocks on the horizon stand. The city is loaded a little further. */
const BACKDROP_FROM = 1420;

const LAMP = new Color(1, 0.86, 0.68);
/** Lane width behind the wheel tracks; close enough for all roads. */
const TRACK_WIDTH = 3.3;

export function createWorldMaterials(o: MaterialOptions): WorldMaterials {
  const surface = createSurfaceTextures();
  const walls = createWallTextures(o.wallTextureSize);
  for (const t of [...Object.values(surface), ...Object.values(o.maps)] as Texture[])
    t.anisotropy = o.anisotropy;
  walls.color.anisotropy = walls.mask.anisotropy = o.anisotropy;
  const extra: Texture[] = [];

  const wetness = uniform(0);
  const night = uniform(0);
  const originX = uniform(0);
  const originZ = uniform(0);
  const sunWay = uniform(new Vector3(0, 1, 0));
  const sunLight = uniform(new Color());
  const skyShare = uniform(0.3);
  const wind = uniform(0.35);
  const windTime = uniform(0);
  const signalTime = uniform(0);
  const plan = positionWorld.xz.add(vec2(originX, originZ));

  // --- Asphalt -----------------------------------------------------------------------------
  const { maps } = o;
  const pavement = new MeshStandardNodeMaterial();
  {
    const p = uv();
    // Red and green hold a flag in the thousands and the distance to the road's two edges below it.
    const packed = attribute<'vec3'>('color', 'vec3');
    const onDeck = step(500, packed.x);
    const lampLight = step(500, packed.y);
    const used = packed.z;
    const edge = min(mod(packed.x, 1000), mod(packed.y, 1000));
    // Two sizes and directions of the same stones, mixed by a slow pattern, hide the tiling.
    const broad = texture(surface.asphalt, p.div(vec2(13, 47)));
    const slow = texture(surface.asphalt, p.div(vec2(37, 131)));
    const pickTile = smoothstep(0.4, 0.6, broad.g);
    const turned = vec2(p.y.mul(0.93).sub(p.x.mul(0.37)), p.x.mul(0.93).add(p.y.mul(0.37)));
    const stones = mix(texture(maps.asphalt, p.div(1.4)), texture(maps.asphalt, turned.div(1.27)), pickTile); // prettier-ignore
    const wearAt = p.div(12.8).add(vec2(0.37, 0.71).mul(floor(p.y.div(102.4))));
    const wear = texture(maps.roadWear, wearAt);
    // Tyres polish two bands in every lane; oil darkens the middle.
    const lane = fract(p.x.div(TRACK_WIDTH));
    const number = floor(p.x.div(TRACK_WIDTH));
    const band = (at: number, width: number) => exp(abs(lane.sub(at)).div(width).pow(2).negate());
    const tracks = band(0.27, 0.1).add(band(0.73, 0.1)).mul(used).mul(broad.a.mul(0.7).add(0.5));
    const oil = band(0.5, 0.1)
      .mul(used)
      .mul(broad.g.mul(0.8).add(slow.a.mul(0.4)));
    const hash = (q: ReturnType<typeof vec2>) =>
      fract(sin(dot(q, vec2(127.1, 311.7))).mul(43758.5453));
    // Rectangular repairs with a tar-sealed rim, one in about eighteen cells.
    const cell = vec2(number, floor(p.y.div(23)));
    const pick = hash(cell);
    const along0 = fract(p.y.div(23)).mul(23);
    const patchEnd = pick.mul(91.7).fract().mul(11).add(5);
    const inside = min(min(lane.sub(0.07), float(0.95).sub(lane)).mul(TRACK_WIDTH), min(along0.sub(2), patchEnd.add(2).sub(along0))); // prettier-ignore
    const chosen = step(0.945, pick);
    const patch = smoothstep(0, 0.02, inside).mul(chosen);
    const rim = smoothstep(0.06, 0.03, abs(inside)).mul(chosen);
    // Whole stretches were surfaced in different years.
    const span = floor(p.y.div(o.jointSpacing));
    const age = fract(sin(floor(p.y.div(o.jointSpacing * 3)).mul(12.7).add(number.mul(5.3).mul(step(0.6, slow.g)))).mul(4758.5)); // prettier-ignore
    const slabTone = fract(sin(span.mul(91.7)).mul(4758.5)).sub(0.5);
    // Black lines of hard braking: a pair of tyres, fading in and out over some metres.
    const skidCell = floor(p.y.div(57));
    const skidPick = hash(vec2(number.add(17), skidCell));
    const skidAt = fract(p.y.div(57)).mul(57).sub(skidPick.mul(37).fract().mul(28).add(3));
    const skidPlace = lane.add(skidAt.mul(0.0016)).sub(skidPick.mul(53).fract().mul(0.1).sub(0.05));
    const skidBand = (at: number) => smoothstep(0.036, 0.02, abs(skidPlace.sub(at)));
    const skid = skidBand(0.27).add(skidBand(0.71))
      .mul(smoothstep(0, 5, skidAt)).mul(smoothstep(21, 17, skidAt))
      .mul(step(0.72, skidPick)).mul(used).mul(stones.g.mul(0.6).add(0.5)); // prettier-ignore

    // Expansion joints: comb of steel fingers between two strips of hard concrete.
    const along = abs(mod(p.y.add(o.jointSpacing / 2), o.jointSpacing).sub(o.jointSpacing / 2));
    const nosing = smoothstep(0.42, 0.405, along).mul(onDeck);
    const joint = smoothstep(0.135, 0.125, along).mul(onDeck);
    const signed = mod(p.y.add(o.jointSpacing / 2), o.jointSpacing).sub(o.jointSpacing / 2);
    const finger = step(0.5, fract(p.x.div(0.11)))
      .mul(2)
      .sub(1);
    const gapLine = smoothstep(0.012, 0.006, abs(signed.sub(finger.mul(0.045)))).mul(onDeck);
    // Inlets of the drains beside the barrier.
    const drainAlong = abs(mod(p.y, o.drainSpacing).sub(o.drainSpacing / 2));
    const drain = step(drainAlong, 0.24).mul(step(0.1, edge)).mul(step(edge, 0.42)).mul(onDeck);
    const grate = drain.mul(step(0.42, fract(p.y.div(0.06))));

    const seal = max(wear.g, rim).mul(joint.oneMinus());
    const crack = wear.r.mul(smoothstep(0.35, 0.75, slow.g.mul(0.6).add(age.mul(0.5)))).mul(patch.oneMinus()); // prettier-ignore
    const spot = wear.b.mul(band(0.5, 0.2).mul(0.8).add(0.2)).mul(used);
    const tone = stones.r
      .mul(0.135)
      .add(0.021)
      .mul(broad.g.sub(0.5).mul(0.38).add(1))
      .mul(broad.a.sub(0.5).mul(0.22).add(1))
      .mul(slabTone.mul(0.14).mul(onDeck).add(1))
      .mul(age.sub(0.5).mul(0.34).add(1))
      .mul(tracks.mul(-0.13).add(1))
      .mul(oil.mul(-0.36).add(1))
      .mul(patch.mul(-0.4).add(1))
      .mul(skid.mul(-0.55).add(1))
      .mul(spot.mul(-0.5).add(1))
      .mul(crack.mul(-0.62).add(1));
    const base = vec3(tone.mul(1.03), tone, tone.mul(0.945));
    // Dust and grit gather where no wheel passes.
    const grit = smoothstep(0.85, 0.05, edge.add(broad.g.sub(0.5).mul(0.7))).mul(stones.g.mul(0.5).add(0.55)); // prettier-ignore
    const dusty = mix(base, vec3(0.205, 0.178, 0.14), grit.mul(0.62));
    const cast = texture(maps.concrete, p.div(2.1)).r.mul(0.1).add(0.13);
    let dry = mix(dusty, vec3(cast, cast.mul(0.98), cast.mul(0.93)), nosing);
    dry = mix(dry, vec3(0.115, 0.108, 0.1).mul(broad.a.mul(0.6).add(0.7)), joint);
    dry = mix(dry, vec3(0.006), max(gapLine, drain));
    dry = mix(dry, vec3(0.14, 0.12, 0.1), grate);
    dry = mix(dry, vec3(0.014, 0.0135, 0.013), seal.mul(0.9));
    // Water fills the low spots first, and collects along the barrier.
    const low = smoothstep(0.62, 0.36, broad.g.mul(0.72).add(stones.g.mul(0.13)).add(tracks.mul(-0.11)).add(smoothstep(0.9, 0.1, edge).mul(-0.16))); // prettier-ignore
    const film = clamp(wetness.mul(1.2), 0, 1);
    const puddle = smoothstep(0.35, 1, wetness).mul(low).mul(joint.oneMinus());
    pavement.colorNode = dry.mul(mix(float(1), float(0.5), film));
    const steel = max(joint.mul(gapLine.oneMinus()), grate);
    const roughDry = stones.b.mul(0.25).add(0.72)
      .sub(tracks.mul(0.1)).sub(steel.mul(0.42)).sub(seal.mul(0.45)).sub(skid.mul(0.15)).sub(spot.mul(0.2)); // prettier-ignore
    pavement.roughnessNode = mix(mix(roughDry, float(0.24), film.mul(0.9)), float(0.04), puddle);
    pavement.metalnessNode = steel.mul(0.65);
    const flat = max(max(puddle, film.mul(0.55)), max(joint, seal.mul(0.7)));
    const bump = mix(float(1.05), float(0.1), flat);
    const lying = mix(texture(maps.asphaltNormal, p.div(1.4)), texture(maps.asphaltNormal, turned.div(1.27)), pickTile); // prettier-ignore
    pavement.normalNode = normalMap(lying, vec2(bump, bump));
    // What stands on and beside the road shows in the water on it.
    const mirror = o.reflection;
    let shine: Node<'vec3'> = vec3(0) as unknown as Node<'vec3'>;
    if (mirror) {
      const { strength, plane, lookup } = mirror.uniforms;
      const spot = lookup.mul(vec4(positionWorld, 1));
      const seen = vec2(spot.x.div(spot.w).mul(0.5).add(0.5), spot.y.div(spot.w).mul(-0.5).add(0.5)); // prettier-ignore
      const off = positionWorld.y.sub(positionWorld.x.mul(plane.x).add(positionWorld.z.mul(plane.y)).add(plane.z)); // prettier-ignore
      const far = distance(positionWorld, cameraPosition);
      const valid = smoothstep(0.7, 0.15, abs(off)).mul(smoothstep(190, 90, far));
      const tilt = lying.xy.sub(0.5);
      // Rough water draws a reflection out towards the viewer more than sideways.
      const spread = mix(float(0.05), float(0.012), puddle);
      const at = vec2(seen.x.add(tilt.x.mul(spread).mul(0.35)), seen.y.add(tilt.y.mul(spread)).add(broad.a.sub(0.5).mul(0.01))); // prettier-ignore
      const blur = mix(float(3.2), float(0.6), puddle);
      const picture = texture(mirror.target.texture, at).level(blur).rgb;
      const longer = texture(mirror.target.texture, at.sub(vec2(0, 0.035))).level(
        blur.add(1.2),
      ).rgb;
      const facing = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1);
      const fresnel = facing.oneMinus().pow(5).mul(0.95).add(0.04);
      const water = max(puddle, film.mul(0.5).mul(stones.g.mul(-0.6).add(1.1)));
      shine = min(picture.mul(0.62).add(longer.mul(0.24)), vec3(6)).mul(fresnel).mul(water).mul(valid).mul(strength).mul(joint.oneMinus()) as unknown as Node<'vec3'>; // prettier-ignore
      // The sky in the environment map would otherwise be reflected a second time.
      pavement.aoNode = float(1).sub(strength.mul(valid).mul(max(water, 0.5)).mul(0.85));
    }
    // Lamps stand every `lampSpacing` metres; their light is worked out here, not cast by lights.
    const reach = mod(p.y, o.lampSpacing).sub(o.lampSpacing / 2);
    const pool = exp(reach.div(11.5).pow(2).negate()).mul(0.95).add(0.05);
    const glow = pool.mul(lampLight).mul(night);
    pavement.emissiveNode = dry
      .mul(color(LAMP))
      .mul(glow)
      .mul(mix(float(0.8), float(0.95), puddle))
      .add(shine);
  }

  // --- Concrete ----------------------------------------------------------------------------
  const concreteLook = (
    material: MeshStandardNodeMaterial,
    tint: readonly number[],
    lit: number,
  ) => {
    const p = uv();
    const skin = texture(maps.concrete, p.div(3.2));
    const stain = texture(surface.concrete, plan.add(positionWorld.y.mul(1.7)).div(21));
    // Runs of dirt follow gravity, so they are laid on by height and direction along the wall.
    const steep = smoothstep(0.75, 0.2, abs(normalWorldGeometry.y));
    const wallRun = plan.x.mul(normalWorldGeometry.z).sub(plan.y.mul(normalWorldGeometry.x));
    const run = texture(maps.streaks, vec2(wallRun.div(8), positionWorld.y.div(3.7)));
    const run2 = texture(maps.streaks, vec2(wallRun.div(11.3).add(0.41), positionWorld.y.div(6.1).add(0.3))); // prettier-ignore
    const under = smoothstep(-0.3, -0.9, normalWorldGeometry.y);
    // Joints between the pieces of the barrier, and between spans.
    const near = abs(mod(p.y, 4).sub(2)).sub(1.99).negate();
    const board = smoothstep(0.022, 0.004, near).mul(steep);
    const tone = skin.r
      .mul(0.62)
      .add(0.62)
      .sub(stain.g.sub(0.35).mul(0.5))
      .sub(run.r.mul(0.42).mul(steep))
      .sub(run2.r.mul(0.3).mul(steep))
      .sub(under.mul(0.2))
      .sub(board.mul(0.42));
    const wet = mix(float(1), float(0.62), wetness);
    const grey = vec3(tint[0], tint[1], tint[2]).mul(clamp(tone, 0.14, 1.35));
    const rusty = mix(grey, vec3(0.2, 0.095, 0.045), run.g.mul(0.5).mul(steep).mul(smoothstep(0.5, 0.62, stain.g))); // prettier-ignore
    const albedo = mix(rusty, vec3(0.055, 0.06, 0.045), run2.b.mul(0.5).mul(steep));
    material.colorNode = albedo.mul(wet);
    material.roughnessNode = mix(float(0.9), float(0.45), wetness.mul(0.8)).sub(skin.r.mul(0.08));
    material.normalNode = normalMap(texture(maps.concreteNormal, p.div(3.2)), vec2(0.6, 0.6));
    material.aoNode = under.mul(-0.45).add(1).mul(skin.g.mul(0.25).add(0.75));
    material.emissiveNode = albedo.mul(color(LAMP)).mul(night).mul(lit);
  };
  const concrete = new MeshStandardNodeMaterial({ side: DoubleSide });
  concreteLook(concrete, [0.36, 0.342, 0.31], 0.16);
  const slab = new MeshStandardNodeMaterial();
  concreteLook(slab, [0.27, 0.26, 0.238], 0.1);

  // --- Shade below decks ------------------------------------------------------------------
  // A deck hides most of the sky from the ground under it; the colour holds how much.
  const shade = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }); // prettier-ignore
  shade.colorNode = vec3(0.006, 0.006, 0.008);
  shade.opacityNode = attribute<'vec3'>('color', 'vec3').x;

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
    // Yards, paving, dust and weeds between the buildings: no survey says which is where. Slow
    // patterns bend and break the borders, so that none of them runs straight or comes twice.
    const slow = texture(surface.concrete, plan.div(171));
    const wide = texture(surface.asphalt, plan.div(67));
    const mid = texture(surface.concrete, plan.div(23).add(slow.rg.mul(0.35)));
    const near = texture(surface.asphalt, plan.div(6.7).add(mid.rg.mul(0.12)));
    const grit = texture(maps.asphalt, plan.div(0.83).add(near.r.mul(0.05)));
    const grit2 = texture(maps.asphalt, vec2(plan.y, plan.x).div(3.1));
    const cast = texture(maps.concrete, plan.div(3.7).add(mid.r.mul(0.05)));
    const rough = near.a.sub(0.5).mul(0.22).add(grit.g.sub(0.4).mul(0.12));
    // Cast yards in bays of uneven size, cracked and mended.
    const shifted = plan.add(vec2(floor(plan.y.div(5.3)).mul(1.9), 0));
    const bay = abs(fract(shifted.div(vec2(4.1, 5.3))).sub(0.5));
    const line = smoothstep(0.4925, 0.4975, max(bay.x, bay.y)).mul(smoothstep(0.35, 0.6, wide.a));
    const wornYard = texture(maps.roadWear, plan.div(9.3).add(slow.g));
    const paved = vec3(0.2, 0.19, 0.172)
      .mul(cast.r.mul(0.45).add(0.62))
      .mul(mid.g.sub(0.5).mul(0.7).add(1))
      .mul(line.mul(-0.5).add(1))
      .mul(wornYard.r.mul(-0.45).add(1))
      .mul(wornYard.b.mul(-0.35).add(1));
    const tar = vec3(0.075, 0.073, 0.07).mul(grit.r.mul(1.4).add(0.55)).mul(mid.g.mul(0.5).add(0.75)); // prettier-ignore
    const soil = mix(vec3(0.15, 0.118, 0.082), vec3(0.2, 0.17, 0.13), mid.r)
      .mul(grit.r.mul(0.75).add(grit2.g.mul(0.5)).add(0.35))
      .mul(near.g.mul(0.5).add(0.75));
    const weeds = mix(vec3(0.052, 0.07, 0.026), vec3(0.115, 0.105, 0.048), near.a).mul(
      grit2.g.mul(1.1).add(0.45),
    );
    const isTar = smoothstep(0.6, 0.66, wide.g.add(rough.mul(0.6)));
    const isSoil = smoothstep(0.47, 0.55, mid.g.mul(0.55).add(slow.g.mul(0.5)).add(rough));
    const isGreen = smoothstep(0.52, 0.62, slow.a.mul(0.35).add(mid.a.mul(0.25)).add(near.g.mul(0.3)).add(isSoil.mul(0.16)).add(line.mul(0.1)).add(rough)); // prettier-ignore
    const mixed = mix(mix(mix(paved, tar, isTar), soil, isSoil), weeds, isGreen);
    // Water stands in the hollows of hard ground and soaks into the rest.
    const hollow = smoothstep(0.6, 0.4, mid.g.mul(0.6).add(near.g.mul(0.35)).add(grit.g.mul(0.08)));
    const pool = smoothstep(0.35, 0.95, wetness).mul(hollow).mul(isGreen.oneMinus());
    ground.colorNode = mixed.mul(mix(float(1), float(0.52), max(wetness.mul(0.8), pool)));
    ground.roughnessNode = mix(mix(float(0.96), float(0.6), wetness), float(0.07), pool);
    const loose = max(isSoil, max(isTar, isGreen));
    const relief = mix(texture(maps.concreteNormal, plan.div(3.7)), texture(maps.asphaltNormal, plan.div(0.83)), loose); // prettier-ignore
    const depth = mix(mix(float(0.7), float(0.95), loose), float(0.05), pool);
    ground.normalNode = normalMap(relief, vec2(depth, depth));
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
    const near = texture(maps.asphalt, plan.div(scale * 0.55));
    const tone = a.a
      .sub(0.5)
      .mul(contrast)
      .add(near.g.sub(0.5).mul(contrast * 0.9))
      .add(b.g.sub(0.5).mul(contrast))
      .add(1);
    m.colorNode = vec3(tint[0], tint[1], tint[2])
      .mul(tone)
      .mul(mix(float(1), float(0.65), wetness));
    m.roughnessNode = mix(float(0.97), float(0.6), wetness);
    return m;
  };
  const green = flat([0.062, 0.085, 0.03], 2.7, 1.1);
  {
    // Lawn that nobody waters evenly: lush, dry and bare places, with blades up close.
    const far = texture(surface.concrete, plan.div(41));
    const mid = texture(surface.asphalt, plan.div(8.3).add(far.rg.mul(0.2)));
    const fine = texture(maps.asphalt, plan.div(1.3));
    const fine2 = texture(maps.asphalt, vec2(plan.y, plan.x.mul(0.7)).div(0.31));
    const dry = smoothstep(0.42, 0.7, far.g.mul(0.6).add(mid.a.mul(0.45)));
    const bald = smoothstep(0.66, 0.78, far.r.mul(0.35).add(mid.g.mul(0.5)).add(fine.g.mul(0.15)));
    const blade = fine2.g.mul(0.8).add(fine.g.mul(0.5)).add(0.25);
    const turf = mix(vec3(0.05, 0.078, 0.024), vec3(0.125, 0.115, 0.05), dry).mul(blade);
    green.colorNode = mix(turf, vec3(0.13, 0.102, 0.07).mul(fine.r.add(0.45)), bald).mul(mix(float(1), float(0.62), wetness)); // prettier-ignore
    // Blades, not stones: a fine relief that calms down with the distance.
    const calm = smoothstep(45, 4, distance(positionWorld, cameraPosition)).mul(0.75).add(0.15);
    green.normalNode = normalMap(texture(maps.asphaltNormal, vec2(plan.x.mul(0.8), plan.y).div(0.36)), vec2(calm, calm)); // prettier-ignore
  }
  const bare = flat([0.24, 0.19, 0.13], 6, 0.7);
  const track = flat([0.15, 0.135, 0.12], 1.4, 1.2);
  const water = bounded(new MeshStandardNodeMaterial({ metalness: 0 }));
  water.colorNode = vec3(0.028, 0.036, 0.024);
  water.roughnessNode = float(0.07);
  water.normalNode = normalMap(texture(surface.concreteNormal, plan.div(6)), vec2(0.13, 0.13));

  // --- Buildings ---------------------------------------------------------------------------
  /** `steps`: how closely the recesses of the pattern are followed, 0 for a flat picture. */
  const makeWall = (steps: number) => {
    const m = new MeshStandardNodeMaterial();
    // u, v in metres from the wall's foot; info: layer, seed, height of the shop front.
    const p = uv();
    const info = attribute<'vec3'>('info', 'vec3');
    const tint = attribute<'vec3'>('color', 'vec3');
    const street = step(p.y, info.z);
    // Whole numbers only: a fraction below would flicker between two patterns.
    const layer = int(mix(info.x, float(8), street).add(0.5));
    const tile = vec2(WALL_TILE.width, WALL_TILE.height);
    const q0 = vec2(p.div(tile));
    const upright = step(abs(normalWorldGeometry.y), 0.5);
    let q = q0;
    let shade: Node<'float'> = float(1) as unknown as Node<'float'>;
    if (steps > 0) {
      // Follows the line of sight into the pattern until it meets something: windows and balconies
      // then have reveals that open and close as one drives past, without any geometry.
      const away = positionWorld.sub(cameraPosition);
      const far = away.length();
      const into = away.div(far);
      const facing = max(abs(into.dot(normalWorldGeometry)), 0.18);
      const sideways = into.x.mul(normalWorldGeometry.z).sub(into.z.mul(normalWorldGeometry.x));
      const slope = vec2(sideways, into.y).div(facing).div(tile);
      const sunIn = sunWay.dot(normalWorldGeometry);
      const sunSide = sunWay.x.mul(normalWorldGeometry.z).sub(sunWay.z.mul(normalWorldGeometry.x));
      const sunSlope = vec2(sunSide, sunWay.y).div(max(sunIn, 0.12)).div(tile);
      const lod = max(log2(far.mul(0.04)), 0);
      const depthAt = (at: Node<'vec2'>) => texture(walls.mask, at).depth(layer).level(lod).b.oneMinus().mul(WALL_DEPTH); // prettier-ignore
      const followed = Fn(() => {
        const out = vec4(q0, 0, 1).toVar();
        If(far.lessThan(RELIEF_RANGE).and(upright.greaterThan(0.5)), () => {
          const reach = smoothstep(RELIEF_RANGE, RELIEF_RANGE * 0.6, far);
          const before = float(0).toVar();
          Loop(steps, ({ i }) => {
            const t = float(i).add(1).div(steps).pow(1.7).mul(WALL_DEPTH);
            const at = q0.add(slope.mul(t).mul(reach));
            const d = depthAt(at as unknown as Node<'vec2'>);
            If(d.lessThan(t), () => {
              // Either the back of the recess or its side.
              const back = q0.add(slope.mul(d).mul(reach));
              const flat = step(abs(depthAt(back as unknown as Node<'vec2'>).sub(d)), 0.03).mul(step(before, d)); // prettier-ignore
              const deep = mix(before.add(t).mul(0.5), d, flat);
              out.assign(vec4(mix(at, back, flat), deep, mix(float(0.62), float(1), flat)));
              Break();
            });
            before.assign(t);
          });
          // Whether the frame of the opening keeps the sun out.
          const lit = float(1).toVar();
          If(sunIn.greaterThan(0.02).and(out.z.greaterThan(0.04)), () => {
            for (const k of [0.25, 0.6, 0.95]) {
              const up = out.z.mul(k);
              const over = depthAt(out.xy.add(sunSlope.mul(up)) as unknown as Node<'vec2'>);
              lit.mulAssign(mix(float(1), float(0.6), step(over, out.z.sub(up).sub(0.02))));
            }
          });
          const corner = out.z.div(WALL_DEPTH).mul(-0.45).add(1);
          out.w.mulAssign(mix(float(1), lit.mul(corner), reach));
        });
        return out;
      })().toVar();
      q = followed.xy as unknown as typeof q0;
      shade = followed.w as unknown as Node<'float'>;
    }
    const pick = (t: Texture) => {
      const node = texture(t, q).depth(layer);
      // The jumps at the edges of recesses must not pick a coarse version of the picture.
      return steps > 0 ? node.grad(dFdx(q0), dFdy(q0)) : node;
    };
    const look = pick(walls.color);
    const mask = pick(walls.mask);
    const at = q.mul(tile);
    const room = floor(vec2(at.x.div(3.2), at.y.div(3.3)));
    const chance = fract(sin(dot(room, vec2(41.3, 289.1)).add(info.y.mul(917))).mul(9973.13));
    const stain = texture(surface.concrete, vec2(p.x.div(17), p.y.div(26)).add(info.y));
    const run = texture(maps.streaks, vec2(p.x.div(9), p.y.div(4.6)).add(info.y.mul(7.7)));
    const foot = smoothstep(0, 5, p.y).mul(0.22).add(0.78);
    // Panes of one front differ: some open, some covered, some with film.
    const pane = fract(chance.mul(57.3));
    const glazed = look.rgb.mul(mix(vec3(0.75), vec3(1.5, 1.42, 1.25), pane.mul(pane)));
    const plain = mix(look.rgb.mul(mix(tint, vec3(1), mask.g.mul(0.85))), glazed, mask.r);
    const dirt = stain.g.sub(0.4).mul(0.55).add(clamp(stain.a, 0, 1).mul(0.16)).add(run.r.mul(0.42).mul(upright)).oneMinus(); // prettier-ignore
    const faced = plain.mul(mix(clamp(dirt, 0.34, 1.15), float(1), mask.r)).mul(foot).mul(shade); // prettier-ignore
    m.colorNode = faced.mul(mix(float(1), float(0.75), wetness.mul(mask.r.oneMinus())));
    m.roughnessNode = mix(float(0.88), pane.mul(0.12).add(0.08), mask.r);
    m.metalnessNode = mask.r.mul(0.35);
    // Dull walls take their share of the sky, glass the whole picture of the surroundings.
    m.aoNode = mix(skyShare.mul(shade as never), float(1), mask.r);
    const lit = step(mix(float(0.66), float(0.45), street), chance).mul(mask.g);
    const warm = mix(vec3(1, 0.74, 0.42), vec3(0.78, 0.9, 1), step(0.55, fract(chance.mul(37))));
    m.emissiveNode = warm
      .mul(lit)
      .mul(look.rgb.mul(1.6).add(0.12))
      .mul(night)
      .mul(mix(float(0.75), float(1.5), street))
      .add(
        faced
          .mul(color(LAMP))
          .mul(night)
          .mul(exp(max(p.y, 0).div(-9)).mul(0.2)),
      );
    return m;
  };
  const wall = bounded(makeWall(o.reliefSteps));
  const relief = wall.clone();
  relief.maskNode = goneAt(o.reliefRange);
  relief.maskShadowNode = always();
  // The horizon gives way to the loaded city: near blocks shrink into the ground.
  const horizon = bounded(makeWall(0));
  {
    const centre = attribute<'vec2'>('centre', 'vec2').sub(vec2(originX, originZ));
    const off = distance(centre, cameraPosition.xz);
    const share = smoothstep(BACKDROP_FROM - 60, BACKDROP_FROM + 120, off);
    // Once gone they are a single point, which also hides them from below.
    const own = attribute<'vec2'>('centre', 'vec2').sub(positionLocal.xz).mul(step(share, 0.001));
    horizon.positionNode = vec3(positionLocal.x.add(own.x), positionLocal.y.mul(share).sub(share.oneMinus().mul(30)), positionLocal.z.add(own.y)); // prettier-ignore
  }

  // --- Fronts with depth: see facadeMesh.ts ------------------------------------------------
  const facade = bounded(new MeshPhysicalNodeMaterial({ alphaTest: 0.5 }));
  {
    const p = uv();
    const info = attribute<'vec3'>('info', 'vec3');
    const tint = attribute<'vec3'>('color', 'vec3');
    const is = (k: keyof typeof FACADE) => step(FACADE[k] - 0.5, info.x).mul(step(info.x, FACADE[k] + 0.5)); // prettier-ignore
    const glass = is('glass');
    const skin = texture(maps.concrete, p.div(2.7).add(info.y.mul(3.1)));
    const blot = texture(surface.concrete, p.div(vec2(9, 13)).add(info.y.mul(5.7)));
    const run = texture(maps.streaks, vec2(p.x.div(8), p.y.div(3.3)).add(info.y.mul(7.7)));
    const steep = smoothstep(0.75, 0.2, abs(normalWorldGeometry.y));
    // Old emulsion paint: washed out, blotchy, black under every ledge.
    const worn = tint
      .mul(skin.r.mul(0.3).add(0.8))
      .mul(blot.g.sub(0.4).mul(-0.55).add(1))
      .mul(run.r.mul(-0.5).mul(steep).add(1))
      .mul(smoothstep(0, 1.6, p.y).mul(0.3).add(0.7));
    const mould = mix(worn, vec3(0.05, 0.05, 0.042), run.b.mul(0.55).mul(steep).add(blot.a.clamp(0, 1).mul(0.12))); // prettier-ignore
    const old = mix(mould, vec3(0.2, 0.09, 0.04), run.g.mul(0.45).mul(steep));
    const ribs = sin(p.y.mul((2 * Math.PI) / 0.085));
    const waves = sin(p.x.mul((2 * Math.PI) / 0.19));
    const slats = tint.mul(ribs.mul(0.22).add(0.78)).mul(blot.g.mul(0.5).add(0.72)).mul(run.g.mul(-0.5).add(1)); // prettier-ignore
    const sheet = tint.mul(waves.mul(0.2).add(0.8)).mul(run.r.mul(-0.35).add(1)).mul(blot.g.mul(0.4).add(0.75)); // prettier-ignore
    const metalPaint = tint.mul(blot.g.mul(0.4).add(0.78));
    // Behind the glass: curtains, blinds or a dark room that recedes, one choice for each window.
    const choice = fract(info.y.mul(371.3));
    const inwards = positionWorld.sub(cameraPosition).normalize();
    const along = inwards.x.mul(normalWorldGeometry.z).sub(inwards.z.mul(normalWorldGeometry.x));
    const steepness = max(abs(inwards.dot(normalWorldGeometry)), 0.25);
    // What stands 1.2 m behind the pane moves against its frame as one drives past.
    const seen = p.add(vec2(along, inwards.y).div(steepness).mul(1.2));
    const cloth = vec3(0.3, 0.27, 0.22).mul(sin(p.x.mul(38).add(info.y.mul(50))).mul(0.16).add(0.84)); // prettier-ignore
    const blind = vec3(0.3, 0.3, 0.28).mul(
      step(0.35, fract(p.y.div(0.05)))
        .mul(0.45)
        .add(0.5),
    );
    const shapes = step(0.55, fract(sin(floor(seen.x.div(0.85)).mul(17.3).add(floor(seen.y.div(1.1)).mul(41.9)).add(info.y.mul(77))).mul(437.5))); // prettier-ignore
    const depthTone = vec3(0.03, 0.028, 0.026).add(vec3(0.05, 0.042, 0.034).mul(shapes)).mul(smoothstep(0.2, 2.6, fract(seen.y.div(3.2)).mul(3.2)).mul(0.6).add(0.4)); // prettier-ignore
    const drawn = step(0.55, choice);
    // Three kinds of glazing: clear, brown or green tint, and mirror film; whole buildings share one.
    const pane = floor(fract(info.y.mul(23.17)).mul(3));
    const film = step(1.5, pane);
    const tinted = step(0.5, pane).mul(film.oneMinus());
    const tintColour = mix(vec3(0.62, 0.52, 0.4), vec3(0.4, 0.55, 0.5), step(0.5, fract(info.y.mul(91.3)))); // prettier-ignore
    const through = mix(mix(vec3(0.82), tintColour.mul(0.55), tinted), vec3(0.16), film);
    const room = mix(depthTone, mix(cloth, blind, step(0.78, choice)).mul(0.55), drawn).mul(
      through,
    );
    const solid = is('plaster').add(is('concrete')).add(is('tile'));
    const plainKinds = is('frame').add(is('awning')).add(is('dark')).add(is('grille'));
    const albedo = old
      .mul(solid)
      .add(slats.mul(is('shutter')))
      .add(sheet.mul(is('sheet')))
      .add(metalPaint.mul(plainKinds))
      .add(
        room
          .mul(2.2)
          .add(vec3(0.13, 0.145, 0.15))
          .mul(glass),
      );
    facade.colorNode = albedo
      .mul(info.z.mul(0.55).add(0.45))
      .mul(mix(float(1), float(0.72), wetness.mul(glass.oneMinus())));
    facade.roughnessNode = mix(mix(float(0.9), float(0.55), is('frame').add(is('shutter')).add(is('sheet'))), mix(float(0.09), float(0.16), fract(info.y.mul(7.7))), glass); // prettier-ignore
    facade.metalnessNode = is('shutter').add(is('sheet')).mul(0.25);
    // Panes reflect far more than paint, and film more than clear glass; never a perfect mirror,
    // because old panes are not quite flat.
    facade.specularIntensityNode = mix(float(0.35), float(1), glass);
    facade.iorNode = mix(float(1.45), mix(float(1.75), float(3.1), film), glass);
    const waves2 = texture(surface.concreteNormal, p.div(2.9).add(info.y.mul(13))).xy.sub(0.5);
    // Dull surfaces take their share of sky light through this factor, glass the whole picture.
    facade.aoNode = mix(info.z.mul(skyShare), info.z.mul(0.35).add(0.65), glass);
    facade.normalNode = normalMap(texture(maps.concreteNormal, p.div(2.7)), vec2(solid.mul(0.7), solid.mul(0.7))).add(vec3(waves2.x, waves2.y, 0).mul(glass).mul(0.045)); // prettier-ignore
    // Bars of steel in front of windows and balconies.
    const bar = step(fract(p.x.div(0.125)), 0.15).add(step(fract(p.y.div(0.62)), 0.045));
    facade.opacityNode = mix(float(1), clamp(bar, 0, 1), is('grille'));
    const lit = step(0.5, fract(info.y.mul(913.7))).mul(glass);
    const warm = mix(vec3(1, 0.72, 0.4), vec3(0.8, 0.92, 1), step(0.6, fract(info.y.mul(57.1))));
    const shop = is('dark').mul(step(p.y, 3));
    facade.emissiveNode = warm
      .mul(lit.mul(step(0.52, choice).mul(0.5).add(0.5)).mul(0.26).add(shop.mul(0.5)))
      .mul(night)
      .add(
        albedo
          .mul(color(LAMP))
          .mul(night)
          .mul(exp(p.y.div(-7)).mul(0.3).add(0.02)),
      );
  }

  const fittings = facade.clone();
  fittings.maskNode = goneAt(136);
  fittings.maskShadowNode = always();

  const materials = {
    pavement, slab, concrete, markings, metal, paint, ground, green, water, bare, track, wall, relief, horizon, facade, fittings, shade,
  }; // prettier-ignore
  return {
    ...materials,
    uniforms: {
      wetness, night, originX, originZ, skyShare, wind, windTime, signalTime,
      sunWay: sunWay as unknown as { value: Vector3 },
      sunLight: sunLight as unknown as { value: Color },
    }, // prettier-ignore

    dispose() {
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(surface).forEach((t) => t.dispose());
      Object.values(o.maps).forEach((t: Texture) => t.dispose());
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
