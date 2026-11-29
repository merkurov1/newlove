/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  extractFlowCoverFromBody,
  normalizeFlowItem,
  readExplicitFlowCover,
} from '../content';
import { resolveFlowMetadataFromContent } from '../metadata';

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cover-item',
    slug: 'cover-item',
    title: null,
    body_md: '',
    source_url: null,
    type: 'article',
    lang: 'en',
    status: 'published',
    visibility: 'public',
    metadata: {},
    published_at: '2026-11-28T09:00:00.000Z',
    updated_at: '2026-11-28T10:00:00.000Z',
    ...overrides,
  } as any;
}

describe('Flow editorial cover — eligibility', () => {
  it('uses an explicit metadata.cover string and keeps it out of the gallery', () => {
    const content = normalizeFlowItem(
      item({
        body_md: 'The article body.',
        metadata: {
          cover: 'https://cdn.example.com/cover.jpg',
          images: [
            'https://cdn.example.com/cover.jpg',
            'https://cdn.example.com/body-1.jpg',
            'https://cdn.example.com/body-2.jpg',
          ],
        },
      })
    );

    expect(content.cover?.url).toBe('https://cdn.example.com/cover.jpg');
    expect(content.images).toHaveLength(3);
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/body-1.jpg',
      'https://cdn.example.com/body-2.jpg',
    ]);
    expect(content.body).toBe('The article body.');
  });

  it('preserves cover caption, credit and click-through link from a cover record', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          cover: {
            url: 'https://cdn.example.com/cover.jpg',
            alt: 'The cover photograph',
            caption: 'Morning light',
            credit: 'Photo: A. Merkurov',
            href: 'https://example.com/photo-story',
          },
        },
      })
    );

    expect(content.cover).toMatchObject({
      url: 'https://cdn.example.com/cover.jpg',
      alt: 'The cover photograph',
      caption: 'Morning light',
      credit: 'Photo: A. Merkurov',
      link: 'https://example.com/photo-story',
    });
    expect(content.gallery).toHaveLength(0);
  });

  it('merges an explicit marker with the matching image record (dimensions, credit)', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          cover: 'https://cdn.example.com/cover.jpg',
          images: [
            {
              url: 'https://cdn.example.com/cover.jpg',
              width: 2400,
              height: 1600,
              mime: 'image/jpeg',
              credit: 'Studio archive',
            },
            { url: 'https://cdn.example.com/second.jpg' },
          ],
        },
      })
    );

    expect(content.cover?.width).toBe(2400);
    expect(content.cover?.height).toBe(1600);
    expect(content.cover?.mime).toBe('image/jpeg');
    expect(content.cover?.credit).toBe('Studio archive');
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/second.jpg',
    ]);
  });

  it('keeps explicit cover caption, credit and link over the gallery record', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          cover: {
            url: 'https://cdn.example.com/cover.jpg',
            alt: 'Editorial alt',
            caption: 'Editorial caption',
            credit: 'Photo: A. Merkurov',
            href: 'https://example.com/photo-story',
          },
          images: [
            {
              url: 'https://cdn.example.com/cover.jpg',
              caption: 'Upload file name',
              credit: 'Stale credit',
              href: 'https://stale.example',
              width: 2400,
              height: 1600,
            },
          ],
        },
      })
    );

    expect(content.cover).toMatchObject({
      caption: 'Editorial caption',
      alt: 'Editorial alt',
      credit: 'Photo: A. Merkurov',
      link: 'https://example.com/photo-story',
      width: 2400,
      height: 1600,
    });
  });

  it('keeps the remaining gallery in its original order when a middle image is the cover', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          cover: 'https://cdn.example.com/two.jpg',
          images: [
            'https://cdn.example.com/one.jpg',
            'https://cdn.example.com/two.jpg',
            'https://cdn.example.com/three.jpg',
          ],
        },
      })
    );

    expect(content.cover?.url).toBe('https://cdn.example.com/two.jpg');
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/one.jpg',
      'https://cdn.example.com/three.jpg',
    ]);
  });

  it('accepts an images[] record marked as cover', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          images: [
            { url: 'https://cdn.example.com/one.jpg' },
            { url: 'https://cdn.example.com/two.jpg', is_cover: true },
          ],
        },
      })
    );

    expect(content.cover?.url).toBe('https://cdn.example.com/two.jpg');
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/one.jpg',
    ]);
  });

  it('accepts a nested metadata.flow.cover marker', () => {
    const content = normalizeFlowItem(
      item({
        metadata: {
          flow: { cover: 'https://cdn.example.com/nested.jpg' },
        },
      })
    );

    expect(content.cover?.url).toBe('https://cdn.example.com/nested.jpg');
  });

  it('does not promote the first gallery image when no marker exists', () => {
    const content = normalizeFlowItem(
      item({
        type: 'photo',
        body_md: '',
        metadata: {
          images: [
            'https://cdn.example.com/one.jpg',
            'https://cdn.example.com/two.jpg',
          ],
        },
      })
    );

    expect(content.cover).toBeNull();
    expect(content.gallery).toEqual(content.images);
    expect(content.images).toHaveLength(2);
  });

  it('does not promote a link-preview or legacy OG image to a cover', () => {
    const content = normalizeFlowItem(
      item({
        type: 'link',
        source_url: 'https://example.com/story',
        metadata: {
          link_preview: {
            url: 'https://example.com/story',
            image: 'https://example.com/preview.jpg',
          },
          og_image: 'https://example.com/preview.jpg',
          image: 'https://example.com/preview.jpg',
        },
      })
    );

    expect(content.cover).toBeNull();
    expect(content.gallery.every((image) => image.url !== 'https://example.com/preview.jpg')).toBe(
      true
    );
  });

  it('keeps a single photo post intact without an explicit marker', () => {
    const content = normalizeFlowItem(
      item({
        type: 'photo',
        body_md: '',
        metadata: { images: ['https://cdn.example.com/only.jpg'] },
      })
    );

    expect(content.cover).toBeNull();
    expect(content.images).toHaveLength(1);
    expect(content.gallery).toHaveLength(1);
  });

  it('ignores unsupported or unsafe cover markers', () => {
    expect(readExplicitFlowCover({ cover: 'javascript:alert(1)' })).toBeNull();
    expect(readExplicitFlowCover({ cover: { url: 'not a url' } })).toBeNull();
    expect(readExplicitFlowCover({ images: ['https://cdn.example.com/a.jpg'] })).toBeNull();
  });
});

describe('Flow editorial cover — body deduplication', () => {
  it('removes a leading Markdown image from the body exactly once', () => {
    const content = normalizeFlowItem(
      item({
        body_md:
          '![Morning light](https://cdn.example.com/cover.jpg)\n\nThe article body stays.',
        metadata: {
          cover: 'https://cdn.example.com/cover.jpg',
          images: [
            'https://cdn.example.com/cover.jpg',
            'https://cdn.example.com/gallery.jpg',
          ],
        },
      })
    );

    expect(content.body).not.toContain('cdn.example.com/cover.jpg');
    expect(content.body).toContain('The article body stays.');
    expect(content.cover?.caption).toBe('Morning light');
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/gallery.jpg',
    ]);
  });

  it('preserves the wrapper link and alt text of a linked Markdown cover', () => {
    const content = normalizeFlowItem(
      item({
        body_md:
          '[![Temple](https://cdn.example.com/cover.jpg)](https://example.com/temple)\n\nText.',
        metadata: { cover: 'https://cdn.example.com/cover.jpg' },
      })
    );

    expect(content.body).toBe('Text.');
    expect(content.cover?.caption).toBe('Temple');
    expect(content.cover?.link).toBe('https://example.com/temple');
    expect(content.body).not.toContain('cdn.example.com/cover.jpg');
  });

  it('removes a linked or standalone HTML image once', () => {
    const linked = extractFlowCoverFromBody(
      '<a href="https://example.com/source"><img src="https://cdn.example.com/c.jpg" alt="C"></a><p>Text</p>',
      'https://cdn.example.com/c.jpg'
    );
    expect(linked?.body).toBe('<p>Text</p>');
    expect(linked?.link).toBe('https://example.com/source');

    const standalone = extractFlowCoverFromBody(
      '<img src="https://cdn.example.com/c.jpg" alt="C"><p>Text</p>',
      'https://cdn.example.com/c.jpg'
    );
    expect(standalone?.body).toBe('<p>Text</p>');
    expect(standalone?.alt).toBe('C');
  });

  it('leaves a plain text link to the cover URL untouched', () => {
    const body = 'See [the photo](https://cdn.example.com/cover.jpg).';
    const result = extractFlowCoverFromBody(body, 'https://cdn.example.com/cover.jpg');

    expect(result).toBeNull();
  });

  it('removes one body occurrence and keeps later gallery images in order', () => {
    const content = normalizeFlowItem(
      item({
        body_md: [
          '![Cover](https://cdn.example.com/cover.jpg)',
          '',
          'Opening sentence.',
          '',
          '![Second](https://cdn.example.com/second.jpg)',
          '',
          'Closing sentence.',
        ].join('\n'),
        metadata: {
          cover: 'https://cdn.example.com/cover.jpg',
          images: [
            'https://cdn.example.com/cover.jpg',
            'https://cdn.example.com/second.jpg',
          ],
        },
      })
    );

    expect(content.body?.match(/cdn\.example\.com\/cover\.jpg/g) ?? []).toHaveLength(0);
    expect(content.body).toContain('Opening sentence.');
    expect(content.body).toContain('Closing sentence.');
    expect(content.body).toContain('cdn.example.com/second.jpg');
    expect(content.gallery.map((image) => image.url)).toEqual([
      'https://cdn.example.com/second.jpg',
    ]);
  });
});

describe('Flow editorial cover — metadata selection', () => {
  it('exposes the explicit cover and uses it for the social preview', () => {
    const content = normalizeFlowItem(
      item({
        body_md: 'Body.',
        metadata: {
          cover: {
            url: 'https://cdn.example.com/cover.jpg',
            alt: 'Cover alt',
            width: 2000,
            height: 1200,
            mime: 'image/jpeg',
          },
          images: [
            'https://cdn.example.com/body.jpg',
            'https://cdn.example.com/cover.jpg',
          ],
        },
      })
    );

    const metadata = resolveFlowMetadataFromContent(content);
    expect(metadata.coverImage).toBe('https://cdn.example.com/cover.jpg');
    expect(metadata.previewImage).toBe('https://cdn.example.com/cover.jpg');
    expect(metadata.imageAlt).toBe('Cover alt');
    expect(metadata.imageWidth).toBe(2000);
    expect(metadata.imageHeight).toBe(1200);
    expect(metadata.imageType).toBe('image/jpeg');
    expect(metadata.isGeneratedCard).toBe(false);
  });

  it('keeps an attached image as social fallback but never reports it as a cover', () => {
    const content = normalizeFlowItem(
      item({
        body_md: 'Body.',
        metadata: { images: ['https://cdn.example.com/attached.jpg'] },
      })
    );

    const metadata = resolveFlowMetadataFromContent(content);
    expect(metadata.coverImage).toBeNull();
    expect(metadata.previewImage).toBe('https://cdn.example.com/attached.jpg');
  });

  it('keeps the branded card as social fallback when nothing is attached', () => {
    const content = normalizeFlowItem(item({ body_md: 'A quiet note.' }));
    const metadata = resolveFlowMetadataFromContent(content);

    expect(metadata.coverImage).toBeNull();
    expect(metadata.isGeneratedCard).toBe(true);
    expect(metadata.previewImage).toContain('/flow/cover-item/og?v=');
  });
});
