import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { expect, test } from '@playwright/test';

const GALLERY = path.resolve(process.cwd(), 'artifacts/heart-profile/index.html');
const STATES = [0, 3, 38, 100];

test.describe('heart profile visual regression', () => {
  test.skip(!fs.existsSync(GALLERY), 'Run `pnpm demo:heart` first.');

  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'telegram', width: 390, height: 844 },
  ]) {
    test(`${viewport.name} renders 0/3/38/100 without overflow`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(pathToFileURL(GALLERY).href);

      for (const fragments of STATES) {
        const card = page.locator(`section[data-fragments="${fragments}"]`);
        await expect(card).toBeVisible();
        await expect(card.locator('[data-filled="true"]')).toHaveCount(fragments);
        await expect(card.locator('svg[role="img"]')).toHaveAttribute(
          'aria-label',
          `Heart: ${fragments} of 100 fragments`
        );
      }

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBe(0);
    });
  }

  test('reduced motion removes the latest-fragment pulse', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(pathToFileURL(GALLERY).href);

    const latest = page.locator('section[data-fragments="3"] [data-latest="true"]').first();
    await expect(latest).toHaveCount(1);

    const animation = await latest.evaluate((node) => getComputedStyle(node).animationName);
    expect(animation).toBe('none');
  });
});
