import { BufferAttribute, BufferGeometry, CanvasTexture, SRGBColorSpace } from 'three/webgpu';
import { PROP_STRIDE, type Scenery } from '../world/worldFormat';
import { canvas, randomSource } from './textures';

/** All boards share one picture, so a sector needs one draw call for its signs. */
const SIZE = 2048;
type Rect = readonly [x: number, y: number, w: number, h: number];
const GANTRY = (i: number): Rect => [(i % 4) * 512, Math.floor(i / 4) * 256, 512, 256];
const POSTER = (i: number): Rect => [(i % 4) * 512, 768 + Math.floor(i / 4) * 256, 512, 256];
const SHOP = (i: number): Rect => [i * 170, 1280, 170, 384];
const NOTICE: Rect = [0, 1664, 1024, 256];

/** Invented businesses. Any likeness to a real one is accidental. */
const POSTERS = [
  ['MANGO MILE', 'chilled fruit tea', '#f0a020', '#5a2208'],
  ['บ้านริมทาง', 'Rim Thang Homes', '#e9e4d6', '#234a3a'],
  ['ZEPHYR AIR', 'cool every room', '#1f6fa8', '#eaf6ff'],
  ['ข้าวหอมทอง', 'Golden field rice', '#b51f24', '#ffe9a8'],
  ['NOKNOI', 'mobile 5G', '#5b2a86', '#f7e94a'],
  ['สบายดีคลินิก', 'Sabaidee dental', '#f4f7f8', '#0f7c86'],
  ['TUKTIK CARGO', 'same-day delivery', '#e8571e', '#fff4e6'],
  ['พื้นที่ให้เช่า', 'This space for rent', '#dadada', '#30343a'],
];
const SHOPS = [
  ['ยา', '#e6f3ea', '#0a7d3c'], ['ก๋วยเตี๋ยว', '#c4201d', '#ffe680'], ['ซ่อมมือถือ', '#1b57a6', '#ffffff'],
  ['ร้านทอง', '#a8130e', '#ffd23c'], ['กาแฟ', '#3a2416', '#f3e3c3'], ['ตัดผม', '#f2f2ee', '#1d2a63'],
  ['ซักรีด', '#2f9ec4', '#ffffff'], ['ยางรถ', '#f2c21a', '#1a1a1a'], ['คลินิก', '#ffffff', '#0b8c74'],
  ['อาหาร', '#d9540f', '#fff3d6'], ['ห้องเช่า', '#f6e24b', '#a01212'], ['ถ่ายเอกสาร', '#ece9f4', '#4b2b8a'],
]; // prettier-ignore

const FONT = '"Noto Sans Thai", "Leelawadee UI", Thonburi, Tahoma, "Loma", sans-serif';

export function createBoardTexture(signs: readonly (readonly string[])[]): CanvasTexture {
  const { c, ctx } = canvas(SIZE, SIZE);
  ctx.fillStyle = '#777';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.textBaseline = 'middle';
  const write = (text: string, x: number, y: number, size: number, width: number, weight = 700) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillText(text, x, y, width);
  };
  signs.slice(0, 12).forEach(([thai, english, extra, arrow], i) => {
    const [x, y, w, h] = GANTRY(i);
    ctx.fillStyle = '#0d4f8f';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#f2f4f6';
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 9, y + 9, w - 18, h - 18);
    ctx.fillStyle = '#f4f6f8';
    ctx.textAlign = 'left';
    write(thai, x + 30, y + 66, 56, 370);
    write(english, x + 30, y + 134, 46, 370);
    write(extra, x + 30, y + 196, 30, 370, 500);
    ctx.save();
    ctx.translate(x + 448, y + 128);
    ctx.rotate(arrow === 'left' ? -0.75 : 0);
    ctx.beginPath();
    for (const [px, py] of [[-9, 78], [-9, -22], [-34, -22], [0, -78], [34, -22], [9, -22], [9, 78]]) {
      ctx.lineTo(px, py);
    } // prettier-ignore
    ctx.fill();
    ctx.restore();
  });
  const random = randomSource(23);
  POSTERS.forEach(([name, line, paper, ink], i) => {
    const [x, y, w, h] = POSTER(i);
    ctx.fillStyle = paper;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x + 300 + random() * 170, y + 60 + random() * 140, 60 + random() * 90, 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = ink;
    ctx.fillRect(x, y + h - 16, w, 16);
    ctx.textAlign = 'left';
    write(name, x + 28, y + 104, 74, 450, 800);
    write(line, x + 30, y + 176, 36, 440, 500);
  });
  SHOPS.forEach(([name, paper, ink], i) => {
    const [x, y, w, h] = SHOP(i);
    ctx.fillStyle = paper;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    write(name, 0, 0, 84, h - 50, 800);
    ctx.restore();
  });
  {
    const [x, y, w, h] = NOTICE;
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    write('สุดเขตพื้นที่เกม', x + w / 2, y + 86, 92, w - 60);
    write('END OF GAME AREA', x + w / 2, y + 186, 78, w - 60);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Collects flat boards with their part of the shared picture. */
export class BoardBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly glow: number[] = [];
  private readonly indices: number[] = [];

  /** `heading` is the direction the board faces; `foot` is the middle of its lower edge. */
  add(
    rect: Rect,
    foot: readonly number[],
    heading: number,
    width: number,
    height: number,
    glow: number,
    twoSided = false,
  ): void {
    const n = [Math.sin(heading), 0, -Math.cos(heading)];
    // To the right for somebody who looks at the face.
    const r = [Math.cos(heading) * -1, 0, Math.sin(heading) * -1];
    const first = this.positions.length / 3;
    const [x, y, w, h] = rect;
    for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
      this.positions.push(foot[0] + r[0] * a * width, foot[1] + b * height, foot[2] + r[2] * a * width);
      this.normals.push(...n);
      this.uvs.push((x + 2 + (a + 0.5) * (w - 4)) / SIZE, 1 - (y + h - 2 - b * (h - 4)) / SIZE);
      this.glow.push(glow);
    } // prettier-ignore
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    if (twoSided) this.add(rect, foot, heading + Math.PI, width, height, glow);
  }

  build(): BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const g = new BufferGeometry();
    const set = (name: string, data: number[], size: number) =>
      g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    set('position', this.positions, 3);
    set('normal', this.normals, 3);
    set('uv', this.uvs, 2);
    set('glow', this.glow, 1);
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

/** Boards of a sector: direction signs, posters, shop signs and the notices at closed ends. */
export function sectorBoards(s: Scenery): BufferGeometry | null {
  const out = new BoardBuilder();
  const each = (kind: 'gantry' | 'billboard' | 'sign', f: (p: number[]) => void) => {
    const list = s.props[kind] ?? [];
    for (let i = 0; i < list.length; i += PROP_STRIDE) f(list.slice(i, i + PROP_STRIDE));
  };
  each('gantry', ([x, y, z, heading, width, variant]) => {
    // Boards hang over the left half and face the traffic.
    const o = -width * 0.18;
    const foot = [x + Math.cos(heading) * o - Math.sin(heading) * 0.3, y + 5.5, z + Math.sin(heading) * o + Math.cos(heading) * 0.3]; // prettier-ignore
    out.add(GANTRY(variant), foot, heading + Math.PI, 5.2, 2.6, 0.55);
  });
  each('billboard', ([x, y, z, heading, , variant]) => {
    for (const side of [0, 1]) {
      const h = heading + Math.PI * side + 0.18 * (side ? 1 : -1);
      const foot = [x + Math.sin(h) * 0.75, y, z - Math.cos(h) * 0.75];
      out.add(POSTER((variant + side * 3) % 8), foot, h, 13, 6.5, 1.1);
    }
  });
  each('sign', ([x, y, z, heading, size, variant]) => {
    // Hangs out from the wall, so it is seen along the street.
    const foot = [x + Math.sin(heading) * 0.55 * size, y, z - Math.cos(heading) * 0.55 * size];
    out.add(SHOP(variant), foot, heading + Math.PI / 2, 0.85 * size, 1.9 * size, 1.2, true);
  });
  for (const w of s.walls) {
    if (w.kind !== 'closure' || w.path.length !== 6) continue;
    const [ax, ay, az, bx, by, bz] = w.path;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 6) continue;
    const heading = Math.atan2(bz - az, bx - ax);
    const middle = [(ax + bx) / 2, (ay + by) / 2 + 1.45, (az + bz) / 2];
    out.add(NOTICE, middle, heading, 5.2, 1.3, 0.9, true);
  }
  return out.build();
}
