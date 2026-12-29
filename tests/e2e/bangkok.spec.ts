import { expect, test } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

/** Low quality and a small window: software rendering draws the city at about a frame a second. */
const URL = '/?debug-api&backend=webgl&quality=low';

test.setTimeout(600_000);
test.use({ viewport: { width: 640, height: 360 } });

test('menu, drive, pause and back to the menu', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(URL);
  await expect(page.getByRole('heading', { name: 'PCM Racing' })).toBeVisible({ timeout: 120_000 });
  await page.waitForFunction(() => window.__PCM__, null, { timeout: 120_000 });
  expect((await snapshot(page)).phase).toBe('menu');
  await page.getByRole('button', { name: 'What is real here?' }).click();
  await expect(page.locator('main')).toContainText('Nothing here was surveyed');
  await expect(page.locator('main tbody tr')).toHaveCount(12);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.locator('main').getByText('Si Rat, westbound').click();
  await page.getByRole('button', { name: 'Start driving' }).click();
  await waitForWorld(page);

  const start = await snapshot(page);
  expect(start.phase).toBe('driving');
  expect(start.vehicle.roadId).toBe('LOC-BKK-DDM-0006');
  expect(start.physicsModel).toBe('wheel-level');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__PCM__!.snapshot().vehicle.speed > 5, null, {
    timeout: 120_000,
  });
  await page.keyboard.up('KeyW');
  const moved = await snapshot(page);
  expect(moved.vehicle.position.x).toBeLessThan(start.vehicle.position.x - 1);
  expect(moved.traffic).toBeGreaterThan(5);
  expect(moved.vehicle.wheels!.every((w) => w.rotation > 1)).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const paused = (await snapshot(page)).vehicle.position;
  await page.waitForTimeout(1500);
  expect((await snapshot(page)).vehicle.position).toEqual(paused);
  await page.getByRole('button', { name: 'Main menu' }).click();
  expect((await snapshot(page)).phase).toBe('menu');
  expectNoErrors();
});

test('shows evidence in the overlay, and draws day, night and rain', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(`${URL}&drive`);
  await waitForWorld(page);
  await page.keyboard.press('KeyH');
  const panel = page.getByRole('complementary', { name: 'Debug information' });
  await expect(panel).toContainText('Chaloem Mahanakhon Expressway (0002)');
  await expect(panel).toContainText('HIGH_CONFIDENCE');
  await expect(panel).toContainText('ASM-');
  await expect(page.locator('.notice')).toContainText('Not a survey');

  const brightness = async () =>
    page.evaluate(async () => {
      const p = await window.__PCM__!.capture(160, 90);
      let sum = 0;
      for (let i = 0; i < p.length; i += 4) sum += p[i + 1];
      return sum / (p.length / 4);
    });
  const settle = () => page.waitForTimeout(6000);
  await page.evaluate(() => window.__PCM__!.setTime(12));
  await settle();
  const day = await brightness();
  expect((await measurePicture(page)).colours).toBeGreaterThan(1500);
  await page.evaluate(() => window.__PCM__!.setTime(21));
  await settle();
  const night = await brightness();
  expect(night).toBeLessThan(day * 0.6);
  expect(night).toBeGreaterThan(4);
  await page.evaluate(() => window.__PCM__!.setWeather('rain', true));
  await settle();
  expect((await measurePicture(page)).colours).toBeGreaterThan(300);
  const s = await snapshot(page);
  expect(s.weather).toBe('rain');
  expect(s.render.drawCalls).toBeGreaterThan(20);
  expect(s.render.drawCalls).toBeLessThan(1200);
  expectNoErrors();
});

test('a missing car model does not leave a blank page', async ({ page }) => {
  await page.route('**/concept-coupe.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto(URL);
  await expect(page.getByRole('alert')).toContainText('could not start', { timeout: 120_000 });
});
