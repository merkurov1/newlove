/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { buildEditorialReviewMessages } from '../reviewMessage';
import { buildEditorialReviewBlocks, renderEditorialBlocksHtml } from '../presentation';
import { resolveEditorialReviewHref } from '../reviewLinks.server';
import { shouldEnableDigestInstantView } from '../digestLinks';
import { draftFor } from '../testing/fixtures';
import type { EditorialDraft } from '../types';
import type { EditorialHrefContext } from '../presentation';

const HASH = 'a1b2c3d4e5f607';
const ENV = { TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: HASH };
const ARTICLE_URL = 'https://www.merkurov.love/flow/doroga-k-hramu';
const VIDEO_URL = 'https://www.merkurov.love/flow/video-iz-masterskoy';
const IV_ARTICLE = `https://t.me/iv?url=${encodeURIComponent(ARTICLE_URL)}&rhash=${HASH}`;

function context(overrides: Partial<EditorialHrefContext> = {}): EditorialHrefContext {
  return {
    format: 'daily_summary',
    kind: 'material',
    meta: 'article',
    label: '«Дорога к храму»',
    ...overrides,
  };
}

describe('daily digest Instant View rule', () => {
  it('enables Instant View for an article explicitly presented for reading', () => {
    expect(shouldEnableDigestInstantView(ARTICLE_URL, context())).toBe(true);
    expect(resolveEditorialReviewHref(ARTICLE_URL, context(), ENV)).toBe(IV_ARTICLE);
  });

  it('keeps an ordinary inline or bare URL as a canonical link', () => {
    expect(
      shouldEnableDigestInstantView(ARTICLE_URL, context({ kind: 'paragraph', meta: undefined }))
    ).toBe(false);
    expect(shouldEnableDigestInstantView(ARTICLE_URL, context({ label: ARTICLE_URL }))).toBe(false);
    expect(
      resolveEditorialReviewHref(ARTICLE_URL, context({ kind: 'inline', label: undefined }), ENV)
    ).toBe(ARTICLE_URL);
  });

  it('does not wrap a link preview or an external destination', () => {
    const external = 'https://example.com/news/story';
    const preview = context({ meta: undefined, label: 'Новость на другом сайте' });

    expect(shouldEnableDigestInstantView(external, preview)).toBe(false);
    expect(resolveEditorialReviewHref(external, preview, ENV)).toBe(external);
  });

  it('does not wrap non-article resources even when the host is canonical', () => {
    const cases: EditorialHrefContext[] = [
      context({ meta: 'video', label: '«Видео из мастерской»' }),
      context({ meta: 'photo', label: '«Фото из мастерской»' }),
      context({ meta: 'profile', label: 'Профиль автора' }),
      context({ meta: 'product', label: 'Товар в магазине' }),
      context({ meta: 'document', label: 'Документ проекта' }),
      context({ meta: 'link', label: 'Ссылка на источник' }),
      context({ meta: 'note', label: 'Короткая заметка' }),
      context({ meta: undefined, label: 'Пост без типа' }),
    ];

    for (const entry of cases) {
      expect(shouldEnableDigestInstantView(ARTICLE_URL, entry)).toBe(false);
      expect(resolveEditorialReviewHref(ARTICLE_URL, entry, ENV)).toBe(ARTICLE_URL);
    }

    expect(shouldEnableDigestInstantView(VIDEO_URL, context({ meta: 'video' }))).toBe(false);
  });

  it('does not wrap a PDF, video host or profile path', () => {
    const resources: Array<[string, EditorialHrefContext]> = [
      ['https://www.merkurov.love/journal/report.pdf', context()],
      ['https://www.youtube.com/watch?v=abc', context()],
      ['https://www.merkurov.love/@pierrot', context()],
      ['https://www.merkurov.love/product/print', context()],
    ];

    for (const [url, entry] of resources) {
      expect(shouldEnableDigestInstantView(url, entry)).toBe(false);
      expect(resolveEditorialReviewHref(url, entry, ENV)).toBe(url);
    }
  });

  it('applies the same article-only rule to non-digest editorial formats', () => {
    const video = context({ format: 'flow_selection', meta: 'video' });
    const article = context({ format: 'flow_selection', meta: 'article' });

    expect(resolveEditorialReviewHref(VIDEO_URL, video, ENV)).toBe(VIDEO_URL);
    expect(resolveEditorialReviewHref(ARTICLE_URL, article, ENV)).toBe(IV_ARTICLE);
  });

  it('renders the digest review message with Instant View only for article items', () => {
    const draft = draftFor('daily_summary');
    const body = [
      'Сводка дня',
      '',
      `- [«Дорога к храму»](${ARTICLE_URL}) · article — Эссе о цифровом святилище.`,
      `- [«Видео из мастерской»](${VIDEO_URL}) · video — Запись из мастерской.`,
      '',
      '— Пьеро',
    ].join('\n');
    const withArticle: EditorialDraft = { ...draft, body };

    const html = buildEditorialReviewMessages(withArticle, {
      resolveHref: (url, entry) => resolveEditorialReviewHref(url, entry, ENV),
    }).join('\n');

    expect(html).toContain(IV_ARTICLE.replace(/&/gu, '&amp;'));
    expect(html).not.toContain(`https://t.me/iv?url=${encodeURIComponent(VIDEO_URL)}`);
    expect(html).toContain(VIDEO_URL);
  });

  it('wraps only the article Flow item in the evening digest', () => {
    const draft = draftFor('daily_summary');
    const html = buildEditorialReviewMessages(draft, {
      resolveHref: (url, entry) => resolveEditorialReviewHref(url, entry, ENV),
    }).join('\n');

    expect(html).toContain(IV_ARTICLE.replace(/&/gu, '&amp;'));
    expect(html).toContain('https://www.merkurov.love/flow/foto-iz-masterskoy');
  });

  it('keeps the admin preview canonical even when a server hash exists', () => {
    const draft = draftFor('daily_summary');
    const preview = renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft));

    expect(preview).toContain('Вечерний Перо');
    expect(preview).toContain('Ежедневные хроники');
    expect(preview).not.toContain('t.me/iv');
    expect(preview).toContain(ARTICLE_URL);
  });
});
