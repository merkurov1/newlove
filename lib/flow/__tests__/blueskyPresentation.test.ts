/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import { AppBskyFeedPost, RichText } from '@atproto/api';

import {
  buildBlueskyPresentation,
  isBlueskyDuplicate,
  validateBlueskyPresentation,
  type BlueskyPresentation,
} from '../blueskyPresentation';
import { normalizeFlowItem, graphemeLength } from '../content';
import { BLUESKY_FLOW_LINK_LABELS, BLUESKY_MAX_GRAPHEMES } from '../blueskyPost';

const FLOW_URL = 'https://www.merkurov.love/flow/memory-notes';
const LABEL_RU = BLUESKY_FLOW_LINK_LABELS.ru;

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: 'item-1',
    slug: 'memory-notes',
    title: null,
    body_md: '',
    source_url: null,
    type: 'note',
    lang: 'ru',
    metadata: {},
    published_at: '2026-11-10T09:00:00.000Z',
    updated_at: '2026-11-10T10:00:00.000Z',
    ...overrides,
  } as any;
}

function presentation(overrides: Record<string, unknown> = {}): BlueskyPresentation {
  return buildBlueskyPresentation({
    content: normalizeFlowItem(item(overrides)),
  });
}

function expectValid(post: BlueskyPresentation) {
  expect(validateBlueskyPresentation(post)).toEqual([]);
}

function facetSlice(post: BlueskyPresentation, index: number): string {
  const facet = post.linkFacets[index];
  return Buffer.from(post.postText, 'utf8')
    .subarray(facet.index.byteStart, facet.index.byteEnd)
    .toString('utf8');
}

describe('Bluesky presentation matrix', () => {
  it('1. keeps a short Russian note as the actual thought', () => {
    const post = presentation({
      body_md: 'Короткая мысль о памяти и сетях.',
      type: 'note',
      lang: 'ru',
    });

    expect(post.presentationMode).toBe('note');
    expect(post.postText).toContain('Короткая мысль о памяти и сетях.');
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.linkFacets).toEqual([]);
    expect(post.destinationUrl).toBe(FLOW_URL);
    expect(post.cardTitle).toBe('Заметка');
    expect(post.cardDescription).toBeNull();
    expectValid(post);
  });

  it('2. keeps a short English note in the original language', () => {
    const post = presentation({
      body_md: 'A short thought about memory and networks.',
      type: 'note',
      lang: 'en',
    });

    expect(post.language).toBe('en');
    expect(post.postText).toContain('A short thought about memory and networks.');
    expect(post.cardTitle).toBe('Note');
    expect(post.cardDescription).toBeNull();
    expectValid(post);
  });

  it('3. summarizes a Russian long-form article without repeating its title', () => {
    const title = 'Город как интерфейс';
    const body = [
      'Городская память перестаёт быть архивом и становится протоколом.',
      'Инфраструктура определяет, какие истории вообще могут быть услышаны.',
      'Третье предложение добавляет детали о скорости и доступе.',
      'Четвёртое предложение описывает последствия для публичной речи.',
    ].join(' ');

    const post = presentation({ type: 'article', title, body_md: body });

    expect(post.presentationMode).toBe('article');
    expect(post.cardTitle).toBe(title);
    expect(post.postBody).not.toContain(title);
    expect(post.postBody.length).toBeGreaterThan(40);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.linkFacets).toEqual([]);
    expect(graphemeLength(post.postText)).toBeLessThanOrEqual(BLUESKY_MAX_GRAPHEMES);
    expectValid(post);
  });

  it('4. summarizes an English long-form article in English', () => {
    const title = 'The city as an interface';
    const body = [
      'Urban memory stops being an archive and becomes a protocol.',
      'Infrastructure decides which stories can be heard at all.',
      'The next paragraph adds detail about speed and access.',
      'The final paragraph describes what this means for public speech.',
    ].join(' ');

    const post = presentation({ type: 'article', title, body_md: body, lang: 'en' });

    expect(post.language).toBe('en');
    expect(post.cardTitle).toBe(title);
    expect(post.postBody).not.toContain(title);
    expect(post.postText).toContain('Urban memory');
    expectValid(post);
  });

  it('5. uses a manually supplied article title as the card title, not the post body', () => {
    const post = presentation({
      type: 'article',
      title: 'Ручной заголовок',
      body_md:
        'Основной аргумент статьи начинается здесь. Он развивается в нескольких предложениях и не повторяет заголовок.',
    });

    expect(post.cardTitle).toBe('Ручной заголовок');
    expect(post.postBody).not.toContain('Ручной заголовок');
    expectValid(post);
  });

  it('6. removes a title that duplicates the first paragraph', () => {
    const title = 'Город как интерфейс';
    const post = presentation({
      type: 'article',
      title,
      body_md:
        'Город как интерфейс. Первое предложение статьи раскрывает аргумент. Второе предложение добавляет контекст.',
    });

    expect(post.cardTitle).toBe(title);
    expect(post.postBody).not.toContain(title);
    expect(post.postText).not.toContain(`${title}\n\n${title}`);
    expectValid(post);
  });

  it('7. uses a native image embed for artwork with meaningful ALT text', () => {
    const post = presentation({
      type: 'photo',
      title: 'Акварель',
      body_md: 'Фрагмент серии о памяти.',
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/artwork.jpg',
            alt: 'Акварельный фрагмент с синей линией и тёплым пятном.',
            width: 1600,
            height: 1200,
          },
        ],
      },
    });

    expect(post.presentationMode).toBe('visual');
    expect(post.embedType).toBe('images');
    expect(post.nativeImageUrl).toBe('https://cdn.example.com/artwork.jpg');
    expect(post.imageAlt).toContain('Акварельный фрагмент');
    expect(post.postText).toContain('Фрагмент серии о памяти.');
    expect(post.postText.endsWith(LABEL_RU)).toBe(true);
    expect(post.linkLabel).toBe(LABEL_RU);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expectValid(post);
  });

  it('8. falls back to an external card instead of inventing ALT for a photograph', () => {
    const post = presentation({
      type: 'photo',
      title: 'Фотография',
      metadata: {
        images: [{ url: 'https://cdn.example.com/photo.jpg' }],
      },
    });

    expect(post.presentationMode).toBe('visual');
    expect(post.embedType).toBe('external');
    expect(post.nativeImageUrl).toBeNull();
    expect(post.imageAlt).toBeNull();
    expect(post.cardImage).toBe('https://cdn.example.com/photo.jpg');
    expectValid(post);
  });

  it('9. uses a video thumbnail only as a card image, never as the video itself', () => {
    const post = presentation({
      type: 'video',
      title: 'Видео о городе',
      metadata: {
        youtube: {
          video_id: 'dQw4w9WgXcQ',
          title: 'Видео о городе',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        },
      },
    });

    expect(post.presentationMode).toBe('visual');
    expect(post.embedType).toBe('external');
    expect(post.cardImageSource).toBe('video-thumbnail');
    expect(post.cardImage).toContain('dQw4w9WgXcQ');
    expect(post.nativeImageUrl).toBeNull();
    expect(post.imageAlt).toBeNull();
    expect(post.destinationUrl).toBe(FLOW_URL);
    expectValid(post);
  });

  it('10. preserves a Vietnamese source title while keeping Russian commentary separate', () => {
    const sourceUrl = 'https://vnexpress.net/ky-uc-do-thi-123456.html';
    const post = presentation({
      type: 'link',
      lang: 'ru',
      body_md: 'Русский комментарий о том, как источник описывает городскую память.',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Ký ức đô thị và những con đường',
          description: 'Bài viết kể về ký ức của thành phố qua những con đường.',
          image: 'https://vnexpress.net/images/city.jpg',
          site_name: 'VnExpress',
        },
      },
    });

    expect(post.presentationMode).toBe('link');
    expect(post.language).toBe('ru');
    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.cardTitle).toBe('Ký ức đô thị và những con đường');
    expect(post.cardDescription).toContain('Bài viết');
    expect(post.postBody).toContain('Русский комментарий');
    expect(post.postText).toContain(LABEL_RU);
    expect(post.postText).not.toContain(FLOW_URL);
    expect(post.postText).not.toContain(sourceUrl);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expectValid(post);
  });

  it('11. keeps a long source URL as the destination without putting it into the post text', () => {
    const sourceUrl = `https://example.com/${'very-long-segment-'.repeat(12)}?utm_source=flow`;
    const post = presentation({
      type: 'link',
      body_md: 'Короткий комментарий к источнику.',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Long source',
          description: 'A source with a deliberately long URL.',
        },
      },
    });

    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.postText).not.toContain(sourceUrl);
    expect(post.postText.endsWith(LABEL_RU)).toBe(true);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expectValid(post);
  });

  it('12. does not invent copy for empty metadata', () => {
    const post = presentation({ body_md: '', title: null, type: 'note', metadata: {} });

    expect(post.postBody).toBe('');
    expect(post.postText).toBe(LABEL_RU);
    expect(post.postText).not.toContain(FLOW_URL);
    expect(post.linkFacets).toHaveLength(1);
    expect(post.cardTitle).toBe('Заметка');
    expect(post.cardDescription).toBeNull();
    expectValid(post);
  });

  it('13. uses a generated Flow card when no real preview image exists', () => {
    const post = presentation({
      type: 'article',
      title: 'Статья без обложки',
      body_md: 'Текст статьи без изображения, но с достаточным содержанием.',
    });

    expect(post.cardImageSource).toBe('generated-flow-card');
    expect(post.cardImage).toContain('/flow/memory-notes/og?v=');
    expectValid(post);
  });

  it('15. uses a deterministic local summary when the AI provider fails', () => {
    const body = [
      'Первый тезис статьи остаётся центральным.',
      'Второй тезис объясняет причину.',
      'Третий тезис добавляет следствие для читателя.',
      'Четвёртый тезис содержит лишние детали.',
    ].join(' ');

    const post = presentation({ type: 'article', title: 'Заголовок', body_md: body });

    expect(post.usedSummary).toBe(false);
    expect(post.postBody).toContain('Первый тезис');
    expect(post.postBody.length).toBeGreaterThan(20);
    expectValid(post);
  });

  it('16. builds valid UTF-8 facets for Cyrillic and emoji text', () => {
    const post = presentation({
      body_md: 'Короткий текст с эмодзи 🙂 и кириллицей.',
      type: 'photo',
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/portrait.jpg',
            alt: 'Портрет с тёплым светом и синей линией.',
          },
        ],
      },
    });
    const richText = new RichText({ text: post.postText });
    richText.detectFacetsWithoutResolution();

    expect(post.embedType).toBe('images');
    expect(post.linkFacets).toHaveLength(1);
    const bytes = Buffer.from(post.postText, 'utf8');
    const facet = post.linkFacets[0];

    expect(facet.index.byteStart).toBeGreaterThan(Buffer.byteLength(post.postBody, 'utf8'));
    expect(bytes.subarray(facet.index.byteStart, facet.index.byteEnd).toString('utf8')).toBe(
      LABEL_RU
    );
    expect(facet.features[0].uri).toBe(FLOW_URL);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(
      (richText.facets ?? []).some((entry) =>
        entry.features.some((feature) => feature.$type === 'app.bsky.richtext.facet#link')
      )
    ).toBe(false);
  });

  it('17. keeps a maximum-length post within the 300-grapheme limit', () => {
    const post = presentation({
      type: 'article',
      title: 'Длинный текст',
      body_md: 'Слово '.repeat(200),
    });

    expect(graphemeLength(post.postText)).toBeLessThanOrEqual(BLUESKY_MAX_GRAPHEMES);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.postText).not.toContain('undefined');
    expectValid(post);
  });

  it('18. omits a card description that repeats the post text', () => {
    const sentence = 'Источник описывает городскую память через улицы и дома.';
    const sourceUrl = 'https://example.com/city-memory';
    const post = presentation({
      type: 'link',
      body_md: sentence,
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Городская память',
          description: sentence,
        },
      },
    });

    expect(post.cardDescription).toBeNull();
    expect(post.postBody).toBe(sentence);
    expectValid(post);
  });

  it('19. never repeats the same title in post text and card title', () => {
    const title = 'Город как интерфейс';
    const post = presentation({
      type: 'note',
      title,
      body_md: title,
    });

    expect(post.postBody).toContain(title);
    expect(post.cardTitle).not.toBe(title);
    expect(isBlueskyDuplicate(post.postBody, post.cardTitle)).toBe(false);
    expectValid(post);
  });

  it('20. removes a naked URL from authored copy and keeps the card as the destination', () => {
    const post = presentation({
      type: 'note',
      body_md:
        'Новая заметка о городской памяти. Подробнее: https://www.merkurov.love/flow/memory-notes и www.example.com/notes',
    });

    expect(post.postText).toContain('Новая заметка о городской памяти.');
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.postText).not.toContain('www.example.com');
    expect(post.postText).not.toContain(FLOW_URL);
    expect(post.linkFacets).toEqual([]);
    expect(post.destinationUrl).toBe(FLOW_URL);
    expectValid(post);
  });

  it('21. adds exactly one Flow label for link posts whose card points to the source', () => {
    const sourceUrl = 'https://example.com/source';
    const post = presentation({
      type: 'link',
      body_md: 'Комментарий к источнику.',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Источник',
          description: 'Описание источника.',
          site_name: 'Example',
        },
      },
    });

    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.linkFacets).toHaveLength(1);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expect(post.linkFacets.some((facet) => facet.features[0].uri === sourceUrl)).toBe(false);
    expect(post.postText.endsWith(LABEL_RU)).toBe(true);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expectValid(post);
  });

  it('22. reproduces the reference post style without exposing the raw Flow address', () => {
    const referenceUrl = 'https://www.merkurov.love/flow/flow-x-telegram-5m02k';
    const post = buildBlueskyPresentation({
      content: normalizeFlowItem(
        item({
          slug: 'flow-x-telegram-5m02k',
          type: 'note',
          body_md: `Как Flow и Telegram работают вместе.\n\n${referenceUrl}`,
        })
      ),
    });

    expect(post.postText).toContain('Как Flow и Telegram работают вместе.');
    expect(post.postText).not.toContain(referenceUrl);
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.destinationUrl).toBe(referenceUrl);
    expect(post.cardTitle).toBe('Заметка');
    expect(post.linkFacets).toEqual([]);
    expectValid(post);
  });

  it('23. gracefully falls back when no metadata exists', () => {
    const post = presentation({ body_md: '', title: null, type: 'note', metadata: {} });

    expect(post.cardTitle).toBe('Заметка');
    expect(post.cardDescription).toBeNull();
    expect(post.cardImageSource).toBe('generated-flow-card');
    expect(post.postText).toBe(LABEL_RU);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expectValid(post);
  });

  it('24. passes the AT Protocol post lexicon with one link facet and one card', () => {
    const sourceUrl = 'https://example.com/source';
    const post = presentation({
      type: 'link',
      body_md: 'Комментарий к источнику.',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Источник',
          description: 'Описание источника.',
          site_name: 'Example',
        },
      },
    });

    const record = {
      $type: 'app.bsky.feed.post',
      text: post.postText,
      createdAt: '2026-11-10T09:00:00.000Z',
      facets: post.linkFacets,
      embed: {
        $type: 'app.bsky.embed.external',
        external: {
          uri: post.destinationUrl,
          title: post.cardTitle,
          description: post.cardDescription ?? '',
        },
      },
    };

    const validated = AppBskyFeedPost.validateRecord(record);

    expect(validated.success).toBe(true);
    expect(record.facets).toHaveLength(1);
    expect(record.facets[0].features[0].uri).toBe(FLOW_URL);
    expect(record.embed.external.uri).toBe(sourceUrl);
    expect(record.text).not.toMatch(/https?:\/\//i);
  });

  it('25. puts an authored photo title above the body so the native image keeps it', () => {
    const title = 'Акварель';
    const body = 'Фрагмент серии о памяти.';
    const post = presentation({
      type: 'photo',
      title,
      body_md: body,
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/artwork.jpg',
            alt: 'Акварельный фрагмент с синей линией.',
          },
        ],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.postText).toBe(`${title}\n\n${body}\n\n${LABEL_RU}`);
    expect(post.postText.split(title)).toHaveLength(2);
    expect(post.cardTitle).not.toBe(title);
    expect(isBlueskyDuplicate(post.postBody, post.cardTitle)).toBe(false);
    expect(facetSlice(post, 0)).toBe(LABEL_RU);
    expectValid(post);
  });

  it('26. keeps an authored photo title when only an image caption exists', () => {
    const title = 'Акварель';
    const caption = 'Подпись к фотографии.';
    const post = presentation({
      type: 'photo',
      title,
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/artwork.jpg',
            alt: 'Акварельный фрагмент с синей линией.',
            caption,
          },
        ],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.postText).toBe(`${title}\n\n${caption}\n\n${LABEL_RU}`);
    expect(post.postText.split(title)).toHaveLength(2);
    expectValid(post);
  });

  it('27. does not turn image ALT text into a visible photo title', () => {
    const body = 'Фрагмент серии о памяти.';
    const alt = 'Акварельный фрагмент с синей линией.';
    const post = presentation({
      type: 'photo',
      body_md: body,
      metadata: {
        images: [{ url: 'https://cdn.example.com/artwork.jpg', alt }],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.imageAlt).toBe(alt);
    expect(post.postText).toBe(`${body}\n\n${LABEL_RU}`);
    expect(post.postText).not.toContain(alt);
    expectValid(post);
  });

  it('28. does not insert a title that already opens the photo text', () => {
    const title = 'Город как интерфейс';
    const body = `${title}. Первое предложение о памяти и протоколах.`;
    const post = presentation({
      type: 'photo',
      title,
      body_md: body,
      metadata: {
        images: [
          {
            url: 'https://cdn.example.com/city.jpg',
            alt: 'Городская улица в вечернем свете.',
          },
        ],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.postText.match(/Город как интерфейс/g)).toHaveLength(1);
    expect(post.postText).toContain('Первое предложение о памяти');
    expectValid(post);
  });

  it('29. publishes multiple native images once each with their real ALT text', () => {
    const post = presentation({
      type: 'photo',
      title: 'Серия',
      body_md: 'Два кадра.',
      metadata: {
        images: [
          { url: 'https://cdn.example.com/one.jpg', alt: 'Первый кадр с линией.' },
          { url: 'https://cdn.example.com/two.jpg', alt: 'Второй кадр с пятном.' },
          { url: 'https://cdn.example.com/three.jpg' },
        ],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.nativeImages).toEqual([
      { url: 'https://cdn.example.com/one.jpg', alt: 'Первый кадр с линией.' },
      { url: 'https://cdn.example.com/two.jpg', alt: 'Второй кадр с пятном.' },
    ]);
    expect(new Set(post.nativeImages.map((image) => image.url)).size).toBe(2);
    expect(post.postText.split('Серия')).toHaveLength(2);
    expectValid(post);
  });

  it('30. keeps video metadata on the card without repeating the title in text', () => {
    const title = 'Видео о городе';
    const post = presentation({
      type: 'video',
      title,
      body_md: 'Комментарий к видео.',
      metadata: {
        youtube: {
          video_id: 'dQw4w9WgXcQ',
          title,
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        },
      },
    });

    expect(post.presentationMode).toBe('visual');
    expect(post.embedType).toBe('external');
    expect(post.nativeImages).toEqual([]);
    expect(post.cardTitle).toBe(title);
    expect(post.cardImageSource).toBe('video-thumbnail');
    expect(post.destinationUrl).toBe(FLOW_URL);
    expect(post.postText).not.toContain(title);
    expect(post.postText).toContain('Комментарий к видео.');
    expectValid(post);
  });

  it('31. uses complete Open Graph metadata for one external article card', () => {
    const sourceUrl = 'https://example.com/article';
    const post = presentation({
      type: 'link',
      source_url: sourceUrl,
      body_md: 'Авторский комментарий к статье.',
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Статья о городе',
          description: 'Описание статьи из Open Graph.',
          image: 'https://example.com/cover.jpg',
          site_name: 'Example',
        },
      },
    });

    expect(post.embedType).toBe('external');
    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.cardTitle).toBe('Статья о городе');
    expect(post.cardDescription).toBe('Описание статьи из Open Graph.');
    expect(post.cardImage).toBe('https://example.com/cover.jpg');
    expect(post.postText).not.toContain('Статья о городе');
    expect(post.postText).toContain('Авторский комментарий к статье.');
    expect(post.linkFacets).toHaveLength(1);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expectValid(post);
  });

  it('32. degrades a partial Open Graph card without inventing description or image', () => {
    const sourceUrl = 'https://example.com/article';
    const post = presentation({
      type: 'link',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Статья без описания',
          site_name: 'Example',
        },
      },
    });

    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.postText).toBe(LABEL_RU);
    expect(post.cardTitle).toBe('Статья без описания');
    expect(post.cardDescription).toBeNull();
    expect(post.cardImage).toBeNull();
    expect(post.linkFacets).toHaveLength(1);
    expectValid(post);
  });

  it('33. uses a readable local card label when Open Graph metadata is absent', () => {
    const sourceUrl = 'https://example.com/article';
    const post = presentation({
      type: 'link',
      source_url: sourceUrl,
      metadata: {},
    });

    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.postText).toBe(LABEL_RU);
    expect(post.cardTitle.trim()).not.toBe('');
    expect(post.cardTitle).not.toMatch(/https?:\/\//i);
    expect(post.cardDescription).toBeNull();
    expect(post.cardImage).toBeNull();
    expectValid(post);
  });

  it('34. keeps a YouTube destination as a video card instead of a generic link', () => {
    const videoUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const post = presentation({
      type: 'link',
      source_url: videoUrl,
      body_md: 'Комментарий к видео.',
      metadata: {
        youtube: {
          video_id: 'dQw4w9WgXcQ',
          title: 'Название видео',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        },
      },
    });

    expect(post.presentationMode).toBe('visual');
    expect(post.embedType).toBe('external');
    expect(post.destinationUrl).toBe(FLOW_URL);
    expect(post.sourceUrl).toBe(videoUrl);
    expect(post.cardTitle).toBe('Название видео');
    expect(post.cardImage).toContain('i.ytimg.com');
    expect(post.cardImageSource).toBe('video-thumbnail');
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.postText).not.toContain('Название видео');
    expectValid(post);
  });

  it('35. points one external card at the article and one facet at the Flow item', () => {
    const sourceUrl = 'https://example.com/city';
    const post = presentation({
      type: 'link',
      source_url: sourceUrl,
      body_md: 'Комментарий.',
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Статья о городе',
          description: 'Описание.',
          image: 'https://example.com/cover.jpg',
          site_name: 'Example',
        },
      },
    });

    expect(post.embedType).toBe('external');
    expect(post.destinationUrl).toBe(sourceUrl);
    expect(post.linkFacets).toHaveLength(1);
    expect(post.linkFacets[0].features[0].uri).toBe(FLOW_URL);
    expect(post.linkFacets.some((facet) => facet.features[0].uri === sourceUrl)).toBe(false);
    expect(facetSlice(post, 0)).toBe(LABEL_RU);
    expectValid(post);
  });

  it('36. keeps an authored link title when the card shows a different source title', () => {
    const sourceUrl = 'https://example.com/article';
    const post = presentation({
      type: 'link',
      title: 'Мой ручной заголовок',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Open Graph title',
          description: 'Open Graph description.',
          site_name: 'Example',
        },
      },
    });

    expect(post.postText).toBe(`Мой ручной заголовок\n\n${LABEL_RU}`);
    expect(post.cardTitle).toBe('Open Graph title');
    expect(post.cardDescription).toBe('Open Graph description.');
    expect(post.linkFacets).toHaveLength(1);
    expectValid(post);
  });

  it('37. does not repeat a source title that belongs on an empty link card', () => {
    const sourceUrl = 'https://example.com/article';
    const post = presentation({
      type: 'link',
      source_url: sourceUrl,
      metadata: {
        link_preview: {
          url: sourceUrl,
          title: 'Open Graph title',
          description: 'Open Graph description.',
          site_name: 'Example',
        },
      },
    });

    expect(post.postText).toBe(LABEL_RU);
    expect(post.postBody).toBe('');
    expect(post.cardTitle).toBe('Open Graph title');
    expect(post.postText).not.toContain('Open Graph title');
    expectValid(post);
  });

  it('38. protects the photo title and facet offsets when the body is truncated', () => {
    const title = 'Заголовок о памяти и протоколах города';
    const body = 'Слово '.repeat(42).trim();
    const post = presentation({
      type: 'photo',
      title,
      body_md: body,
      metadata: {
        images: [{ url: 'https://cdn.example.com/long.jpg', alt: 'Кадр с линией.' }],
      },
    });

    expect(post.embedType).toBe('images');
    expect(post.truncated).toBe(true);
    expect(post.postText.startsWith(`${title}\n\n`)).toBe(true);
    expect(post.postText.endsWith(LABEL_RU)).toBe(true);
    expect(post.postText.match(new RegExp(title, 'g'))).toHaveLength(1);
    expect(graphemeLength(post.postText)).toBeLessThanOrEqual(BLUESKY_MAX_GRAPHEMES);
    expect(facetSlice(post, 0)).toBe(LABEL_RU);
    expect(post.linkFacets[0].index.byteStart).toBe(
      Buffer.byteLength(post.postText.slice(0, -LABEL_RU.length), 'utf8')
    );
    expectValid(post);
  });

  it('39. computes UTF-8 facet offsets after title insertion with emoji', () => {
    const title = 'Память 🙂 города';
    const body = 'Фрагмент с эмодзи 🌆 и кириллицей.';
    const post = presentation({
      type: 'photo',
      title,
      body_md: body,
      metadata: {
        images: [{ url: 'https://cdn.example.com/emoji.jpg', alt: 'Кадр с эмодзи 🌆.' }],
      },
    });

    expect(post.postText).toBe(`${title}\n\n${body}\n\n${LABEL_RU}`);
    expect(post.linkFacets[0].index.byteStart).toBe(
      Buffer.byteLength(`${title}\n\n${body}\n\n`, 'utf8')
    );
    expect(facetSlice(post, 0)).toBe(LABEL_RU);
    expectValid(post);
  });

  it('40. strips raw links from a Unicode text-only note without creating facets', () => {
    const post = presentation({
      type: 'note',
      body_md:
        'Мысль 🙂 о ссылках: https://one.example/a и https://two.example/b — обе убираются.',
    });

    expect(post.presentationMode).toBe('note');
    expect(post.postText).toContain('Мысль 🙂 о ссылках:');
    expect(post.postText).not.toMatch(/https?:\/\//i);
    expect(post.linkFacets).toEqual([]);
    expect(post.destinationUrl).toBe(FLOW_URL);
    expectValid(post);
  });
});
