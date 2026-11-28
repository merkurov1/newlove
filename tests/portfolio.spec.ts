import fs from 'node:fs/promises';

import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { PDFParse } from 'pdf-parse';

const VIEWPORTS = [
  { label: 'desktop', width: 1440, height: 900 },
  { label: 'tablet', width: 768, height: 1024 },
  { label: 'mobile', width: 390, height: 844 },
] as const;

const PDF_FILENAME = 'Anton-Merkurov-Selected-Works-2026.pdf';

type WindowWithPrintProbe = Window & { __portfolioPrintCalls?: number };

test.describe('/portfolio', () => {
  for (const viewport of VIEWPORTS) {
    test(`renders without horizontal overflow on ${viewport.label}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const response = await page.goto('/portfolio', { waitUntil: 'networkidle' });

      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Anton\s+Merkurov/);
      await expect(
        page.getByRole('button', { name: 'Save this portfolio as a PDF' })
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Heart & Angel', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'The Temple', exact: true })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'After the Monument', exact: true })
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Work and image register', exact: true })
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Research propositions', exact: true })
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Selected projects and practice', exact: true })
      ).toBeVisible();

      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(/between Moscow and London|Moscow and London|London and Moscow/i);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }

  test('Save as PDF downloads a real PDF and never opens the print dialog', async ({ page }) => {
    await page.addInitScript(() => {
      (window as WindowWithPrintProbe).__portfolioPrintCalls = 0;
      (window as WindowWithPrintProbe).print = () => {
        (window as WindowWithPrintProbe).__portfolioPrintCalls =
          ((window as WindowWithPrintProbe).__portfolioPrintCalls ?? 0) + 1;
      };
    });

    await page.goto('/portfolio', { waitUntil: 'networkidle' });

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save this portfolio as a PDF' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(PDF_FILENAME);

    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    const bytes = await fs.readFile(downloadPath as string);

    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    expect(bytes.byteLength).toBeGreaterThan(200_000);
    expect(await page.evaluate(() => (window as WindowWithPrintProbe).__portfolioPrintCalls)).toBe(
      0
    );

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(11);
    for (const pdfPage of pdf.getPages()) {
      const { width, height } = pdfPage.getSize();
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }
  });

  test('the iPad branch opens the PDF result instead of a print dialog', async ({ browser }) => {
    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      viewport: { width: 820, height: 1180 },
      isMobile: true,
      hasTouch: true,
      acceptDownloads: true,
    });

    try {
      const page = await context.newPage();
      await page.addInitScript(() => {
        (window as WindowWithPrintProbe).__portfolioPrintCalls = 0;
        (window as WindowWithPrintProbe).print = () => {
          (window as WindowWithPrintProbe).__portfolioPrintCalls =
            ((window as WindowWithPrintProbe).__portfolioPrintCalls ?? 0) + 1;
        };
      });

      await page.goto('/portfolio', { waitUntil: 'networkidle' });

      const downloadPromise = page
        .waitForEvent('download')
        .then((download) => ({ kind: 'download' as const, download }))
        .catch(() => null);
      const popupPromise = page
        .waitForEvent('popup')
        .then((popup) => ({ kind: 'popup' as const, popup }))
        .catch(() => null);

      await page.getByRole('button', { name: 'Save this portfolio as a PDF' }).click();

      const outcome = await Promise.race([
        downloadPromise,
        popupPromise,
        new Promise<{ kind: 'timeout' }>((resolve) =>
          setTimeout(() => resolve({ kind: 'timeout' }), 15_000)
        ),
      ]);

      expect(outcome).not.toBeNull();
      expect(outcome?.kind).not.toBe('timeout');

      if (outcome?.kind === 'download') {
        expect(outcome.download.suggestedFilename()).toBe(PDF_FILENAME);
      } else if (outcome?.kind === 'popup') {
        await outcome.popup.waitForLoadState('domcontentloaded').catch(() => undefined);
        expect(outcome.popup.url()).toContain('/portfolio/pdf');
      }

      expect(
        await page.evaluate(() => (window as WindowWithPrintProbe).__portfolioPrintCalls)
      ).toBe(0);
    } finally {
      await context.close();
    }
  });

  test('the downloaded PDF keeps the editorial text and clickable links', async ({ request }) => {
    const response = await request.get('/portfolio/pdf');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    expect(response.headers()['content-disposition']).toContain(PDF_FILENAME);

    const bytes = await response.body();
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    const text = await parser.getText();
    const info = await parser.getInfo({ parsePageInfo: true });
    await parser.destroy();

    const body = text.text.replace(/\s+/g, ' ');

    for (const phrase of [
      'Anton Merkurov',
      'One artistic system',
      'Heart & Angel',
      'Painting & Drawing',
      'Physical Objects',
      'Street Interventions',
      'Digital Artifacts',
      'The Temple',
      'A Shared World',
      'Other rooms of the same practice',
      'For residencies, exhibitions, institutions and commissions.',
      'merkurov@gmail.com',
      'Heart & Angel — the World.',
    ]) {
      expect(body).toContain(phrase);
    }

    expect(body).not.toContain('Image could not be loaded');

    const links = info.pages.flatMap((pdfPage) =>
      (pdfPage.links ?? []).map((link) => String(link.url ?? link.href ?? link))
    );

    expect(links).toEqual(
      expect.arrayContaining([
        'mailto:merkurov@gmail.com?subject=Portfolio%20enquiry',
        'https://www.instagram.com/heart_and_angel',
        'https://t.me/heartandangel',
        'https://www.merkurov.love/temple',
        'https://www.merkurov.love/unframed',
        'https://www.merkurov.love/heritage',
        'https://www.merkurov.love/media',
      ])
    );

    expect(info.total).toBeGreaterThanOrEqual(11);
  });

  test('the portfolio stylesheet no longer defines a browser print edition', async ({ page }) => {
    await page.goto('/portfolio', { waitUntil: 'networkidle' });

    const usesPrintStylesheet = await page.evaluate(() => {
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSMediaRule && rule.conditionText.includes('print')) {
            return true;
          }
          if (rule.cssText.includes('size: A4')) return true;
        }
      }
      return false;
    });

    expect(usesPrintStylesheet).toBe(false);
  });
});
