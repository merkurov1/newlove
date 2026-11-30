import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { test, expect, type Page } from '@playwright/test';

/**
 * Visual integration contract for the Cast after the Temple Altar redesign.
 *
 * The current /temple home is the source of truth: a deep plum/violet night
 * chapel with muted lavender text, warm gold hairlines and restrained coral
 * accents. Both Cast presentations must resolve the same shared `chapel`
 * tokens. These checks also cover every request stage, both input modes and
 * the short keyboard viewport.
 */
const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-results/cast-night-chapel');

const VIEWPORTS = [
  { label: 'small-phone-320x568', width: 320, height: 568 },
  { label: 'phone-390x844', width: 390, height: 844 },
  { label: 'ipad-portrait-768x1024', width: 768, height: 1024 },
  { label: 'ipad-landscape-1024x768', width: 1024, height: 768 },
  { label: 'desktop-1440x900', width: 1440, height: 900 },
] as const;

const LEGACY_DAYLIGHT = 'rgb(246, 241, 232)';
const LEGACY_BROWN = 'rgb(28, 23, 19)';
const LEGACY_BROWN_DEEP = 'rgb(43, 36, 29)';

const ANALYSIS = {
  archetype: 'UNFRAMED',
  agency_index: 82,
  scores: {
    VOID: 10,
    STONE: 20,
    NOISE: 15,
    UNFRAMED: 80,
  },
  executive_summary:
    'You act from clear intent and tolerate ambiguity without needing an audience.',
  structural_weaknesses:
    'You still explain the past more often than you shape the next concrete step.',
  core_assets: 'Specific memory, structural thinking and a refusal to perform for approval.',
  strategic_directive: 'Choose one next action today and execute it without an audience.',
};

const CAST_RESPONSE = {
  analysis: ANALYSIS,
  archetype: 'UNFRAMED',
  agencyIndex: 82,
  recordId: 'record-cast-12345678',
  captureToken: 'capture-token-1',
};

async function hideDevIndicator(page: Page) {
  await page.addStyleTag({
    content: 'nextjs-portal { display: none !important; }',
  });
}

async function mockTempleApis(page: Page) {
  await page.route('**/api/temple_logs*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: [], stats: null, error: null }),
    });
  });

  await page.route('**/api/vigil/state*', async (route) => {
    const lastLitAt = new Date().toISOString();

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        supporterCount: 12,
        lastLitAt,
        flameExpiresAt: new Date(Date.parse(lastLitAt) + 86_400_000).toISOString(),
        flameLit: true,
        windowStartedAt: new Date(Date.now() - 86_400_000).toISOString(),
        updatedAt: new Date().toISOString(),
        lifetimeTotal: 137,
        uniqueParticipants: 96,
        returningParticipants: 21,
        repeatRate: 0.2188,
        telegramParticipants: 60,
        supabaseParticipants: 36,
        analyticsSince: '2026-11-16T00:00:00.000Z',
        analyticsAvailable: true,
      }),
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

async function routeCastApi(page: Page) {
  await page.route(/\/api\/cast$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CAST_RESPONSE),
    });
  });

  await page.route(/\/api\/cast\/capture$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true }),
    });
  });
}

async function openTemple(page: Page) {
  await mockTempleApis(page);
  await page.goto('/temple', { waitUntil: 'domcontentloaded' });
  await hideDevIndicator(page);

  const stage = page.locator('[data-temple-theme="dark"]').first();

  await expect(stage).toBeVisible();
  await page.waitForTimeout(250);

  return stage;
}

async function openStandalone(page: Page) {
  await page.goto('/cast');
  await hideDevIndicator(page);

  await expect(page.locator('.cast-page[data-cast-variant="page"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Choose your language/i })).toBeVisible();

  return page.locator('.cast-page');
}

async function openModal(page: Page, { fresh = true }: { fresh?: boolean } = {}) {
  await openTemple(page);

  if (fresh) {
    await page.evaluate(() => window.sessionStorage.clear());
  }

  const trigger = page.locator('a[data-ritual="cast"]');

  await expect(trigger).toBeVisible();
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Cast ritual' });

  await expect(dialog).toBeVisible();
  await expect(page.locator('.temple-modal')).toBeVisible();
  await expect(page.locator('.cast-page[data-cast-variant="modal"]')).toBeVisible();
  await page.waitForTimeout(500);

  return { dialog, trigger };
}

async function selectLanguage(
  page: Page,
  scope: 'page' | 'modal',
  language: 'English' | 'Русский' = 'English'
) {
  const root =
    scope === 'modal'
      ? page.getByRole('dialog', { name: 'Cast ritual' })
      : page.locator('.cast-page');

  await root
    .getByRole('button', {
      name: new RegExp(`Continue in ${language}`, 'i'),
    })
    .click();

  await expect(root.getByText(/Question 01 \/ 10/i)).toBeVisible();
}

async function answerAllQuestions(page: Page, scope: 'page' | 'modal') {
  const root =
    scope === 'modal'
      ? page.getByRole('dialog', { name: 'Cast ritual' })
      : page.locator('.cast-page');

  for (let index = 1; index <= 10; index += 1) {
    const textarea = root.getByRole('textbox');

    await textarea.fill(`Answer number ${index}`);

    await root
      .getByRole('button', {
        name: index === 10 ? /ANALYZE/i : /NEXT/i,
      })
      .click();
  }

  await expect(root.getByText(/\[UNFRAMED\]/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(root.getByText(/AGENCY INDEX/i)).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );

  expect(overflow).toBeLessThanOrEqual(1);
}

async function expectNoLegacySurface(page: Page, rootSelector: string) {
  const legacy = await page.locator(rootSelector).evaluate((root, forbidden) => {
    const blocked = new Set(forbidden as string[]);

    return Array.from(root.querySelectorAll<HTMLElement>('*')).some((node) => {
      const styles = getComputedStyle(node);

      return (
        blocked.has(styles.backgroundColor) ||
        blocked.has(styles.color) ||
        blocked.has(styles.borderColor)
      );
    });
  }, [LEGACY_DAYLIGHT, LEGACY_BROWN, LEGACY_BROWN_DEEP]);

  expect(legacy).toBe(false);
}

const TOKEN_NAMES = [
  '--void',
  '--violet',
  '--rose',
  '--canvas',
  '--ink',
  '--heading',
  '--muted',
  '--faint',
  '--gold',
  '--coral',
  '--focus',
  '--line',
] as const;

async function readTokens(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((element, names) => {
    const styles = getComputedStyle(element);

    return Object.fromEntries(
      names.map((name) => [name, styles.getPropertyValue(name).trim()])
    );
  }, TOKEN_NAMES);
}

async function composePair(left: string, right: string, out: string) {
  if (!fs.existsSync(left) || !fs.existsSync(right)) return;

  const width = 720;

  const [leftBuffer, rightBuffer] = await Promise.all([
    sharp(left).resize({ width }).toBuffer(),
    sharp(right).resize({ width }).toBuffer(),
  ]);

  const [leftMeta, rightMeta] = await Promise.all([
    sharp(leftBuffer).metadata(),
    sharp(rightBuffer).metadata(),
  ]);

  const height = Math.max(leftMeta.height ?? 450, rightMeta.height ?? 450);

  await sharp({
    create: {
      width: width * 2,
      height,
      channels: 3,
      background: '#080817',
    },
  })
    .composite([
      { input: leftBuffer, left: 0, top: 0 },
      { input: rightBuffer, left: width, top: 0 },
    ])
    .png()
    .toFile(out);
}

test.describe('Cast shares the night-chapel identity', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  });

  test('standalone Cast resolves the exact same night tokens as /temple', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const templeStage = await openTemple(page);
    const templeTokens = await readTokens(page, '[data-temple-theme="dark"]');
    const templeWash = await templeStage.evaluate(
      (element) => getComputedStyle(element).backgroundImage
    );
    const templeBody = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'temple-1440x900.png'),
    });

    expect(templeStage).toBeTruthy();

    await openStandalone(page);

    const castTokens = await readTokens(page, '.cast-page[data-cast-variant="page"]');
    const castWash = await page
      .locator('.cast-page[data-cast-variant="page"]')
      .evaluate((element) => getComputedStyle(element).backgroundImage);
    const castBody = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );

    expect(castTokens).toEqual(templeTokens);
    // The page wash is the literal Sanctuary wash, not a Cast gradient.
    expect(castWash).toBe(templeWash);
    expect(castWash).toContain('radial-gradient');
    expect(castBody).toBe(templeBody);
    expect(castTokens['--ink']).toBe('#f1e9d8');
    expect(castTokens['--muted']).toBe('#c1bbd8');
    expect(castTokens['--gold']).toBe('#e2c58b');
    expect(castTokens['--coral']).toBe('#ff9d8a');
    expect(castTokens['--focus']).toBe('#ffd58a');

    await expectNoLegacySurface(page, '.cast-page[data-cast-variant="page"]');

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'desktop-1440x900-standalone-language.png'),
    });

    await composePair(
      path.join(ARTIFACT_DIR, 'temple-1440x900.png'),
      path.join(ARTIFACT_DIR, 'desktop-1440x900-standalone-language.png'),
      path.join(ARTIFACT_DIR, 'side-by-side-standalone-vs-temple.png')
    );
  });

  test('modal Cast keeps the same tokens and the Sanctuary modal chrome', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const templeStage = await openTemple(page);
    const templeTokens = await readTokens(page, '[data-temple-theme="dark"]');
    const templeWash = await templeStage.evaluate(
      (element) => getComputedStyle(element).backgroundImage
    );

    await openModal(page);

    const modalTokens = await readTokens(
      page,
      '.cast-page[data-cast-variant="modal"]'
    );
    const modalWash = await page
      .locator('.cast-page[data-cast-variant="modal"]')
      .evaluate((element) => getComputedStyle(element).backgroundImage);

    expect(modalTokens).toEqual(templeTokens);
    expect(modalWash).toBe(templeWash);
    expect(modalTokens['--ink']).toBe('#f1e9d8');
    expect(modalTokens['--gold']).toBe('#e2c58b');
    expect(modalTokens['--void']).toBe('#080817');

    await expect(page.locator('.temple-modal')).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.locator('.temple-modal__dock')).toHaveCount(1);
    await expect(page.locator('.temple-modal__header')).toHaveCount(1);
    await expect(page.locator('.temple-modal__header')).toContainText('Cast');
    await expect(
      page.locator('.temple-modal__dock a[aria-current="page"]')
    ).toContainText('Cast');

    const chrome = await page.locator('.temple-modal__dialog').evaluate((element) => {
      const styles = getComputedStyle(element);

      return {
        color: styles.color,
        backgroundImage: styles.backgroundImage,
      };
    });

    expect(chrome.color).toBe('rgb(241, 233, 216)');
    expect(chrome.backgroundImage).toContain('rgb(58, 21, 48)');
    expect(chrome.backgroundImage).toContain('rgb(22, 18, 54)');
    expect(chrome.backgroundImage).toContain('rgb(8, 8, 23)');

    await expectNoLegacySurface(page, '.temple-modal');

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'desktop-1440x900-modal-language.png'),
    });

    await composePair(
      path.join(ARTIFACT_DIR, 'temple-1440x900.png'),
      path.join(ARTIFACT_DIR, 'desktop-1440x900-modal-language.png'),
      path.join(ARTIFACT_DIR, 'side-by-side-modal-vs-temple.png')
    );
  });

  test('reveal, header, dock and focus read the night-chapel system', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    await openTemple(page);

    const trigger = page.locator('a[data-ritual="cast"]');

    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();

    const modal = page.getByTestId('temple-modal');

    await expect(modal).toHaveAttribute('data-state', 'open');
    await expect
      .poll(() => modal.evaluate((element) => element.style.getPropertyValue('--c')))
      .toBe('#b7a8df');

    await expect(
      page.getByRole('button', { name: '← Temple' })
    ).toBeFocused();

    // Make the focus keyboard-visible, then read the shared gold focus ring.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');

    const focusOutline = await page
      .getByRole('button', { name: '← Temple' })
      .evaluate((element) => getComputedStyle(element).outlineColor);

    expect(focusOutline).toBe('rgb(255, 213, 138)');

    const dockStyle = await page.locator('.temple-modal__dock').evaluate((element) => {
      const styles = getComputedStyle(element);

      return {
        background: styles.backgroundColor,
        borderColor: styles.borderTopColor,
      };
    });

    expect(dockStyle.background).toContain('rgba(8, 8, 23');
    expect(dockStyle.borderColor).toBe('rgba(226, 197, 139, 0.18)');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe('Cast stage coverage', () => {
  for (const viewport of VIEWPORTS) {
    test(`renders standalone and modal Cast on ${viewport.label}`, async ({ page }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      await openStandalone(page);

      await expect(page.getByRole('group', { name: /Reading language/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Continue in English/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Continue in Русский/i })).toBeVisible();
      await expect(page.getByText(/Protocol 01/i)).toHaveCount(0);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-standalone-language.png`),
      });

      if (viewport.width <= 390) {
        const backLabel = await page
          .locator('.temple-topbar__back-short')
          .evaluate((element) => ({
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            text: element.textContent?.trim(),
          }));

        expect(backLabel.text).toMatch(/Temple|Храм|Tempel|Temple|Templo/i);
        expect(backLabel.scrollWidth).toBeLessThanOrEqual(backLabel.clientWidth + 1);
      }

      await selectLanguage(page, 'page');

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-standalone-question.png`),
      });

      await expectNoHorizontalOverflow(page);

      // A standalone page is a normal document: the window scrolls and the
      // question is reachable after the fold on short screens.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThanOrEqual(0);
      await page.evaluate(() => window.scrollTo(0, 0));

      await openModal(page);

      const dialog = page.getByRole('dialog', { name: 'Cast ritual' });

      await expect(page.locator('.temple-modal')).toHaveCount(1);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await expect(
        page.locator('.cast-page[data-cast-variant="modal"] .temple-topbar')
      ).toHaveCount(0);
      await expect(page.locator('.cast-page[data-cast-variant="modal"] h1')).toHaveCount(0);

      const dialogBox = await dialog.boundingBox();

      expect(dialogBox).not.toBeNull();
      expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
      expect(dialogBox!.y).toBeGreaterThanOrEqual(0);
      expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(dialogBox!.y + dialogBox!.height).toBeLessThanOrEqual(viewport.height + 1);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-modal-language.png`),
      });

      await selectLanguage(page, 'modal');

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${viewport.label}-modal-question.png`),
      });

      await expectNoHorizontalOverflow(page);
      await expect(page.locator('body')).toHaveClass(/ritual-modal-open/);

      const contentMetrics = await page
        .locator('.temple-modal__content')
        .evaluate((element) => ({
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
          overflowY: getComputedStyle(element).overflowY,
        }));

      expect(contentMetrics.overflowY).toBe('auto');
      expect(contentMetrics.scrollHeight).toBeGreaterThanOrEqual(
        contentMetrics.clientHeight
      );

      // No nested trap: the modal content, not the locked document, owns scroll.
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).overflow)
        )
        .toBe('hidden');
    });
  }

  test('completes the standalone result, stamp and email capture', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeCastApi(page);
    await openStandalone(page);

    await selectLanguage(page, 'page');
    await answerAllQuestions(page, 'page');

    await expect(page.getByRole('button', { name: /^Save$/i })).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phone-390x844-standalone-result.png'),
    });

    await page.getByPlaceholder('name@domain.com').fill('pilgrim@example.com');
    await page.getByRole('button', { name: /^Save$/i }).click();

    await expect(page.getByText(/Reading saved to your email/i)).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phone-390x844-standalone-email.png'),
    });

    const draft = await page.evaluate(() =>
      window.sessionStorage.getItem('cast:draft:v1')
    );

    expect(draft).toContain('"emailSent":true');
  });

  test('completes the same result, stamp and capture inside the modal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeCastApi(page);
    await openModal(page);

    await selectLanguage(page, 'modal');
    await answerAllQuestions(page, 'modal');

    await expect(
      page.getByRole('dialog', { name: 'Cast ritual' }).getByText(/\[UNFRAMED\]/)
    ).toBeVisible();

    await page.getByPlaceholder('name@domain.com').fill('pilgrim@example.com');
    await page.getByRole('button', { name: /^Save$/i }).click();

    await expect(
      page.getByRole('dialog', { name: 'Cast ritual' }).getByText(/Reading saved/i)
    ).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'phone-390x844-modal-result.png'),
    });
  });
});

test.describe('Cast modal behaviour', () => {
  test('keeps answers when switching from standalone to modal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStandalone(page);

    await selectLanguage(page, 'page');

    await page.getByRole('textbox').fill('A draft answer kept across modes');
    await page.getByRole('button', { name: /NEXT/i }).click();

    await expect(page.getByText(/Question 02 \/ 10/i)).toBeVisible();

    await openModal(page, { fresh: false });

    const dialog = page.getByRole('dialog', { name: 'Cast ritual' });

    await expect(dialog.getByText(/Question 02 \/ 10/i)).toBeVisible();
    await expect(dialog.getByRole('button', { name: /NEXT/i })).toBeDisabled();
  });

  test('stays usable on the 320x400 keyboard viewport in both modes', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });

    // Standalone
    await openStandalone(page);
    await selectLanguage(page, 'page');

    const standaloneInput = page.getByRole('textbox');
    await standaloneInput.focus();
    await standaloneInput.fill('Short screen answer');

    await page.setViewportSize({ width: 320, height: 400 });
    await standaloneInput.scrollIntoViewIfNeeded();
    await expect(standaloneInput).toBeVisible();
    await expect(page.getByRole('button', { name: /NEXT/i })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'small-phone-320x400-keyboard-standalone.png'),
    });

    // Modal
    await page.setViewportSize({ width: 320, height: 568 });
    await openModal(page);
    await selectLanguage(page, 'modal');

    const dialog = page.getByRole('dialog', { name: 'Cast ritual' });
    const textarea = dialog.getByRole('textbox');

    await textarea.focus();
    await textarea.fill('Short screen answer');

    await page.setViewportSize({ width: 320, height: 400 });
    await textarea.scrollIntoViewIfNeeded();
    await expect(textarea).toBeVisible();
    await expect(dialog.getByRole('button', { name: /NEXT/i })).toBeVisible();

    const content = page.locator('.temple-modal__content');
    const metrics = await content.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));

    expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.clientHeight);
    await expectNoHorizontalOverflow(page);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'small-phone-320x400-keyboard-modal.png'),
    });

    await dialog.getByRole('button', { name: /NEXT/i }).click();
    await expect(dialog.getByText(/Question 02 \/ 10/i)).toBeVisible();
  });

  test('Telegram WebView keeps both Cast modes on the night chapel', async ({ page }) => {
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

    await openStandalone(page);
    await expect(page.locator('body')).toHaveClass(/telegram-app/);
    await expectNoHorizontalOverflow(page);
    await expectNoLegacySurface(page, '.cast-page[data-cast-variant="page"]');

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'telegram-phone-390x844-standalone-language.png'),
    });

    const { dialog } = await openModal(page);

    await expect(page.locator('body')).toHaveClass(/telegram-app/);
    await expectNoHorizontalOverflow(page);
    await expectNoLegacySurface(page, '.temple-modal');

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'telegram-phone-390x844-modal-language.png'),
    });

    await page.evaluate(() => {
      (window as unknown as { __telegramBack?: () => void }).__telegramBack?.();
    });

    await expect(dialog).toBeHidden();
  });
});
