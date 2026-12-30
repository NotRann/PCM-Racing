import './ui/style.css';
import { App } from './app';
import {
  benchmarkText,
  loadPlan,
  planFrom,
  savePlan,
  type BenchmarkPlan,
} from './gameplay/benchmark';
import { loadSettings } from './gameplay/settings';
import { QUALITY, type QualityLevel } from './rendering/quality';
import { showFatalError } from './ui/errorScreen';

declare global {
  /** Short commit id of this build. */
  const __BUILD__: string;
  interface Window {
    /** Automation hook for tests and profiling. Present in development or with ?debug-api. */
    __PCM__?: App;
  }
}

const WORLDS = ['bkk-ddm-01', 'engineering-test-01'];

/** Phones and integrated graphics get less; the player can choose otherwise in the settings. */
function automaticQuality(): QualityLevel {
  const cores = navigator.hardwareConcurrency || 4;
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch || cores <= 4) return 'low';
  return cores >= 12 ? 'high' : 'medium';
}

/** Measures the settings that are still open, one per page load, and shows the report at the end. */
async function benchmark(app: App, plan: BenchmarkPlan, ui: HTMLElement): Promise<void> {
  const note = document.createElement('p');
  note.className = 'loading';
  note.setAttribute('role', 'status');
  ui.append(note);
  const { quality, backend } = plan.configs[0];
  const total = plan.results.length + plan.configs.length;
  const timer = setInterval(() => {
    const p = app.benchmarkProgress;
    if (!p) return;
    note.textContent = `Benchmark ${plan.results.length + 1} of ${total}: ${quality}, ${backend}. ${p.title} (${Math.round(p.share * 100)} %). Leave this window in front.`;
  }, 500);
  const { backend: used } = app.graphics;
  // Without WebGPU there is nothing new to measure.
  const missing = backend === 'webgpu' && used !== 'WebGPU';
  const cases = missing ? [] : await app.runBenchmark(plan.runs, plan.seconds);
  clearInterval(timer);
  plan.configs.shift();
  plan.results.push({ quality, askedBackend: backend, runs: plan.runs, cases, ...app.graphics });
  if (plan.configs.length > 0) {
    savePlan(sessionStorage, plan);
    location.reload();
    return;
  }
  savePlan(sessionStorage, null);
  history.replaceState(null, '', location.pathname);
  note.remove();
  const about = {
    build: __BUILD__,
    browser: navigator.userAgent,
    threads: navigator.hardwareConcurrency ?? 'unknown',
    screen: `${screen.width} x ${screen.height} at ${devicePixelRatio}`,
  };
  app.showReport(benchmarkText(plan.results, about), { ...about, results: plan.results });
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('index.html is missing #view or #ui');
  const query = new URLSearchParams(location.search);
  let app: App | undefined;
  const onDeviceLost = (reason: string) => {
    app?.dispose();
    showFatalError(ui, 'The graphics device stopped', 'Reload the page to continue.', reason);
  };
  const world = WORLDS.find((w) => w === query.get('world')) ?? WORLDS[0];
  const { quality } = loadSettings();
  const plan = query.has('benchmark')
    ? (loadPlan(sessionStorage) ?? planFrom(query))
    : (savePlan(sessionStorage, null), null);
  const asked = plan?.configs[0]?.quality ?? query.get('quality') ?? quality;
  const loading = document.createElement('p');
  loading.className = 'loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Building the city…';
  ui.append(loading);
  try {
    app = await App.create(canvas, ui, {
      worldUrl: new URL(`${import.meta.env.BASE_URL}world/${world}`, location.href).href,
      forceWebGL: (plan?.configs[0]?.backend ?? query.get('backend')) === 'webgl',
      gpuTiming: query.has('profile'),
      onDeviceLost,
      vehicleId: plan ? 'double-cab-pickup' : query.get('vehicle'),
      quality: asked in QUALITY ? (asked as QualityLevel) : automaticQuality(),
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
      // The engineering world has no menu entry; it opens straight on the road.
      autostart: query.has('drive') || world !== WORLDS[0],
    });
    if (import.meta.env.DEV || query.has('debug-api')) window.__PCM__ = app;
    loading.remove();
    app.start();
    if (plan) await benchmark(app, plan, ui);
  } catch (error) {
    console.error(error);
    showFatalError(
      ui,
      'PCM Racing could not start',
      'It needs a browser with WebGPU or WebGL 2 and hardware acceleration turned on. If your browser has both, the world data may have failed to load; check your connection and reload.',
      error,
    );
  }
}

void main();
