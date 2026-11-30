import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'artifacts/tribute-night-chapel');

const VIEWPORTS = [
  { label: 'small-phone-320x568', width: 320, height: 568 },
  { label: 'phone-390x844', width: 390, height: 844 },
  { label: 'ipad-portrait-768x1024', width: 768, height: 1024 },
  { label: 'ipad-landscape-1024x768', width: 1024, height: 768 },
  { label: 'desktop-1440x900', width: 1440, height: 900 },
];

async function hideDevIndicator(page: Page) {
  await page.addStyleTag({
    content: 'nextjs-portal { display: none !important; }',
  });
}

async function mockTributeApis(page: Page) {
  await page.route('**/api/tribute/summary*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ total: 42 }),
    });
  });
}

test.describe('Tribute night-chapel surface', () => {
  test.setTimeout(90_000);

  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  for (const viewport of VIEWPORTS) {
    test(`renders the altar and amount controls on ${viewport.label}`, async ({ page }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      await mockTributeApis(page);
      await page.goto('/tribute', { waitUntil: 'domcontentloaded' });
      await page.locator('[data-tribute-surface="night-chapel"]').waitFor();
      await expect(page.getByRole('heading', { name: 'Tribute', exact: true })).toBeVisible();
      await hideDevIndicator(page);
      await page.waitForTimeout(500);

      const tokens = await page
        .locator('[data-tribute-surface="night-chapel"]')
        .evaluate((element) => {
          const style = getComputedStyle(element);

          return {
            void: style.getPropertyValue('--void').trim(),
            rose: style.getPropertyValue('--rose').trim(),
            gold: style.getPropertyValue('--gold').trim(),
            coral: style.getPropertyValue('--coral').trim(),
          };
        });

      expect(tokens).toEqual({
        void: '#080817',
        rose: '#3a1530',
        gold: '#e2c58b',
        coral: '#ff9d8a',
      });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );

      expect(overflow).toBeLessThanOrEqual(1);

      for (const amount of ['$5', '$20', '$100']) {
        const button = page.getByRole('button', { name: amount, exact: true });
        await expect(button).toBeVisible();

        const box = await button.boundingBox();

        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      }

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-standalone.png`),
      });

      await page.getByRole('button', { name: 'Custom tribute amount' }).click();
      const input = page.getByRole('textbox', { name: 'Custom tribute amount' });

      await expect(input).toBeVisible();
      await input.fill('7.50');
      await expect(
        page.getByRole('button', { name: /Offer \$7\.50 for the Temple/ })
      ).toBeEnabled();

      const customOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );

      expect(customOverflow).toBeLessThanOrEqual(1);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-custom.png`),
      });
    });
  }
});
