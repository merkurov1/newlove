const { chromium } = require('@playwright/test');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route('**/api/vigil/state*', (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({
      supporterCount: 12, lastLitAt: new Date(Date.now() - 3.6e6).toISOString(),
      flameExpiresAt: new Date(Date.now() + 2.1e7).toISOString(), flameLit: true,
      windowStartedAt: new Date(Date.now() - 8.64e7).toISOString(), updatedAt: new Date().toISOString(),
      lifetimeTotal: 137, uniqueParticipants: 96, returningParticipants: 21, repeatRate: 0.2,
      telegramParticipants: 60, supabaseParticipants: 36, analyticsSince: '2026-11-16T00:00:00.000Z', analyticsAvailable: true,
    }),
  }));
  await page.route('**/api/temple_logs*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"data":[],"stats":null,"meta":{},"error":null}' }));
  await page.route('**/api/tribute/summary*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"total":0}' }));
  await page.goto('http://localhost:3000/temple', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const boxes = await page.evaluate(() => {
    const sel = (s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    };
    return {
      niche: sel('[data-testid="temple-altar"]'),
      shelf: sel('[data-testid="temple-altar"] > span:nth-child(4)'),
      heart: sel('[data-testid="temple-heart-pulse"]'),
      caption: sel('[class*="vigilCaption"]'),
      meta: sel('[class*="vigilMeta"]'),
      ring: sel('[data-testid="temple-vigil-ring"]'),
    };
  });
  console.log(JSON.stringify(boxes, null, 2));
  await page.screenshot({ path: 'test-results/temple-desktop-final.png' });
  await browser.close();
})();
