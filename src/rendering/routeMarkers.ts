import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type Node,
  type Scene,
} from 'three/webgpu';
import { float, floor, mod, smoothstep, step, uniform, uv, vec3 } from 'three/tsl';
import type { Vec3 } from '../core/math';
import type { FloatingOrigin } from './floatingOrigin';

/** A gate across the road. `left` and `right` are metres from the position. */
export interface RouteGate {
  position: Vec3;
  heading: number;
  left: number;
  right: number;
  finish: boolean;
}

const NEXT = new Color(1, 0.42, 0.03);
const LATER = new Color(0.35, 0.4, 0.42);

/** Gates of a timed run: two posts, a band above and a curtain of light on the next one. */
export class RouteMarkers {
  private readonly root = new Group();
  private readonly gates: { group: Group; at: Vec3; light: Mesh; colour: { value: Color } }[] = [];
  private readonly owned: { dispose(): void }[] = [];

  constructor(private readonly scene: Scene) {
    scene.add(this.root);
  }

  show(gates: readonly RouteGate[]): void {
    this.clear();
    const post = new BoxGeometry(0.14, 5.6, 0.14);
    post.translate(0, 2.8, 0);
    const steel = new MeshStandardNodeMaterial({ color: 0x24282a, roughness: 0.6 });
    this.owned.push(post, steel);
    for (const g of gates) {
      const width = g.right - g.left;
      const middle = (g.left + g.right) / 2;
      const group = new Group();
      const colour = uniform(LATER.clone());
      const tone = colour as unknown as Node<'vec3'>;
      const band = new MeshBasicNodeMaterial({ side: DoubleSide });
      const p = uv();
      const cells = mod(floor(p.x.mul(width / 0.35)).add(floor(p.y.mul(2))), 2);
      band.colorNode = g.finish ? vec3(cells.mul(0.8).add(0.04)) : tone;
      const curtain = new MeshBasicNodeMaterial({
        side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
      }); // prettier-ignore
      // Bright at the kerbs and the ground, clear where one drives.
      const edge = smoothstep(0.42, 0.5, p.x.sub(0.5).abs());
      curtain.colorNode = tone.mul(edge.mul(0.8).add(float(0.1).mul(step(p.y, 0.5)))).mul(p.y.oneMinus().pow(2)); // prettier-ignore
      const top = new PlaneGeometry(width, 0.7);
      top.translate(middle, 5.25, 0);
      const wall = new PlaneGeometry(width, 3.2);
      wall.translate(middle, 1.6, 0);
      const light = new Mesh(wall, curtain);
      group.add(new Mesh(top, band), light);
      for (const x of [g.left, g.right]) {
        const m = new Mesh(post, steel);
        m.position.x = x;
        m.castShadow = true;
        group.add(m);
      }
      group.rotation.y = -g.heading;
      this.root.add(group);
      this.owned.push(band, curtain, top, wall);
      this.gates.push({ group, at: g.position, light, colour: colour as unknown as { value: Color } }); // prettier-ignore
    }
  }

  /** `next` is the number of the gate to drive to; gates behind it disappear. */
  update(next: number, origin: FloatingOrigin): void {
    this.gates.forEach((g, i) => {
      g.group.visible = i >= next;
      g.light.visible = i === next;
      g.colour.value.copy(i === next ? NEXT : LATER);
      g.group.position.set(...origin.toRender(g.at));
    });
  }

  clear(): void {
    this.root.clear();
    this.gates.length = 0;
    this.owned.splice(0).forEach((o) => o.dispose());
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.root);
  }
}
