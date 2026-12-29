import './ui/style.css';
import { App } from './app';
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
  const asked = query.get('quality') ?? quality;
  const loading = document.createElement('p');
  loading.className = 'loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Building the city…';
  ui.append(loading);
  try {
    app = await App.create(canvas, ui, {
      worldUrl: new URL(`${import.meta.env.BASE_URL}world/${world}`, location.href).href,
      forceWebGL: query.get('backend') === 'webgl',
      gpuTiming: query.has('profile'),
      onDeviceLost,
      vehicleId: query.get('vehicle'),
      quality: asked in QUALITY ? (asked as QualityLevel) : automaticQuality(),
      baseUrl: new URL(import.meta.env.BASE_URL, location.href).href,
      // The engineering world has no menu entry; it opens straight on the road.
      autostart: query.has('drive') || world !== WORLDS[0],
    });
    if (import.meta.env.DEV || query.has('debug-api')) window.__PCM__ = app;
    loading.remove();
    app.start();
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
