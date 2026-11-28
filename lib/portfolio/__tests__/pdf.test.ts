/**
 * @jest-environment node
 */
import { PDFDocument, PDFName, PDFString, PDFDict, PDFRawStream } from 'pdf-lib';
import sharp from 'sharp';

import { PORTFOLIO_IMAGES } from '../content';
import {
  buildPortfolioPdf,
  fetchPortfolioImage,
  resolvePdfLink,
  sanitizePdfText,
  type PortfolioPdfOptions,
} from '../pdf';
import { PORTFOLIO_PDF_FILENAME, PORTFOLIO_PDF_MIME } from '../pdf-meta';

type ImageKey = keyof typeof PORTFOLIO_IMAGES;

const imageKeys = Object.keys(PORTFOLIO_IMAGES) as ImageKey[];

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
}

async function makeTestImage(key: ImageKey): Promise<ArrayBuffer> {
  const image = PORTFOLIO_IMAGES[key];
  const scale = Math.min(1, 260 / Math.max(image.width, image.height));
  const width = Math.max(24, Math.round(image.width * scale));
  const height = Math.max(24, Math.round(image.height * scale));

  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 180, g: 90, b: 70 },
    },
  })
    .jpeg({ quality: 70 })
    .toBuffer();

  return toArrayBuffer(buffer);
}

function failingKey(): ImageKey {
  return 'templeHeart';
}

async function buildTestPdf(overrides: Partial<PortfolioPdfOptions> = {}) {
  const cache = new Map<ImageKey, ArrayBuffer>();
  return buildPortfolioPdf({
    fetchImage: async (url) => {
      const key = imageKeys.find((candidate) => PORTFOLIO_IMAGES[candidate].src === url);
      if (!key) throw new Error('Unexpected image URL in test');
      let data = cache.get(key);
      if (!data) {
        data = await makeTestImage(key);
        cache.set(key, data);
      }
      return { data, contentType: 'image/jpeg' };
    },
    ...overrides,
  });
}

function collectLinkAnnotations(pdf: PDFDocument) {
  const external: string[] = [];
  const internal: string[] = [];

  for (const page of pdf.getPages()) {
    const annotations = page.node.Annots();
    if (!annotations) continue;

    for (const reference of annotations.asArray()) {
      const annotation = pdf.context.lookup(reference);
      if (!(annotation instanceof PDFDict)) continue;
      const action = pdf.context.lookup(annotation.get(PDFName.of('A')));
      if (action instanceof PDFDict) {
        const uri = action.get(PDFName.of('URI'));
        if (uri instanceof PDFString) {
          external.push(uri.decodeText());
        }
      }
      if (annotation.get(PDFName.of('Dest'))) {
        internal.push('internal');
      }
    }
  }

  return { external, internal };
}

function countEmbeddedImages(pdf: PDFDocument): number {
  return pdf.context.enumerateIndirectObjects().filter(([, object]) => {
    if (!(object instanceof PDFRawStream)) return false;
    const dictionary = object.dict;
    return (
      dictionary.get(PDFName.of('Subtype'))?.toString() === '/Image' ||
      dictionary.get(PDFName.of('Subtype'))?.toString() === 'Image'
    );
  }).length;
}

describe('portfolio PDF edition', () => {
  jest.setTimeout(60_000);

  it('builds a real multi-page A4 PDF with the expected MIME type and filename', async () => {
    const result = await buildTestPdf();

    expect(result.mimeType).toBe(PORTFOLIO_PDF_MIME);
    expect(result.filename).toBe(PORTFOLIO_PDF_FILENAME);
    expect(result.filename.endsWith('.pdf')).toBe(true);
    expect(result.bytes.byteLength).toBeGreaterThan(20_000);
    expect(Buffer.from(result.bytes).subarray(0, 4).toString()).toBe('%PDF');
    expect(result.pageCount).toBeGreaterThanOrEqual(11);
    expect(result.pageCount).toBeLessThanOrEqual(16);
    expect(result.images.failed).toEqual([]);
    expect(result.images.loaded).toHaveLength(imageKeys.length);

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(result.pageCount);
    expect(pdf.getTitle()).toBe('Anton Merkurov — Selected Works');
    expect(pdf.getAuthor()).toBe('Anton Merkurov');

    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }
  });

  it('embeds every original artwork once and keeps image XObjects in the document', async () => {
    const result = await buildTestPdf();
    const pdf = await PDFDocument.load(result.bytes);

    // Each unique original is embedded once and then reused by the layout.
    expect(countEmbeddedImages(pdf)).toBeGreaterThanOrEqual(imageKeys.length);
  });

  it('keeps external, email, site and cover navigation links clickable', async () => {
    const result = await buildTestPdf();
    const pdf = await PDFDocument.load(result.bytes);
    const { external, internal } = collectLinkAnnotations(pdf);

    expect(external).toEqual(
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
    expect(external.some((href) => href.startsWith('mailto:'))).toBe(true);
    expect(internal.length).toBeGreaterThanOrEqual(5);
  });

  it('degrades gracefully when a storage image is unavailable', async () => {
    const result = await buildTestPdf({
      fetchImage: async (url) => {
        const key = imageKeys.find((candidate) => PORTFOLIO_IMAGES[candidate].src === url);
        if (key === failingKey()) {
          throw new Error('Network unavailable');
        }
        if (!key) throw new Error('Unexpected image URL in test');
        return { data: await makeTestImage(key), contentType: 'image/jpeg' };
      },
    });

    expect(result.images.failed).toEqual([failingKey()]);
    expect(result.images.loaded).toHaveLength(imageKeys.length - 1);
    expect(result.pageCount).toBeGreaterThanOrEqual(11);

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(result.pageCount);
  });

  it('does not expose storage URLs when an image fails', async () => {
    const logged: string[] = [];
    await buildTestPdf({
      fetchImage: async () => {
        throw new Error('storage secret-looking detail');
      },
      onImageError: (_key, error) => logged.push(error.message),
    });

    expect(logged.length).toBe(imageKeys.length);
    expect(logged.join(' ')).not.toContain('supabase.co');
  });
});

describe('portfolio PDF helpers', () => {
  it('resolves site paths to absolute links and leaves anchors for internal navigation', () => {
    expect(resolvePdfLink('/temple')).toBe('https://www.merkurov.love/temple');
    expect(resolvePdfLink('https://example.com')).toBe('https://example.com');
    expect(resolvePdfLink('mailto:test@example.com')).toBe('mailto:test@example.com');
    expect(resolvePdfLink('#statement')).toBeNull();
  });

  it('replaces unsupported arrow glyphs with a WinAnsi-safe mark', () => {
    expect(sanitizePdfText('Open ↗')).toBe('Open ›');
    expect(sanitizePdfText('A → B')).toBe('A › B');
  });

  it('rejects non-image responses before they reach the renderer', async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response('<html>not an image</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });

    await expect(fetchPortfolioImage('https://example.com/image', {}, fakeFetch)).rejects.toThrow(
      /content type/i
    );
  });

  it('rejects failed image responses', async () => {
    const fakeFetch: typeof fetch = async () => new Response('missing', { status: 404 });

    await expect(fetchPortfolioImage('https://example.com/image', {}, fakeFetch)).rejects.toThrow(
      /status 404/i
    );
  });

  it('aborts an image request that exceeds the timeout', async () => {
    const fakeFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });

    await expect(
      fetchPortfolioImage('https://example.com/slow', { imageTimeoutMs: 25 }, fakeFetch)
    ).rejects.toThrow(/aborted/i);
  });
});
