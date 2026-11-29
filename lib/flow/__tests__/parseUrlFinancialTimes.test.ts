import {
  parseUrl,
  financialTimesArticleId,
  resetFinancialTimesFeedCacheForTests,
} from '../parseUrl';

const FT_ARTICLE_ID = '260cdf2f-f878-4b00-9ea3-5253d7697d13';
const FT_ARTICLE_URL = `https://www.ft.com/content/${FT_ARTICLE_ID}`;
const FT_ARTICLE_TITLE = 'The Russian billionaire with a secret stake in Tether';
const FT_ARTICLE_DESCRIPTION =
  'Little-known venture capitalist Vitaly Bezrodnykh was an early investor in the private crypto giant';
const FT_ARTICLE_IMAGE =
  'https://images.ft.com/v3/image/raw/https%3A%2F%2Fd1e00ek4ebabms.cloudfront.net%2Fproduction%2Fcover.jpg?source=next-home-page&dpr=2&width=580&fit=scale-down';

function response(input: {
  url: string;
  html: string;
  status?: number;
  contentType?: string;
  headers?: Record<string, string>;
}): Response {
  const status = input.status ?? 200;
  const headers = new Map(
    Object.entries({
      'content-type': input.contentType ?? 'text/html; charset=utf-8',
      ...(input.headers ?? {}),
    }).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    ok: status >= 200 && status < 300,
    status,
    url: input.url,
    headers: {
      get: (name: string) => headers.get(name.toLowerCase()) ?? null,
    },
    text: async () => input.html,
  } as unknown as Response;
}

function redirect(input: { from: string; to: string }): Response {
  return response({
    url: input.from,
    status: 302,
    html: '',
    headers: { location: input.to },
  });
}

function ftArticleHtml(input: {
  canonical?: string;
  title?: string;
  description?: string;
  image?: string;
  contentTier?: 'free' | 'locked' | 'metered' | 'registered';
  paywallMarker?: boolean;
}): string {
  return `
    <html>
      <head>
        ${input.canonical ? `<link rel="canonical" href="${input.canonical}" />` : ''}
        ${input.contentTier ? `<meta property="article:content_tier" content="${input.contentTier}" />` : ''}
        ${input.title ? `<meta property="og:title" content="${input.title}" />` : ''}
        ${input.description ? `<meta property="og:description" content="${input.description}" />` : ''}
        ${input.image ? `<meta property="og:image" content="${input.image}" />` : ''}
        <meta property="og:site_name" content="Financial Times" />
        <title>${input.title ?? 'Financial Times'}</title>
      </head>
      <body>
        ${input.paywallMarker ? '<div data-component="paywall">Subscribe to read</div>' : ''}
      </body>
    </html>
  `;
}

function ftRssXml(input: {
  id: string;
  title: string;
  description: string;
  link?: string;
  image?: string;
}): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
      <channel>
        <title>International homepage</title>
        <item>
          <title><![CDATA[${input.title}]]></title>
          <description><![CDATA[${input.description}]]></description>
          <link>${input.link ?? `https://www.ft.com/content/${input.id}?syn-25a6b1a6=1`}</link>
          <guid isPermaLink="false">${input.id}</guid>
          ${input.image ? `<media:thumbnail url="${input.image}" />` : ''}
        </item>
      </channel>
    </rss>`;
}

function urlOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  if (input && typeof input === 'object' && 'url' in input) {
    return String((input as { url: unknown }).url);
  }
  return String(input);
}

describe('parseUrl Financial Times support', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetFinancialTimesFeedCacheForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('recognises FT.com article URLs and their UUID', () => {
    expect(financialTimesArticleId(FT_ARTICLE_URL)).toBe(FT_ARTICLE_ID);
    expect(
      financialTimesArticleId(`https://www.ft.com/content/${FT_ARTICLE_ID.toUpperCase()}?syn-1=1`)
    ).toBe(FT_ARTICLE_ID);
    expect(financialTimesArticleId('https://www.ft.com/')).toBeNull();
    expect(financialTimesArticleId('https://example.com/content/x')).toBeNull();
  });

  it('extracts public Open Graph metadata from an accessible FT.com article', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      response({
        url: FT_ARTICLE_URL,
        html: ftArticleHtml({
          canonical: FT_ARTICLE_URL,
          title: FT_ARTICLE_TITLE,
          description: FT_ARTICLE_DESCRIPTION,
          image: FT_ARTICLE_IMAGE,
          contentTier: 'free',
        }),
      })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(`${FT_ARTICLE_URL}?syn-25a6b1a6=1`);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.description).toBe(FT_ARTICLE_DESCRIPTION);
    expect(result.image).toBe(FT_ARTICLE_IMAGE);
    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.canonical_url).toBe(FT_ARTICLE_URL);
    expect(result.preview_status).toBe('complete');
  });

  it('follows an FT.com redirect and keeps the canonical article URL', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        redirect({
          from: `https://on.ft.com/${FT_ARTICLE_ID}`,
          to: FT_ARTICLE_URL,
        })
      )
      .mockResolvedValueOnce(
        response({
          url: FT_ARTICLE_URL,
          html: ftArticleHtml({
            canonical: `${FT_ARTICLE_URL}?utm_source=share`,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
            image: FT_ARTICLE_IMAGE,
          }),
        })
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(`https://on.ft.com/${FT_ARTICLE_ID}`);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.url).toBe(`${FT_ARTICLE_URL}?utm_source=share`);
    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.preview_status).toBe('complete');
  });

  it('resolves an FT short link to the article UUID when the page is blocked', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
            image: FT_ARTICLE_IMAGE.replace(/&/g, '&amp;'),
          }),
        });
      }

      if (requestUrl.includes('/rss/')) {
        return response({ url: requestUrl, status: 403, html: '' });
      }

      if (requestUrl === `https://on.ft.com/${FT_ARTICLE_ID}`) {
        return redirect({
          from: requestUrl,
          to: FT_ARTICLE_URL,
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(`https://on.ft.com/${FT_ARTICLE_ID}`);

    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.preview_status).toBe('partial');
  });

  it('uses the public FT RSS feed when the article HTML is blocked', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
            image: FT_ARTICLE_IMAGE.replace(/&/g, '&amp;'),
          }),
        });
      }

      if (requestUrl.includes('/rss/')) {
        return response({
          url: requestUrl,
          status: 403,
          html: '',
        });
      }

      return response({
        url: requestUrl,
        status: 403,
        html: '',
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(`${FT_ARTICLE_URL}?syn-25a6b1a6=1`);

    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.description).toBe(FT_ARTICLE_DESCRIPTION);
    expect(result.image).toBe(FT_ARTICLE_IMAGE);
    expect(result.canonical_url).toBe(FT_ARTICLE_URL);
    // The fields are public, but the article page itself was blocked, so the
    // composer must still label the preview as limited.
    expect(result.preview_status).toBe('partial');

    // FT denied the browser request with 403. The composer must not retry
    // with a different User-Agent to evade that block; it goes straight to
    // the publisher's public feed.
    expect(
      fetchMock.mock.calls.filter(
        ([input]) => urlOf(input) === FT_ARTICLE_URL || urlOf(input).includes(FT_ARTICLE_ID)
      ).length
    ).toBe(1);
    expect(fetchMock.mock.calls.some(([input]) => urlOf(input).includes('/rss/'))).toBe(true);
  });

  it('replaces a generic FT shell title with the public feed headline', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
            image: FT_ARTICLE_IMAGE.replace(/&/g, '&amp;'),
          }),
        });
      }

      if (requestUrl.includes('/rss/')) {
        return response({ url: requestUrl, status: 403, html: '' });
      }

      return response({
        url: requestUrl,
        html: `
          <html><head><title>Financial Times</title></head>
          <body><div id="root"></div></body></html>
        `,
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.description).toBe(FT_ARTICLE_DESCRIPTION);
    expect(result.preview_status).toBe('partial');
  });

  it('keeps a truthful partial state for a paywalled FT.com page', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl.includes('/rss/')) {
        return response({ url: requestUrl, status: 403, html: '' });
      }

      return response({
        url: requestUrl,
        html: ftArticleHtml({
          title: FT_ARTICLE_TITLE,
          contentTier: 'locked',
          paywallMarker: true,
        }),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.description).toBeNull();
    expect(result.image).toBeNull();
    expect(result.preview_status).toBe('partial');
  });

  it('marks FT.com unavailable when neither the page nor the feed can be read', async () => {
    global.fetch = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);
      return response({ url: requestUrl, status: 403, html: '' });
    }) as unknown as typeof fetch;

    const result = await parseUrl(`${FT_ARTICLE_URL}?syn-25a6b1a6=1`);

    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).toBe('Financial Times');
    expect(result.description).toBeFalsy();
    expect(result.image).toBeFalsy();
    expect(result.preview_status).toBe('unavailable');
  });

  it('never uses the FT feed for ordinary domains', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      response({
        url: 'https://example.com/article',
        html: `
          <html><head>
            <meta property="og:title" content="Example article" />
            <meta property="og:description" content="Example description" />
            <meta property="og:image" content="https://example.com/og.jpg" />
          </head></html>
        `,
      })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl('https://example.com/article');

    expect(result.title).toBe('Example article');
    expect(result.preview_status).toBe('complete');
    expect(fetchMock.mock.calls.some(([input]) => urlOf(input).includes('/rss/'))).toBe(false);
  });

  it('finds FT articles that are published only in a section feed', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/opinion') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
          }),
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.description).toBe(FT_ARTICLE_DESCRIPTION);
    expect(result.image).toBeNull();
    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.canonical_url).toBe(FT_ARTICLE_URL);
    expect(result.preview_status).toBe('partial');
  });

  it('does not present the FT security-verification shell as the headline', async () => {
    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl.includes('/rss/')) {
        return response({ url: requestUrl, status: 403, html: '' });
      }

      // FT normally answers 403, but CDN variants can return the same shell
      // with a 200 and a document title that is not an article headline.
      return response({
        url: requestUrl,
        html: `
          <html>
            <head><title>Security verification | Financial Times</title></head>
            <body><div id="challenge"></div></body>
          </html>
        `,
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.title).not.toMatch(/security verification/i);
    expect(result.title).toBe('Financial Times');
    expect(result.description).toBeNull();
    expect(result.image).toBeNull();
    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.preview_status).toBe('unavailable');
  });

  it('uses the feed headline when the FT shell is served with a 200', async () => {
    global.fetch = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
          }),
        });
      }

      if (requestUrl.includes('/rss/')) {
        return response({ url: requestUrl, status: 403, html: '' });
      }

      return response({
        url: requestUrl,
        html: `<html><head><title>Security verification | Financial Times</title></head></html>`,
      });
    }) as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.preview_status).toBe('partial');
  });

  it('treats a rate-limited FT response as unavailable without a bot retry', async () => {
    const fetchMock = jest.fn(async (input: unknown) =>
      response({ url: urlOf(input), status: 429, html: '' })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).not.toMatch(/security verification/i);
    expect(result.preview_status).toBe('unavailable');

    // 429 is not something a different UA fixes; retrying only deepens FT's
    // rate limit, so the page is requested exactly once.
    expect(fetchMock.mock.calls.filter(([input]) => urlOf(input) === FT_ARTICLE_URL)).toHaveLength(
      1
    );
  });

  it('recognises legacy FT archive URLs', async () => {
    const legacyUrl = `https://www.ft.com/intl/cms/s/0/${FT_ARTICLE_ID}.html`;

    expect(financialTimesArticleId(legacyUrl)).toBe(FT_ARTICLE_ID);

    global.fetch = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
          }),
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    }) as unknown as typeof fetch;

    const result = await parseUrl(legacyUrl);

    expect(result.title).toBe(FT_ARTICLE_TITLE);
    expect(result.canonical_url).toBe(FT_ARTICLE_URL);
  });

  it('resolves an opaque on.ft.com short link through its redirect', async () => {
    const shortUrl = 'https://on.ft.com/4gQ7vJk';
    const articleUrlWithShareCode = `${FT_ARTICLE_URL}?syn-25a6b1a6=1`;

    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === shortUrl) {
        return redirect({ from: shortUrl, to: articleUrlWithShareCode });
      }

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: FT_ARTICLE_ID,
            title: FT_ARTICLE_TITLE,
            description: FT_ARTICLE_DESCRIPTION,
          }),
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(shortUrl);

    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.canonical_url).toBe(FT_ARTICLE_URL);
    expect(result.title).toBe(FT_ARTICLE_TITLE);
  });

  it('reuses a successful feed fetch across FT previews', async () => {
    const secondId = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
    const secondUrl = `https://www.ft.com/content/${secondId}`;
    const secondTitle = 'FT opinion: a second public headline';

    const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
        <channel>
          <title>International homepage</title>
          <item>
            <title><![CDATA[${FT_ARTICLE_TITLE}]]></title>
            <description><![CDATA[${FT_ARTICLE_DESCRIPTION}]]></description>
            <link>https://www.ft.com/content/${FT_ARTICLE_ID}?syn-25a6b1a6=1</link>
            <guid isPermaLink="false">${FT_ARTICLE_ID}</guid>
          </item>
          <item>
            <title><![CDATA[${secondTitle}]]></title>
            <description><![CDATA[Another public standfirst]]></description>
            <link>https://www.ft.com/content/${secondId}</link>
            <guid isPermaLink="false">${secondId}</guid>
          </item>
        </channel>
      </rss>`;

    const fetchMock = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl === 'https://www.ft.com/rss/home') {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: feedXml,
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const first = await parseUrl(FT_ARTICLE_URL);
    const second = await parseUrl(secondUrl);

    expect(first.title).toBe(FT_ARTICLE_TITLE);
    expect(second.title).toBe(secondTitle);
    expect(
      fetchMock.mock.calls.filter(([input]) => urlOf(input) === 'https://www.ft.com/rss/home')
    ).toHaveLength(1);
  });

  it('backs off from a rate-limited feed instead of retrying on every preview', async () => {
    const secondId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const fetchMock = jest.fn(async (input: unknown) =>
      response({ url: urlOf(input), status: 429, html: '' })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    await parseUrl(FT_ARTICLE_URL);

    const feedCallsAfterFirstPreview = fetchMock.mock.calls.filter(([input]) =>
      urlOf(input).includes('/rss/')
    ).length;

    await parseUrl(`https://www.ft.com/content/${secondId}`);

    const feedCallsAfterSecondPreview = fetchMock.mock.calls.filter(([input]) =>
      urlOf(input).includes('/rss/')
    ).length;

    expect(feedCallsAfterFirstPreview).toBeGreaterThan(0);
    expect(feedCallsAfterSecondPreview).toBe(feedCallsAfterFirstPreview);
  });

  it('returns an unavailable FT fallback when the page and feeds time out', async () => {
    const timeoutError = new Error('The operation was aborted due to timeout');
    const fetchMock = jest.fn(async () => {
      throw timeoutError;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await parseUrl(`${FT_ARTICLE_URL}?syn-25a6b1a6=1`);

    expect(result.url).toBe(`${FT_ARTICLE_URL}?syn-25a6b1a6=1`);
    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).toBe('Financial Times');
    expect(result.description).toBeFalsy();
    expect(result.image).toBeFalsy();
    expect(result.preview_status).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalled();
  });

  it('does not invent FT metadata when the public feeds have no matching item', async () => {
    const otherId = '11111111-2222-4333-8444-555555555555';

    global.fetch = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl.includes('/rss/')) {
        return response({
          url: requestUrl,
          contentType: 'application/rss+xml',
          html: ftRssXml({
            id: otherId,
            title: 'A different public story',
            description: 'Not the article that was shared',
          }),
        });
      }

      return response({ url: requestUrl, status: 403, html: '' });
    }) as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.domain).toBe('ft.com');
    expect(result.site_name).toBe('Financial Times');
    expect(result.title).toBe('Financial Times');
    expect(result.description).toBeFalsy();
    expect(result.image).toBeFalsy();
    expect(result.preview_status).toBe('unavailable');
  });

  it('treats a throwing RSS feed as a miss without failing the preview', async () => {
    global.fetch = jest.fn(async (input: unknown) => {
      const requestUrl = urlOf(input);

      if (requestUrl.includes('/rss/')) {
        throw new Error('RSS endpoint unavailable');
      }

      return response({ url: requestUrl, status: 403, html: '' });
    }) as unknown as typeof fetch;

    const result = await parseUrl(FT_ARTICLE_URL);

    expect(result.url).toBe(FT_ARTICLE_URL);
    expect(result.title).toBe('Financial Times');
    expect(result.preview_status).toBe('unavailable');
  });

  it('rejects an invalid destination instead of inventing a preview', async () => {
    await expect(parseUrl('https://')).rejects.toThrow();
    await expect(parseUrl('not a url')).rejects.toThrow();
  });
});
