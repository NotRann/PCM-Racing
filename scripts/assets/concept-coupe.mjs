/**
 * Turns the licensed "Car Concept" model into the file that the game loads. Run once by hand:
 *   npm install --no-save @gltf-transform/core @gltf-transform/extensions \
 *     @gltf-transform/functions meshoptimizer sharp
 *   node scripts/assets/concept-coupe.mjs CarConcept.gltf concept-coupe.glb
 * Source: Khronos glTF Sample Assets, Models/CarConcept/glTF-WEBP. Licence: docs/ASSETS.md.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  join,
  meshopt,
  prune,
  simplifyPrimitive,
  textureCompress,
  transformMesh,
  weld,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error('usage: concept-coupe.mjs CarConcept.gltf output.glb');
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(source);
const root = doc.getRoot();
for (const e of root.listExtensionsUsed()) {
  if (/variants|iridescence/.test(e.extensionName)) e.dispose();
}

// The licence does not cover the logos, so the textures that carry them go.
const LOGOS = /Khronos_C|Tireside_C/;
for (const m of root.listMaterials()) {
  const has = (t) => t && LOGOS.test(t.getURI() + t.getName());
  if (has(m.getEmissiveTexture())) {
    m.setEmissiveTexture(null);
    m.setEmissiveFactor([0, 0, 0]);
  }
  if (has(m.getBaseColorTexture())) {
    m.setBaseColorTexture(null);
    const plate = /License/.test(m.getName());
    m.setBaseColorFactor(plate ? [0.75, 0.75, 0.72, 1] : [0.012, 0.012, 0.012, 1]);
  }
  if (!m.getName()) m.setName('Black trim');
}

const scene = root.listScenes()[0];
const multiply = (a, b) => {
  const o = Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return o;
};
const inverseRigid = (m) => {
  const o = Array(16).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[c * 4 + r] = m[r * 4 + c];
  for (let r = 0; r < 3; r++) {
    o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
  }
  o[15] = 1;
  return o;
};
// glTF cars face +z; the game drives towards -z.
const TURN = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
const WHEEL = /^Wheel(Front|Rear)[LR]$/;
const STEERING = 'InteriorSteeringCylinder';
const parts = root.listNodes().filter((n) => n.getMesh());
const world = new Map(parts.map((n) => [n, multiply(TURN, n.getWorldMatrix())]));
const frames = {};
const original = {};
for (const n of root.listNodes()) {
  if (WHEEL.test(n.getName()) || n.getName() === STEERING) {
    original[n.getName()] = n.getWorldMatrix();
    frames[n.getName()] = multiply(TURN, n.getWorldMatrix());
  }
}

const groups = {};
const extras = {};
const addTo = (name, node, matrix) => {
  if (!groups[name]) {
    groups[name] = doc.createNode(name);
    scene.addChild(groups[name]);
  }
  const mesh = node.getMesh().clone();
  for (const p of mesh.listPrimitives()) {
    const own = p.clone();
    for (const s of own.listSemantics()) own.setAttribute(s, own.getAttribute(s).clone());
    if (own.getIndices()) own.setIndices(own.getIndices().clone());
    mesh.swap(p, own);
  }
  transformMesh(mesh, matrix);
  groups[name].addChild(doc.createNode().setMesh(mesh));
};
const groupOf = (name) => {
  if (/SteeringDash$/.test(name)) return 'dash-display';
  if (/Headlights$/.test(name)) return 'headlights';
  if (/Taillights$/.test(name)) return 'taillights';
  if (/Turnsignals/.test(name)) return 'signals';
  if (/Windshield$|Rearwindow$|Window(sRearSides)?$/.test(name)) return 'glass';
  if (/Mirror$/.test(name)) return 'mirrors';
  if (/Wipers$/.test(name)) return 'wipers';
  return /Interior|Cage/.test(name) ? 'interior' : 'body';
};
for (const n of parts) {
  const name = n.getName() || n.getParentNode()?.getName() || '';
  const path = [];
  for (let q = n; q; q = q.getParentNode()) path.push(q.getName());
  const matrix = world.get(n);
  const wheel = path.find((p) => WHEEL.test(p));
  if (wheel) {
    const [x, y, z] = frames[wheel].slice(12, 15);
    const group = `wheel-${/Front/.test(wheel) ? 'front' : 'rear'}-${x < 0 ? 'left' : 'right'}`;
    // The front wheels are modelled at full lock; in their own frame all wheels stand straight.
    const straight = multiply(TURN, multiply(inverseRigid(original[wheel]), n.getWorldMatrix()));
    extras[group] = extras[`${group}-caliper`] = { hub: [x, y, z] };
    addTo(/Pad/.test(name) ? `${group}-caliper` : group, n, straight);
  } else if (path.includes(STEERING)) {
    extras['steering-wheel'] = { matrix: frames[STEERING].map((v) => +v.toFixed(4)) };
    addTo('steering-wheel', n, multiply(inverseRigid(frames[STEERING]), matrix));
  } else addTo(groupOf(name), n, matrix);
}
const keep = new Set(Object.values(groups));
for (const n of root.listNodes()) {
  if (!keep.has(n) && !keep.has(n.getParentNode())) n.dispose();
}

await doc.transform(prune(), join({ keepNamed: false }), weld());
const share = (name) => {
  if (name === 'wipers') return { ratio: 0.08, error: 0.02 };
  if (/caliper/.test(name)) return { ratio: 0.12, error: 0.003 };
  return /^wheel-/.test(name) ? { ratio: 0.55, error: 0.003 } : null;
};
for (const [name, group] of Object.entries(groups)) {
  const o = share(name);
  if (!o) continue;
  for (const child of group.listChildren()) {
    for (const p of child.getMesh().listPrimitives()) {
      simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ...o });
    }
  }
}
await doc.transform(
  dedup(),
  prune({ keepAttributes: false }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 86 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
for (const [name, value] of Object.entries(extras)) groups[name].setExtras(value);
root.getAsset().copyright =
  'CC BY 4.0, (c) 2024 Darmstadt Graphics Group GmbH, model and textures by Eric Chadwick. ' +
  'Changed for PCM Racing: logos removed, turned, parts joined and simplified';
await io.write(target, doc);
