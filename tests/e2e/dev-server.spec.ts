import { expect, test } from '@playwright/test';
import { snapshot, waitForWorld, watchForErrors } from './helpers';

test('development server serves a working app', async ({ page }) => {
  const expectNoErrors = watchForErrors(page);
  await page.goto('/?backend=webgl&quality=low&world=engineering-test-01');
  await waitForWorld(page);
  expect((await snapshot(page)).vehicle.grounded).toBe(true);
  expectNoErrors();
});
