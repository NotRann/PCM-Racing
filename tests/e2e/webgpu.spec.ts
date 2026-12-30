import { expect, test } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

test('renders through WebGPU', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&quality=low&world=engineering-test-01');
  const adapter = await page.evaluate(
    async () => 'gpu' in navigator && (await navigator.gpu.requestAdapter()) !== null,
  );
  test.skip(!adapter, 'This machine offers no WebGPU adapter');
  await waitForWorld(page);
  expect((await snapshot(page)).render.backend).toBe('WebGPU');
  // Headless Chromium may not present WebGPU canvases, so the picture is read back instead.
  const picture = await measurePicture(page);
  expect(picture.colours).toBeGreaterThan(500);
  expect(picture.contrast).toBeGreaterThan(80);
  expectNoErrors();
});

test('draws the Bangkok world through WebGPU', async ({ page }) => {
  test.setTimeout(600_000);
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&quality=medium&drive');
  const adapter = await page.evaluate(
    async () => 'gpu' in navigator && (await navigator.gpu.requestAdapter()) !== null,
  );
  test.skip(!adapter, 'This machine offers no WebGPU adapter');
  await waitForWorld(page);
  const s = await snapshot(page);
  expect(s.render.backend).toBe('WebGPU');
  expect(s.vehicle.roadId).toBe('LOC-BKK-DDM-0002');
  expect((await measurePicture(page)).colours).toBeGreaterThan(1500);
  expectNoErrors();
});

test('draws people, riders and wind through WebGPU at high quality', async ({ page }) => {
  test.setTimeout(900_000);
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&quality=high&drive');
  const adapter = await page.evaluate(
    async () => 'gpu' in navigator && (await navigator.gpu.requestAdapter()) !== null,
  );
  test.skip(!adapter, 'This machine offers no WebGPU adapter');
  await waitForWorld(page);
  await page.evaluate(() => {
    const app = window.__PCM__!;
    app.setCamera('free');
    // Beside a food cart below the expressway.
    Object.assign((app as unknown as { freeCamera: object }).freeCamera, {
      position: { x: -555.8, y: 1.7, z: -844 },
      heading: 0.9,
      pitch: -0.03,
    });
  });
  await page.waitForTimeout(3000);
  await waitForWorld(page);
  await page.waitForTimeout(8000);
  const s = await snapshot(page);
  expect(s.render.backend).toBe('WebGPU');
  expect(s.render.details.peopleLevels.reduce((a, b) => a + b)).toBeGreaterThan(3);
  expect((await measurePicture(page)).colours).toBeGreaterThan(1500);
  expectNoErrors();
});

test('draws a street with traffic lights through WebGPU', async ({ page }) => {
  test.setTimeout(1_800_000);
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&quality=high&drive');
  const adapter = await page.evaluate(
    async () => 'gpu' in navigator && (await navigator.gpu.requestAdapter()) !== null,
  );
  test.skip(!adapter, 'This machine offers no WebGPU adapter');
  await waitForWorld(page);
  await page.evaluate(() => {
    const app = window.__PCM__!;
    app.teleport(app.spawnPose('Sathon Tai Road'));
  });
  await waitForWorld(page);
  await page.waitForTimeout(8000);
  const s = await snapshot(page);
  expect(s.render.backend).toBe('WebGPU');
  expect(s.vehicle.roadId).toMatch(/^OSM-W/);
  expect((await measurePicture(page)).colours).toBeGreaterThan(1500);
  expectNoErrors();
});
