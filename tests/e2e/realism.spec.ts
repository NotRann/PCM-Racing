import { expect, test, type Page } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

/** The effects of the higher settings, in a small window because software draws them. */
const URL = '/?debug-api&backend=webgl&quality=medium';

test.setTimeout(900_000);
test.use({ viewport: { width: 480, height: 270 } });

/** Puts the car on road 0002 at a station of the finished stretch. */
const place = (page: Page, station: number) =>
  page.evaluate(async (s) => {
    const t = (await (await fetch('/world/bkk-ddm-01/traffic.json')).json()) as {
      lanes: { id: string; stations: number[]; points: number[] }[];
    };
    const lane = t.lanes.find((l) => l.id === '0002-2')!;
    const i = lane.stations.findIndex((x) => x >= s);
    const [x, y, z, x2, , z2] = lane.points.slice(i * 3, i * 3 + 6);
    window.__PCM__!.teleport({
      position: { x, y: y + 0.02, z },
      heading: Math.atan2(x2 - x, -(z2 - z)),
    });
  }, station);

test('cockpit: mirrors, wipers, rain and night along the finished stretch', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto(`${URL}&drive&vehicle=double-cab-pickup`);
  await waitForWorld(page);
  await place(page, 1700);
  await waitForWorld(page);
  const first = await snapshot(page);
  expect(first.render.details.threaded).toBe(true);
  expect(first.render.details.shadowMaps).toBe(2);
  expect(first.render.details.mirrorPictures).toBe(0);
  expect(first.render.details.trafficLevels.reduce((a, b) => a + b)).toBeGreaterThan(3);
  expect(first.render.drawCalls).toBeLessThan(300);

  await page.evaluate(() => {
    window.__PCM__!.setCamera('cockpit');
    window.__PCM__!.setWeather('rain', true);
  });
  await page.waitForFunction(
    () => {
      const d = window.__PCM__!.snapshot().render.details;
      return d.mirrorPictures > 4 && d.waterOnGlass > 0.2 && (d.wiper ?? 0) > 0.05;
    },
    null,
    { timeout: 300_000 },
  );
  expect((await measurePicture(page)).colours).toBeGreaterThan(300);

  await page.evaluate(() => window.__PCM__!.setTime(20.5));
  await page.waitForTimeout(4000);
  expect((await measurePicture(page)).colours).toBeGreaterThan(200);

  // The other vehicles still load, and the pickup comes back.
  for (const id of ['compact-sedan', 'concept-coupe', 'double-cab-pickup']) {
    await page.evaluate((v) => window.__PCM__!.changeVehicle(v), id);
    await page.waitForTimeout(2500);
  }
  expect((await snapshot(page)).render.details.wiper).not.toBeNull();

  for (const station of [1539, 1950, 2350]) {
    await place(page, station);
    await waitForWorld(page);
    // The road below the wheels is known only after the next step of the physics.
    await page.waitForFunction(
      () => window.__PCM__!.snapshot().vehicle.roadId === 'LOC-BKK-DDM-0002',
      null,
      { timeout: 60_000 },
    );
    const s = await snapshot(page);
    expect(s.streaming.failed).toBe(0);
  }
  expectNoErrors();
});

test('timed run from the menu: start, checkpoint, restart, free roam', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low');
  await page.getByRole('button', { name: 'Timed run: Din Daeng run' }).click({ timeout: 200_000 });
  await expect(page.locator('.hud-run')).toContainText('Checkpoint 0 of 5');
  expect((await snapshot(page)).run?.phase).toBe('countdown');
  await page.waitForFunction(() => window.__PCM__!.snapshot().run?.phase === 'running', null, {
    timeout: 200_000,
  });
  await place(page, 1530);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__PCM__!.snapshot().run?.passed === 1, null, {
    timeout: 400_000,
  });
  await page.keyboard.up('KeyW');
  await expect(page.locator('.hud-run')).toContainText('Checkpoint 1 of 5');
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud-run')).toContainText('Checkpoint 0 of 5');
  expect((await snapshot(page)).run?.phase).toBe('countdown');
  await page.keyboard.press('KeyF');
  await expect(page.locator('.hud-run')).toBeHidden();
  expect((await snapshot(page)).run).toBeNull();
  expect((await snapshot(page)).phase).toBe('driving');
  expectNoErrors();
});

test('phone: touch pedals drive the car, and the speed test gives a report', async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 640, height: 320 },
  });
  const page = await context.newPage();
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low');
  await page.getByRole('button', { name: 'Start driving' }).tap({ timeout: 200_000 });
  const gas = page.getByRole('button', { name: 'Accelerate' });
  await expect(gas).toBeVisible();
  const box = (await gas.boundingBox())!;
  await gas.dispatchEvent('pointerdown', {
    pointerId: 1,
    pointerType: 'touch',
    clientX: box.x + 9,
  });
  await page.waitForFunction(() => window.__PCM__!.snapshot().vehicle.speed > 3, null, {
    timeout: 300_000,
  });
  await gas.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch' });
  await page.getByRole('button', { name: 'Pause' }).tap();
  await page.getByRole('button', { name: 'Main menu' }).tap();
  await expect(gas).toBeHidden();
  await page.getByRole('button', { name: 'Speed test' }).tap();
  const report = page.getByRole('textbox', { name: 'Result of the speed test' });
  await expect(report).toBeVisible({ timeout: 400_000 });
  await expect(report).toHaveValue(/frames a second[\s\S]*Quality low, WebGL 2[\s\S]*Graphics:/);
  expectNoErrors();
  await context.close();
});
