import { expect, type Page } from '@playwright/test';
import type { AppSnapshot } from '../../src/app';

export const snapshot = (page: Page): Promise<AppSnapshot> =>
  page.evaluate(() => window.__PCM__!.snapshot());

/** Waits until streaming has nothing left to do and at least one sector is active. */
export async function waitForWorld(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const s = window.__PCM__?.snapshot();
      return (
        !!s &&
        s.streaming.active > 0 &&
        s.streaming.loading + s.streaming.waiting + s.render.pendingBuilds === 0
      );
    },
    null,
    { timeout: 400_000 },
  );
}

/** Collects errors; call the returned function at the end of a test. */
export function watchForErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return () => expect(errors).toEqual([]);
}

/** Reads back a real GPU render and measures it, so a blank or single-colour frame fails. */
export async function measurePicture(page: Page) {
  return page.evaluate(async () => {
    const pixels = await window.__PCM__!.capture(320, 180);
    const colours = new Set<number>();
    let min = 255;
    let max = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      colours.add((r << 16) | (g << 8) | b);
      min = Math.min(min, g);
      max = Math.max(max, g);
    }
    return { colours: colours.size, contrast: max - min };
  });
}
