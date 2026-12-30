import {
  MAP_KINDS,
  type MapKind,
  type Navigator,
  type Place,
  type Route,
} from '../navigation/roadMap';
import { h } from './dom';

/** Colour and width in pixels of each kind, and the scale from which it is shown. */
const LOOK: Record<MapKind, { color: string; width: number; from: number }> = {
  expressway: { color: '#e08a3c', width: 3, from: 0 },
  ramp: { color: '#c9853f', width: 1.8, from: 0.03 },
  trunk: { color: '#e6e1d4', width: 2.4, from: 0 },
  primary: { color: '#e6e1d4', width: 2.2, from: 0 },
  secondary: { color: '#c4c3bc', width: 1.8, from: 0 },
  tertiary: { color: '#9da09e', width: 1.4, from: 0.04 },
  link: { color: '#9da09e', width: 1.1, from: 0.09 },
  local: { color: '#5e6569', width: 0.9, from: 0.09 },
};
const ORDER: MapKind[] = ['local', 'link', 'tertiary', 'secondary', 'primary', 'trunk', 'ramp', 'expressway']; // prettier-ignore

export interface MapState {
  x: number;
  z: number;
  heading: number;
  goal: Place | null;
  route: Route | null;
}
interface Frame {
  /** World position in the middle, and pixels for each metre. */
  x: number;
  z: number;
  scale: number;
  width: number;
  height: number;
}

/** Draws the network into a canvas. Links are kept as paths by kind, so moving about is cheap. */
export class RoadPainter {
  private readonly paths = new Map<MapKind, Path2D>();
  private readonly closed = new Path2D();

  constructor(readonly nav: Navigator) {
    for (const k of MAP_KINDS) this.paths.set(k, new Path2D());
    for (const [, , , kind, , , line] of nav.map.links) trace(this.paths.get(MAP_KINDS[kind])!, line); // prettier-ignore
    for (const line of nav.map.closed) trace(this.closed, line);
  }

  draw(ctx: CanvasRenderingContext2D, f: Frame, s: MapState, full: boolean): void {
    const { width, height, scale } = f;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14191c';
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, width / 2 - f.x * scale, height / 2 - f.z * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const grow = Math.max(1, Math.min(3.4, scale * 9));
    if (full && scale > 0.05) {
      ctx.strokeStyle = '#a34a42';
      ctx.lineWidth = 1.2 / scale;
      ctx.setLineDash([5 / scale, 4 / scale]);
      ctx.stroke(this.closed);
      ctx.setLineDash([]);
    }
    for (const k of ORDER) {
      const look = LOOK[k];
      if (scale < look.from) continue;
      ctx.strokeStyle = look.color;
      ctx.lineWidth = (look.width * grow) / scale;
      ctx.stroke(this.paths.get(k)!);
    }
    if (s.route) {
      const p = new Path2D();
      s.route.steps.forEach(({ link, forward }, i) => {
        const line = this.nav.map.links[link][6];
        // The first and the last link are driven in part only.
        const from = i === 0 ? { x: s.x, z: s.z } : null;
        const to = i === s.route!.steps.length - 1 ? s.goal : null;
        trace(p, partOf(line, forward, from, to));
      });
      ctx.strokeStyle = '#3aa0ff';
      ctx.lineWidth = Math.max(4, 3 * grow) / scale;
      ctx.stroke(p);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const at = (x: number, z: number) => [width / 2 + (x - f.x) * scale, height / 2 + (z - f.z) * scale] as const; // prettier-ignore
    if (full && scale > 0.09) {
      ctx.fillStyle = '#54c98a';
      const { signals } = this.nav.map;
      for (let i = 0; i < signals.length; i += 2) {
        const [x, y] = at(signals[i], signals[i + 1]);
        if (x < 0 || y < 0 || x > width || y > height) continue;
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }
    }
    if (full && scale > 0.055) this.label(ctx, f, at);
    if (s.goal) {
      const [x, y] = at(s.goal.x, s.goal.z);
      ctx.fillStyle = '#ff5a4d';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    const [x, y] = at(s.x, s.z);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.heading);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#14191c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Names of larger roads, each once in the part that is shown, where they do not cover others. */
  private label(
    ctx: CanvasRenderingContext2D,
    f: Frame,
    at: (x: number, z: number) => readonly [number, number],
  ): void {
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const best = new Map<number, { d: number; x: number; y: number }>();
    const least = f.scale > 0.3 ? 7 : f.scale > 0.12 ? 5 : 4;
    for (const [, , , kind, name, metres, line] of this.nav.map.links) {
      if (!name || kind > least || kind === 1 || metres * f.scale < 26) continue;
      const m = Math.floor(line.length / 4) * 2;
      const [x, y] = at(line[m], line[m + 1]);
      if (x < 60 || y < 20 || x > f.width - 60 || y > f.height - 20) continue;
      const d = Math.hypot(x - f.width / 2, y - f.height / 2);
      const old = best.get(name);
      if (!old || d < old.d) best.set(name, { d, x, y });
    }
    const taken: [number, number, number][] = [];
    for (const [name, { x, y }] of [...best].sort((a, b) => a[1].d - b[1].d)) {
      const text = this.nav.map.names[name];
      const w = ctx.measureText(text).width / 2 + 6;
      if (taken.some(([tx, ty, tw]) => Math.abs(tx - x) < tw + w && Math.abs(ty - y) < 17))
        continue;
      taken.push([x, y, w]);
      ctx.strokeStyle = 'rgb(20 25 28 / 90%)';
      ctx.lineWidth = 4;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = '#f4f1ea';
      ctx.fillText(text, x, y);
      if (taken.length > 60) break;
    }
  }
}

function trace(p: Path2D, line: readonly number[]): void {
  p.moveTo(line[0], line[1]);
  for (let i = 2; i < line.length; i += 2) p.lineTo(line[i], line[i + 1]);
}

/** A line cut to the part between two places on it. */
export function partOf(
  line: readonly number[],
  forward: boolean,
  from: { x: number; z: number } | null,
  to: { x: number; z: number } | null,
): number[] {
  const pts: number[][] = [];
  for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
  if (!forward) pts.reverse();
  /** Index of the stretch nearest to a place. */
  const stretch = (p: { x: number; z: number }) => {
    let best = { d: Infinity, i: 0 };
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [dx, dz] = [pts[i][0] - ax, pts[i][1] - az];
      const t = Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1))); // prettier-ignore
      const d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t);
      if (d < best.d) best = { d, i };
    }
    return best.i;
  };
  let out = pts;
  if (to) out = [...out.slice(0, stretch(to)), [to.x, to.z]];
  if (from) {
    const i = Math.min(stretch(from), out.length - 1);
    out = [[from.x, from.z], ...out.slice(Math.max(1, i))];
  }
  return (out.length > 1 ? out : [out[0], out[0]]).flat();
}

/** Full-screen map: drag, zoom, choose a goal by a click or by the name of a road. */
export class RoadMapView {
  readonly root = h('div', { class: 'road-map', hidden: true });
  private readonly canvas = document.createElement('canvas');
  private readonly info = h('p', { class: 'road-map-info', role: 'status' });
  private readonly names = h('datalist', { id: 'road-names' });
  private readonly search = h('input', { type: 'search', placeholder: 'Name of a road', 'aria-label': 'Go to a road by its name' }) as HTMLInputElement; // prettier-ignore
  private painter: RoadPainter | null = null;
  private view = { x: 0, z: 0, scale: 0.12 };
  private state: MapState = { x: 0, z: 0, heading: 0, goal: null, route: null };
  private drag: { x: number; y: number; moved: boolean } | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: {
      goal(place: Place | null): void;
      close(): void;
    },
  ) {
    const go = h('button', { type: 'button', onclick: () => this.find() }, 'Go there');
    const clear = h('button', { type: 'button', onclick: () => actions.goal(null) }, 'Clear route'); // prettier-ignore
    const close = h('button', { type: 'button', onclick: () => actions.close() }, 'Close (N)');
    const zoom = (k: number) => () => this.zoom(k, this.canvas.width / 2, this.canvas.height / 2);
    const nearer = h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: zoom(1.6) }, '+'); // prettier-ignore
    const further = h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: zoom(1 / 1.6) }, '−'); // prettier-ignore
    const legend = h(
      'div',
      { class: 'road-map-legend' },
      ...([['#e08a3c', 'Expressway'], ['#e6e1d4', 'Main road'], ['#5e6569', 'Side street'], ['#a34a42', 'On the map, but closed here'], ['#54c98a', 'Traffic lights'], ['#3aa0ff', 'Your route']] as const).map(([c, t]) =>
        h('span', {}, h('i', { style: `background:${c}` }), t),
      ),
    ); // prettier-ignore
    this.search.setAttribute('list', 'road-names');
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Map of the road network');
    this.root.append(
      this.canvas,
      h('div', { class: 'road-map-bar' }, this.search, this.names, go, clear, nearer, further, close), // prettier-ignore
      this.info,
      legend,
      h('p', { class: 'road-map-credit' }, '© OpenStreetMap contributors, ODbL. Not for navigation.'), // prettier-ignore
    );
    parent.append(this.root);
    this.listen();
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  show(nav: Navigator, state: MapState): void {
    if (this.painter?.nav !== nav) {
      this.painter = new RoadPainter(nav);
      const names = [...new Set(nav.map.links.filter((l) => l[3] !== 7).map((l) => nav.map.names[l[4]]))]; // prettier-ignore
      this.names.replaceChildren(
        ...names.filter(Boolean).sort().map((n) => h('option', { value: n })), // prettier-ignore
      );
    }
    this.root.hidden = false;
    this.view = { x: state.x, z: state.z, scale: this.view.scale };
    this.resize();
    this.update(state);
  }

  hide(): void {
    this.root.hidden = true;
  }

  say(text: string): void {
    this.info.textContent = text;
  }

  update(state: MapState): void {
    this.state = state;
    const nav = this.painter?.nav;
    if (nav) {
      const here = nav.locate(state.x, state.z, state.heading, 120);
      const road = here ? nav.nameOf(here.link) || 'a road without a name' : 'no mapped road';
      const { route } = state;
      this.say(
        route
          ? `You are on ${road}. Route: ${(route.metres / 1000).toFixed(1)} km, about ${Math.max(1, Math.round(route.seconds / 60))} minutes.`
          : state.goal
            ? `You are on ${road}. No way leads there from here.`
            : `You are on ${road}. Click on a road to find the way to it.`,
      );
    }
    this.draw();
  }

  resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !this.painter) return;
    const { width, height } = this.canvas;
    this.painter.draw(ctx, { ...this.view, width, height }, this.state, true);
  }

  private find(): void {
    const nav = this.painter?.nav;
    const wanted = this.search.value.trim().toLowerCase();
    if (!nav || !wanted) return;
    let best: { d: number; place: Place } | null = null;
    nav.map.links.forEach((l, link) => {
      if (!nav.map.names[l[4]].toLowerCase().includes(wanted)) return;
      const m = Math.floor(l[6].length / 4) * 2;
      const [x, z] = [l[6][m], l[6][m + 1]];
      const d = Math.hypot(x - this.state.x, z - this.state.z);
      if (!best || d < best.d) best = { d, place: { link, along: l[5] / 2, away: 0, x, z } };
    });
    if (!best) {
      this.say(`No road called “${this.search.value}” in this world.`);
      return;
    }
    const { place } = best as { place: Place };
    this.view = { ...this.view, x: (place.x + this.state.x) / 2, z: (place.z + this.state.z) / 2 };
    this.actions.goal(place);
  }

  private zoom(by: number, px: number, py: number): void {
    const { x, z, scale } = this.view;
    const next = Math.min(1.2, Math.max(0.035, scale * by));
    const [dx, dy] = [px - this.canvas.width / 2, py - this.canvas.height / 2];
    this.view = {
      x: x + dx / scale - dx / next,
      z: z + dy / scale - dy / next,
      scale: next,
    };
    this.draw();
  }

  private listen(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      if (!d.moved && Math.hypot(dx, dy) < 5) return;
      d.moved = true;
      this.view.x -= dx / this.view.scale;
      this.view.z -= dy / this.view.scale;
      d.x = e.clientX;
      d.y = e.clientY;
      this.draw();
    });
    c.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved || !this.painter) return;
      const x = this.view.x + (e.clientX - c.width / 2) / this.view.scale;
      const z = this.view.z + (e.clientY - c.height / 2) / this.view.scale;
      const place = this.painter.nav.locate(x, z, undefined, 200);
      if (place) this.actions.goal(place);
      else this.say('There is no open road at that place.');
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false }); // prettier-ignore
    this.search.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.find();
      if (e.key === 'Escape') this.actions.close();
    });
  }
}

/** Small map in the corner while driving. North is up. */
export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private painter: RoadPainter | null = null;

  constructor() {
    this.canvas.width = 220;
    this.canvas.height = 220;
    this.canvas.className = 'mini-map';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.hidden = true;
  }

  draw(nav: Navigator, state: MapState): void {
    if (this.painter?.nav !== nav) this.painter = new RoadPainter(nav);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.canvas.hidden = false;
    const { width, height } = this.canvas;
    this.painter.draw(ctx, { x: state.x, z: state.z, scale: 0.2, width, height }, state, false);
  }
}
