import { expect, test } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

/** The engineering world opens straight on the road and is small enough for software rendering. */
const URL = '/?debug-api&backend=webgl&quality=low&world=engineering-test-01&vehicle=compact-sedan';

test('production build starts, renders and labels the world as synthetic', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(URL);
  await waitForWorld(page);
  const s = await snapshot(page);
  expect(s.render.backend).toBe('WebGL 2');
  expect(s.render.drawCalls).toBeGreaterThan(5);
  expect(s.render.drawCalls).toBeLessThan(500);
  expect(s.vehicle.grounded).toBe(true);
  expect(s.vehicle.roadId).toBe('EX-N2');
  const picture = await measurePicture(page);
  expect(picture.colours).toBeGreaterThan(500);
  expect(picture.contrast).toBeGreaterThan(80);
  await page.keyboard.press('KeyH');
  await expect(page.locator('.notice')).toContainText('Not Bangkok');
  expectNoErrors();
});

test('keyboard drives the car and switches cameras', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(URL);
  await waitForWorld(page);
  const start = await snapshot(page);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__PCM__!.snapshot().vehicle.speed > 8);
  await page.keyboard.up('KeyW');
  const moved = await snapshot(page);
  expect(moved.vehicle.position.z).toBeLessThan(start.vehicle.position.z - 5);

  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__PCM__!.snapshot().vehicle.speed < 0.05);
  await page.keyboard.up('Space');

  await page.keyboard.press('KeyC');
  expect((await snapshot(page)).camera).toBe('cockpit');
  await page.keyboard.press('KeyC');
  expect((await snapshot(page)).camera).toBe('hood');
  // The free camera belongs to the developer overlay.
  await page.keyboard.press('KeyH');
  await page.keyboard.press('KeyC');
  expect((await snapshot(page)).camera).toBe('free');
  const before = (await snapshot(page)).focus.position;
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    (z) => Math.abs(window.__PCM__!.snapshot().focus.position.z - z) > 10,
    before.z,
  );
  await page.keyboard.up('KeyW');
  expectNoErrors();
});

test('streaming releases GPU memory: repeated trips do not accumulate', async ({ page }) => {
  // Hundreds of sector loads at software-rendering speed: allow more time and draw fewer pixels.
  test.slow();
  await page.setViewportSize({ width: 160, height: 90 });
  const expectNoErrors = watchForErrors(page);
  await page.goto(URL);
  await waitForWorld(page);
  const visit = async (name: string) => {
    await page.evaluate((n) => window.__PCM__!.teleport(window.__PCM__!.spawnPose(n)), name);
    await page.waitForFunction(() => {
      const s = window.__PCM__!.snapshot();
      return (
        s.vehicle.grounded &&
        s.streaming.loading + s.streaming.waiting + s.render.pendingBuilds === 0
      );
    });
  };
  const roundTrip = async () => {
    for (const name of ['North turnaround', 'Arterial', 'Expressway']) await visit(name);
    return snapshot(page);
  };
  // Shaders and lazily uploaded buffers settle during the first trips.
  await roundTrip();
  const baseline = await roundTrip();
  for (let i = 0; i < 5; i++) await roundTrip();
  const after = await roundTrip();
  expect(after.streaming.totalUnloads).toBeGreaterThan(baseline.streaming.totalUnloads + 50);
  expect(after.streaming.active).toBe(baseline.streaming.active);
  expect(after.render.geometries).toBeLessThanOrEqual(baseline.render.geometries + 2);
  expect(after.render.gpuMemoryBytes).toBeLessThan(baseline.render.gpuMemoryBytes * 1.05);
  console.log(
    `GPU ${(baseline.render.gpuMemoryBytes / 1048576).toFixed(1)} -> ${(after.render.gpuMemoryBytes / 1048576).toFixed(1)} MB, ` +
      `geometries ${baseline.render.geometries} -> ${after.render.geometries}, ` +
      `unloads ${after.streaming.totalUnloads}`,
  );
  expectNoErrors();
});

test('a teleport or vehicle change takes effect before the next frame', async ({ page }) => {
  await page.goto(URL);
  await waitForWorld(page);
  const result = await page.evaluate(() => {
    const app = window.__PCM__!;
    const pose = app.spawnPose('Arterial');
    app.teleport(pose);
    const moved = app.snapshot();
    app.changeVehicle('double-cab-pickup');
    const changed = app.snapshot();
    const load = changed.vehicle.wheelLoads.reduce((a, b) => a + b);
    return { pose, moved, load };
  });
  for (const k of ['x', 'y', 'z'] as const) {
    expect(result.moved.vehicle.position[k]).toBeCloseTo(result.pose.position[k], 6);
  }
  expect(result.moved.vehicle.grounded).toBe(false);
  expect(result.load).toBeGreaterThan(19000);
});

test('changing vehicle and time of day keeps running', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(URL);
  await waitForWorld(page);
  await page.evaluate(() => {
    window.__PCM__!.changeVehicle('double-cab-pickup');
    window.__PCM__!.setTime(22);
  });
  await page.waitForFunction(() => window.__PCM__!.snapshot().vehicle.grounded);
  const loads = (await snapshot(page)).vehicle.wheelLoads;
  expect(loads.reduce((a, b) => a + b)).toBeGreaterThan(19000);
  expect((await measurePicture(page)).colours).toBeGreaterThan(20);
  expectNoErrors();
});

test('a missing sector is reported and does not stop the game', async ({ page }) => {
  await page.route('**/sectors/-32_247.json', (route) => route.fulfill({ status: 500 }));
  await page.goto(URL);
  await page.waitForFunction(() => (window.__PCM__?.snapshot().streaming.failed ?? 0) === 1, null, {
    timeout: 90_000,
  });
  const s = await snapshot(page);
  expect(s.streaming.lastError).toContain('-32_247');
  expect(s.streaming.active).toBeGreaterThan(5);
});

test('missing world data shows an explanation', async ({ page }) => {
  await page.route('**/manifest.json', (route) => route.fulfill({ status: 404 }));
  await page.goto(URL);
  await expect(page.getByRole('alert')).toContainText('could not start');
  await expect(page.getByRole('alert')).toContainText('404');
});

test('a browser without WebGPU or WebGL 2 shows an explanation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('WebGPU or WebGL 2');
});
