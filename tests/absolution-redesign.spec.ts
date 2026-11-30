import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { test, expect, type Locator, type Page } from '@playwright/test';

const ARTIFACT_DIR = path.resolve(
  process.cwd(),
  'artifacts/absolution-redesign'
);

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

async function mockPublicApis(page: Page) {
  await page.route('**/api/temple_logs*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        data: [],
        stats: null,
        meta: null,
        error: null,
      }),
    });
  });

  await page.route('**/api/vigil/state*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ flameLit: false, supporterCount: 0, lifetimeTotal: 0 }),
    });
  });

  await page.route('**/api/tribute/summary*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ total: 0 }),
    });
  });
}

async function openTemple(page: Page) {
  await mockPublicApis(page);
  await page.goto('/temple', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('temple-heart').waitFor();
  await hideDevIndicator(page);
  await page.waitForTimeout(900);
}

async function openAbsolutionModal(page: Page) {
  await openTemple(page);

  const trigger = page
    .getByRole('link', { name: /^Absolution\./ })
    .first();

  await expect(trigger).toBeVisible();
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: /Absolution/i });
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('temple-modal')).toBeVisible();
  await expect(page.getByTestId('temple-modal')).toHaveAttribute(
    'data-state',
    'open'
  );
  await expect(page.locator('.temple-modal__dialog')).toBeVisible();

  // The shared shell reveals with a 750ms circle. Let it settle before
  // measuring or capturing the steady composition.
  await page.waitForTimeout(900);

  return { dialog, trigger };
}

async function completeCeremony(page: Page, root?: Locator) {
  const scope = root ?? page.getByRole('dialog', { name: /Absolution/i });

  await scope.getByLabel('Name on the certificate').fill('Audit Pilgrim');
  await scope
    .getByRole('button', { name: /RECEIVE ABSOLUTION/i })
    .click();

  await expect(scope.getByTestId('absolution-certificate')).toBeVisible({
    timeout: 15_000,
  });
  await expect(scope.getByTestId('absolution-stamp')).toHaveAttribute(
    'data-visible',
    'true',
    { timeout: 8_000 }
  );
  await expect(
    scope.getByRole('button', { name: /SAVE CERTIFICATE/i })
  ).toBeEnabled();

  const certificate = scope.getByTestId('absolution-certificate');

  await expect(certificate.getByTestId('absolution-certificate-heart')).toBeVisible();
  await expect(certificate.getByTestId('absolution-stamp-image')).toBeVisible();

  // Let the 620ms press transition settle before measuring or screenshotting.
  await page.waitForTimeout(700);

  await expect
    .poll(
      async () =>
        scope
          .getByTestId('absolution-stamp-image')
          .evaluate((image) => (image as HTMLImageElement).naturalWidth),
      { timeout: 15_000 }
    )
    .toBeGreaterThan(0);
  await expect
    .poll(
      async () =>
        scope
          .getByTestId('absolution-certificate-heart')
          .evaluate((image) => (image as HTMLImageElement).naturalWidth),
      { timeout: 15_000 }
    )
    .toBeGreaterThan(0);

  return certificate;
}

async function scrollModalTo(page: Page, locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
}

async function writeSideBySide(
  sanctuaryPath: string,
  absolutionPath: string,
  outputPath: string,
  width: number,
  height: number
) {
  const gap = 12;
  const [left, right] = await Promise.all([
    sharp(sanctuaryPath).resize(width, height, { fit: 'fill' }).toBuffer(),
    sharp(absolutionPath).resize(width, height, { fit: 'fill' }).toBuffer(),
  ]);

  await sharp({
    create: {
      width: width * 2 + gap,
      height,
      channels: 4,
      background: { r: 8, g: 8, b: 23, alpha: 1 },
    },
  })
    .composite([
      { input: left, left: 0, top: 0 },
      { input: right, left: width + gap, top: 0 },
    ])
    .png()
    .toFile(outputPath);
}

test.describe('Absolution shared ritual shell and certificate', () => {
  test.setTimeout(90_000);

  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  for (const viewport of VIEWPORTS) {
    test(`renders the shared shell and night certificate on ${viewport.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      await openTemple(page);
      const sanctuaryShot = path.join(
        ARTIFACT_DIR,
        `${viewport.label}-sanctuary.png`
      );

      await page.screenshot({ path: sanctuaryShot });

      const { dialog, trigger } = await openAbsolutionModal(page);

      await expect(
        dialog.getByRole('button', { name: '← Temple' })
      ).toBeFocused();

      // One shell, one header, one dock. No second dialog is mounted inside.
      await expect(page.locator('.temple-modal')).toHaveCount(1);
      await expect(page.locator('.temple-modal__dialog')).toHaveCount(1);
      await expect(page.locator('.temple-modal__header')).toHaveCount(1);
      await expect(page.locator('.temple-modal__dock')).toHaveCount(1);
      await expect(page.locator('.absolution-modal')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(1);

      const shellBox = await page
        .locator('.temple-modal__dialog')
        .boundingBox();

      expect(shellBox).not.toBeNull();
      expect(shellBox!.x).toBeGreaterThanOrEqual(0);
      expect(shellBox!.y).toBeGreaterThanOrEqual(0);
      expect(shellBox!.x + shellBox!.width).toBeLessThanOrEqual(
        viewport.width + 1
      );
      expect(shellBox!.y + shellBox!.height).toBeLessThanOrEqual(
        viewport.height + 1
      );

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-modal.png`),
      });

      await writeSideBySide(
        sanctuaryShot,
        path.join(ARTIFACT_DIR, `${viewport.label}-modal.png`),
        path.join(ARTIFACT_DIR, `${viewport.label}-side-by-side.png`),
        viewport.width,
        viewport.height
      );

      const primary = dialog.getByRole('button', {
        name: /RECEIVE ABSOLUTION/i,
      });

      await scrollModalTo(page, primary);

      const primaryBox = await primary.boundingBox();

      expect(primaryBox).not.toBeNull();
      expect(primaryBox!.y + primaryBox!.height).toBeLessThanOrEqual(
        viewport.height + 1
      );
      expect(primaryBox!.x + primaryBox!.width).toBeLessThanOrEqual(
        viewport.width + 1
      );

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-controls.png`),
      });

      const certificate = await completeCeremony(page);

      await certificate.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-certificate.png`),
      });

      const save = dialog.getByRole('button', { name: /SAVE CERTIFICATE/i });
      const reset = dialog.getByRole('button', {
        name: /Start a new absolution/i,
      });

      await scrollModalTo(page, reset);

      const saveBox = await save.boundingBox();
      const resetBox = await reset.boundingBox();

      expect(saveBox).not.toBeNull();
      expect(resetBox).not.toBeNull();
      expect(saveBox!.y + saveBox!.height).toBeLessThanOrEqual(
        viewport.height + 1
      );
      expect(resetBox!.y + resetBox!.height).toBeLessThanOrEqual(
        viewport.height + 1
      );
      expect(saveBox!.x + saveBox!.width).toBeLessThanOrEqual(
        viewport.width + 1
      );
      expect(resetBox!.x + resetBox!.width).toBeLessThanOrEqual(
        viewport.width + 1
      );

      await page.screenshot({
        path: path.join(
          ARTIFACT_DIR,
          `${viewport.label}-certificate-view.png`
        ),
      });

      const contentOverflow = await page
        .locator('.temple-modal__content')
        .evaluate((element) => element.scrollWidth - element.clientWidth);
      const documentOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );

      expect(contentOverflow).toBeLessThanOrEqual(1);
      expect(documentOverflow).toBeLessThanOrEqual(1);

      if (viewport.label === 'phone-390x844') {
        const downloadPromise = page.waitForEvent('download', {
          timeout: 20_000,
        });

        await save.click();

        const download = await downloadPromise;
        const exportPath = path.join(
          ARTIFACT_DIR,
          'phone-390x844-certificate-export.png'
        );

        expect(download.suggestedFilename()).toMatch(
          /^Sanctuary_Absolution_/
        );
        await download.saveAs(exportPath);
        expect(fs.statSync(exportPath).size).toBeGreaterThan(10_000);
      }

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page.locator('body')).not.toHaveClass(/ritual-modal-open/);
      await expect(trigger).toBeFocused();
    });
  }

  test('preserves the processing state and local-only ceremony copy', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const { dialog } = await openAbsolutionModal(page);

    await dialog.getByLabel('Name on the certificate').fill('Audit Pilgrim');
    await dialog
      .getByRole('button', { name: /RECEIVE ABSOLUTION/i })
      .click();

    await expect(
      dialog.getByText(/Setting the burden down/i)
    ).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phone-390x844-processing.png'),
    });

    await expect(dialog.getByTestId('absolution-certificate')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('surfaces the save-error state without leaving the shell', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const { dialog } = await openAbsolutionModal(page);

    await completeCeremony(page, dialog);

    await page.evaluate(() => {
      HTMLCanvasElement.prototype.toDataURL = () => {
        throw new Error('canvas export blocked');
      };
    });

    const save = dialog.getByRole('button', { name: /SAVE CERTIFICATE/i });

    await scrollModalTo(page, save);
    await save.click();

    await expect(dialog.getByRole('alert')).toHaveText(
      /certificate could not be saved/i
    );
    await expect(page.getByTestId('temple-modal')).toHaveCount(1);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phone-390x844-save-error.png'),
    });
  });

  test('restores Temple scroll and focus after Escape', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const { dialog, trigger } = await openAbsolutionModal(page);
    const before = await page.evaluate(() => window.scrollY);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    const after = await page.evaluate(() => window.scrollY);

    expect(Math.abs(after - before)).toBeLessThan(5);
    await expect(trigger).toBeFocused();
    await expect(page.getByTestId('temple-heart')).toBeVisible();
  });

  test('keeps /absolution as the canonical standalone night page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/absolution');
    await hideDevIndicator(page);

    const pageRoot = page.locator('.absolution-page');
    await expect(pageRoot).toHaveAttribute(
      'data-absolution-variant',
      'page'
    );
    await expect(pageRoot).toHaveAttribute('data-temple-theme', 'dark');
    await expect(
      page.getByRole('link', { name: /Back to Temple/i })
    ).toBeVisible();

    const background = await pageRoot.evaluate((element) => {
      const computed = getComputedStyle(element);
      const body = getComputedStyle(document.body);

      return {
        colorScheme: computed.colorScheme,
        bodyColor: body.backgroundColor,
        bodyImage: body.backgroundImage,
      };
    });

    expect(background.colorScheme).toBe('dark');
    expect(background.bodyColor).toBe('rgb(8, 8, 23)');
    expect(background.bodyImage).toContain('rgb(58, 21, 48)');

    await completeCeremony(page, page.locator('.absolution-page'));

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'desktop-standalone-certificate.png'),
      fullPage: true,
    });
  });

  test('Telegram WebView uses the shared shell and BackButton closes it', async ({
    page,
  }) => {
    await page.route('https://telegram.org/js/telegram-web-app.js', (route) =>
      route.abort()
    );

    await page.addInitScript(() => {
      type BackHandler = () => void;
      type TestWindow = Window & {
        __telegramBack?: () => void;
        Telegram?: { WebApp: Record<string, unknown> };
      };
      const testWindow = window as unknown as TestWindow;
      const backHandlers = new Set<BackHandler>();

      testWindow.__telegramBack = () => {
        backHandlers.forEach((handler) => handler());
      };

      testWindow.Telegram = {
        WebApp: {
          initData: 'audit-init-data',
          initDataUnsafe: {},
          viewportHeight: window.innerHeight,
          viewportStableHeight: window.innerHeight,
          safeAreaInset: { top: 0, right: 0, bottom: 0, left: 0 },
          contentSafeAreaInset: { top: 0, right: 0, bottom: 0, left: 0 },
          ready() {},
          expand() {},
          onEvent() {},
          offEvent() {},
          setHeaderColor() {},
          setBackgroundColor() {},
          setBottomBarColor() {},
          HapticFeedback: { impactOccurred() {} },
          BackButton: {
            show() {},
            hide() {},
            onClick(handler: BackHandler) {
              backHandlers.add(handler);
            },
            offClick(handler: BackHandler) {
              backHandlers.delete(handler);
            },
          },
        },
      };
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await openTemple(page);
    await expect(page.locator('body')).toHaveClass(/telegram-app/);

    const sanctuaryShot = path.join(
      ARTIFACT_DIR,
      'telegram-phone-390x844-sanctuary.png'
    );

    await page.screenshot({ path: sanctuaryShot });

    const { dialog } = await openAbsolutionModal(page);

    await expect(page.getByTestId('temple-modal')).toBeVisible();
    await expect(page.locator('.temple-modal__dock')).toBeVisible();

    const modalShot = path.join(
      ARTIFACT_DIR,
      'telegram-phone-390x844-modal.png'
    );

    await page.screenshot({ path: modalShot });

    await writeSideBySide(
      sanctuaryShot,
      modalShot,
      path.join(ARTIFACT_DIR, 'telegram-phone-390x844-side-by-side.png'),
      390,
      844
    );

    await page.evaluate(() => {
      (
        window as unknown as { __telegramBack?: () => void }
      ).__telegramBack?.();
    });

    await expect(dialog).toBeHidden();
    await expect(page.locator('body')).not.toHaveClass(/ritual-modal-open/);
  });
});
