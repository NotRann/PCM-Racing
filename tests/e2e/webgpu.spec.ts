import { expect, test } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

test('renders through WebGPU', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api');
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
