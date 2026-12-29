import type { CameraMode } from '../camera/rigs';
import { isOverBudget, type BudgetKey } from '../core/performance';
import type { AppSnapshot } from '../app';
import type { WorldManifest } from '../world/worldFormat';
import { SectorMap } from './sectorMap';

export interface DebugPanelActions {
  spawn(name: string): void;
  vehicle(id: string): void;
  camera(mode: CameraMode): void;
  /** Hours after midnight, Bangkok time. */
  time(hours: number): void;
}

/** What is known about the place where the vehicle is. */
export interface EvidenceHere {
  road: string;
  station: string;
  lanes: string;
  height: string;
  line: string;
  /** Assumptions behind these values. */
  assumptions: string;
}

const MB = 1024 * 1024;
const megabytes = (bytes: number | null) =>
  bytes === null ? 'not available' : `${(bytes / MB).toFixed(1)} MB`;
const ms = (v: number | null) => (v === null ? 'not available' : `${v.toFixed(2)} ms`);

/** Developer overlay: live engine state, compared with the performance budgets. */
export class DebugPanel {
  private readonly panel = document.createElement('aside');
  private readonly root = document.createElement('div');
  private readonly cells = new Map<string, HTMLTableCellElement>();
  private readonly map: SectorMap;
  private readonly cameraSelect: HTMLSelectElement;
  private readonly timeInput: HTMLInputElement;

  constructor(
    root: HTMLElement,
    manifest: WorldManifest,
    vehicles: { id: string; name: string }[],
    actions: DebugPanelActions,
    initial: { vehicle: string; hours: number },
  ) {
    this.map = new SectorMap(manifest.sectors.map((s) => s.id));
    this.panel.className = 'panel';
    this.panel.setAttribute('aria-label', 'Debug information');

    this.section('Performance', [
      'Frame rate',
      'Frame p95',
      'CPU frame',
      'Physics / stream / draw',
      'GPU frame',
      'Draw calls',
      'Triangles',
      'GPU memory',
      'JS heap',
    ]);
    this.section('World', ['Position', 'Lat, lon', 'Elevation', 'Road', 'Origin shifts']);
    if (manifest.evidence) {
      this.section('Evidence here', [
        'Road record',
        'Station',
        'Lanes',
        'Height',
        'Line',
        'Assumptions',
      ]);
    }
    this.section('Streaming', ['Sectors', 'Sector data', 'Cache', 'Last load', 'Last error']);
    this.panel.append(this.map.canvas);
    this.section('Vehicle', [
      'Model',
      'Engine',
      'Acceleration',
      'Tyre loads',
      'Tyre slip',
      'Surface',
      'Traffic',
    ]);
    this.section('System', ['Backend', 'Depth buffer', 'Physics dropped']);

    this.select(
      'Go to',
      manifest.spawns.map((s) => [s.name, s.name]),
      actions.spawn,
    );
    this.select(
      'Vehicle',
      vehicles.map((v) => [v.id, v.name]),
      actions.vehicle,
    ).value = initial.vehicle;
    this.cameraSelect = this.select(
      'Camera',
      [
        ['chase', 'Third person'],
        ['cockpit', 'Driver eye point'],
        ['hood', 'Bonnet'],
        ['free', 'Free (debug)'],
      ],
      (mode) => actions.camera(mode as CameraMode),
    );
    this.timeInput = document.createElement('input');
    this.timeInput.type = 'range';
    this.timeInput.min = '0';
    this.timeInput.max = '23.75';
    this.timeInput.step = '0.25';
    this.timeInput.value = String(initial.hours);
    // Rebuilding the environment map is slow, so wait until the slider is released.
    this.timeInput.addEventListener('change', () => {
      actions.time(Number(this.timeInput.value));
      this.timeInput.blur();
    });
    this.labelled('Time of day', this.timeInput);

    const notice = document.createElement('div');
    notice.className = 'notice';
    const title = document.createElement('strong');
    title.textContent = manifest.title;
    notice.append(title, manifest.notice, ...manifest.attribution.map((a) => ` ${a}`));

    this.root.append(this.panel, notice);
    root.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }

  update(s: AppSnapshot): void {
    const v = s.vehicle;
    const gear = v.gear < 0 ? 'R' : v.gear === 0 ? 'N' : `D${v.gear}`;
    if (this.cameraSelect.value !== s.camera) this.cameraSelect.value = s.camera;
    if (!this.visible) return;

    const p = s.performance;
    this.set('Frame rate', `${p.fps.toFixed(0)} fps`, 'frameMs', 1000 / p.fps);
    this.set('Frame p95', ms(p.frameP95Ms), 'frameMs', p.frameP95Ms);
    this.set('CPU frame', ms(p.cpuMs), 'cpuFrameMs', p.cpuMs);
    this.set(
      'Physics / stream / draw',
      `${p.physicsMs.toFixed(2)} / ${p.streamingMs.toFixed(2)} / ${p.renderMs.toFixed(2)}`,
    );
    this.set('GPU frame', ms(s.render.gpuFrameMs), 'gpuFrameMs', s.render.gpuFrameMs);
    this.set('Draw calls', String(s.render.drawCalls), 'drawCalls', s.render.drawCalls);
    this.set('Triangles', s.render.triangles.toLocaleString('en'), 'triangles', s.render.triangles);
    this.set(
      'GPU memory',
      megabytes(s.render.gpuMemoryBytes),
      'gpuMemoryBytes',
      s.render.gpuMemoryBytes,
    );
    this.set('JS heap', megabytes(p.jsHeapBytes), 'jsHeapBytes', p.jsHeapBytes);

    const { x, y, z } = s.focus.position;
    this.set('Position', `${x.toFixed(1)}, ${z.toFixed(1)}`);
    this.set('Lat, lon', `${s.focus.geo.lat.toFixed(6)}, ${s.focus.geo.lon.toFixed(6)}`);
    this.set('Elevation', `${y.toFixed(2)} m`);
    this.set('Road', v.roadId ?? 'none');
    this.set('Origin shifts', String(s.render.originShifts));

    if (s.evidence) {
      this.set('Road record', s.evidence.road);
      this.set('Station', s.evidence.station);
      this.set('Lanes', s.evidence.lanes);
      this.set('Height', s.evidence.height);
      this.set('Line', s.evidence.line);
      this.set('Assumptions', s.evidence.assumptions);
    }
    this.set('Tyre slip', (v.wheels ?? []).map((x) => x.slip.toFixed(2)).join(' / ') || 'none');
    this.set('Traffic', `${s.traffic} vehicles`);

    const w = s.streaming;
    this.set(
      'Sectors',
      `${w.active} active, ${w.loading + w.waiting} pending${w.failed ? `, ${w.failed} failed` : ''}`,
    );
    const sectorBytes = w.activeBytes + w.cachedBytes;
    this.set('Sector data', megabytes(sectorBytes), 'sectorDataBytes', sectorBytes);
    this.set('Cache', `${w.cached} sectors`);
    this.set('Last load', ms(w.lastLoadMs), 'sectorLoadMs', w.lastLoadMs);
    this.set('Last error', w.lastError ?? 'none');
    this.map.draw({
      sectors: s.sectors,
      x,
      z,
      heading: s.focus.heading,
      loadRadius: s.streamingRadii.load,
      unloadRadius: s.streamingRadii.unload,
    });

    this.set('Model', s.physicsModel);
    this.set('Engine', `${gear}, ${Math.round(v.engineRpm)} rpm`);
    this.set(
      'Acceleration',
      `${v.longitudinalAcceleration.toFixed(1)} long, ${v.lateralAcceleration.toFixed(1)} lat m/s²`,
    );
    this.set('Tyre loads', v.wheelLoads.map((l) => (l / 1000).toFixed(1)).join(' / ') + ' kN');
    this.set('Surface', v.waitingForWorld ? 'waiting for sector' : (v.surface ?? 'airborne'));
    this.set('Backend', s.render.backend);
    this.set('Depth buffer', s.render.reversedDepth ? 'reversed' : 'standard');
    this.set('Physics dropped', `${s.droppedPhysicsSeconds.toFixed(2)} s`);
  }

  private set(name: string, value: string, budget?: BudgetKey, measured?: number | null): void {
    const cell = this.cells.get(name);
    if (!cell) return;
    if (cell.textContent !== value) cell.textContent = value;
    cell.className = budget && isOverBudget(budget, measured ?? null) ? 'over' : '';
  }

  private section(title: string, rows: string[]): void {
    const heading = document.createElement('h2');
    heading.textContent = title;
    const table = document.createElement('table');
    for (const name of rows) {
      const row = table.insertRow();
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = name;
      row.append(label);
      this.cells.set(name, row.insertCell());
    }
    this.panel.append(heading, table);
  }

  private select(
    label: string,
    options: [value: string, text: string][],
    onChange: (value: string) => void,
  ): HTMLSelectElement {
    const select = document.createElement('select');
    for (const [value, text] of options) select.add(new Option(text, value));
    select.addEventListener('change', () => {
      onChange(select.value);
      // Give the keyboard back to driving.
      select.blur();
    });
    this.labelled(label, select);
    return select;
  }

  private labelled(text: string, control: HTMLElement): void {
    const label = document.createElement('label');
    label.append(text, control);
    this.panel.append(label);
  }
}
