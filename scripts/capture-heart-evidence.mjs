/**
 * Capture the heart demo at desktop and Telegram widths.
 *
 * This is visual-regression evidence only. It uses the locally installed
 * Chromium (or CHROME_PATH) against the static gallery produced by
 * `pnpm demo:heart`; it never starts a server, calls Supabase or deploys.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const GALLERY = path.resolve(ROOT, 'artifacts/heart-profile/index.html');
const SHOTS = path.resolve(ROOT, 'artifacts/heart-profile/screenshots');
const STATES = [0, 3, 38, 100];
const VIEWPORTS = [
  { label: 'desktop-1440x900', width: 1440, height: 900 },
  { label: 'telegram-390x844', width: 390, height: 844 },
];

if (!fs.existsSync(GALLERY)) {
  throw new Error('Run `pnpm demo:heart` before capturing evidence.');
}

fs.mkdirSync(SHOTS, { recursive: true });

const executablePath =
  process.env.CHROME_PATH ||
  ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find((candidate) =>
    fs.existsSync(candidate)
  );

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const manifest = [];

try {
  for (const viewport of VIEWPORTS) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      colorScheme: 'dark',
    });

    await page.goto(pathToFileURL(GALLERY).href, { waitUntil: 'load' });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );

    await page.screenshot({
      path: path.join(SHOTS, `profile-${viewport.label}.png`),
      fullPage: true,
    });

    for (const fragments of STATES) {
      const card = page.locator(`section[data-fragments="${fragments}"]`);
      await card.screenshot({
        path: path.join(SHOTS, `state-${fragments}-${viewport.label}.png`),
      });

      const filled = await card.locator('[data-filled="true"]').count();
      const aria = await card.locator('svg[role="img"]').getAttribute('aria-label');
      manifest.push({
        viewport: viewport.label,
        fragments,
        filled,
        aria,
        overflow,
      });
    }

    await page.close();
  }
} finally {
  await browser.close();
}

fs.writeFileSync(
  path.resolve(ROOT, 'artifacts/heart-profile/manifest.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), manifest }, null, 2)}\n`,
  'utf8'
);

for (const row of manifest) {
  console.log(
    `${row.viewport} fragments=${row.fragments} filled=${row.filled} overflow=${row.overflow} aria="${row.aria}"`
  );
}
