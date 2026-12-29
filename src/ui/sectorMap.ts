import {
  SECTOR_SIZE,
  parseSectorId,
  sectorOrigin,
  type SectorCoord,
  type SectorId,
} from '../world/sectorGrid';
import type { SectorState } from '../world/sectorStreamer';

const COLORS: Record<SectorState, string> = {
  loading: '#5b7fa6',
  loaded: '#8fb4d9',
  active: '#6aa56f',
  retrying: '#ffb454',
  failed: '#d9604f',
};

export interface SectorMapState {
  sectors: { coord: SectorCoord; state: SectorState }[];
  x: number;
  z: number;
  heading: number;
  loadRadius: number;
  unloadRadius: number;
}

/** Live plan view of streaming, centred on the focus point with north up. */
export class SectorMap {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly known: SectorCoord[];

  constructor(ids: Iterable<SectorId>) {
    this.canvas.width = 528;
    this.canvas.height = 400;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Map of loaded world sectors');
    this.ctx = this.canvas.getContext('2d');
    this.known = [...ids].map(parseSectorId);
  }

  draw(s: SectorMapState): void {
    const { ctx } = this;
    if (!ctx) return;
    const { width, height } = this.canvas;
    const scale = height / (s.unloadRadius * 2.35);
    ctx.fillStyle = '#0b0d0f';
    ctx.fillRect(0, 0, width, height);
    const cell = (c: SectorCoord, color: string) => {
      const o = sectorOrigin(c);
      const size = SECTOR_SIZE * scale - 1.5;
      ctx.fillStyle = color;
      ctx.fillRect(width / 2 + (o.x - s.x) * scale, height / 2 + (o.z - s.z) * scale, size, size);
    };
    this.known.forEach((c) => cell(c, '#23292e'));
    s.sectors.forEach(({ coord, state }) => cell(coord, COLORS[state]));

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgb(255 255 255 / 55%)';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, s.loadRadius * scale, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = 'rgb(255 255 255 / 25%)';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, s.unloadRadius * scale, 0, 2 * Math.PI);
    ctx.stroke();

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(s.heading);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(-7, 8);
    ctx.fill();
    ctx.restore();
  }
}
