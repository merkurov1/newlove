import { pageMetadata, SITE_URL, absoluteUrl } from '../seo';
import { sanitizeMetadata } from '../metadataSanitize';

describe('page metadata canonical and multilingual rules', () => {
  it('completes partial social metadata for crawlers', () => {
    const metadata = sanitizeMetadata({
      title: 'Flow issue',
      description: 'A public issue.',
      alternates: { canonical: `${SITE_URL}/flow-issues/example` },
      openGraph: { title: 'Flow issue', type: 'article' },
      twitter: { card: 'summary_large_image' },
    });

    expect(metadata.openGraph).toMatchObject({
      title: 'Flow issue',
      description: 'A public issue.',
      url: `${SITE_URL}/flow-issues/example`,
      siteName: 'Anton Merkurov',
      locale: 'en_US',
      type: 'article',
    });
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({ width: 1200, height: 630 }),
    ]);
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Flow issue',
      description: 'A public issue.',
      images: [expect.stringContaining(`${SITE_URL}/og?`)],
      site: '@merkurov',
      creator: '@merkurov',
    });
  });

  it('always emits a self-referencing canonical URL', () => {
    const metadata = pageMetadata({
      title: 'Journal',
      description: 'Description',
      path: '/journal',
    });
    expect(metadata.alternates?.canonical).toBe(`${SITE_URL}/journal`);
    expect(metadata.openGraph?.url).toBe(`${SITE_URL}/journal`);
  });

  it('keeps language alternates absolute', () => {
    const metadata = pageMetadata({
      title: 'Journal',
      description: 'Description',
      path: '/journal',
      languages: {
        'x-default': '/journal',
        en: '/journal',
        ru: '/journal?lang=ru',
      },
    });
    expect(metadata.alternates?.languages).toEqual({
      'x-default': `${SITE_URL}/journal`,
      en: `${SITE_URL}/journal`,
      ru: `${SITE_URL}/journal?lang=ru`,
    });
  });

  it('respects noindex without dropping canonical ownership', () => {
    const metadata = pageMetadata({
      title: 'Missing',
      description: 'Description',
      path: '/journal/missing',
      noindex: true,
    });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.alternates?.canonical).toBe(`${SITE_URL}/journal/missing`);
  });

  it('does not double-prefix absolute URLs', () => {
    expect(absoluteUrl('https://example.com/a')).toBe('https://example.com/a');
  });

  it('does not advertise an RSS feed on pages that have no feed', () => {
    const metadata = pageMetadata({
      title: 'Art Engine',
      description: 'Description',
      path: '/art-engine',
    });

    expect(metadata.alternates?.types).toBeUndefined();
  });

  it('advertises the explicit feed for pages that own one', () => {
    const metadata = pageMetadata({
      title: 'Flow',
      description: 'Description',
      path: '/flow',
      rssPath: '/flow/rss',
      jsonFeedPath: '/flow/feed.json',
    });

    expect(metadata.alternates?.types).toEqual({
      'application/rss+xml': `${SITE_URL}/flow/rss`,
      'application/feed+json': `${SITE_URL}/flow/feed.json`,
    });
  });
});
