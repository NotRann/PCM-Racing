import { expect, test } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

test.setTimeout(1_500_000);
test.use({ viewport: { width: 480, height: 270 } });

test('evening, weather, window size and reflections', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=medium&drive&vehicle=double-cab-pickup');
  await waitForWorld(page);
  await page.waitForFunction(
    () => window.__PCM__!.snapshot().render.details.surroundings > 0,
    null,
    { timeout: 300_000 },
  );
  expect((await snapshot(page)).render.details.reflections).toBe(0);
  for (const hours of [16, 17.6, 18, 18.4, 20]) {
    await page.evaluate((h) => window.__PCM__!.setTime(h), hours);
    await page.waitForTimeout(1500);
    const { colours, contrast } = await measurePicture(page);
    expect(colours, `${hours} h`).toBeGreaterThan(800);
    expect(contrast, `${hours} h`).toBeGreaterThan(60);
  }
  await page.evaluate(() => window.__PCM__!.setWeather('rain', true));
  await page.waitForFunction(
    () => window.__PCM__!.snapshot().render.details.reflections > 3,
    null,
    { timeout: 300_000 },
  );
  for (const size of [
    { width: 700, height: 300 },
    { width: 300, height: 500 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(2500);
    expect((await measurePicture(page)).colours).toBeGreaterThan(500);
  }
  await page.evaluate(() => window.__PCM__!.setWeather('clear', true));
  await page.waitForTimeout(1500);
  expect((await measurePicture(page)).colours).toBeGreaterThan(500);
  expectNoErrors();
});

test('high quality draws the finished stretch from both cameras', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=high&drive&vehicle=double-cab-pickup');
  await waitForWorld(page);
  await page.waitForTimeout(12_000);
  const road = await snapshot(page);
  expect(road.render.details.shadowMaps).toBe(3);
  // Package 13 kept this below 250; people, riders and the deeper city cost about 15% more.
  expect(road.render.drawCalls).toBeLessThan(280);
  await page.evaluate(() => window.__PCM__!.setCamera('cockpit'));
  await page.waitForTimeout(25_000);
  const cockpit = await snapshot(page);
  expect(cockpit.render.details.mirrorPictures).toBeGreaterThan(3);
  expect(cockpit.render.drawCalls).toBeLessThan(385);
  expect((await measurePicture(page)).colours).toBeGreaterThan(800);
  expectNoErrors();
});

test('the benchmark runs by itself and says that software drew the pictures', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&benchmark=low&backends=webgl&runs=1&seconds=1');
  const report = page.getByRole('textbox', { name: 'Result of the speed test' });
  await expect(report).toBeVisible({ timeout: 1_400_000 });
  await expect(report).toHaveValue(/low, WebGL 2, 1920 x 1080/);
  await expect(report).toHaveValue(/SOFTWARE RENDERING/);
  await expect(report).toHaveValue(/Road, 16:00: [\d.]+ fps[\s\S]*sectors loaded/);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save as file' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('pcm-racing-benchmark.json');
  expectNoErrors();
});
