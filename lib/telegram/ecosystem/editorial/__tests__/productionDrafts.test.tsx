/** @jest-environment node */

import { renderToStaticMarkup } from 'react-dom/server';

import EditorialMessagePreview from '@/components/pierrot/workspace/EditorialMessagePreview';
import {
  buildEditorialReviewBlocks,
  parseEditorialContent,
  renderEditorialBlocksHtml,
  serializeEditorialContent,
  type EditorialBlock,
} from '../presentation';
import { composeDraft } from '../compose';
import { buildEditorialReviewMessages, buildEditorialTestSendMessages } from '../reviewMessage';
import { resolveEditorialReviewHref } from '../reviewLinks.server';
import { validateDraft } from '../verify';
import {
  eventInput,
  normalized,
} from '../testing/fixtures';
import { hashFingerprint } from '../fingerprint';
import type { EditorialDraft, EditorialEventInput } from '../types';

/**
 * Production draft under review:
 *   95d4fec1-0f10-4ec1-b774-8859529b77b5  — flow_selection
 *   a04b3d26-9f2c-4997-81fc-1ab78dbcc70  — daily_summary
 *
 * The production rows themselves are private and were not fetched into this
 * sandbox. The fixture preserves the reviewed shape: four concrete Flow items
 * (article/link/photo/note), their canonical URLs, a current UTC-day Temple
 * event, and the suspected visitor count (5) as a guard that the analytics
 * visitor key is not rendered as stable identities.
 */
const FLOW_SELECTION_DRAFT_ID = '95d4fec1-0f10-4ec1-b774-8859529b77b5';
const DAILY_SUMMARY_DRAFT_ID = 'a04b3d26-9f2c-4997-81fc-1ab78dbcc70';

const NOW = '2026-11-29T20:00:00.000Z';
const HASH = 'a1b2c3d4e5f607';
const ENV = { TELEGRAM_INSTANT_VIEW_TEMPLATE_HASH: HASH };

const ARTICLE_URL = 'https://www.merkurov.love/flow/doroga-k-hramu';
const LINK_URL = 'https://www.merkurov.love/flow/flow-mwz3stch';
const PHOTO_URL = 'https://www.merkurov.love/flow/heart-angel-40s5l';
const NOTE_URL =
  'https://www.merkurov.love/flow/zdravstvui-dorogoi-dnevnik-be53b';

function flow(input: {
  id: string;
  title: string;
  type: string;
  url: string;
  summary: string;
  occurredAt: string;
  theme?: string;
}): EditorialEventInput {
  return eventInput({
    id: input.id,
    source: 'flow',
    sourceId: input.id,
    eventKind: 'flow_publication',
    occurredAt: input.occurredAt,
    payload: {
      itemId: input.id,
      title: input.title,
      type: input.type,
      lang: 'ru',
      url: input.url,
      summary: input.summary,
      own: true,
      standalone: true,
      neverPublished: true,
      publishedAt: input.occurredAt,
      ...(input.theme ? { theme: input.theme } : {}),
    },
  });
}

const ARTICLES: EditorialEventInput[] = [
  flow({
    id: 'item-article',
    title: 'Дорога к храму',
    type: 'article',
    url: ARTICLE_URL,
    summary:
      'Дорога к храму — эссе о том, как интерфейс, ритуал и память соединяются в одном пространстве.',
    occurredAt: '2026-11-29T09:00:00.000Z',
  }),
  flow({
    id: 'item-link',
    title: 'Ссылка на источник',
    type: 'link',
    url: LINK_URL,
    summary:
      'Ссылка на источник: короткая заметка о том, почему внешняя ссылка остаётся ссылкой, а не статьёй.',
    occurredAt: '2026-11-29T10:00:00.000Z',
  }),
  flow({
    id: 'item-photo',
    title: 'Фото из мастерской',
    type: 'photo',
    url: PHOTO_URL,
    summary:
      'Фото из мастерской. Эскиз витража: свет, стекло и рабочий стол как продолжение разговора о храме.',
    occurredAt: '2026-11-29T11:00:00.000Z',
  }),
  flow({
    id: 'item-note',
    title: 'Заметка о тишине',
    type: 'note',
    url: NOTE_URL,
    summary:
      'Короткая заметка о том, что тишина в интерфейсе не означает отсутствие работы.',
    occurredAt: '2026-11-29T12:00:00.000Z',
  }),
];

const TEMPLE_TODAY = eventInput({
  id: 'evt-temple-today',
  source: 'temple',
  sourceId: 'temple-day:2026-11-29',
  eventKind: 'temple_daily_metrics',
  occurredAt: NOW,
  topicKey: 'temple:daily:2026-11-29',
  payload: {
    title: 'Храм сегодня',
    dailyAvailable: true,
    dailyReliable: true,
    dailySparks: 3,
    dailySessions: 5,
    // Deliberately different from stable identities. If the composer ever
    // renders this field as identities, the assertions below fail.
    dailyVisitors: 5,
    dailyStableIdentities: 2,
    dailyRituals: ['CALM — 2 завершений', 'VIGIL_SPARK — 1 завершение'],
    cumulativeAvailable: true,
    cumulativeSparks: 124,
    cumulativeParticipants: 56,
    cumulativeReturningParticipants: 18,
    windowStart: '2026-11-29T00:00:00.000Z',
    windowEnd: '2026-11-30T00:00:00.000Z',
    day: '2026-11-29',
    neverPublished: true,
    crossEcosystem: true,
    verifiableNumber: true,
  },
});

function flowEvents(): EditorialEventInput[] {
  return [...ARTICLES, TEMPLE_TODAY];
}

function composedFlowSelection() {
  const events = flowEvents().map(normalized);
  const composed = composeDraft({ format: 'flow_selection', events, now: NOW });

  return { events, composed };
}

function savedDraft(body: string): EditorialDraft {
  const hash = hashFingerprint(body);

  return {
    id: FLOW_SELECTION_DRAFT_ID,
    channelKey: 'main',
    format: 'flow_selection',
    status: 'draft',
    body,
    bodyHash: hash,
    fingerprint: hash,
    sourceKeys: [],
    sourceEventIds: [],
    topicKeys: [],
    mode: 'review',
    reason: null,
    approvedBy: null,
    approvedAt: null,
    delayedUntil: null,
    reviewChatId: null,
    reviewMessageId: null,
    validation: { ok: true, checkedAt: NOW, fingerprint: hash, bodyHash: hash, violations: [] },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function materialBlocks(body: string): Array<Extract<EditorialBlock, { kind: 'material' }>> {
  return parseEditorialContent(body, 'flow_selection').blocks.filter(
    (block): block is Extract<EditorialBlock, { kind: 'material' }> => block.kind === 'material'
  );
}

function introParagraph(body: string): string {
  const paragraph = parseEditorialContent(body, 'flow_selection').blocks.find(
    (block) => block.kind === 'paragraph'
  );

  return paragraph?.kind === 'paragraph' ? paragraph.text : '';
}

function sentenceCount(value: string): number {
  return (value.match(/[.!?](?:\s|$)/g) ?? []).length;
}

describe('production Flow Selection draft 95d4fec1…', () => {
  it('keeps the four concrete materials and their canonical URLs', () => {
    const { composed } = composedFlowSelection();

    expect(composed.body).toContain('«Дорога к храму»');
    expect(composed.body).toContain('«Ссылка на источник»');
    expect(composed.body).toContain('«Фото из мастерской»');
    expect(composed.body).toContain('«Заметка о тишине»');
    expect(composed.body).toContain(ARTICLE_URL);
    expect(composed.body).toContain(LINK_URL);
    expect(composed.body).toContain(PHOTO_URL);
    expect(composed.body).toContain(NOTE_URL);
    expect(materialBlocks(composed.body)).toHaveLength(4);
  });

  it('uses a substantive 2–4 sentence comment instead of generic framing', () => {
    const { composed } = composedFlowSelection();
    const intro = introParagraph(composed.body);
    const sentences = sentenceCount(intro);

    expect(composed.body).not.toContain('Выбор, а не зеркало ленты');
    expect(composed.body).not.toContain('Несколько материалов с причиной прочитать каждый');
    expect(intro).toContain('подборка разных наблюдений из Flow');
    expect(intro).toContain('У каждого материала своя причина включения');
    expect(sentences).toBeGreaterThanOrEqual(2);
    expect(sentences).toBeLessThanOrEqual(4);
  });

  it('does not repeat a title at the start of a material summary', () => {
    const { composed } = composedFlowSelection();
    const blocks = materialBlocks(composed.body);

    for (const block of blocks) {
      const title = block.title.replace(/^[«»]+|[«»]+$/gu, '').trim();

      expect(block.text ?? '').not.toMatch(
        new RegExp(`^[«»"'\\s]*${title.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`, 'iu')
      );
    }

    expect(composed.body).toContain('— эссе о том, как интерфейс, ритуал и память');
    expect(composed.body).toContain('— короткая заметка о том, почему внешняя ссылка');
  });

  it('includes the current UTC-day Temple metrics line, not visitor keys', () => {
    const { composed } = composedFlowSelection();

    expect(composed.body).toContain(
      'Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.'
    );
    expect(composed.body).not.toContain('5 устойчивых идентичностей');
    expect(composed.body).not.toContain('124');
    expect(composed.body).not.toContain('56');
    expect(composed.body).not.toContain('CALM');
    expect(composed.body).not.toContain('завершений');
  });

  it('passes deterministic validation against its sources', () => {
    const { events, composed } = composedFlowSelection();
    const validation = validateDraft({
      id: FLOW_SELECTION_DRAFT_ID,
      channelKey: 'main',
      format: 'flow_selection',
      body: composed.body,
      sourceKeys: composed.sourceKeys,
      events,
      recentDrafts: [],
      manualCovered: [],
      now: NOW,
    });

    if (!validation.ok) throw new Error(JSON.stringify(validation.violations));
    expect(validation.ok).toBe(true);
    expect(composed.body.length).toBeGreaterThanOrEqual(300);
    expect(composed.body.length).toBeLessThanOrEqual(1200);
  });

  it('keeps direct canonical links for link/photo/note and allows IV only for the article', () => {
    const { composed } = composedFlowSelection();
    const draft = savedDraft(composed.body);
    const server = buildEditorialReviewMessages(draft, {
      resolveHref: (url, context) => resolveEditorialReviewHref(url, context, ENV),
    })
      .join('\n')
      .replace(/&amp;/g, '&');

    expect(server).toContain(
      `https://t.me/iv?url=${encodeURIComponent(ARTICLE_URL)}&rhash=${HASH}`
    );
    expect(server).toContain(`href="${LINK_URL}"`);
    expect(server).toContain(`href="${PHOTO_URL}"`);
    expect(server).toContain(`href="${NOTE_URL}"`);
    expect(server).not.toContain(
      `https://t.me/iv?url=${encodeURIComponent(LINK_URL)}`
    );
    expect(server).not.toContain(
      `https://t.me/iv?url=${encodeURIComponent(PHOTO_URL)}`
    );
    expect(server).not.toContain(
      `https://t.me/iv?url=${encodeURIComponent(NOTE_URL)}`
    );
  });

  it('renders the same template for generation, saved draft, review and admin preview', () => {
    const { composed } = composedFlowSelection();
    const draft = savedDraft(composed.body);
    const parsed = parseEditorialContent(draft.body, draft.format);
    const review = buildEditorialReviewMessages(draft, {
      resolveHref: (url, context) => resolveEditorialReviewHref(url, context, ENV),
    }).join('\n');
    const admin = renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft));
    const preview = renderToStaticMarkup(<EditorialMessagePreview draft={draft} lang="ru" />);
    const testSend = buildEditorialTestSendMessages(draft, {
      resolveHref: (url, context) => resolveEditorialReviewHref(url, context, ENV),
    })
      .join('\n')
      .replace(/&amp;/g, '&');

    expect(draft.body).toBe(composed.body);
    expect(serializeEditorialContent(parsed)).toBe(composed.body);
    expect(review).toContain('подборка разных наблюдений из Flow');
    expect(admin).toContain('подборка разных наблюдений из Flow');
    expect(preview).toContain('подборка разных наблюдений из Flow');
    expect(testSend).toContain('подборка разных наблюдений из Flow');

    for (const url of [ARTICLE_URL, LINK_URL, PHOTO_URL, NOTE_URL]) {
      expect(admin).toContain(url);
      expect(preview).toContain(url);
    }

    for (const url of [LINK_URL, PHOTO_URL, NOTE_URL]) {
      expect(testSend).toContain(url);
    }

    expect(testSend).toContain(
      `https://t.me/iv?url=${encodeURIComponent(ARTICLE_URL)}&rhash=${HASH}`
    );
    expect(admin).not.toContain('t.me/iv');
    expect(preview).not.toContain('t.me/iv');
  });
});

function composedDailySummary() {
  const headline = normalized(ARTICLES[0]);
  const temple = normalized(TEMPLE_TODAY);
  const events = [headline, temple];
  const composed = composeDraft({ format: 'daily_summary', events, now: NOW });

  return { events, composed };
}

describe('production Daily Summary draft a04b3d26…', () => {
  it('prints the agreed metrics line and the exact UTC-day range', () => {
    const { composed } = composedDailySummary();

    expect(composed.body).toContain(
      'Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.'
    );
    expect(composed.body).not.toContain('5 устойчивых идентичностей');
    expect(composed.body).toContain('Период: 2026-11-29 — 2026-11-30 UTC.');
    expect(composed.body).not.toContain('124');
    expect(composed.body).not.toContain('18 вернувшихся');
    expect(composed.body).not.toContain('CALM');
  });

  it('labels a missing stable-identity metric instead of printing zero', () => {
    const temple = normalized({
      ...TEMPLE_TODAY,
      payload: {
        ...TEMPLE_TODAY.payload,
        dailyStableIdentities: null,
        dailyVisitors: 5,
      },
    });
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(ARTICLES[0]), temple],
      now: NOW,
    }).body;

    expect(body).toContain('нет данных по устойчивым идентичностям');
    expect(body).not.toContain('0 устойчивых идентичностей');
    expect(body).not.toContain('5 устойчивых идентичностей');
  });

  it('keeps a verified stable-identity zero as zero', () => {
    const temple = normalized({
      ...TEMPLE_TODAY,
      payload: {
        ...TEMPLE_TODAY.payload,
        dailyStableIdentities: 0,
        dailyVisitors: 5,
      },
    });
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(ARTICLES[0]), temple],
      now: NOW,
    }).body;

    expect(body).toContain('0 устойчивых идентичностей');
    expect(body).not.toContain('5 устойчивых идентичностей');
  });

  it('does not select a previous-day Temple event for the current-day block', () => {
    const previous = normalized({
      ...TEMPLE_TODAY,
      sourceId: 'temple-day:2026-11-28',
      topicKey: 'temple:daily:2026-11-28',
      payload: {
        ...TEMPLE_TODAY.payload,
        day: '2026-11-28',
        windowStart: '2026-11-28T00:00:00.000Z',
        windowEnd: '2026-11-29T00:00:00.000Z',
      },
    });
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(ARTICLES[0]), previous],
      now: NOW,
    }).body;

    expect(body).not.toContain('Храм сегодня:');
  });

  it('keeps the dedicated Daily Summary structure separate from Flow Selection', () => {
    const { composed } = composedDailySummary();

    expect(composed.body.startsWith('Пьеро · сводка дня')).toBe(true);
    expect(composed.body).toContain('Контекст:');
    expect(composed.body).toContain('Наблюдение:');
    expect(composed.body).toContain('Источники:');
    expect(composed.body).toContain('— Пьеро');
    expect(composed.body).not.toContain('Пьеро · выбор из Flow');
  });

  it('is deterministic for the same production fixture', () => {
    const first = composedDailySummary().composed.body;
    const second = composedDailySummary().composed.body;

    expect(first).toBe(second);
    expect(DAILY_SUMMARY_DRAFT_ID).toBe('a04b3d26-9f2c-4997-81fc-1ab78dbcc70');
  });
});
