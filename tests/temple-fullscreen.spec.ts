import { test, expect, type Page } from '@playwright/test';

/**
 * These tests use a deterministic WebApp stub. They prove the API calls,
 * fallbacks, safe-area CSS contract and Sanctuary layout in a browser; they do
 * not prove physical iOS/Android client behaviour (see the task report).
 */

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js';

const FEED = {
  ok: true,
  data: [],
  stats: {
    completedRituals: 42,
    namedAuthors: 3,
    vigilSparks: 9,
    byType: {},
    windowDays: 30,
    windowStart: '2026-10-25T12:00:00.000Z',
    windowEnd: '2026-11-24T12:00:00.000Z',
    excluded: { infrastructure: 0, incomplete: 0 },
    truncated: false,
  },
  meta: {
    generatedAt: '2026-11-24T12:00:00.000Z',
    cachedAt: '2026-11-24T12:00:00.000Z',
    ttlSeconds: 60,
    traceLimit: 7,
    windowDays: 30,
    stale: false,
    cache: 'miss',
    truncated: false,
    definitions: {},
  },
  error: null,
};

type FullscreenMode = 'supported' | 'missing' | 'rejected';

type InstallOptions = {
  platform: 'ios' | 'android';
  mode: FullscreenMode;
  safeTop?: number;
  contentTop?: number;
  safeBottom?: number;
};

type FullscreenTestWindow = Window & {
  __templeFullscreen?: {
    calls: string[];
    setInsets: (input: {
      safeTop: number;
      contentTop: number;
      safeBottom: number;
      viewportHeight: number;
      viewportStableHeight: number;
    }) => void;
  };
};

async function installTelegram(page: Page, options: InstallOptions) {
  await page.route(SDK_URL, (route) => route.abort());

  await page.addInitScript(
    ({ platform, mode, safeTop, contentTop, safeBottom }) => {
      const calls: string[] = [];
      const handlers = new Map<string, (payload?: unknown) => void>();
      const webApp: Record<string, unknown> = {
        initData: 'query_id=fullscreen-test&user=%7B%22id%22%3A1%7D&auth_date=1&hash=test',
        platform,
        version: '8.0',
        viewportHeight: window.innerHeight,
        viewportStableHeight: window.innerHeight,
        safeAreaInset: { top: safeTop, right: 0, bottom: safeBottom, left: 0 },
        contentSafeAreaInset: { top: contentTop, right: 0, bottom: safeBottom, left: 0 },
        isExpanded: true,
        isFullscreen: false,
        colorScheme: 'dark',
        themeParams: { bg_color: '#080817', text_color: '#f1e7d2' },
        ready() {
          calls.push('ready');
        },
        expand() {
          calls.push('expand');
        },
        exitFullscreen() {
          calls.push('exitFullscreen');
          webApp.isFullscreen = false;
          handlers.get('fullscreenChanged')?.();
        },
        setHeaderColor() {},
        setBackgroundColor() {},
        setBottomBarColor() {},
        onEvent(event: string, handler: (payload?: unknown) => void) {
          handlers.set(event, handler);
        },
        offEvent(event: string) {
          handlers.delete(event);
        },
        HapticFeedback: {
          impactOccurred() {},
          notificationOccurred() {},
          selectionChanged() {},
        },
        BackButton: {
          show() {},
          hide() {},
          onClick() {},
          offClick() {},
        },
      };

      if (mode !== 'missing') {
        webApp.requestFullscreen = () => {
          calls.push('requestFullscreen');

          if (mode === 'rejected') {
            handlers.get('fullscreenFailed')?.({ error: 'UNSUPPORTED' });
            return;
          }

          webApp.isFullscreen = true;
          handlers.get('fullscreenChanged')?.();
        };
      }

      (window as unknown as FullscreenTestWindow).__templeFullscreen = {
        calls,
        setInsets({ safeTop: nextSafeTop, contentTop: nextContentTop, safeBottom: nextBottom, viewportHeight, viewportStableHeight }) {
          webApp.safeAreaInset = { top: nextSafeTop, right: 0, bottom: nextBottom, left: 0 };
          webApp.contentSafeAreaInset = {
            top: nextContentTop,
            right: 0,
            bottom: nextBottom,
            left: 0,
          };
          webApp.viewportHeight = viewportHeight;
          webApp.viewportStableHeight = viewportStableHeight;
          handlers.get('safeAreaChanged')?.();
          handlers.get('contentSafeAreaChanged')?.();
          handlers.get('viewportChanged')?.();
        },
      };

      (window as unknown as { Telegram?: unknown }).Telegram = { WebApp: webApp };
    },
    {
      platform: options.platform,
      mode: options.mode,
      safeTop: options.safeTop ?? 47,
      contentTop: options.contentTop ?? 59,
      safeBottom: options.safeBottom ?? 34,
    }
  );
}

async function mockPublicApis(page: Page) {
  await page.route('**/api/temple_logs/chronicles*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        events: [],
        pageInfo: { nextCursor: null, hasMore: false, limit: 20 },
        aggregates: {
          completedRituals: 42,
          namedAuthors: 3,
          vigilSparks: 9,
          byType: {},
          windowDays: 30,
          windowStart: '2026-10-25T12:00:00.000Z',
          windowEnd: '2026-11-24T12:00:00.000Z',
          truncated: false,
        },
        error: null,
      }),
    });
  });

  await page.route('**/api/temple_logs*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FEED),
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

async function openTemple(page: Page) {
  await mockPublicApis(page);
  await page.goto('/temple', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('temple-heart').waitFor();
  await expect(page.getByTestId('temple-heart')).toBeVisible();
  await expect(page.getByTestId('temple-topbar')).toBeVisible();
  await page.waitForTimeout(400);
}

async function calls(page: Page) {
  return page.evaluate(() => (window as FullscreenTestWindow).__templeFullscreen?.calls ?? []);
}

async function cssVariable(page: Page, name: string) {
  return page.evaluate(
    (property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(),
    name
  );
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );

  expect(overflow).toBeLessThanOrEqual(1);
}

for (const platform of ['ios', 'android'] as const) {
  test(`${platform} Sanctuary enters the Telegram fullscreen API once`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installTelegram(page, { platform, mode: 'supported' });
    await openTemple(page);

    await expect(page.locator('body')).toHaveClass(/telegram-app/);
    await expect.poll(async () => (await calls(page)).includes('requestFullscreen')).toBe(true);
    expect((await calls(page)).filter((call) => call === 'requestFullscreen')).toHaveLength(1);

    await expect(page.locator('body')).toHaveClass(/telegram-fullscreen-close/);
    await expect(page.locator('html')).toHaveAttribute('data-telegram-fullscreen', 'true');

    // The combined safe area uses the larger of safeAreaInset and
    // contentSafeAreaInset; the source content inset stays inspectable.
    expect(await cssVariable(page, '--tg-safe-area-top')).toBe('59px');
    expect(await cssVariable(page, '--tg-content-safe-area-top')).toBe('59px');
    expect(await cssVariable(page, '--tg-safe-area-bottom')).toBe('34px');

    const header = await page.getByTestId('temple-topbar').boundingBox();

    expect(header).not.toBeNull();
    expect(header!.y).toBeGreaterThanOrEqual(59);

    await expect(page.locator('section[aria-label="Rituals"] a[data-ritual]')).toHaveCount(4);
    await expect(page.getByTestId('temple-heart')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // The Chronicles modal is portalled outside the page; its own overlay must
    // still respect the fullscreen safe area.
    await page.getByRole('button', { name: 'Open full Chronicles' }).click();

    const dialog = page.getByRole('dialog', { name: 'Chronicles' });

    await expect(dialog).toBeVisible();

    const dialogBox = await dialog.boundingBox();

    expect(dialogBox).not.toBeNull();
    expect(dialogBox!.y).toBeGreaterThanOrEqual(59);

    await page.keyboard.press('Escape');

    await expect(dialog).toHaveCount(0);

    // Bottom content stays reachable and clear of the system bottom area.
    const footer = page.locator('[data-temple-theme="dark"] footer').first();

    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeVisible();

    const footerBox = await footer.boundingBox();

    expect(footerBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(844);
    await expectNoHorizontalOverflow(page);
  });
}

test('unsupported client stays expanded and keeps the Sanctuary usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installTelegram(page, { platform: 'ios', mode: 'missing' });
  await openTemple(page);

  await expect(page.locator('body')).toHaveClass(/telegram-app/);
  await expect.poll(async () => (await calls(page)).includes('expand')).toBe(true);
  expect(await calls(page)).not.toContain('requestFullscreen');
  await expect(page.locator('body')).not.toHaveClass(/telegram-fullscreen-close/);
  await expect(page.getByTestId('temple-topbar')).toBeVisible();
  await expect(page.locator('section[aria-label="Rituals"] a[data-ritual]')).toHaveCount(4);
  await expectNoHorizontalOverflow(page);
});

test('rejected fullscreen falls back to expand without a layout break', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installTelegram(page, { platform: 'android', mode: 'rejected' });
  await openTemple(page);

  await expect.poll(async () => (await calls(page)).includes('requestFullscreen')).toBe(true);
  expect((await calls(page)).filter((call) => call === 'requestFullscreen')).toHaveLength(1);
  await expect
    .poll(async () => (await calls(page)).filter((call) => call === 'expand').length)
    .toBeGreaterThanOrEqual(2);

  await expect(page.locator('body')).not.toHaveClass(/telegram-fullscreen-close/);
  await expect(page.locator('html')).not.toHaveAttribute('data-telegram-fullscreen', 'true');
  await expect(page.getByTestId('temple-topbar')).toBeVisible();
  await expect(page.getByTestId('temple-heart')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('navigation and resize never repeat the fullscreen request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installTelegram(page, { platform: 'ios', mode: 'supported' });
  await openTemple(page);

  await expect.poll(async () => (await calls(page)).includes('requestFullscreen')).toBe(true);

  await page.getByRole('link', { name: /support the temple/i }).click();
  await page.waitForURL('**/tribute');

  // Tribute is a canonical full page rather than the intercepted support modal.
  // The link therefore starts a new document, and its init script resets the
  // call log. A new WebApp instance is allowed exactly one request, so wait for
  // that document to finish mounting instead of reading the log mid-navigation.
  await expect
    .poll(async () => (await calls(page)).filter((call) => call === 'requestFullscreen').length)
    .toBe(1);

  await page.goBack();
  await page.waitForURL('**/temple');
  await page.getByTestId('temple-topbar').waitFor();

  await expect
    .poll(async () => (await calls(page)).filter((call) => call === 'requestFullscreen').length)
    .toBe(1);

  await page.evaluate(() => {
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('orientationchange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);

  expect((await calls(page)).filter((call) => call === 'requestFullscreen')).toHaveLength(1);
  await expect(page.locator('body')).toHaveClass(/telegram-fullscreen-close/);
});

test('content safe area and viewport updates keep the header clear', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installTelegram(page, { platform: 'android', mode: 'supported' });
  await openTemple(page);

  await expect.poll(async () => (await calls(page)).includes('requestFullscreen')).toBe(true);

  await page.evaluate(() => {
    (window as FullscreenTestWindow).__templeFullscreen?.setInsets({
      safeTop: 80,
      contentTop: 96,
      safeBottom: 40,
      viewportHeight: 700,
      viewportStableHeight: 760,
    });
  });

  await expect.poll(() => cssVariable(page, '--tg-safe-area-top')).toBe('96px');
  expect(await cssVariable(page, '--tg-content-safe-area-top')).toBe('96px');
  expect(await cssVariable(page, '--tg-safe-area-bottom')).toBe('40px');
  expect(await cssVariable(page, '--tg-content-safe-area-bottom')).toBe('40px');
  expect(await cssVariable(page, '--tg-viewport-height')).toBe('700px');
  expect(await cssVariable(page, '--tg-viewport-stable-height')).toBe('760px');

  const header = await page.getByTestId('temple-topbar').boundingBox();

  expect(header).not.toBeNull();
  expect(header!.y).toBeGreaterThanOrEqual(96);
  await expectNoHorizontalOverflow(page);
});

test('ordinary web Sanctuary keeps the browser layout and has no Telegram controls', async ({
  page,
}) => {
  await page.route(SDK_URL, (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await openTemple(page);

  await expect(page.locator('body')).not.toHaveClass(/telegram-app/);
  await expect(page.locator('body')).not.toHaveClass(/telegram-fullscreen-close/);
  await expect(page.getByRole('link', { name: 'Back to World' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Temple navigation' })).toHaveCount(0);
  expect(await cssVariable(page, '--tg-safe-area-top')).toBe('0px');
  expect(await cssVariable(page, '--tg-content-safe-area-top')).toBe('0px');
  await expectNoHorizontalOverflow(page);
});
