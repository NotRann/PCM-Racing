import './ui/style.css';
import { App } from './app';
import { showFatalError } from './ui/errorScreen';

declare global {
  interface Window {
    /** Automation hook for tests and profiling. Present in development or with ?debug-api. */
    __PCM__?: App;
  }
}

const DEFAULT_WORLD = 'engineering-test-01';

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
  try {
    app = await App.create(canvas, ui, {
      worldUrl: new URL(`${import.meta.env.BASE_URL}world/${DEFAULT_WORLD}`, location.href).href,
      forceWebGL: query.get('backend') === 'webgl',
      gpuTiming: query.has('profile'),
      onDeviceLost,
      vehicleId: query.get('vehicle'),
    });
    if (import.meta.env.DEV || query.has('debug-api')) window.__PCM__ = app;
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
