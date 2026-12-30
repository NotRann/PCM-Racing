import type { CameraMode } from '../camera/rigs';
import type { VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';
import { h } from './dom';
import { MiniMap } from './roadMapView';

const SVG = 'http://www.w3.org/2000/svg';
const START = -220;
const SWEEP = 260;

const point = (r: number, degrees: number): string => {
  const a = (degrees * Math.PI) / 180;
  return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`;
};
const arc = (r: number, from: number, to: number): string =>
  `M${point(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(r, to)}`;

function svg(tag: string, attributes: Record<string, string>, text?: string): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
}

/** Speed, revs and gear while driving, plus the road and short messages. */
export class Hud {
  readonly root = h('div', { class: 'hud', hidden: true });
  private readonly speed = h('div', { class: 'hud-speed' }, '0');
  private readonly gear = h('div', { class: 'hud-gear' }, 'D1');
  private readonly road = h('div', { class: 'hud-road' });
  private readonly message = h('div', { class: 'hud-message', role: 'status', hidden: true });
  readonly miniMap = new MiniMap();
  private readonly guide = h('div', { class: 'hud-guide', hidden: true });
  private readonly run = h('div', { class: 'hud-run', hidden: true });
  private readonly runTime = h('strong', {}, '0:00.000');
  private readonly runInfo = h('span', {}, '');
  private readonly count = h('div', { class: 'hud-count', role: 'status', hidden: true });
  private readonly dial = document.createElementNS(SVG, 'svg');
  private readonly needle = svg('path', { class: 'dial-value' });
  private readonly blinkers = [h('span', {}, '◀'), h('span', {}, '▶')];
  private limit = 0;
  private until = 0;

  constructor(parent: HTMLElement) {
    this.dial.setAttribute('viewBox', '0 0 200 170');
    this.dial.setAttribute('aria-hidden', 'true');
    const cluster = h('div', { class: 'hud-cluster' }, this.dial, h('div', { class: 'hud-digits' }, this.speed, h('div', { class: 'hud-unit' }, 'km/h'), this.gear)); // prettier-ignore
    this.blinkers.forEach((b) => (b.className = 'hud-blinker'));
    this.run.append(this.runTime, this.runInfo);
    this.root.append(this.miniMap.canvas, this.guide, this.run, this.count, this.road, this.message, h('div', { class: 'hud-side' }, this.blinkers[0], cluster, this.blinkers[1])); // prettier-ignore
    parent.append(this.root);
  }

  private drawDial(spec: VehicleSpec): void {
    this.limit = Math.ceil(spec.engine.redlineRpm / 1000) * 1000;
    const angle = (rpm: number) => START + (rpm / this.limit) * SWEEP;
    this.dial.replaceChildren(
      svg('path', { d: arc(88, START, START + SWEEP), class: 'dial-track' }),
      svg('path', { d: arc(88, angle(spec.engine.redlineRpm * 0.93), START + SWEEP), class: 'dial-red' }), // prettier-ignore
      this.needle,
    );
    for (let rpm = 0; rpm <= this.limit; rpm += 1000) {
      const a = angle(rpm);
      this.dial.append(
        svg('path', { d: `M${point(79, a)}L${point(74, a)}`, class: 'dial-tick' }),
        svg('text', { x: point(64, a).split(' ')[0], y: String(Number(point(64, a).split(' ')[1]) + 4), class: 'dial-text' }, String(rpm / 1000)), // prettier-ignore
      );
    }
  }

  setVehicle(spec: VehicleSpec): void {
    this.drawDial(spec);
  }

  /** Clock of a timed run, or null outside one. `count` is shown large before the start. */
  showRun(run: { time: string; info: string; count: string } | null): void {
    this.run.hidden = run === null;
    this.count.hidden = !run?.count;
    if (!run) return;
    this.runTime.textContent = run.time;
    if (this.runInfo.textContent !== run.info) this.runInfo.textContent = run.info;
    if (this.count.textContent !== run.count) this.count.textContent = run.count;
  }

  /** The next change of road on the way to the goal, or null. */
  showGuide(text: string | null): void {
    this.guide.hidden = text === null;
    if (text !== null && this.guide.textContent !== text) this.guide.textContent = text;
  }

  say(text: string, seconds = 4): void {
    this.message.textContent = text;
    this.message.hidden = false;
    this.until = performance.now() + seconds * 1000;
  }

  update(
    v: VehicleState,
    info: {
      road: string;
      indicator: number;
      manual: boolean;
      camera: CameraMode;
      instruments: boolean;
    },
  ): void {
    const text = (el: HTMLElement, value: string) => {
      if (el.textContent !== value) el.textContent = value;
    };
    // Inside a car with working instruments the drawn ones would be in the way.
    this.root.classList.toggle('hud-plain', info.camera === 'cockpit' && info.instruments);
    text(this.speed, String(Math.round(Math.abs(v.speed) * 3.6)));
    text(this.gear, v.gear < 0 ? 'R' : v.gear === 0 ? 'N' : `${info.manual ? 'M' : 'D'}${v.gear}`);
    text(this.road, info.road);
    this.road.hidden = info.road === '';
    const share = Math.min(1, Math.max(0.002, v.engineRpm / this.limit));
    this.needle.setAttribute('d', arc(88, START, START + share * SWEEP));
    const on = performance.now() % 700 < 350;
    this.blinkers[0].classList.toggle('on', info.indicator < 0 && on);
    this.blinkers[1].classList.toggle('on', info.indicator > 0 && on);
    if (!this.message.hidden && performance.now() > this.until) this.message.hidden = true;
  }
}
