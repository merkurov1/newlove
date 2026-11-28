/**
 * @jest-environment node
 */
import { buildPortfolioPdf } from '@/lib/portfolio/pdf';
import { PORTFOLIO_PDF_FILENAME } from '@/lib/portfolio/pdf-meta';

import { GET } from '../route';

jest.mock('@/lib/portfolio/pdf', () => ({
  buildPortfolioPdf: jest.fn(),
}));

const buildMock = buildPortfolioPdf as jest.MockedFunction<typeof buildPortfolioPdf>;

function pdfResult(overrides: { failed?: string[] } = {}) {
  return {
    bytes: Uint8Array.from(Buffer.from('%PDF-1.7\n%%EOF\n')),
    filename: PORTFOLIO_PDF_FILENAME,
    mimeType: 'application/pdf',
    pageCount: 12,
    images: { loaded: ['heroPainting'], failed: overrides.failed ?? [] },
  };
}

describe('GET /portfolio/pdf', () => {
  beforeEach(() => {
    buildMock.mockReset();
  });

  it('returns a downloadable PDF with the canonical filename and MIME type', async () => {
    buildMock.mockResolvedValue(pdfResult());
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="${PORTFOLIO_PDF_FILENAME}"`
    );
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cache-control')).toContain('s-maxage=3600');

    const body = Buffer.from(await response.arrayBuffer());
    expect(body.subarray(0, 4).toString()).toBe('%PDF');
    expect(response.headers.get('content-length')).toBe(String(body.byteLength));
  });

  it('does not cache an edition with missing artwork', async () => {
    buildMock.mockResolvedValue(pdfResult({ failed: ['templeHeart'] }));
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('serves an inline PDF for the iOS viewer when requested', async () => {
    buildMock.mockResolvedValue(pdfResult());
    const response = await GET(new Request('https://www.merkurov.love/portfolio/pdf?inline=1'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      `inline; filename="${PORTFOLIO_PDF_FILENAME}"`
    );
    expect(response.headers.get('content-type')).toBe('application/pdf');
  });

  it('returns a small, secret-free 503 when generation fails', async () => {
    buildMock.mockRejectedValue(new Error('upstream https://storage.example/private-key'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await GET();
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body).toBe('The PDF edition is temporarily unavailable. Please try again.');
    expect(body).not.toContain('storage.example');
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });
});
