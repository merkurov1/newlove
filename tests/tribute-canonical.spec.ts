import { test, expect, type Page } from '@playwright/test';

/**
 * Canonical Tribute coverage.
 *
 * These tests prove the URL contract, the one-tap checkout path and the
 * desktop / mobile / Telegram layouts. They mock Stripe and the summary API;
 * they do not prove live Stripe wallet availability or real device behavior.
 */

const CHECKOUT_URL = 'https://checkout.stripe.com/c/pay/test';

type CheckoutBody = Record<string, unknown>;

async function mockTributeApis(page: Page): Promise<CheckoutBody[]> {
  const bodies: CheckoutBody[] = [];

  await page.route('**/api/tribute/summary', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ total: 42 }),
    });
  });

  await page.route('**/api/tribute/checkout', async (route) => {
    bodies.push(JSON.parse(route.request().postData() || '{}'));

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        url: CHECKOUT_URL,
        sessionId: 'cs_test_1234567890',
      }),
    });
  });

  await page.route('https://checkout.stripe.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<html><body><h1>Stripe Hosted Checkout</h1></body></html>',
    });
  });

  return bodies;
}

async function amountChoiceIsAboveTheFold(page: Page) {
  const viewport = page.viewportSize();

  expect(viewport).not.toBeNull();

  for (const locator of [
    page.getByRole('button', { name: /Offer \$5 for the Temple/ }),
    page.getByRole('button', { name: /Offer \$20 for the Temple/ }),
    page.getByRole('button', { name: /Offer \$100 for the Temple/ }),
    page.getByRole('textbox', { name: 'Custom tribute amount' }),
  ]) {
    const box = await locator.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(viewport!.height);
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('legacy /temple/support redirects', () => {
  test('redirects to the canonical Tribute page and keeps only safe params', async ({ page }) => {
    await page.goto(
      '/temple/support?amount=20&pierrot=ptri_abc123&session_id=cs_test_secret&status=success'
    );
    await page.waitForURL('**/tribute?**');

    const url = new URL(page.url());

    expect(url.pathname).toBe('/tribute');
    expect(url.searchParams.get('amount')).toBe('20');
    expect(url.searchParams.get('pierrot')).toBe('ptri_abc123');
    expect(url.searchParams.has('session_id')).toBe(false);
    expect(url.searchParams.has('status')).toBe(false);
  });

  test('preserves each locale when redirecting', async ({ page }) => {
    for (const [alias, target] of [
      ['/ru/temple/support', '/ru/tribute'],
      ['/de/temple/support', '/de/tribute'],
      ['/fr/temple/support', '/fr/tribute'],
      ['/es/temple/support', '/es/tribute'],
    ] as const) {
      await page.goto(`${alias}?amount=5`);
      await page.waitForURL(`**${target}?**`);

      const url = new URL(page.url());

      expect(url.pathname).toBe(target);
      expect(url.searchParams.get('amount')).toBe('5');
    }
  });
});

test.describe('canonical /tribute checkout path', () => {
  test('desktop: one preset selection opens Stripe with no extra fields', async ({ page }) => {
    const bodies = await mockTributeApis(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/tribute');

    await expect(page.getByTestId('tribute-page')).toBeVisible();
    await expect(page.getByTestId('tribute-page')).toHaveAttribute(
      'data-tribute-surface',
      'night-chapel'
    );
    await expect(page.getByTestId('tribute-page')).toHaveAttribute(
      'data-temple-theme',
      'dark'
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // No account, name, email or message field before checkout.
    await expect(page.getByRole('textbox')).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: 'Custom tribute amount' })).toBeVisible();

    await page.getByRole('button', { name: /Offer \$20 for the Temple/ }).click();
    await page.waitForURL('https://checkout.stripe.com/**');

    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ amount: 20, currency: 'usd' });
  });

  test('mobile: amount choices and checkout stay above the first viewport', async ({ page }) => {
    await mockTributeApis(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/tribute');

    await expect(page.getByTestId('tribute-page')).toBeVisible();
    await amountChoiceIsAboveTheFold(page);
  });

  test('Telegram: a Mini App without openLink gets a saved browser hand-off', async ({ page }) => {
    const bodies = await mockTributeApis(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      (window as Window & { Telegram?: unknown }).Telegram = {
        WebApp: {
          initData: 'audit-init-data',
          initDataUnsafe: { user: { id: 1 } },
          HapticFeedback: {
            impactOccurred() {},
            notificationOccurred() {},
          },
        },
      };
    });

    await page.goto('/tribute');

    await page.getByRole('button', { name: /Offer \$5 for the Temple/ }).click();

    await expect(page.getByRole('link', { name: 'Open checkout in browser' })).toHaveAttribute(
      'href',
      CHECKOUT_URL
    );

    expect(new URL(page.url()).pathname).toBe('/tribute');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ amount: 5, currency: 'usd' });
  });
});
