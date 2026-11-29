import React from 'react';
import { render } from '@testing-library/react';

import FlowItemPage, { generateMetadata } from '../page';
import { getCachedFlowItem, getCachedFlowNeighbors } from '@/lib/flow/items-cash';

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('not found');
  }),
}));

jest.mock('next/link', () => {
  return function MockLink({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: React.ReactNode;
  }) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  };
});

jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => children,
}));

jest.mock('remark-gfm', () => ({
  __esModule: true,
  default: () => undefined,
}));

jest.mock('@/lib/flow/items-cash', () => ({
  getCachedFlowItem: jest.fn(),
  getCachedFlowNeighbors: jest.fn(),
}));

jest.mock('@/components/flow/FlowReaderShell', () => ({
  __esModule: true,
  default: () => <div data-reader-shell />,
}));

jest.mock('@/components/flow/FlowShare', () => ({
  __esModule: true,
  default: () => <div className="flow-share" data-flow-share />,
}));

jest.mock('@/components/flow/FlowHomeScreenPrompt', () => ({
  __esModule: true,
  default: ({ className }: { className?: string }) => (
    <div className={className} data-home-screen />
  ),
}));

const BASE_ITEM = {
  id: 'flow-item-cover',
  title: 'A publication with a cover',
  slug: 'a-publication-with-a-cover',
  lang: 'en',
  type: 'article',
  status: 'published',
  visibility: 'public',
  body_md: 'The article body.',
  metadata: {},
  published_at: '2026-11-28T09:00:00.000Z',
  created_at: '2026-11-28T09:00:00.000Z',
  updated_at: '2026-11-28T10:00:00.000Z',
  bluesky_uri: null,
  telegram_message_id: null,
};

const mockedGetCachedFlowItem = getCachedFlowItem as jest.MockedFunction<typeof getCachedFlowItem>;
const mockedGetCachedFlowNeighbors = getCachedFlowNeighbors as jest.MockedFunction<
  typeof getCachedFlowNeighbors
>;

async function renderPage(overrides: Record<string, unknown> = {}) {
  mockedGetCachedFlowItem.mockResolvedValue({
    item: { ...BASE_ITEM, ...overrides },
    media: [],
    aiContext: null,
  } as Awaited<ReturnType<typeof getCachedFlowItem>>);
  mockedGetCachedFlowNeighbors.mockResolvedValue({ newer: null, older: null });

  const element = await FlowItemPage({
    params: Promise.resolve({ slug: 'a-publication-with-a-cover' }),
  });

  return render(element);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Flow item editorial cover composition', () => {
  it('renders one cover outside the Instant View hero and removes it from the gallery', async () => {
    const { container } = await renderPage({
      metadata: {
        cover: {
          url: 'https://cdn.example.com/cover.jpg',
          alt: 'Cover photograph',
          caption: 'Morning light',
          credit: 'Photo: A. Merkurov',
          href: 'https://example.com/photo-story',
        },
        images: [
          { url: 'https://cdn.example.com/cover.jpg' },
          { url: 'https://cdn.example.com/gallery-1.jpg' },
          { url: 'https://cdn.example.com/gallery-2.jpg' },
        ],
      },
    });

    const article = container.querySelector('article.flow-item');
    const hero = container.querySelector('[data-flow-hero]');
    const covers = container.querySelectorAll('[data-flow-cover]');

    expect(article).not.toBeNull();
    expect(hero).not.toBeNull();
    expect(covers).toHaveLength(1);
    expect(hero?.contains(covers[0])).toBe(false);

    const cover = covers[0];
    expect(cover.textContent).toContain('Morning light');
    expect(cover.textContent).toContain('Photo: A. Merkurov');
    expect(cover.querySelector('a')?.getAttribute('href')).toBe(
      'https://example.com/photo-story'
    );

    // The cover appears exactly once on the page and never inside the IV body.
    expect(
      container.querySelectorAll('[data-flow-image-src="https://cdn.example.com/cover.jpg"]')
    ).toHaveLength(1);
    expect(
      hero?.querySelector('[data-flow-image-src="https://cdn.example.com/cover.jpg"]')
    ).toBeNull();
    expect(
      hero?.querySelectorAll('[data-flow-image-src="https://cdn.example.com/gallery-1.jpg"]')
    ).toHaveLength(1);
    expect(
      hero?.querySelectorAll('[data-flow-image-src="https://cdn.example.com/gallery-2.jpg"]')
    ).toHaveLength(1);
  });

  it('keeps a no-cover article fully in the body gallery', async () => {
    const { container } = await renderPage({
      metadata: {
        images: [
          { url: 'https://cdn.example.com/one.jpg' },
          { url: 'https://cdn.example.com/two.jpg' },
        ],
      },
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    const hero = container.querySelector('[data-flow-hero]');
    expect(hero?.querySelectorAll('[data-flow-image]')).toHaveLength(2);
  });

  it('leaves a photo-only post intact and never promotes its single image', async () => {
    const { container } = await renderPage({
      type: 'photo',
      body_md: '',
      metadata: { images: ['https://cdn.example.com/only.jpg'] },
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    const hero = container.querySelector('[data-flow-hero]');
    expect(hero?.querySelectorAll('[data-flow-image]')).toHaveLength(1);
  });

  it('keeps a legacy image field as a body image, not a cover', async () => {
    const { container } = await renderPage({
      type: 'note',
      body_md: 'A legacy note.',
      metadata: { image: 'https://cdn.example.com/legacy.jpg' },
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    expect(
      container.querySelectorAll('[data-flow-image-src="https://cdn.example.com/legacy.jpg"]')
    ).toHaveLength(1);
  });

  it('keeps a plain note complete without adding a cover', async () => {
    const { container } = await renderPage({
      type: 'note',
      body_md: 'A quiet note.',
      metadata: {},
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    expect(container.querySelector('[data-flow-hero]')?.textContent).toContain('A quiet note.');
  });

  it('keeps a video post in the hero and never uses its thumbnail as a cover', async () => {
    const { container } = await renderPage({
      type: 'video',
      body_md: 'Video description.',
      metadata: {
        youtube: {
          url: 'https://www.youtube.com/watch?v=abc123def45',
          title: 'A video',
        },
      },
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    const hero = container.querySelector('[data-flow-hero]');
    expect(hero?.querySelector('iframe')?.getAttribute('src')).toContain(
      'youtube-nocookie.com/embed/'
    );
    expect(hero?.textContent).toContain('Video description.');
  });

  it('exposes published_date as a Unix timestamp for the frozen IV template', async () => {
    const { container } = await renderPage();

    const hiddenTime = container.querySelector('time[data-flow-published-unix]');
    expect(hiddenTime).not.toBeNull();
    expect(hiddenTime?.getAttribute('datetime')).toBe(
      String(Math.floor(Date.parse('2026-11-28T09:00:00.000Z') / 1000))
    );

    const visibleTime = container.querySelector('.flow-reader__meta time');
    expect(visibleTime?.getAttribute('datetime')).toBe('2026-11-28T09:00:00.000Z');
  });

  it('does not invent a cover from a link-only post', async () => {
    const { container } = await renderPage({
      type: 'link',
      body_md: '',
      source_url: 'https://example.com/story',
      metadata: {
        link_preview: {
          url: 'https://example.com/story',
          title: 'Story',
          image: 'https://example.com/preview.jpg',
        },
      },
    });

    expect(container.querySelector('[data-flow-cover]')).toBeNull();
    expect(container.querySelector('[data-flow-hero]')?.textContent).toContain('Story');
  });
});

describe('Flow Open Graph cover selection', () => {
  async function metadataFor(metadata: Record<string, unknown>) {
    mockedGetCachedFlowItem.mockResolvedValue({
      item: { ...BASE_ITEM, metadata },
      media: [],
      aiContext: null,
    } as Awaited<ReturnType<typeof getCachedFlowItem>>);

    return generateMetadata({
      params: Promise.resolve({ slug: 'a-publication-with-a-cover' }),
    });
  }

  it('uses an explicit editorial cover for og:image and image_url', async () => {
    const metadata = await metadataFor({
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
    });

    const images = metadata.openGraph?.images;
    expect(Array.isArray(images)).toBe(true);
    expect(images && images[0]).toMatchObject({
      url: 'https://cdn.example.com/cover.jpg',
      alt: 'Cover alt',
      width: 2000,
      height: 1200,
      type: 'image/jpeg',
    });
    expect(metadata.twitter?.images).toEqual(['https://cdn.example.com/cover.jpg']);
  });

  it('never turns the first attached image or a link preview into og:image', async () => {
    const metadata = await metadataFor({
      images: ['https://cdn.example.com/body.jpg'],
      link_previews: [
        {
          url: 'https://example.com/story',
          image: 'https://example.com/preview.jpg',
        },
      ],
    });

    expect(metadata.openGraph?.images).toEqual([]);
    // Social cards keep their existing fallback; only Instant View/OG cover is
    // restricted to an explicit marker.
    expect(metadata.twitter?.images).toEqual(['https://cdn.example.com/body.jpg']);
  });

  it('never promotes a video thumbnail to og:image', async () => {
    const metadata = await metadataFor({
      youtube: {
        url: 'https://www.youtube.com/watch?v=abc123def45',
        title: 'A video',
      },
    });

    expect(metadata.openGraph?.images).toEqual([]);
    expect(String(metadata.twitter?.images?.[0] ?? '')).toContain('i.ytimg.com');
  });

  it('uses the branded card only as the Twitter fallback, not as an OG cover', async () => {
    const metadata = await metadataFor({});

    expect(metadata.openGraph?.images).toEqual([]);
    const twitterImage = String(metadata.twitter?.images?.[0] ?? '');
    expect(twitterImage).toContain('/flow/a-publication-with-a-cover/og?v=');
  });

  it('keeps canonical URL unchanged with and without a cover', async () => {
    const withCover = await metadataFor({
      cover: 'https://cdn.example.com/cover.jpg',
    });
    const withoutCover = await metadataFor({});

    expect(withCover.alternates?.canonical).toBe(
      'https://www.merkurov.love/flow/a-publication-with-a-cover'
    );
    expect(withoutCover.alternates?.canonical).toBe(
      'https://www.merkurov.love/flow/a-publication-with-a-cover'
    );
  });
});
