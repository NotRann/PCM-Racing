import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Euler,
  LineBasicNodeMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Object3D,
  Quaternion,
  Vector3,
  type Group,
  type Material,
  type Scene,
} from 'three/webgpu';
import {
  attribute,
  float,
  instanceIndex,
  mix,
  positionLocal,
  sin,
  texture,
  time,
  uv,
  vec3,
} from 'three/tsl';
import { PROP_STRIDE, type PropKind, type Scenery } from '../world/worldFormat';
import { createBoardTexture, sectorBoards } from './boards';
import { carMaterial } from './carMaterial';
import type { WorldUniforms } from './materials';
import { box, merged, plane, post } from './shapes';
import { createLeafTexture, randomSource } from './textures';
import { FINE } from './skyLighting';
import { PropField, type PropPart } from './propField';
import { wholeVehicle, type VehicleModel } from './vehicleModels';

const STEEL = [0.36, 0.37, 0.37] as const;
const DARK = [0.05, 0.05, 0.052] as const;
const CONCRETE = [0.4, 0.385, 0.35] as const;
const WHITE = [0.68, 0.67, 0.64] as const;
const YELLOW = [0.72, 0.46, 0.03] as const;
const LAMP = [1, 0.74, 0.45] as const;

type Instanced = Exclude<PropKind, 'gantry' | 'billboard' | 'sign' | 'footbridge'>;

interface Template {
  parts: PropPart[];
  /** Metres beyond which the kind is not drawn. */
  range: number;
  /** Simpler shape beyond a distance. */
  far?: { from: number; parts: PropPart[] };
  fine?: boolean;
}

/** Shapes and materials of street furniture and trees, shared by all sectors. */
export class PropLibrary {
  private readonly templates: Record<Instanced, Template>;
  private readonly solid: MeshStandardNodeMaterial;
  private readonly boards: MeshStandardNodeMaterial;
  private readonly cable = new LineBasicNodeMaterial({ color: 0x0c0c0c });
  private readonly owned: { dispose(): void }[] = [];
  readonly cars: MeshStandardNodeMaterial;
  readonly field: PropField;

  constructor(
    scene: Scene,
    uniforms: WorldUniforms,
    signs: readonly (readonly string[])[],
    parked: { car: VehicleModel; motorcycle: VehicleModel },
    detail: number,
  ) {
    const night = uniforms.night as unknown as ReturnType<typeof float>;
    const wet = uniforms.wetness as unknown as ReturnType<typeof float>;
    const tint = attribute<'vec3'>('color', 'vec3');
    const glow = attribute<'float'>('glow', 'float');

    this.solid = new MeshStandardNodeMaterial({ side: DoubleSide });
    this.solid.colorNode = tint;
    this.solid.roughnessNode = mix(float(0.7), float(0.35), wet);
    this.solid.emissiveNode = tint.mul(night).mul(glow.mul(7).add(0.05));

    const picture = createBoardTexture(signs);
    this.boards = new MeshStandardNodeMaterial({ roughness: 0.45 });
    this.boards.colorNode = texture(picture, uv()).rgb.mul(0.85);
    this.boards.emissiveNode = texture(picture, uv()).rgb.mul(glow).mul(night);

    const foliage = (kind: 'leaf' | 'frond') => {
      const map = createLeafTexture(kind);
      this.owned.push(map);
      const m = new MeshStandardNodeMaterial({ side: DoubleSide, alphaTest: 0.42, roughness: 0.8 });
      const t = texture(map, uv());
      const vary = sin(float(instanceIndex).mul(12.9)).mul(0.17).add(0.95);
      m.colorNode = t.rgb.mul(vary).mul(tint);
      m.opacityNode = t.a;
      // Light that comes through the leaves.
      m.emissiveNode = t.rgb.mul(tint).mul(mix(float(0.1), float(0.018), night));
      const sway = sin(time.mul(1.3).add(float(instanceIndex)).add(positionLocal.y)).mul(0.03);
      m.positionNode = positionLocal.add(
        vec3(sway.mul(positionLocal.y), 0, sway.mul(positionLocal.y).mul(0.6)),
      );
      return m;
    };
    const leaves = foliage('leaf');
    const fronds = foliage('frond');
    this.cars = carMaterial(uniforms, { parked: true });
    this.owned.push(picture, leaves, fronds, this.cars, this.solid, this.boards, this.cable);

    const part = (geometry: BufferGeometry, material: Material = this.solid, shadow = true) => ({
      geometry,
      material,
      shadow,
    });
    const solid = (range: number, geometry: BufferGeometry, shadow = true): Template => ({
      parts: [part(geometry, this.solid, shadow)],
      range,
    });
    this.templates = {
      tree: {
        parts: [
          { geometry: trunk(0.17, 3.4), material: this.solid, shadow: true },
          { geometry: crown(2.6, 5.1, 34, 2.6), material: leaves, shadow: true },
        ],
        range: 760,
        far: {
          from: 95,
          parts: [part(post(0.17, 3.4, [0, 0, 0], [0.13, 0.1, 0.07], 0.1, 3)), part(crown(2.5, 5.1, 7, 4.3), leaves)], // prettier-ignore
        },
      },
      bush: {
        parts: [{ geometry: crown(0.9, 0.7, 9, 1.3), material: leaves, shadow: false }],
        range: 380,
      },
      palm: {
        parts: [
          { geometry: trunk(0.13, 7), material: this.solid, shadow: true },
          { geometry: palmCrown(), material: fronds, shadow: true },
        ],
        range: 700,
        far: { from: 110, parts: [part(post(0.13, 7, [0, 0, 0], [0.13, 0.1, 0.07], 0.08, 3)), part(palmCrown(6), fronds)] }, // prettier-ignore
      },
      lamp: {
        ...solid(900, lamp()),
        far: { from: 160, parts: [part(lamp(true), this.solid, false)] },
      },
      pole: {
        ...solid(620, pole(), false),
        far: {
          from: 110,
          parts: [part(post(0.16, 9, [0, 0, 0], CONCRETE, 0.12, 3), this.solid, false)],
        },
      },
      booth: solid(700, booth()),
      cone: solid(250, merged([post(0.16, 0.66, [0, 0.03, 0], [0.8, 0.17, 0.02], 0.03), box([0.38, 0.03, 0.38], [0, 0.015, 0], DARK)]), false), // prettier-ignore
      cushion: solid(500, cushion(), false),
      stall: solid(150, stall()),
      shrine: solid(150, shrine()),
      planter: solid(90, planter(), false),
      bin: solid(
        90,
        merged([
          post(0.24, 0.85, [0, 0, 0], [0.04, 0.2, 0.09], 0.29, 10),
          post(0.3, 0.08, [0, 0.85, 0], [0.03, 0.15, 0.07], 0.26, 10),
        ]),
        false,
      ),
      tank: solid(560, tank(), false),
      car: {
        parts: [part(wholeVehicle(parked.car, 1), this.cars, false)],
        range: 300,
        far: { from: 55, parts: [part(wholeVehicle(parked.car, 2), this.cars, false)] },
      },
      motorcycle: {
        parts: [part(wholeVehicle(parked.motorcycle, 1), this.cars, false)],
        range: 150,
        far: { from: 40, parts: [part(wholeVehicle(parked.motorcycle, 2), this.cars, false)] },
      },
    };
    for (const kind of ['bush', 'pole', 'cone', 'cushion', 'tank', 'motorcycle', 'stall', 'shrine', 'planter', 'bin'] as const) {
      this.templates[kind].fine = true;
    } // prettier-ignore
    this.field = new PropField(scene, this.templates, detail);
  }

  /**
   * Adds what a sector has only once: gantries, boards, cables. Everything that repeats goes to
   * the prop field, which draws each kind once for the whole city.
   */
  populate(s: Scenery, ground: number, root: Group): PropMeshes {
    const meshes: PropMeshes['meshes'] = [];
    const geometries: BufferGeometry[] = [];
    const fixed = fixtures(s, ground);
    if (fixed) {
      const mesh = new Mesh(fixed, this.solid);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
      geometries.push(fixed);
    }
    const boards = sectorBoards(s);
    if (boards) {
      const mesh = new Mesh(boards, this.boards);
      mesh.layers.set(FINE);
      root.add(mesh);
      geometries.push(boards);
    }
    if (s.cables.length > 0) {
      const lines = cables(s.cables);
      const mesh = new LineSegments(lines, this.cable);
      mesh.layers.set(FINE);
      root.add(mesh);
      meshes.push({ mesh, range: 420 });
      geometries.push(lines);
    }
    return { meshes, geometries };
  }

  dispose(): void {
    this.field.dispose();
    for (const t of Object.values(this.templates)) {
      [...t.parts, ...(t.far?.parts ?? [])].forEach((p) => p.geometry.dispose());
    }
    this.owned.forEach((o) => o.dispose());
  }
}

export interface PropMeshes {
  meshes: { mesh: Object3D; range: number }[];
  geometries: BufferGeometry[];
}

function trunk(radius: number, height: number): BufferGeometry {
  return merged([
    post(radius, height, [0, 0, 0], [0.13, 0.1, 0.07], radius * 0.6, 7),
    box([radius, height * 0.5, radius], [0.35, height * 0.98, 0.1], [0.13, 0.1, 0.07], {
      rotation: new Euler(0.2, 0, -0.6),
    }),
    box([radius, height * 0.5, radius], [-0.3, height * 0.98, -0.15], [0.13, 0.1, 0.07], {
      rotation: new Euler(-0.3, 0, 0.55),
    }),
  ]);
}

/** Leaf cards on a flattened ball, with normals that point outwards for soft shading. */
function crown(radius: number, height: number, count: number, size: number): BufferGeometry {
  const random = randomSource(count);
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const v = random() * 2 - 1;
    const r = radius * (0.45 + 0.55 * random());
    const at = new Vector3(Math.cos(a) * Math.sqrt(1 - v * v) * r, height + v * r * 0.72, Math.sin(a) * Math.sqrt(1 - v * v) * r); // prettier-ignore
    const m = new Matrix4().compose(
      at,
      new Quaternion().setFromEuler(new Euler(random() * 6, random() * 6, random() * 6)),
      new Vector3(1, 1, 1),
    );
    const depth = 0.55 + 0.45 * ((v + 1) / 2) + (r / radius) * 0.12;
    const g = plane(size * (0.8 + random() * 0.4), size, m, [depth, depth, depth]);
    const n = g.getAttribute('normal');
    const p = g.getAttribute('position');
    const d = new Vector3();
    for (let k = 0; k < n.count; k++) {
      d.set(p.getX(k), (p.getY(k) - height) * 1.3 + radius * 0.35, p.getZ(k)).normalize();
      n.setXYZ(k, d.x, d.y, d.z);
    }
    parts.push(g);
  }
  return merged(parts);
}

function palmCrown(count = 13): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const m = new Matrix4()
      .makeRotationY((i / count) * Math.PI * 2 + (i % 2) * 0.2)
      .multiply(new Matrix4().makeTranslation(0, 7, 0))
      .multiply(new Matrix4().makeRotationX(0.75 + (i % 3) * 0.36))
      .multiply(new Matrix4().makeTranslation(0, 1.45, 0));
    const shade = 0.8 + (i % 3) * 0.12;
    parts.push(plane(count < 13 ? 2.1 : 1.25, 2.9, m, [shade, shade, shade]));
  }
  return merged(parts);
}

/** Ten metres high before scaling, arm towards +x. */
function lamp(far = false): BufferGeometry {
  if (far) {
    return merged([
      post(0.09, 9.4, [0, 0, 0], STEEL, 0.06, 3),
      box([2.6, 0.07, 0.07], [1.2, 9.62, 0], STEEL, { rotation: new Euler(0, 0, 0.12) }),
      box([0.7, 0.05, 0.26], [2.36, 9.72, 0], LAMP, { glow: 1 }),
    ]);
  }
  return merged([
    post(0.1, 9.4, [0, 0, 0], STEEL, 0.055, 8),
    box([2.3, 0.07, 0.07], [1.1, 9.62, 0], STEEL, { rotation: new Euler(0, 0, 0.12) }),
    box([0.75, 0.11, 0.3], [2.35, 9.78, 0], [0.42, 0.42, 0.41], {
      rotation: new Euler(0, 0, 0.06),
    }),
    box([0.6, 0.03, 0.22], [2.36, 9.71, 0], LAMP, { rotation: new Euler(0, 0, 0.06), glow: 1 }),
  ]);
}

function pole(): BufferGeometry {
  return merged([
    post(0.17, 9, [0, 0, 0], CONCRETE, 0.12, 6),
    box([1.7, 0.1, 0.1], [0, 8.2, 0], CONCRETE),
    box([1.2, 0.08, 0.08], [0, 7.3, 0], STEEL),
    post(0.23, 0.75, [0.42, 6.2, 0], [0.3, 0.32, 0.32], 0.23, 10),
    ...[-0.75, -0.3, 0.3, 0.75].map((x) => post(0.04, 0.2, [x, 8.25, 0], [0.24, 0.12, 0.08])),
  ]);
}

/** Toll booth, with the attendant's window towards -x, where the channel is. */
function booth(): BufferGeometry {
  return merged([
    box([0.96, 1.05, 2.1], [0, 0.8, 0], WHITE),
    box([0.98, 0.16, 2.12], [0, 1.0, 0], [0.05, 0.2, 0.5]),
    box([0.9, 0.95, 2.0], [0, 1.82, 0], [0.06, 0.075, 0.085]),
    ...[-0.46, 0.46].flatMap((x) => [-1.02, 0, 1.02].map((z) => box([0.05, 0.98, 0.06], [x, 1.82, z], WHITE))),
    box([1.15, 0.12, 2.4], [0, 2.35, 0], WHITE),
    box([0.7, 0.03, 1.3], [0, 2.275, 0], [0.85, 0.95, 1], { glow: 0.35 }),
    // Barrier arm, raised.
    post(0.07, 1, [-0.28, 0.28, -2.1], YELLOW),
    box([0.07, 2.7, 0.07], [-0.34, 2.55, -2.1], [0.75, 0.12, 0.06], { rotation: new Euler(0, 0, 0.05) }),
    post(0.05, 2.1, [0.1, 0.28, 2.0], STEEL),
    box([0.34, 0.5, 0.12], [-0.1, 2.2, 2.0], DARK),
    box([0.2, 0.2, 0.03], [-0.1, 2.28, 2.075], [0.1, 0.9, 0.3], { glow: 0.5 }),
  ]); // prettier-ignore
}

/** Food cart under a parasol, with stools. */
function stall(): BufferGeometry {
  const wheel = (x: number) =>
    box([0.05, 0.5, 0.5], [x, 0.27, 0.35], DARK, { rotation: new Euler(0.78, 0, 0) });
  return merged([
    box([1.5, 0.5, 0.75], [0, 0.72, 0], [0.42, 0.44, 0.45]),
    box([1.6, 0.05, 0.85], [0, 0.99, 0], [0.55, 0.57, 0.58]),
    box([1.4, 0.45, 0.35], [0, 1.24, 0.18], [0.16, 0.2, 0.21]),
    post(0.16, 0.24, [-0.45, 1.02, -0.18], [0.5, 0.51, 0.52], 0.17, 10),
    post(0.13, 0.2, [0.1, 1.02, -0.2], [0.42, 0.1, 0.06], 0.14, 10),
    wheel(-0.7),
    wheel(0.7),
    post(0.022, 2.3, [0.55, 0, 0.5], STEEL, 0.022, 5),
    post(1.45, 0.42, [0.55, 2.1, 0.5], [0.55, 0.07, 0.05], 0.04, 8),
    ...[-1.1, 1.25].flatMap((x) => [
      post(0.15, 0.42, [x, 0, -0.75], [0.5, 0.06, 0.05], 0.13, 7),
      box([0.7, 0.03, 0.7], [x, 0.68, -1.35], [0.5, 0.5, 0.48]),
      post(0.03, 0.68, [x, 0, -1.35], STEEL, 0.03, 5),
    ]),
  ]);
}

/** Small spirit house on its post, as stands in front of many buildings. */
function shrine(): BufferGeometry {
  const gold = [0.6, 0.36, 0.06] as const;
  const roof = (y: number, w: number, tilt: number) => [
    box([w * 0.62, 0.035, w * 1.05], [w * 0.24, y, 0], [0.42, 0.1, 0.04], { rotation: new Euler(0, 0, -tilt) }),
    box([w * 0.62, 0.035, w * 1.05], [-w * 0.24, y, 0], [0.42, 0.1, 0.04], { rotation: new Euler(0, 0, tilt) }),
  ]; // prettier-ignore
  return merged([
    box([1.3, 0.16, 1.3], [0, 0.08, 0], WHITE),
    post(0.13, 1.15, [0, 0.16, 0], WHITE, 0.1, 8),
    box([0.85, 0.07, 0.85], [0, 1.33, 0], gold),
    box([0.42, 0.42, 0.42], [0, 1.58, 0.05], WHITE),
    box([0.2, 0.26, 0.02], [0, 1.52, -0.17], DARK),
    ...[-0.32, 0.32].flatMap((x) =>
      [-0.32, 0.32].map((z) => post(0.022, 0.45, [x, 1.36, z], gold, 0.022, 5)),
    ),
    ...roof(1.95, 0.8, 0.95),
    ...roof(2.18, 0.5, 1.05),
    post(0.03, 0.42, [0, 2.28, 0], gold, 0.003, 5),
    ...[-0.3, 0, 0.3].map((x) => post(0.03, 0.1, [x, 1.37, -0.36], [0.6, 0.3, 0.02], 0.04, 6)),
  ]);
}

function planter(): BufferGeometry {
  const leaf = (i: number) =>
    box([0.05, 0.75, 0.24], [Math.sin(i) * 0.13, 0.78, Math.cos(i) * 0.13], [0.03, 0.1 + (i % 3) * 0.03, 0.02], {
      rotation: new Euler(Math.cos(i) * 0.45, i, -Math.sin(i) * 0.45),
    }); // prettier-ignore
  return merged([
    post(0.2, 0.42, [0, 0, 0], [0.32, 0.13, 0.07], 0.27, 10),
    ...Array.from({ length: 9 }, (_, i) => leaf(i * 0.7)),
  ]);
}

function cushion(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    parts.push(
      post(0.5 - i * 0.02, 0.32, [0, i * 0.32, 0.35], i % 2 ? DARK : YELLOW, 0.5 - i * 0.02, 16),
    );
  }
  return merged(parts);
}

function tank(): BufferGeometry {
  return merged([
    post(0.55, 1.5, [0, 0.45, 0], [0.5, 0.51, 0.52], 0.55, 14),
    post(0.5, 0.18, [0, 1.95, 0], [0.45, 0.46, 0.47], 0.12, 14),
    ...[-0.35, 0.35].flatMap((x) =>
      [-0.35, 0.35].map((z) => box([0.07, 0.45, 0.07], [x, 0.22, z], STEEL)),
    ),
  ]);
}

/** Things that exist once or twice: roofs, gantries, poster frames, the footbridge. */
function fixtures(s: Scenery, ground: number): BufferGeometry | null {
  const parts: BufferGeometry[] = [];
  const place = (list: BufferGeometry[], x: number, y: number, z: number, heading: number) => {
    const m = new Matrix4().makeRotationY(-heading).setPosition(x, y, z);
    for (const g of list) parts.push(g.applyMatrix4(m));
  };
  for (const c of s.canopies) {
    const w = c.width;
    const l = c.length;
    const list = [
      box([w + 1, 0.16, l], [0, 1.35, 0], [0.5, 0.52, 0.54]),
      box([w + 1.2, 1.25, 0.2], [0, 0.72, l / 2], [0.045, 0.15, 0.36]),
      box([w + 1.2, 1.25, 0.2], [0, 0.72, -l / 2], [0.045, 0.15, 0.36]),
      box([w + 1.24, 0.13, 0.24], [0, 0.3, l / 2], [0.7, 0.45, 0.03]),
      box([w, 0.05, l - 0.6], [0, 0.32, 0], [0.62, 0.63, 0.63]),
    ];
    for (let i = 0; i <= 10; i++) {
      const x = -w / 2 + (i / 10) * w;
      for (const z of [-l / 2 + 1.2, l / 2 - 1.2]) {
        list.push(box([0.34, 5.9, 0.34], [x, -2.65, z], WHITE));
      }
      if (i < 10) {
        const m = x + w / 20;
        for (const z of [-3, 0, 3]) {
          list.push(box([1.5, 0.05, 0.3], [m, 0.27, z], [0.9, 0.96, 1], { glow: 0.55 }));
        }
        // Signal over every channel: green cross-hatch open, red closed.
        const closed = i === 9;
        list.push(
          box([1.15, 1.15, 0.1], [m, 0.72, l / 2 + 0.16], DARK),
          box([0.6, 0.6, 0.04], [m, 0.72, l / 2 + 0.23], closed ? [0.95, 0.06, 0.03] : [0.05, 0.85, 0.25], { glow: 0.45 }),
        ); // prettier-ignore
      }
    }
    place(list, c.x, c.y, c.z, c.heading);
  }
  const each = (kind: PropKind, f: (p: number[]) => void) => {
    const list = s.props[kind] ?? [];
    for (let i = 0; i < list.length; i += PROP_STRIDE) f(list.slice(i, i + PROP_STRIDE));
  };
  each('gantry', ([x, y, z, heading, width]) => {
    const half = width / 2 + 0.1;
    place(
      [
        box([0.3, 8.4, 0.3], [-half, 4.1, 0], STEEL),
        box([0.3, 8.4, 0.3], [half, 4.1, 0], STEEL),
        box([width + 0.2, 0.16, 0.16], [0, 8.25, 0], STEEL),
        box([width + 0.2, 0.16, 0.16], [0, 6.0, 0], STEEL),
        ...Array.from({ length: 7 }, (_, i) =>
          box([0.08, 2.75, 0.08], [-half + ((i + 0.5) / 7) * width, 7.12, 0], STEEL, {
            rotation: new Euler(0, 0, i % 2 ? 0.55 : -0.55),
          }),
        ),
      ],
      x,
      y,
      z,
      heading,
    );
  });
  each('billboard', ([x, y, z, heading]) => {
    const h = y - ground;
    place(
      [
        post(0.55, h + 1, [0, -h, 0], STEEL, 0.5, 14),
        box([13.3, 0.3, 1.1], [0, -0.1, 0], STEEL),
        box([13.3, 0.25, 1.1], [0, 6.6, 0], STEEL),
        box([13, 6.4, 0.12], [0, 3.25, 0], DARK),
        ...[-6, -2, 2, 6].map((u) => box([0.2, 6.6, 0.9], [u, 3.2, 0], STEEL)),
      ],
      x,
      y,
      z,
      heading,
    );
  });
  each('footbridge', ([x, , z, heading, length]) => {
    const deck = 6.3;
    const list = [
      box([length, 0.5, 2.6], [0, deck, 0], CONCRETE),
      ...[-1.3, 1.3].map((d) => box([length, 1.05, 0.07], [0, deck + 0.78, d], STEEL)),
      box([length, 0.1, 3], [0, deck + 3.1, 0], [0.2, 0.32, 0.3]),
    ];
    for (let u = -length / 2; u <= length / 2; u += 5.5) {
      for (const d of [-1.3, 1.3]) list.push(box([0.09, 2.9, 0.09], [u, deck + 1.6, d], STEEL));
    }
    for (const u of [-length / 2 + 1, length / 2 - 1]) {
      list.push(box([0.8, deck, 1.6], [u, deck / 2, 0], CONCRETE));
    }
    place(list, x, ground, z, heading);
  });
  return parts.length > 0 ? merged(parts) : null;
}

function cables(list: readonly number[]): BufferGeometry {
  const points: number[] = [];
  const STEPS = 6;
  for (let i = 0; i < list.length; i += 7) {
    const [ax, ay, az, bx, by, bz, sag] = list.slice(i, i + 7);
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / l;
    const nz = (bx - ax) / l;
    for (const [o, drop, more] of [[-0.75, 0.2, 0], [-0.3, 0.2, 0.05], [0.3, 0.2, 0], [0.75, 0.2, 0.08], [0.1, -0.85, 0.25], [0.18, -0.95, 0.45], [-0.1, -1.05, 0.3], [0, -1.2, 0.7]]) {
      const at = (t: number) => [
        ax + (bx - ax) * t + nx * o,
        ay + (by - ay) * t + drop - 4 * (sag + more) * t * (1 - t),
        az + (bz - az) * t + nz * o,
      ];
      for (let k = 0; k < STEPS; k++) points.push(...at(k / STEPS), ...at((k + 1) / STEPS));
    } // prettier-ignore
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.computeBoundingSphere();
  return g;
}
