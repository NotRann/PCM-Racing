import { expect, test, type Page } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

test.setTimeout(1_500_000);
test.use({ viewport: { width: 480, height: 270 }, actionTimeout: 60_000 });

const spawn = async (page: Page, name: string) => {
  await page.evaluate((n) => {
    const app = window.__PCM__!;
    app.teleport(app.spawnPose(n));
  }, name);
  await waitForWorld(page);
  await page.waitForTimeout(3000);
};

test('streets, lights, traffic and people of the wider network', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low&drive');
  await waitForWorld(page);
  await spawn(page, 'Sukhumvit Road at Asok');
  await expect(page.locator('.hud-road')).toHaveText('Sukhumvit Road');
  const s = await snapshot(page);
  expect(s.vehicle.roadId).toMatch(/^OSM-W/);
  expect(s.life.vehicles).toBeGreaterThan(40);
  expect(s.life.people).toBeGreaterThan(3);
  expect(s.evidence!.height).toBe('ASSUMED');
  expect(s.evidence!.line).toMatch(/ESTIMATED.*way \d+/);
  // Vehicles stand at red and go at green, on the clock that also colours the lamps.
  const standing = () =>
    page.evaluate(() => {
      const { traffic } = window.__PCM__ as unknown as {
        traffic: { vehicles: Map<string, { speed: number; lane: { data: { signal?: unknown } } }> };
      };
      return [...traffic.vehicles.values()].filter((v) => v.lane.data.signal && v.speed < 0.5).length; // prettier-ignore
    });
  await expect.poll(standing, { timeout: 240_000 }).toBeGreaterThan(0);
  expectNoErrors();
});

test('finds a way on the map and leads along it', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low&drive');
  await waitForWorld(page);
  await spawn(page, 'Rama IX Road');
  await page.keyboard.press('KeyN');
  const map = page.locator('.road-map');
  await expect(map).toBeVisible({ timeout: 60_000 });
  await expect(map).toContainText('You are on Rama IX Road');
  expect((await snapshot(page)).phase).toBe('paused');
  await page.getByRole('combobox', { name: /road by its name/ }).fill('Sukhumvit Road');
  await page.getByRole('button', { name: 'Go there' }).click();
  await expect(map).toContainText(/Route: [\d.]+ km, about \d+ minutes/);
  await page.getByRole('combobox', { name: /road by its name/ }).fill('Nowhere Street');
  await page.getByRole('button', { name: 'Go there' }).click();
  await expect(map).toContainText('No road called');
  await page.getByRole('button', { name: /Close/ }).click();
  expect((await snapshot(page)).phase).toBe('driving');
  await expect(page.locator('.hud-guide')).toContainText(/In [\d.]+ k?m|Goal in/, { timeout: 60_000 }); // prettier-ignore
  await expect(page.locator('.mini-map')).toBeVisible();
  expectNoErrors();
});

test('memory stays level on a tour of the region', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low&drive');
  await waitForWorld(page);
  const tour = ['Sathon Tai Road', 'Rama IX Road', 'Chaloem Mahanakhon Expressway, Khlong Toei'];
  const visit = async (name: string) => {
    await spawn(page, name);
    const s = await snapshot(page);
    expect(s.streaming.failed).toBe(0);
    expect(s.vehicle.position.y).toBeGreaterThan(-0.5);
    return s;
  };
  for (const name of tour) await visit(name);
  const first = await visit(tour[0]);
  for (const name of [...tour.slice(1), ...tour]) await visit(name);
  const last = await visit(tour[0]);
  expect(last.streaming.active).toBe(first.streaming.active);
  expect(last.render.geometries).toBeLessThan(first.render.geometries * 1.1 + 10);
  expect(last.render.gpuMemoryBytes).toBeLessThan(first.render.gpuMemoryBytes * 1.1);
  expect(last.performance.jsHeapBytes!).toBeLessThan(first.performance.jsHeapBytes! * 1.35);
  expectNoErrors();
});

test('draws streets in both cameras, by day, at night and in rain', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=high&drive');
  await waitForWorld(page);
  await spawn(page, 'Sathon Tai Road');
  for (const [camera, hours, weather] of [
    ['chase', 15, 'clear'],
    ['cockpit', 15, 'clear'],
    ['chase', 20, 'clear'],
    ['cockpit', 16, 'rain'],
  ] as const) {
    await page.evaluate(
      ([c, h, w]) => {
        const app = window.__PCM__!;
        app.setCamera(c);
        app.setTime(h);
        app.setWeather(w, true);
      },
      [camera, hours, weather] as const,
    );
    await page.waitForTimeout(8000);
    expect((await measurePicture(page)).colours, `${camera}, ${hours} h, ${weather}`).toBeGreaterThan(600); // prettier-ignore
    const { drawCalls } = (await snapshot(page)).render;
    // The limits that package 14 set for the expressway.
    expect(drawCalls, camera).toBeLessThan(camera === 'cockpit' ? 385 : 280);
  }
  expectNoErrors();
});
