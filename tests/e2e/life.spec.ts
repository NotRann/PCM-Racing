import { expect, test, type Page } from '@playwright/test';
import { measurePicture, snapshot, waitForWorld, watchForErrors } from './helpers';

test.setTimeout(1_500_000);
test.use({ viewport: { width: 480, height: 270 } });

/** Puts the car on a lane of the expressway, metres along its road. */
const goTo = (page: Page, station: number) =>
  page.evaluate(async (s) => {
    const app = window.__PCM__!;
    const { lanes } = (await (await fetch('/world/bkk-ddm-01/traffic.json')).json()) as {
      lanes: { id: string; stations: number[]; points: number[] }[];
    };
    const lane = lanes.find((l) => l.id === '0002-2')!;
    const i = lane.stations.findIndex((v) => v >= s) * 3;
    const [ax, ay, az, bx, , bz] = lane.points.slice(i, i + 6);
    app.teleport({
      position: { x: ax, y: ay + 0.02, z: az },
      heading: Math.atan2(bx - ax, -(bz - az)),
    });
  }, station);

test('streets below are alive, and nothing piles up over repeated trips', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=high&drive');
  await waitForWorld(page);
  const visit = async (station: number) => {
    await goTo(page, station);
    await waitForWorld(page);
    await page.waitForTimeout(4000);
    return snapshot(page);
  };
  await visit(400);
  const first = await visit(1800);
  expect(first.life.people).toBeGreaterThan(10);
  expect(first.life.vehicles).toBeGreaterThan(5);
  expect(first.render.details.peopleLevels.reduce((a, b) => a + b)).toBeGreaterThan(3);
  expect(first.render.details.wind.force).toBeGreaterThan(0.2);
  const breeze = first.render.details.wind.time;
  for (let trip = 0; trip < 3; trip++) {
    await visit(400);
    await visit(1800);
  }
  const last = await visit(1800);
  expect(last.render.details.wind.time).not.toBe(breeze);
  expect(last.life.people).toBeLessThanOrEqual(first.life.people * 1.3 + 5);
  expect(last.life.vehicles).toBeLessThanOrEqual(first.life.vehicles + 6);
  expect(last.render.geometries).toBeLessThan(first.render.geometries * 1.1 + 10);
  expect(last.render.gpuMemoryBytes).toBeLessThan(first.render.gpuMemoryBytes * 1.1);
  expectNoErrors();
});

test('sound starts with a click, follows the volume and can be muted', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?debug-api&backend=webgl&quality=low');
  await waitForWorld(page);
  expect((await snapshot(page)).sound).toBeNull();
  await page.getByRole('button', { name: 'Start driving' }).click();
  const sound = async () => (await snapshot(page)).sound!;
  await expect.poll(async () => (await sound())?.engine, { timeout: 120_000 }).toBe('worklet');
  await expect.poll(async () => (await sound()).loudness, { timeout: 60_000 }).toBeGreaterThan(0.002); // prettier-ignore
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await sound()).level).toBe(0);
  await expect.poll(async () => (await sound()).loudness, { timeout: 60_000 }).toBeLessThan(0.0005);
  await page.keyboard.press('KeyM');
  await expect.poll(async () => (await sound()).loudness, { timeout: 60_000 }).toBeGreaterThan(0.002); // prettier-ignore
  // The pause menu silences the game and holds the five volumes.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await sound()).level).toBe(0);
  await page
    .getByRole('button', { name: /settings/i })
    .first()
    .click();
  for (const name of ['Master volume', 'Your car', 'City and weather', 'Traffic', 'Effects']) {
    await expect(page.getByRole('slider', { name })).toBeVisible();
  }
  await page.getByRole('slider', { name: 'Master volume' }).fill('0.2');
  await page.reload();
  await waitForWorld(page);
  const kept = await page.evaluate(() => localStorage.getItem('pcm-racing.settings.1'));
  expect(JSON.parse(kept!).volume).toBe(0.2);
  expectNoErrors();
});

for (const quality of ['low', 'medium', 'high'] as const) {
  test(`${quality} quality draws city, people and plants without shader errors`, async ({ page }) => {
    const expectNoErrors = watchForErrors(page);
    await page.goto(`/?debug-api&backend=webgl&quality=${quality}&drive`);
    await waitForWorld(page);
    await goTo(page, 1800);
    await waitForWorld(page);
    for (const [hours, weather] of [[15, 'clear'], [19.5, 'clear'], [15, 'rain']] as const) {
      await page.evaluate(
        ([h, w]) => {
          window.__PCM__!.setTime(h);
          window.__PCM__!.setWeather(w, true);
        },
        [hours, weather] as const,
      );
      await page.waitForTimeout(6000);
      const { colours, contrast } = await measurePicture(page);
      expect(colours, `${hours} h, ${weather}`).toBeGreaterThan(600);
      expect(contrast, `${hours} h, ${weather}`).toBeGreaterThan(50);
    }
    const { details } = (await snapshot(page)).render;
    // Nobody is drawn behind the dark glass of the lowest setting.
    if (quality === 'low') expect(details.seated).toBe(0);
    expectNoErrors();
  });
} // prettier-ignore
