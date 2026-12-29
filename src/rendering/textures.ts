import {
  CanvasTexture,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three/webgpu';
import { WALL_LAYERS } from './wallLayers';

/** All pictures are drawn or computed here at start-up; no photograph is used anywhere. */
export function tiled<T extends Texture>(texture: T, color = true, anisotropy = 8): T {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Repeatable random numbers, so the city looks the same at every start. */
export function randomSource(seed: number): () => number {
  let s = seed * 2654435761;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Smooth noise that repeats after `period` cells; result has `size`² values in 0-1. */
function layer(size: number, period: number, random: () => number): Float32Array {
  const grid = Float32Array.from({ length: period * period }, random);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * period;
    const y0 = Math.floor(v);
    const fy = v - y0;
    const wy = fy * fy * (3 - 2 * fy);
    const a = (y0 % period) * period;
    const b = ((y0 + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * period;
      const x0 = Math.floor(u);
      const fx = u - x0;
      const wx = fx * fx * (3 - 2 * fx);
      const x1 = (x0 + 1) % period;
      const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * wx;
      const low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * wx;
      out[y * size + x] = top + (low - top) * wy;
    }
  }
  return out;
}

function fractal(size: number, first: number, octaves: number, random: () => number): Float32Array {
  const out = new Float32Array(size * size);
  let weight = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const l = layer(size, first * 2 ** o, random);
    for (let i = 0; i < out.length; i++) out[i] += l[i] * weight;
    total += weight;
    weight *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Shortest distances to scattered points, for stones and cracks: nearest and second nearest. */
function cellular(size: number, cells: number, random: () => number): [Float32Array, Float32Array] {
  const px = Float32Array.from({ length: cells * cells }, random);
  const py = Float32Array.from({ length: cells * cells }, random);
  const near = new Float32Array(size * size);
  const second = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      const cx = Math.floor(u);
      const cy = Math.floor(v);
      let a = 9;
      let b = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells);
          const d = Math.hypot(cx + i + px[k] - u, cy + j + py[k] - v);
          if (d < a) {
            b = a;
            a = d;
          } else if (d < b) b = d;
        }
      }
      near[y * size + x] = a;
      second[y * size + x] = b;
    }
  }
  return [near, second];
}

function normalMap(height: Float32Array, size: number, strength: number): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = ((dx / l) * 0.5 + 0.5) * 255;
      data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  return tiled(new DataTexture(data, size, size, RGBAFormat), false);
}

const pack = (size: number, ...channels: Float32Array[]): DataTexture => {
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    channels.forEach((c, k) => (data[i * 4 + k] = Math.min(1, Math.max(0, c[i])) * 255));
  }
  return tiled(new DataTexture(data, size, size, RGBAFormat), false);
};

export interface SurfaceTextures {
  /** Red: stones, green: broad blotches, blue: cracks, alpha: medium noise. */
  asphalt: DataTexture;
  asphaltNormal: DataTexture;
  /** Red: grain, green: stains, blue: small holes, alpha: streaks along v. */
  concrete: DataTexture;
  concreteNormal: DataTexture;
}

export function createSurfaceTextures(): SurfaceTextures {
  const size = 512;
  const random = randomSource(11);
  const [near] = cellular(size, 96, random);
  const [c1, c2] = cellular(size, 7, random);
  const grain = fractal(size, 64, 3, random);
  const blotch = fractal(size, 3, 5, random);
  const medium = fractal(size, 12, 4, random);
  const stones = near.map((d, i) => 1 - Math.min(1, d * 1.15) * 0.8 - grain[i] * 0.2);
  const cracks = c1.map((d, i) => {
    const edge = c2[i] - d + (medium[i] - 0.5) * 0.3 + 0.03;
    return blotch[i] > 0.53 && edge < 0.011 ? 1 - Math.max(0, edge) / 0.011 : 0;
  });
  const relief = stones.map((v, i) => v * 0.8 + grain[i] * 0.4);
  const [holes] = cellular(size, 40, random);
  const pits = holes.map((d, i) => (d < 0.13 && medium[i] > 0.55 ? 1 : 0));
  const streak = layer(size, 32, random);
  const streaks = new Float32Array(size * size);
  // Averaging along v turns noise into runs of dirt.
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      let sum = 0;
      for (let k = 0; k < 12; k++) sum += streak[((y + k * 14) % size) * size + x];
      streaks[y * size + x] = sum / 12;
    }
  }
  return {
    asphalt: pack(size, stones, blotch, cracks, medium),
    asphaltNormal: normalMap(relief, size, 1.1),
    concrete: pack(size, grain, blotch, pits, streaks.map((v) => (v - 0.35) * 3.2)), // prettier-ignore
    concreteNormal: normalMap(grain.map((v, i) => v * 0.7 - pits[i] * 0.5), size, 1.1), // prettier-ignore
  };
}

export function canvas(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is unavailable');
  return { c, ctx };
}

export interface WallTextures {
  color: DataArrayTexture;
  /** Red: glass, green: may be lit at night, blue: ambient shadow. */
  mask: DataArrayTexture;
  dispose(): void;
}

export function createWallTextures(size: number): WallTextures {
  const n = WALL_LAYERS.length;
  const color = new Uint8Array(size * size * 4 * n);
  const mask = new Uint8Array(size * size * 4 * n);
  WALL_LAYERS.forEach((name, i) => {
    const a = canvas(size, size);
    const b = canvas(size, size);
    drawWall(name, a.ctx, b.ctx, size);
    // Rows go into the texture from the ground up; a canvas starts at the top.
    for (const [ctx, target] of [
      [a.ctx, color],
      [b.ctx, mask],
    ] as const) {
      const { data } = ctx.getImageData(0, 0, size, size);
      const row = size * 4;
      for (let y = 0; y < size; y++) {
        target.set(data.subarray((size - 1 - y) * row, (size - y) * row), i * size * row + y * row);
      }
    }
  });
  const make = (data: Uint8Array, srgb: boolean) =>
    tiled(new DataArrayTexture(data, size, size, n), srgb);
  const textures = { color: make(color, true), mask: make(mask, false) };
  return {
    ...textures,
    dispose() {
      textures.color.dispose();
      textures.mask.dispose();
    },
  };
}

type Ctx = CanvasRenderingContext2D;

/** Draws one wall tile: 4 bays by 4 storeys, bottom storey at the bottom of the canvas. */
function drawWall(name: (typeof WALL_LAYERS)[number], c: Ctx, m: Ctx, size: number): void {
  const random = randomSource(name.length * 97 + name.charCodeAt(0));
  const u = size / 12.8;
  const bay = 3.2 * u;
  const storey = size / 4;
  const fill = (ctx: Ctx, style: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = style;
    ctx.fillRect(x, y, w, h);
  };
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  fill(m, 'rgb(0,0,255)', 0, 0, size, size);
  const speckle = (amount: number, base: number) => {
    fill(c, grey(base), 0, 0, size, size);
    for (let i = 0; i < 1400; i++) {
      const v = base + (random() - 0.5) * amount;
      c.globalAlpha = 0.25;
      fill(c, grey(v), random() * size, random() * size, 2 + random() * 26, 2 + random() * 40);
    }
    c.globalAlpha = 1;
  };
  const shade = (x: number, y: number, w: number, h: number, amount: number) => {
    c.globalAlpha = amount;
    fill(c, '#000', x, y, w, h);
    c.globalAlpha = 1;
  };
  const glass = (x: number, y: number, w: number, h: number, lit = true) => {
    const v = 22 + random() * 26;
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgb(${v * 0.75},${v * 0.85},${v})`);
    g.addColorStop(1, `rgb(${v * 1.5},${v * 1.6},${v * 1.7})`);
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    if (random() < 0.45) {
      // Curtains.
      const k = 90 + random() * 90;
      c.globalAlpha = 0.5;
      fill(c, `rgb(${k},${k * 0.95},${k * 0.85})`, x, y, w * (0.25 + random() * 0.4), h);
      c.globalAlpha = 1;
    }
    fill(m, lit ? 'rgb(255,255,255)' : 'rgb(255,0,255)', x, y, w, h);
  };
  const frame = (x: number, y: number, w: number, h: number, panes: number, tone: number) => {
    c.strokeStyle = grey(tone);
    c.lineWidth = Math.max(1.5, 0.06 * u);
    c.strokeRect(x, y, w, h);
    for (let i = 1; i < panes; i++) fill(c, grey(tone), x + (w * i) / panes - 1, y, 2, h);
  };
  const unit = (x: number, y: number) => {
    // Air conditioner with its fan and stain below.
    shade(x + 0.1 * u, y + 0.55 * u, 0.6 * u, 0.9 * u, 0.12);
    fill(c, grey(188), x, y, 0.85 * u, 0.55 * u);
    fill(m, 'rgb(0,0,255)', x, y, 0.85 * u, 0.55 * u);
    c.fillStyle = grey(70);
    c.beginPath();
    c.arc(x + 0.32 * u, y + 0.28 * u, 0.2 * u, 0, 7);
    c.fill();
  };
  const each = (f: (x: number, y: number, i: number, j: number) => void) => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) f(i * bay, j * storey, i, j);
  };

  if (name === 'shop-plaster' || name === 'shop-grille') {
    speckle(26, 196);
    each((x, y) => {
      fill(c, grey(214), x, y + storey - 0.35 * u, bay, 0.3 * u);
      shade(x, y + storey - 0.05 * u, bay, 0.12 * u, 0.4);
      fill(c, grey(170), x, y, 0.22 * u, storey);
      const w = 2.1 * u;
      const h = 1.5 * u;
      const wx = x + 0.6 * u;
      const wy = y + 0.75 * u;
      glass(wx, wy, w, h);
      frame(wx, wy, w, h, 3, 120);
      shade(wx, wy, w, 0.16 * u, 0.5);
      if (name === 'shop-grille') {
        c.strokeStyle = grey(150);
        c.lineWidth = 1.2;
        for (let k = 0.15; k < 2.1; k += 0.16) {
          c.beginPath();
          c.moveTo(wx + k * u, wy - 0.1 * u);
          c.lineTo(wx + k * u, wy + h + 0.1 * u);
          c.stroke();
        }
        fill(c, grey(140), wx - 0.05 * u, wy + h * 0.5, w + 0.1 * u, 2);
      }
      if (random() < 0.5) unit(x + (0.5 + random() * 1.5) * u, wy + h + 0.12 * u);
      if (random() < 0.4) shade(x + random() * bay, y, 0.25 * u, storey, 0.09);
    });
  } else if (name === 'balcony') {
    speckle(16, 208);
    each((x, y) => {
      const wx = x + 0.3 * u;
      shade(wx, y + 0.35 * u, 2.6 * u, storey - 0.5 * u, 0.42);
      glass(wx + 0.25 * u, y + 0.75 * u, 1.55 * u, 2.1 * u);
      frame(wx + 0.25 * u, y + 0.75 * u, 1.55 * u, 2.1 * u, 2, 150);
      if (random() < 0.7) unit(wx + 1.75 * u, y + 0.65 * u);
      fill(c, grey(222), x + 0.2 * u, y + storey - 1.05 * u, 2.8 * u, 0.9 * u);
      fill(m, 'rgb(0,0,255)', x + 0.2 * u, y + storey - 1.05 * u, 2.8 * u, 0.9 * u);
      shade(x + 0.2 * u, y + storey - 0.17 * u, 2.8 * u, 0.12 * u, 0.4);
      if (random() < 0.35) {
        const h = Math.floor(random() * 360);
        fill(c, `hsl(${h},30%,45%)`, wx + random() * 1.4 * u, y + 1.3 * u, 0.5 * u, 0.8 * u);
      }
    });
  } else if (name === 'slab-block') {
    speckle(20, 188);
    each((x, y) => {
      for (const k of [0.35, 1.85]) {
        const wx = x + k * u;
        glass(wx, y + 0.85 * u, 1.05 * u, 1.35 * u);
        frame(wx, y + 0.85 * u, 1.05 * u, 1.35 * u, 2, 105);
        fill(c, grey(206), wx - 0.1 * u, y + 0.68 * u, 1.25 * u, 0.12 * u);
        shade(wx, y + 0.85 * u, 1.05 * u, 0.2 * u, 0.4);
        if (random() < 0.45) unit(wx + 0.1 * u, y + 2.3 * u);
      }
      fill(c, grey(160), x, y + storey - 3, bay, 3);
    });
  } else if (name === 'ribbon') {
    speckle(10, 204);
    each((x, y) => {
      glass(x, y + 0.85 * u, bay, 1.7 * u);
      fill(c, grey(70), x, y + 0.85 * u, 0.07 * u, 1.7 * u);
      fill(c, grey(70), x + bay / 2, y + 0.85 * u, 0.05 * u, 1.7 * u);
      shade(x, y + 0.85 * u, bay, 0.18 * u, 0.5);
    });
  } else if (name === 'curtain') {
    fill(c, grey(60), 0, 0, size, size);
    each((x, y) => {
      for (const k of [0, 1.6]) {
        glass(x + k * u + 2, y + 2, 1.6 * u - 4, 2.35 * u);
        glass(x + k * u + 2, y + 2.42 * u, 1.6 * u - 4, 0.8 * u, false);
        shade(x + k * u + 2, y + 2.42 * u, 1.6 * u - 4, 0.8 * u, 0.25);
      }
    });
  } else if (name === 'corrugated') {
    for (let x = 0; x < size; x += 0.2 * u) {
      const g = c.createLinearGradient(x, 0, x + 0.2 * u, 0);
      g.addColorStop(0, grey(150));
      g.addColorStop(0.5, grey(208));
      g.addColorStop(1, grey(150));
      c.fillStyle = g;
      c.fillRect(x, 0, 0.2 * u + 1, size);
    }
    for (let i = 0; i < 26; i++) {
      c.globalAlpha = 0.14;
      fill(c, '#6b3a1c', random() * size, random() * size, 0.3 * u, (0.6 + random() * 2.5) * u);
    }
    c.globalAlpha = 1;
  } else if (name === 'house') {
    speckle(22, 200);
    each((x, y, i) => {
      if (i % 2) return;
      glass(x + 0.9 * u, y + 0.9 * u, 1.4 * u, 1.25 * u);
      frame(x + 0.9 * u, y + 0.9 * u, 1.4 * u, 1.25 * u, 2, 225);
      shade(x + 0.7 * u, y + 0.72 * u, 1.8 * u, 0.2 * u, 0.35);
    });
  } else if (name === 'shopfront') {
    speckle(20, 176);
    each((x, y, i, j) => {
      const open = (i * 3 + j * 5) % 4;
      const top = y + 0.75 * u;
      const h = storey - 0.8 * u;
      if (open < 2) {
        // Roller shutter.
        for (let k = 0; k < h; k += 0.12 * u) {
          fill(c, grey(k % (0.24 * u) < 0.12 * u ? 158 : 134), x + 0.2 * u, top + k, 2.8 * u, 0.12 * u + 1); // prettier-ignore
        }
      } else {
        glass(x + 0.2 * u, top, 2.8 * u, h);
        for (let k = 0; k < 14; k++) {
          c.globalAlpha = 0.5;
          fill(c, `hsl(${random() * 360},45%,45%)`, x + (0.3 + random() * 2.3) * u, top + h * (0.35 + random() * 0.5), 0.3 * u, 0.24 * u); // prettier-ignore
        }
        c.globalAlpha = 1;
      }
      const hue = [205, 8, 45, 150, 28, 350][Math.floor(random() * 6)];
      fill(c, `hsl(${hue},55%,42%)`, x + 0.1 * u, y + 0.08 * u, 3 * u, 0.62 * u);
      fill(m, 'rgb(0,200,255)', x + 0.1 * u, y + 0.08 * u, 3 * u, 0.62 * u);
      for (let k = 0; k < 7; k++) {
        fill(c, '#ece8dc', x + (0.4 + k * 0.36) * u, y + 0.24 * u, (0.1 + random() * 0.2) * u, 0.28 * u); // prettier-ignore
      }
    });
  } else {
    speckle(34, 150);
    for (let i = 0; i < 40; i++) shade(random() * size, random() * size, 1.5 * u * random(), 1.5 * u * random(), 0.12); // prettier-ignore
  }
}

/** Leaves on a transparent ground, for crossed cards. */
export function createLeafTexture(kind: 'leaf' | 'frond'): CanvasTexture {
  const size = 256;
  const { c, ctx } = canvas(size, size);
  const random = randomSource(kind === 'leaf' ? 5 : 6);
  ctx.clearRect(0, 0, size, size);
  if (kind === 'leaf') {
    for (let i = 0; i < 420; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * size * 0.44;
      const x = size / 2 + Math.cos(a) * r;
      const y = size / 2 + Math.sin(a) * r;
      const light = 16 + random() * 20 + (1 - y / size) * 10;
      ctx.fillStyle = `hsl(${88 + random() * 30},${34 + random() * 22}%,${light}%)`;
      ctx.beginPath();
      ctx.ellipse(x, y, 4 + random() * 7, 2 + random() * 3.4, random() * Math.PI, 0, 7);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = '#5c6a2c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(size / 2, size);
    ctx.lineTo(size / 2, 4);
    ctx.stroke();
    for (let y = 12; y < size - 26; y += 5) {
      const w = size * 0.46 * Math.sin(((y + 26) / size) * 2.7);
      for (const side of [-1, 1]) {
        ctx.strokeStyle = `hsl(${82 + random() * 22},${36 + random() * 16}%,${18 + random() * 14}%)`;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(size / 2, y);
        ctx.quadraticCurveTo(size / 2 + side * w * 0.6, y - 4, size / 2 + side * w, y + 26);
        ctx.stroke();
      }
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Fine surface pictures made by tools/textures/make.py. */
export interface SurfaceMaps {
  asphalt: Texture;
  asphaltNormal: Texture;
  roadWear: Texture;
  concrete: Texture;
  concreteNormal: Texture;
  streaks: Texture;
}

export async function loadSurfaceMaps(baseUrl: string): Promise<SurfaceMaps> {
  const loader = new TextureLoader();
  const names = { asphalt: 'asphalt', asphaltNormal: 'asphalt-normal', roadWear: 'road-wear', concrete: 'concrete', concreteNormal: 'concrete-normal', streaks: 'streaks' }; // prettier-ignore
  const list = await Promise.all(
    Object.entries(names).map(async ([key, file]) => {
      const t = await loader.loadAsync(`${baseUrl}assets/textures/${file}.webp`);
      // The channels hold measurements, not colours.
      t.colorSpace = NoColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      return [key, t] as const;
    }),
  );
  return Object.fromEntries(list) as unknown as SurfaceMaps;
}
