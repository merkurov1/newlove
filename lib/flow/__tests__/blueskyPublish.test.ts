/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockLogin = jest.fn(async () => undefined);
const mockUploadBlob = jest.fn(async () => ({
  data: { blob: { $type: 'blob', ref: { $link: 'bafy-test' } } },
}));
const mockPost = jest.fn(async () => ({
  uri: 'at://did:plc:test/app.bsky.feed.post/1',
  cid: 'cid-1',
}));

jest.mock('@atproto/api', () => ({
  RichText: jest.requireActual('@atproto/api').RichText,
  BskyAgent: jest.fn(),
}));

jest.mock('@/lib/flow/ai', () => ({
  generateFlowAIText: jest.fn(async () => {
    throw new Error('AI provider unavailable');
  }),
}));

type PublishModule = typeof import('@/lib/bluesky');

let publishToBluesky: PublishModule['publishToBluesky'];
let publishBlueskyPresentation: PublishModule['publishBlueskyPresentation'];
let BskyAgent: jest.Mock;

beforeEach(async () => {
  jest.resetModules();
  process.env.BLUESKY_IDENTIFIER = 'test.bsky.social';
  process.env.BLUESKY_PASSWORD = 'test-password';
  ({ BskyAgent } = require('@atproto/api') as { BskyAgent: jest.Mock });
  BskyAgent.mockImplementation(() => ({
    hasSession: true,
    login: mockLogin,
    uploadBlob: mockUploadBlob,
    post: mockPost,
  }));

  mockLogin.mockClear();
  mockUploadBlob.mockClear();
  mockPost.mockClear();

  ({ publishToBluesky, publishBlueskyPresentation } = await import('@/lib/bluesky'));
});

async function crosspostBlueskyOnly(item: Record<string, unknown>) {
  const { crosspostFlowItem } = await import('@/lib/flow/crosspost');

  return crosspostFlowItem(item as any, {
    channels: ['bluesky'],
    deps: {
      supabase: null,
      publishBluesky: publishToBluesky,
    },
  });
}

function publishedRecord() {
  return mockPost.mock.calls[0][0] as any;
}

describe('Bluesky publication safety', () => {
  it('14. records a failed image upload and publishes the external-card fallback', async () => {
    // The image URL is valid, but the response is not an image. This reaches the
    // upload failure path without touching the network or sharp.
    global.fetch = jest.fn(
      async () =>
        new Response('not an image', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        })
    ) as unknown as typeof fetch;

    const result = await publishToBluesky({
      id: 'item-1',
      slug: 'memory-notes',
      title: 'Акварель',
      body_md: 'Фрагмент серии о памяти.',
      type: 'photo',
      lang: 'ru',
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/artwork.jpg',
            alt: 'Акварельный фрагмент с синей линией.',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
    });
    expect('warnings' in result ? result.warnings : []).toEqual([
      expect.stringContaining('Native image upload failed'),
    ]);
    expect(mockUploadBlob).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(1);

    const record = mockPost.mock.calls[0][0] as any;
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe('https://www.merkurov.love/flow/memory-notes');
    expect(record.embed.external.thumb).toBeUndefined();
    expect(record.text).toContain('Фрагмент серии о памяти.');
  });

  it('15. publishes a deterministic local summary when the AI provider fails', async () => {
    global.fetch = jest.fn(
      async () =>
        new Response('not an image', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        })
    ) as unknown as typeof fetch;

    const result = await publishToBluesky({
      id: 'item-article',
      slug: 'argument',
      title: 'Городской аргумент',
      body_md: [
        'Городская память перестаёт быть архивом и становится протоколом.',
        'Инфраструктура определяет, какие истории вообще могут быть услышаны.',
        'Третье предложение добавляет детали о скорости и доступе.',
        'Четвёртое предложение описывает последствия для публичной речи.',
      ].join(' '),
      type: 'article',
      lang: 'ru',
      metadata: {},
    });

    expect(result).toMatchObject({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
      presentation: expect.objectContaining({
        presentationMode: 'article',
        usedSummary: false,
      }),
    });

    const record = mockPost.mock.calls[0][0] as any;
    expect(record.text).toContain('Городская память');
    expect(record.text).not.toContain('undefined');
    expect(record.text).not.toMatch(/https?:\/\//i);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe('https://www.merkurov.love/flow/argument');
  });

  it('16. publishes a link post with a readable Flow facet and the source card', async () => {
    const sourceUrl = 'https://example.com/city-memory';
    const result = await publishToBluesky({
      id: 'item-link',
      slug: 'city-memory',
      title: 'Городская память',
      body_md: 'Комментарий к источнику о городской памяти.',
      source_url: sourceUrl,
      type: 'link',
      lang: 'ru',
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Источник о городской памяти',
          description: 'Как улицы сохраняют воспоминания.',
          site_name: 'Example',
        },
      },
    });

    expect(result).toMatchObject({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
    });

    const record = mockPost.mock.calls[0][0] as any;
    const label = 'Читать в Flow →';
    const bytes = Buffer.from(record.text, 'utf8');
    const flowFacet = (record.facets ?? []).find((facet: any) =>
      facet.features.some(
        (feature: any) => feature.uri === 'https://www.merkurov.love/flow/city-memory'
      )
    );

    expect(record.text).not.toMatch(/https?:\/\//i);
    expect(record.text.endsWith(label)).toBe(true);
    expect(flowFacet).toBeDefined();
    expect(
      bytes.subarray(flowFacet.index.byteStart, flowFacet.index.byteEnd).toString('utf8')
    ).toBe(label);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe(sourceUrl);
    expect(record.embed.external.title).toBe('Источник о городской памяти');
    expect(record.embed.external.description).toBe('Как улицы сохраняют воспоминания.');
  });

  it('17. publishes an authored photo title with multiple native images and ALT text', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    global.fetch = jest.fn(
      async () =>
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
    ) as unknown as typeof fetch;

    const result = await publishToBluesky({
      id: 'item-photo',
      slug: 'photo-title',
      title: 'Акварель',
      body_md: 'Фрагмент серии о памяти.',
      type: 'photo',
      lang: 'ru',
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/one.png',
            alt: 'Первый кадр с синей линией.',
          },
          {
            url: 'https://cdn.example.com/two.png',
            alt: 'Второй кадр с тёплым пятном.',
          },
        ],
      },
    });

    expect(result).toMatchObject({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
      presentation: expect.objectContaining({ embedType: 'images' }),
    });
    expect(mockUploadBlob).toHaveBeenCalledTimes(2);
    expect(mockPost).toHaveBeenCalledTimes(1);

    const record = mockPost.mock.calls[0][0] as any;
    const label = 'Читать в Flow →';

    expect(record.text).toBe(`Акварель\n\nФрагмент серии о памяти.\n\n${label}`);
    expect(record.text.match(/Акварель/g)).toHaveLength(1);
    expect(record.embed.$type).toBe('app.bsky.embed.images');
    expect(record.embed.images).toHaveLength(2);
    expect(record.embed.images.map((image: any) => image.alt)).toEqual([
      'Первый кадр с синей линией.',
      'Второй кадр с тёплым пятном.',
    ]);
    expect(record.text).not.toMatch(/https?:\/\//i);
  });

  it('18. retries once with a fresh session after an expired Bluesky token', async () => {
    mockPost.mockRejectedValueOnce({
      status: 401,
      error: 'ExpiredToken',
      message: 'Expired token',
    });

    const result = await publishToBluesky({
      id: 'item-note',
      slug: 'retry-note',
      title: null,
      body_md: 'Короткая заметка о памяти.',
      type: 'note',
      lang: 'ru',
      metadata: {},
    });

    expect(result).toMatchObject({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
    });
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(BskyAgent).toHaveBeenCalledTimes(2);
  });

  it('19. reports an uncertain outcome for an unavailable Bluesky PDS', async () => {
    mockPost.mockRejectedValueOnce({
      status: 503,
      error: 'ServiceUnavailable',
      message: 'Service Unavailable',
    });

    const result = await publishToBluesky({
      id: 'item-note',
      slug: 'uncertain-note',
      title: null,
      body_md: 'Короткая заметка о памяти.',
      type: 'note',
      lang: 'ru',
      metadata: {},
    });

    expect(result).toMatchObject({
      error: expect.stringContaining('unavailable'),
      uncertain: true,
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('refuses to post when the complete presentation is invalid', async () => {
    const presentationModule = await import('@/lib/flow/blueskyPresentation');
    const contentModule = await import('@/lib/flow/content');
    const valid = presentationModule.buildBlueskyPresentation({
      content: contentModule.normalizeFlowItem({
        id: 'item-1',
        slug: 'memory-notes',
        title: 'Заметка',
        body_md: 'Короткая заметка.',
        type: 'note',
        lang: 'ru',
        metadata: {},
      }),
    });

    const agent = new BskyAgent('https://bsky.social');
    const result = await publishBlueskyPresentation(
      {
        ...valid,
        postBody: 'Дубликат',
        postText: `Дубликат\n\n${valid.flowUrl}`,
        cardTitle: 'Дубликат',
      },
      { agent }
    );

    expect(result).toMatchObject({
      error: expect.stringContaining('presentation validation failed'),
    });
    expect(mockUploadBlob).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('20. does not republish an already published Bluesky item', async () => {
    const { crosspostFlowItem } = await import('@/lib/flow/crosspost');
    const publishBluesky = jest.fn(async () => ({
      uri: 'at://did:plc:test/app.bsky.feed.post/existing',
      cid: 'cid-existing',
    }));
    const now = new Date('2026-11-10T12:00:00.000Z');

    const result = await crosspostFlowItem(
      {
        id: 'item-published',
        slug: 'memory-notes',
        title: 'Уже опубликовано',
        body_md: 'Эта запись уже есть в Bluesky.',
        type: 'note',
        lang: 'ru',
        source_url: null,
        metadata: {
          crosspost: {
            channels: {
              bluesky: {
                status: 'published',
                externalId: 'cid-existing',
                externalUri: 'at://did:plc:test/app.bsky.feed.post/existing',
                messageIds: [],
                chatId: null,
                attempts: 1,
                lastError: null,
                uncertain: false,
                contentHash: 'hash',
                startedAt: now.toISOString(),
                updatedAt: now.toISOString(),
                publishedAt: now.toISOString(),
                textPartsSent: 0,
                sentImageUrls: [],
                phase: 'published',
              },
            },
            attempted_at: now.toISOString(),
          },
        },
        published_at: '2026-11-10T10:00:00.000Z',
        updated_at: '2026-11-10T11:00:00.000Z',
      } as any,
      {
        channels: ['bluesky'],
        deps: {
          supabase: null,
          now: () => now,
          publishBluesky,
        },
      }
    );

    expect(result.attemptedChannels).toEqual([]);
    expect(publishBluesky).not.toHaveBeenCalled();
  });

  it('21. keeps a heading-derived Title on an image + text post through crossposting', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    global.fetch = jest.fn(
      async () =>
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
    ) as unknown as typeof fetch;

    const title = 'Акварель';
    const body = 'Фрагмент серии о памяти.';
    const result = await crosspostBlueskyOnly({
      id: 'item-photo-heading-title',
      slug: 'photo-heading-title',
      title,
      // The resolver promotes the leading Markdown heading to the item title
      // and removes it from the display body. This is the production row shape
      // that must survive the crosspost serialization step.
      body_md: `# ${title}\n\n${body}`,
      type: 'photo',
      lang: 'ru',
      metadata: {
        title_source: 'heading',
        generated_title: title,
        images: [
          {
            url: 'https://cdn.example.com/heading-title.png',
            alt: 'Первый кадр с синей линией.',
          },
        ],
      },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();
    const label = 'Читать в Flow →';

    expect(record.text).toBe(`${title}\n\n${body}\n\n${label}`);
    expect(record.text.split(title)).toHaveLength(2);
    expect(record.embed.$type).toBe('app.bsky.embed.images');
    expect(record.embed.images[0].alt).toBe('Первый кадр с синей линией.');
  });

  it('22. keeps an explicit Title on an image + text post through crossposting', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    global.fetch = jest.fn(
      async () =>
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
    ) as unknown as typeof fetch;

    const title = 'Ручной заголовок';
    const body = 'Фотография с авторским названием.';
    const result = await crosspostBlueskyOnly({
      id: 'item-photo-manual-title',
      slug: 'photo-manual-title',
      title,
      body_md: body,
      type: 'photo',
      lang: 'ru',
      metadata: {
        title_source: 'manual',
        images: [
          {
            url: 'https://cdn.example.com/manual-title.png',
            alt: 'Кадр с тёплым светом.',
          },
        ],
      },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();

    expect(record.text).toContain(title);
    expect(record.text).toContain(body);
    expect(record.embed.$type).toBe('app.bsky.embed.images');
  });

  it('23. leaves a text-only note unchanged through crossposting', async () => {
    // A generated card image may be attempted; keep the test fully offline.
    global.fetch = jest.fn(
      async () =>
        new Response('not an image', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        })
    ) as unknown as typeof fetch;

    const body = 'Короткая заметка о памяти и сетях.';
    const result = await crosspostBlueskyOnly({
      id: 'item-text-note',
      slug: 'text-note',
      title: null,
      body_md: body,
      type: 'note',
      lang: 'ru',
      metadata: {},
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();

    expect(record.text).toContain(body);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe('https://www.merkurov.love/flow/text-note');
  });

  it('24. leaves a link card and its authored Title unchanged through crossposting', async () => {
    const sourceUrl = 'https://example.com/city-memory';
    const result = await crosspostBlueskyOnly({
      id: 'item-link-title',
      slug: 'link-title',
      title: 'Мой комментарий',
      body_md: '',
      source_url: sourceUrl,
      type: 'link',
      lang: 'ru',
      metadata: {
        title_source: 'manual',
        link_preview: {
          url: sourceUrl,
          title: 'Источник о городской памяти',
          description: 'Как улицы сохраняют воспоминания.',
          site_name: 'Example',
        },
      },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();
    const label = 'Читать в Flow →';

    expect(record.text).toContain('Мой комментарий');
    expect(record.text.endsWith(label)).toBe(true);
    expect(record.text).not.toMatch(/https?:\/\//i);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe(sourceUrl);
    expect(record.embed.external.title).toBe('Источник о городской памяти');
    expect(record.facets[0].features[0].uri).toBe(
      'https://www.merkurov.love/flow/link-title'
    );
  });

  it('25. does not promote image ALT text into a visible title through crossposting', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    global.fetch = jest.fn(
      async () =>
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
    ) as unknown as typeof fetch;

    const body = 'Фрагмент серии о памяти.';
    const alt = 'Акварельный фрагмент с синей линией.';
    const result = await crosspostBlueskyOnly({
      id: 'item-photo-alt',
      slug: 'photo-alt-only',
      title: null,
      body_md: body,
      type: 'photo',
      lang: 'ru',
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/alt-only.png',
            alt,
          },
        ],
      },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();
    const label = 'Читать в Flow →';

    expect(record.text).toBe(`${body}\n\n${label}`);
    expect(record.text).not.toContain(alt);
    expect(record.embed.$type).toBe('app.bsky.embed.images');
    expect(record.embed.images[0].alt).toBe(alt);
  });

  it('26. leaves an article Title on the external card through crossposting', async () => {
    global.fetch = jest.fn(
      async () =>
        new Response('not an image', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        })
    ) as unknown as typeof fetch;

    const title = 'Городской аргумент';
    const result = await crosspostBlueskyOnly({
      id: 'item-article-title',
      slug: 'article-title',
      title,
      body_md: [
        'Городская память перестаёт быть архивом и становится протоколом.',
        'Инфраструктура определяет, какие истории вообще могут быть услышаны.',
        'Третье предложение добавляет детали о скорости и доступе.',
      ].join(' '),
      type: 'article',
      lang: 'ru',
      metadata: { title_source: 'manual' },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();

    expect(record.text).toContain('Городская память');
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe('https://www.merkurov.love/flow/article-title');
    expect(record.embed.external.title).toBe(title);
  });

  it('27. leaves a video card and its Title unchanged through crossposting', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    global.fetch = jest.fn(
      async () =>
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })
    ) as unknown as typeof fetch;

    const title = 'Видео о городе';
    const body = 'Комментарий к видео.';
    const result = await crosspostBlueskyOnly({
      id: 'item-video-title',
      slug: 'video-title',
      title,
      body_md: body,
      type: 'video',
      lang: 'ru',
      metadata: {
        title_source: 'manual',
        youtube: {
          video_id: 'dQw4w9WgXcQ',
          title,
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        },
      },
      published_at: '2026-11-10T10:00:00.000Z',
      updated_at: '2026-11-10T11:00:00.000Z',
    });

    expect(result.bluesky?.uri).toBe('at://did:plc:test/app.bsky.feed.post/1');
    const record = publishedRecord();

    expect(record.text).toContain(body);
    expect(record.text).not.toContain(title);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external.uri).toBe('https://www.merkurov.love/flow/video-title');
    expect(record.embed.external.title).toBe(title);
  });
});
