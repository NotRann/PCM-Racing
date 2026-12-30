import { WEATHER_KINDS } from '../environment/weather';
import type { GameSettings } from '../gameplay/settings';
import type { WorldEvidence } from '../world/data/assumptions/world-evidence';
import type { WorldManifest } from '../world/worldFormat';
import type { VehicleSpec } from '../vehicles/spec';
import { bestRun, formatTime } from '../gameplay/timedRun';
import { h } from './dom';

export interface GameUiActions {
  start(): void;
  /** Begins a timed run by its id. */
  run(course: string): void;
  /** Measures how fast the game runs here and then shows the report. */
  speedTest(): void;
  /** Measures all settings one after the other; the page reloads in between. */
  benchmark(): void;
  /** Ends a timed run and leaves the vehicle where it is. */
  freeRoam(): void;
  resume(): void;
  menu(): void;
  change(settings: Partial<GameSettings>): void;
  /** Reloads the page, for settings that need new graphics resources. */
  reload(): void;
}

const browserStore = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

type Screen = 'main' | 'pause' | 'settings' | 'data' | 'credits' | 'report' | null;

const PAINTS: [name: string, color: string][] = [
  ['Garnet', '#8d1016'],
  ['Pearl', '#d9d7d0'],
  ['Graphite', '#2b2e31'],
  ['River blue', '#123a6b'],
  ['Jade', '#0f5a48'],
  ['Mango', '#c98a0c'],
];
const STATUS_TEXT: Record<string, string> = {
  VERIFIED: 'Verified',
  HIGH_CONFIDENCE: 'High confidence',
  ESTIMATED: 'Estimated',
  ASSUMED: 'Assumed',
  PLACEHOLDER: 'Placeholder',
  UNKNOWN: 'Unknown',
};
const clock = (hours: number) => {
  const m = Math.round(hours * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Menus. Every screen is ordinary HTML, so it works with a keyboard and a screen reader. */
export class GameUi {
  readonly root = h('div', { class: 'game-ui' });
  private readonly layer = h('div', { class: 'screen', hidden: true });
  private screen: Screen = null;
  private back: Screen = 'main';
  /** Timed run that is under way. */
  course: string | null = null;
  /** Text of the last speed test. */
  report = '';
  /** The same as data, for saving. */
  reportData: unknown = null;

  constructor(
    parent: HTMLElement,
    private readonly manifest: WorldManifest,
    private readonly evidence: WorldEvidence | null,
    private readonly vehicles: VehicleSpec[],
    private settings: GameSettings,
    private readonly actions: GameUiActions,
  ) {
    this.root.append(this.layer);
    parent.append(this.root);
  }

  get open(): Screen {
    return this.screen;
  }

  sync(settings: GameSettings): void {
    this.settings = settings;
  }

  show(screen: Screen): void {
    this.screen = screen;
    this.layer.hidden = screen === null;
    if (screen === null) {
      this.layer.replaceChildren();
      return;
    }
    if (screen === 'main' || screen === 'pause') this.back = screen;
    const content = {
      main: () => this.main(),
      pause: () => this.pause(),
      settings: () => this.settingsScreen(),
      data: () => this.data(),
      credits: () => this.credits(),
      report: () => this.speedReport(),
    }[screen]();
    this.layer.className = `screen screen-${screen}`;
    this.layer.replaceChildren(content);
    this.layer.querySelector<HTMLElement>('[data-first]')?.focus();
  }

  private set(change: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...change };
    this.actions.change(change);
  }

  private button(text: string, onClick: () => void, extra: Record<string, unknown> = {}) {
    return h('button', { type: 'button', onclick: onClick, ...extra }, text);
  }

  /** A row of radio buttons that looks like one control. */
  private choice<T extends string>(
    label: string,
    options: [T, string][],
    value: T,
    onPick: (v: T) => void,
  ): HTMLElement {
    const name = `c-${label.replace(/\W/g, '')}`;
    return h(
      'fieldset',
      { class: 'choice' },
      h('legend', {}, label),
      h(
        'div',
        {},
        ...options.map(([v, text]) =>
          h(
            'label',
            {},
            h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onPick(v) }),
            h('span', {}, text),
          ),
        ),
      ),
    ); // prettier-ignore
  }

  private slider(
    label: string,
    range: { min: number; max: number; step: number; value: number },
    text: (v: number) => string,
    onInput: (v: number) => void,
  ): HTMLElement {
    const out = h('output', {}, text(range.value));
    const input = h('input', {
      type: 'range',
      min: String(range.min),
      max: String(range.max),
      step: String(range.step),
      oninput: () => {
        out.textContent = text(Number(input.value));
        onInput(Number(input.value));
      },
    });
    input.value = String(range.value);
    return h('label', { class: 'slider' }, h('span', {}, label), input, out);
  }

  private main(): HTMLElement {
    const s = this.settings;
    const { spawns } = this.manifest;
    const chosen = spawns.some((p) => p.name === s.start) ? s.start : spawns[0].name;
    return h(
      'main',
      { class: 'menu' },
      h('h1', {}, 'PCM Racing'),
      h('p', { class: 'place' }, 'Bangkok, Din Daeng to Makkasan'),
      h('p', { class: 'hint' }, 'Early test build. Much of what you see is a stand-in.'),
      this.button('Start driving', this.actions.start, { class: 'primary', 'data-first': '' }),
      ...this.courses(),
      this.choice(
        'Start point',
        spawns.slice(0, 4).map((p) => [p.name, p.name]),
        chosen,
        (start) => this.set({ start }),
      ),
      this.choice(
        'Vehicle',
        this.vehicles.map((v) => [v.id, v.name]),
        s.vehicle,
        (vehicle) => this.set({ vehicle }),
      ),
      this.paints(),
      this.conditions(),
      h(
        'nav',
        {},
        this.button('Settings', () => this.show('settings')),
        this.button('Speed test', this.actions.speedTest),
        this.button('What is real here?', () => this.show('data')),
        this.button('Credits', () => this.show('credits')),
      ),
    );
  }

  private courses(): HTMLElement[] {
    return (this.manifest.courses ?? []).map((c) => {
      const best = bestRun(c.id, this.settings.vehicle, browserStore());
      return h(
        'section',
        { class: 'course' },
        this.button(`Timed run: ${c.title}`, () => this.actions.run(c.id)),
        h('p', { class: 'hint' }, best ? `Your best with this vehicle: ${formatTime(best.time)}. ` : '', c.notice), // prettier-ignore
      );
    });
  }

  private paints(): HTMLElement {
    return h(
      'fieldset',
      { class: 'choice paints' },
      h('legend', {}, 'Paint'),
      h(
        'div',
        {},
        ...PAINTS.map(([name, color]) =>
          h(
            'label',
            { title: name },
            h('input', {
              type: 'radio',
              name: 'paint',
              value: color,
              checked: color === this.settings.paint,
              'aria-label': name,
              onchange: () => this.set({ paint: color }),
            }),
            h('span', { style: `--paint:${color}` }),
          ),
        ),
      ),
    );
  }

  private conditions(): HTMLElement {
    const s = this.settings;
    const names = { clear: 'Clear', cloudy: 'Cloudy', overcast: 'Overcast', rain: 'Rain' };
    return h(
      'div',
      { class: 'conditions' },
      this.slider(
        'Time of day',
        { min: 0, max: 23.75, step: 0.25, value: s.hours },
        clock,
        (hours) => this.set({ hours }),
      ),
      this.choice(
        'Weather',
        WEATHER_KINDS.map((k) => [k, names[k]]),
        s.weather,
        (weather) => this.set({ weather }),
      ),
    );
  }

  private pause(): HTMLElement {
    return h(
      'main',
      { class: 'menu' },
      h('h1', {}, 'Paused'),
      this.button('Continue', this.actions.resume, { class: 'primary', 'data-first': '' }),
      ...(this.course
        ? [
            this.button('Restart the run', () => this.actions.run(this.course!)),
            this.button('End the run and drive freely', this.actions.freeRoam),
          ]
        : []),
      this.conditions(),
      h(
        'nav',
        {},
        this.button('Settings', () => this.show('settings')),
        this.button('What is real here?', () => this.show('data')),
        this.button('Main menu', this.actions.menu),
      ),
    );
  }

  private settingsScreen(): HTMLElement {
    const s = this.settings;
    const restart = h(
      'p',
      { class: 'hint', hidden: true },
      'The new graphics quality needs a reload. ',
      this.button('Reload now', this.actions.reload),
    );
    return h(
      'main',
      { class: 'menu wide' },
      h('h1', {}, 'Settings'),
      this.choice(
        'Graphics quality',
        [
          ['auto', 'Automatic'],
          ['low', 'Low'],
          ['medium', 'Medium'],
          ['high', 'High'],
        ],
        s.quality,
        (quality) => {
          this.set({ quality });
          restart.hidden = false;
        },
      ),
      restart,
      this.choice(
        'Traffic',
        [
          ['none', 'None'],
          ['light', 'Light'],
          ['normal', 'Normal'],
          ['dense', 'Dense'],
        ],
        s.traffic,
        (traffic) => this.set({ traffic }),
      ),
      this.choice(
        'Gearbox',
        [
          ['automatic', 'Automatic'],
          ['manual', 'Manual (Z down, X up)'],
        ],
        s.gearbox,
        (gearbox) => this.set({ gearbox }),
      ),
      this.choice(
        'Sound',
        [
          ['on', 'On'],
          ['off', 'Muted'],
        ],
        s.muted ? 'off' : 'on',
        (v) => this.set({ muted: v === 'off' }),
      ),
      ...(
        [
          ['volume', 'Master volume'],
          ['volumeEngine', 'Your car'],
          ['volumeEnvironment', 'City and weather'],
          ['volumeTraffic', 'Traffic'],
          ['volumeEffects', 'Effects'],
        ] as const
      ).map(([key, label]) =>
        this.slider(
          label,
          { min: 0, max: 1, step: 0.05, value: s[key] },
          (v) => `${Math.round(v * 100)} %`,
          (v) => this.set({ [key]: v }),
        ),
      ),
      this.slider(
        'Looking around',
        { min: 0.2, max: 3, step: 0.1, value: s.look },
        (v) => `${v.toFixed(1)}×`,
        (look) => this.set({ look }),
      ),
      this.slider(
        'Length of a day',
        { min: 0, max: 60, step: 2, value: s.dayMinutes },
        (v) => (v === 0 ? 'clock stands still' : `${v} min`),
        (dayMinutes) => this.set({ dayMinutes }),
      ),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: s.developer,
          onchange: (e: Event) => this.set({ developer: (e.target as HTMLInputElement).checked }),
        }),
        'Developer overlay (H)',
      ),
      this.keys(),
      this.button('Back', () => this.show(this.back), { class: 'primary', 'data-first': '' }),
    );
  }

  private keys(): HTMLElement {
    const rows: [string, string][] = [
      ['W S A D, arrows', 'Throttle, brake, steer'],
      ['Space', 'Handbrake'],
      ['N', 'Map: find a road and the way to it'],
      ['M', 'Sound on or off'],
      ['C', 'Camera: chase, cockpit, bonnet'],
      ['Mouse drag, wheel', 'Look around, distance'],
      ['Q  E', 'Indicators'],
      ['L', 'Headlights'],
      ['R', 'Back onto the road'],
      ['T', 'Turn round (a jump, not a turn that the road allows)'],
      ['Esc, P', 'Pause'],
    ];
    return h(
      'details',
      {},
      h('summary', {}, 'Keys'),
      h('dl', { class: 'key-list' }, ...rows.flatMap(([k, t]) => [h('dt', {}, k), h('dd', {}, t)])),
      h('p', {}, 'A controller with the standard layout works too: triggers, left stick, Y for the camera.'), // prettier-ignore
    );
  }

  private data(): HTMLElement {
    const e = this.evidence;
    const drivable = e?.roads.filter((r) => r.use === 'drivable') ?? [];
    const badge = (status: string) =>
      h('span', { class: `status status-${status.toLowerCase()}` }, STATUS_TEXT[status]);
    return h(
      'main',
      { class: 'menu wide' },
      h('h1', {}, 'What is real here?'),
      h('p', {}, this.manifest.notice),
      h(
        'p',
        {},
        'Nothing here was surveyed. Red and white barriers mark where the game ends or a connection was never confirmed; they are not real closures.',
      ),
      this.manifest.map &&
        h(
          'p',
          {},
          'The streets and expressways around the core follow OpenStreetMap: lines and connections as mapped (Estimated), lanes as mapped (Estimated) or a usual number (Placeholder), widths and heights by rule (Assumed). Traffic lights stand where the map has them; their timing is invented. The table shows the twelve roads of the core, which were studied one by one.',
        ),
      drivable.length > 0 &&
        h(
          'div',
          { class: 'scroll', tabindex: '0' },
          h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...['Road', 'Lanes', 'Line', 'Height'].map((t) => h('th', { scope: 'col' }, t)))), // prettier-ignore
            h(
              'tbody',
              {},
              ...drivable.map((r) =>
                h(
                  'tr',
                  {},
                  h('th', { scope: 'row' }, `${r.name} (${r.id.slice(-4)})`),
                  h(
                    'td',
                    {},
                    `${[...new Set(r.stretches.map((x) => x.lanes.value))].join(', ')} `,
                    badge(r.stretches[0].lanes.status),
                  ),
                  h('td', {}, badge(r.line.status)),
                  h('td', {}, badge(r.height.status)),
                ),
              ),
            ),
          ),
        ),
      e &&
        h(
          'details',
          {},
          h('summary', {}, `All ${e.assumptions.length} assumptions`),
          h(
            'ul',
            { class: 'assumptions' },
            ...e.assumptions.map(
              (a) =>
              h('li', {}, h('strong', {}, `${a.name}: ${a.value} ${a.unit}`), badge(a.status), h('br'), a.uncertainty), // prettier-ignore
            ),
          ),
        ),
      this.button('Back', () => this.show(this.back), { class: 'primary', 'data-first': '' }),
    );
  }

  private speedReport(): HTMLElement {
    const box = h('textarea', { readonly: true, rows: 10, 'aria-label': 'Result of the speed test' }); // prettier-ignore
    box.value = this.report;
    const note = h('p', { class: 'hint', role: 'status' }, 'Nothing is sent anywhere. Copy the text to share it.'); // prettier-ignore
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(this.report);
        note.textContent = 'Copied.';
      } catch {
        box.select();
        note.textContent = 'Select the text and copy it.';
      }
    };
    return h(
      'main',
      { class: 'menu wide' },
      h('h1', {}, this.reportData ? 'Benchmark' : 'Speed test'),
      box,
      note,
      this.button('Copy', () => void copy(), { class: 'primary', 'data-first': '' }),
      this.reportData ? this.button('Save as file', () => this.saveReport()) : null,
      this.reportData
        ? null
        : this.button('Full benchmark, about 15 minutes', this.actions.benchmark),
      this.button('Main menu', this.actions.menu),
    );
  }

  private saveReport(): void {
    const text = JSON.stringify(this.reportData, null, 2);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: 'pcm-racing-benchmark.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  private credits(): HTMLElement {
    return h(
      'main',
      { class: 'menu wide' },
      h('h1', {}, 'Credits'),
      h('p', {}, 'Map data ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap contributors'), ', ODbL 1.0.'), // prettier-ignore
      h(
        'p',
        {},
        'Concept coupé: “Car Concept” © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, ',
        h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, 'CC BY 4.0'),
        '. Changed: logos removed, parts joined and simplified.',
      ), // prettier-ignore
      h('p', {}, 'Drawn with three.js. The pickup, the vehicles in traffic, people, plants, surfaces, buildings, signs and sounds are the project’s own work and follow no real model or person. Sounds are computed, not recorded. Shops, posters, liveries and the buildings that fill empty plots are invented.'), // prettier-ignore
      this.button('Back', () => this.show(this.back), { class: 'primary', 'data-first': '' }),
    );
  }
}
