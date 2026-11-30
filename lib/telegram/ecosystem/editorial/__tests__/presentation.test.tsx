/** @jest-environment node */

import { renderToStaticMarkup } from 'react-dom/server';

import EditorialMessagePreview from '@/components/pierrot/workspace/EditorialMessagePreview';
import { composeDraft } from '../compose';
import { FORMAT_LABELS, PIERROT_SIGNATURE } from '../constants';
import {
  buildEditorialReviewBlocks,
  parseEditorialContent,
  renderEditorialBlocksHtml,
  renderInlineTelegramHtml,
  safeTelegramHref,
  serializeEditorialContent,
  splitTelegramHtml,
} from '../presentation';
import {
  buildEditorialReviewMessages,
  buildEditorialTestSendBlocks,
  buildEditorialTestSendMessages,
} from '../reviewMessage';
import {
  FLOW_ONE,
  FLOW_TWO,
  NOW,
  PIERROT_NOTE,
  PROJECT,
  TEMPLE,
  allSourceEvents,
  draftFor,
  normalized,
} from '../testing/fixtures';
import { EDITORIAL_FORMATS, type EditorialEventInput, type EditorialFormat } from '../types';

const FORMAT_EVENTS: Record<EditorialFormat, EditorialEventInput[]> = {
  daily_summary: allSourceEvents(),
  project_update: [PROJECT],
  flow_selection: [FLOW_ONE, FLOW_TWO],
  temple_report: [TEMPLE],
  personal_activity: [FLOW_ONE],
  pierrot_note: [PIERROT_NOTE],
};

const LEGACY_BODIES: Record<EditorialFormat, string> = {
  daily_summary: [
    'Пьеро · сводка дня',
    '',
    'День в экосистеме',
    '',
    'Контекст: короткий контекст.',
    '',
    'Flow',
    '',
    '— «Дорога к храму» (article): короткое описание https://www.merkurov.love/flow/doroga-k-hramu',
    '',
    'Наблюдение: короткое наблюдение.',
    '',
    'Источники: Flow. Период: 2026-11-20 — 2026-11-27 UTC.',
    '',
    '— Пьеро',
  ].join('\n'),
  project_update: [
    'Пьеро · обновление проекта',
    '',
    'Проект: Flow',
    'Что изменилось: новый редактор.',
    'Почему это важно: меньше пустых публикаций.',
    'Ссылка: https://www.merkurov.love/flow',
    '',
    'Источник: заметка владельца. Дата: 2026-11-27 UTC.',
    '',
    '— Пьеро',
  ].join('\n'),
  flow_selection: [
    'Пьеро · выбор из Flow',
    '',
    'Выбор, а не зеркало ленты: несколько материалов.',
    '',
    '— «Дорога к храму» (article): причина прочитать https://www.merkurov.love/flow/doroga-k-hramu',
    '— «Фото из мастерской» (photo): причина прочитать https://www.merkurov.love/flow/foto-iz-masterskoy',
    '',
    'Что общего: конкретная мысль.',
    'Источники: Flow.',
    '',
    '— Пьеро',
  ].join('\n'),
  temple_report: [
    'Пьеро · отчёт Храма',
    '',
    'Период: 2026-11-20 — 2026-11-27 UTC.',
    'Vigil: 31 искр, 18 устойчивых идентичностей.',
    'Ритуалы: MEDITATION — 12 завершений, ASH — 5 завершений.',
    'Одно наблюдение: короткое наблюдение.',
    'Методика: псевдонимные идентичности.',
    '',
    '— Пьеро',
  ].join('\n'),
  personal_activity: [
    'Пьеро · личная активность',
    '',
    'Антон опубликовал «Дорога к храму» — article, 2026-11-27 UTC.',
    '',
    'Короткое описание.',
    '',
    'Ссылка: https://www.merkurov.love/flow/doroga-k-hramu',
    '',
    'Наблюдение: это собственная публикация Антона.',
    'Источник: Flow.',
    '',
    '— Пьеро',
  ].join('\n'),
  pierrot_note: [
    'Пьеро · заметка',
    '',
    'Тишина как часть интерфейса',
    '',
    '— Факт один.',
    '— Факт два.',
    '',
    'Наблюдение Пьеро: короткое наблюдение.',
    'Повод: наблюдение за неделей.',
    'Источник: заметка владельца.',
    '',
    '— Пьеро',
  ].join('\n'),
};

function stripTags(value: string): string {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function assertBalancedTags(html: string): void {
  const stack: string[] = [];

  for (const match of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)[^>]*>/g)) {
    const closing = match[1] === '/';
    const name = match[2].toLowerCase();

    if (closing) {
      expect(stack.pop()).toBe(name);
    } else if (!['br', 'hr'].includes(name) && !match[0].endsWith('/>')) {
      stack.push(name);
    }
  }

  expect(stack).toEqual([]);
}

function draftForFormat(format: EditorialFormat) {
  return draftFor(format, FORMAT_EVENTS[format]);
}

describe('Telegram HTML renderer', () => {
  it('escapes user text and attributes instead of creating tags', () => {
    expect(renderInlineTelegramHtml('<script>alert(1)</script> & "q"')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; "q"'
    );
    expect(renderInlineTelegramHtml('<b>raw</b>')).not.toContain('<b>raw</b>');
  });

  it('renders supported markdown without leaking markers', () => {
    expect(renderInlineTelegramHtml('**bold** and *italic* and __strong__')).toBe(
      '<b>bold</b> and <i>italic</i> and <b>strong</b>'
    );
  });

  it('creates readable links only for safe http(s) URLs', () => {
    const html = renderInlineTelegramHtml(
      '[<script>](https://example.com/?a=1&b=2) and [bad](javascript:alert(1)) and [ftp](ftp://example.com/x)'
    );

    expect(html).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="ftp:');
    expect(html).toContain('[bad](javascript:alert(1))');
  });

  it('turns a bare URL into a short readable label', () => {
    const html = renderInlineTelegramHtml('https://www.merkurov.love/flow/doroga-k-hramu');

    expect(html).toBe(
      '<a href="https://www.merkurov.love/flow/doroga-k-hramu">merkurov.love/flow/doroga-k-hramu</a>'
    );
    expect(html).not.toContain('>https://');
  });

  it('keeps malformed markdown literal and never throws', () => {
    expect(renderInlineTelegramHtml('**unclosed and [x](https://')).toContain('**unclosed');

    const malformed = renderInlineTelegramHtml('[x](https://example.com/a b)');

    expect(malformed).toContain('[x](');
    expect(malformed).not.toContain('href="https://example.com/a b"');
    expect(safeTelegramHref('not a url')).toBeNull();
    expect(safeTelegramHref('data:text/html,<script>')).toBeNull();
  });

  it('keeps inline code literal', () => {
    expect(renderInlineTelegramHtml('`**not bold**`')).toBe('<code>**not bold**</code>');
  });
});

describe('typed editorial content', () => {
  it.each(EDITORIAL_FORMATS)('round-trips %s through the stored body', (format) => {
    const composed = composeDraft({
      format,
      events: FORMAT_EVENTS[format].map(normalized),
      now: NOW,
    });
    const parsed = parseEditorialContent(composed.body, format);

    expect(parsed.kicker).toBe(FORMAT_LABELS[format]);
    expect(parsed.blocks.length).toBeGreaterThan(0);
    expect(parsed.blocks.some((block) => block.kind === 'signature')).toBe(true);
    expect(serializeEditorialContent(parsed)).toBe(composed.body);
  });

  it('uses «Вечерний Пьеро» as the Daily Summary issue headline', () => {
    const composed = composeDraft({
      format: 'daily_summary',
      events: FORMAT_EVENTS.daily_summary.map(normalized),
      now: NOW,
    });

    expect(FORMAT_LABELS.daily_summary).toBe('Вечерний Пьеро');
    expect(composed.body.split('\n')[0]).toBe('Вечерний Пьеро');
    expect(composed.body).not.toContain('Пьеро · сводка дня');
    expect(composed.body).not.toContain('сводка дня');
  });

  it('keeps a legacy Daily Summary readable without dropping its content', () => {
    const parsed = parseEditorialContent(LEGACY_BODIES.daily_summary, 'daily_summary');
    const html = renderEditorialBlocksHtml(parsed.blocks);

    expect(parsed.kicker).toBe('Пьеро · сводка дня');
    expect(parsed.blocks.some((block) => block.kind === 'heading')).toBe(true);
    expect(parsed.blocks.some((block) => block.kind === 'signature')).toBe(true);
    expect(html).toContain('День в экосистеме');
    expect(html).toContain('Контекст: короткий контекст.');
    expect(html).toContain(PIERROT_SIGNATURE);
    expect(html).not.toContain('Пьеро · сводка дня');
  });

  it.each(EDITORIAL_FORMATS)('renders %s without raw markdown or raw URLs', (format) => {
    const composed = composeDraft({
      format,
      events: FORMAT_EVENTS[format].map(normalized),
      now: NOW,
    });
    const html = renderEditorialBlocksHtml(parseEditorialContent(composed.body, format).blocks);

    expect(html).toContain('<b>');
    expect(html).toContain(PIERROT_SIGNATURE);
    expect(html).not.toContain('](');
    expect(html).not.toContain('**');
    expect(html).not.toContain('## ');
    assertBalancedTags(html);
  });

  it.each(EDITORIAL_FORMATS)('parses a legacy %s body and keeps its links', (format) => {
    const parsed = parseEditorialContent(LEGACY_BODIES[format], format);
    const html = renderEditorialBlocksHtml(parsed.blocks);
    const withoutAnchors = stripTags(html.replace(/<a [^>]*>.*?<\/a>/g, ''));

    expect(parsed.blocks.length).toBeGreaterThan(0);
    expect(html.length).toBeGreaterThan(0);
    expect(withoutAnchors).not.toContain('https://');

    if (LEGACY_BODIES[format].includes('https://')) {
      expect(html).toContain('<a href="https://');
    }
  });

  it('keeps a legacy “Ссылка:” line as a readable link, not a raw URL', () => {
    const parsed = parseEditorialContent(LEGACY_BODIES.project_update, 'project_update');
    const material = parsed.blocks.find((block) => block.kind === 'material');

    expect(material).toMatchObject({
      kind: 'material',
      title: 'Открыть ссылку',
      link: { url: 'https://www.merkurov.love/flow' },
    });
    expect(renderEditorialBlocksHtml(parsed.blocks)).not.toContain(
      '>https://www.merkurov.love/flow<'
    );
  });

  it('accepts an edited body that does not have the canonical structure', () => {
    const parsed = parseEditorialContent('Обновлённый текст.', 'daily_summary');

    expect(parsed.kicker).toBe(FORMAT_LABELS.daily_summary);
    expect(renderEditorialBlocksHtml(parsed.blocks)).toContain('Обновлённый текст.');
  });
});

describe('Telegram message length handling', () => {
  it('splits a long message on safe boundaries without losing links or the signature', () => {
    const body = [
      'Пьеро · сводка дня',
      '',
      '# Длинный выпуск',
      '',
      `${'Слово '.repeat(900)}https://www.merkurov.love/flow/long-item`,
      '',
      '— Пьеро',
    ].join('\n');
    const parts = buildEditorialReviewMessages(
      {
        ...draftForFormat('daily_summary'),
        body,
      },
      {},
      4096
    );
    const joined = parts.join('\n');

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(4096);
      assertBalancedTags(part);
    }
    expect(joined).toContain('href="https://www.merkurov.love/flow/long-item"');
    expect(joined).toContain(PIERROT_SIGNATURE);
  });

  it('never cuts a UTF-16 surrogate pair', () => {
    const emoji = '😀'.repeat(3000);
    const parts = splitTelegramHtml(`<b>${emoji}</b>`, 4096);
    const joined = stripTags(parts.join(''));

    expect(parts.length).toBeGreaterThan(1);
    expect(joined).toBe(emoji);

    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(4096);
      const text = stripTags(part);

      expect(/^[\uDC00-\uDFFF]/.test(text)).toBe(false);
      expect(/[\uD800-\uDBFF]$/.test(text)).toBe(false);
      assertBalancedTags(part);
    }
  });
});

describe('admin and Telegram preview parity', () => {
  it.each(EDITORIAL_FORMATS)('uses the same blocks and links for %s', (format) => {
    const draft = draftForFormat(format);
    const blocks = buildEditorialReviewBlocks(draft);
    const telegram = renderEditorialBlocksHtml(blocks);
    const preview = renderToStaticMarkup(<EditorialMessagePreview draft={draft} lang="ru" />);
    const previewText = stripTags(preview);
    const telegramHrefs = [...telegram.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

    expect(telegram).toContain(FORMAT_LABELS[format]);
    expect(previewText).toContain(FORMAT_LABELS[format]);
    expect(previewText).toContain(PIERROT_SIGNATURE);
    expect(preview).toContain('pw-editorial-preview-message');
    for (const href of telegramHrefs) {
      expect(preview).toContain(`href="${href}"`);
    }
  });

  it('test-send uses the same draft blocks and renderer with an explicit test banner', () => {
    const draft = draftForFormat('daily_summary');
    const reviewBlocks = buildEditorialReviewBlocks(draft);
    const testBlocks = buildEditorialTestSendBlocks(draft);
    const reviewHtml = renderEditorialBlocksHtml(reviewBlocks);
    const testHtml = renderEditorialBlocksHtml(testBlocks);

    expect(testHtml).toContain('🧪 Тестовая отправка');
    expect(testHtml).toContain('черновик не одобряется');
    expect(testBlocks.slice(3, 3 + reviewBlocks.length)).toEqual(reviewBlocks);
    expect(testHtml).toContain(reviewHtml);
    expect(buildEditorialTestSendMessages(draft).join('\n')).toContain(
      'Это тест. Статус черновика не изменён: draft.'
    );
  });

  it('renders stable fixtures for all six formats', () => {
    const rendered = EDITORIAL_FORMATS.map((format) => {
      const draft = draftForFormat(format);
      return renderEditorialBlocksHtml(buildEditorialReviewBlocks(draft));
    });

    expect(rendered).toMatchSnapshot();
  });
});
