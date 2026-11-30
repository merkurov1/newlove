/** @jest-environment node */

import { composeDraft } from '../compose';
import {
  DEFAULT_EVENING_DIGEST_TEMPLATE,
  EVENING_DIGEST_SUBTITLE,
  EVENING_DIGEST_TITLE,
  buildEveningDigest,
  extractOriginalEventMedia,
  normalizeEveningDigestTemplate,
  selectEveningDigestHeroMedia,
  type EveningDigestTemplate,
} from '../eveningDigest';
import {
  buildEditorialPublicationPlan,
  buildEditorialSendOperations,
  editorialContentHash,
  normalizeEditorialMedia,
} from '../publication';
import {
  parseEditorialContent,
  renderEditorialBlocksHtml,
  renderEditorialBlocksParts,
  TELEGRAM_MESSAGE_LIMIT,
  type EditorialBlock,
} from '../presentation';
import {
  FLOW_ONE,
  FLOW_TWO,
  PIERROT_NOTE,
  PROJECT,
  TEMPLE,
  TEMPLE_DAILY,
  eventInput,
  normalized,
  NOW,
} from '../testing/fixtures';
import type { EditorialEventInput, EditorialFormat } from '../types';

const PHOTO = 'https://cdn.merkurov.love/flow/original-photo.jpg';
const SECOND_PHOTO = 'https://cdn.merkurov.love/flow/second-photo.jpg';

function cloneTemplate(): EveningDigestTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_EVENING_DIGEST_TEMPLATE)) as EveningDigestTemplate;
}

function flowWithMedia(
  overrides: Partial<EditorialEventInput> & {
    type?: string;
    media?: unknown;
    title?: string;
  } = {}
): EditorialEventInput {
  const { type = 'photo', media, title = 'Фото из мастерской', ...rest } = overrides;
  const key = title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || type;

  return eventInput({
    id: `evt-${type}-${key}`,
    source: 'flow',
    sourceId: `item-${type}-${key}`,
    eventKind: 'flow_publication',
    occurredAt: '2026-11-27T11:00:00.000Z',
    payload: {
      itemId: `item-${type}-${key}`,
      title,
      type,
      url: `https://www.merkurov.love/flow/${encodeURIComponent(title)}`,
      ...(media === undefined ? {} : { media }),
    },
    ...rest,
  });
}

function materialBlocks(
  blocks: readonly EditorialBlock[]
): Array<Extract<EditorialBlock, { kind: 'material' }>> {
  return blocks.filter(
    (block): block is Extract<EditorialBlock, { kind: 'material' }> => block.kind === 'material'
  );
}

describe('«Вечерний Перо» block composition', () => {
  it('starts with the approved title and subtitle', () => {
    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), normalized(TEMPLE_DAILY)],
      now: NOW,
    });

    expect(composition.blocks[0]).toEqual({
      kind: 'heading',
      level: 1,
      text: EVENING_DIGEST_TITLE,
    });
    expect(composition.blocks[1]).toEqual({
      kind: 'paragraph',
      text: EVENING_DIGEST_SUBTITLE,
    });
  });

  it('contains only commentary, Today in Flow and Temple as recurring sections', () => {
    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO), normalized(TEMPLE_DAILY)],
      now: NOW,
    });
    const headings = composition.blocks
      .filter(
        (block): block is Extract<EditorialBlock, { kind: 'heading' }> => block.kind === 'heading'
      )
      .map((block) => block.text);

    expect(headings).toEqual([EVENING_DIGEST_TITLE, 'Комментарий Пьеро', 'Сегодня в Flow', 'Храм']);
    expect(headings).not.toContain('Проекты');
    expect(headings).not.toContain('Контекст');
    expect(headings).not.toContain('Источники');
  });

  it('renders Flow items as original links without individual commentary', () => {
    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO)],
      now: NOW,
    });
    const materials = materialBlocks(composition.blocks);

    expect(materials).toHaveLength(2);
    expect(materials[0]).toMatchObject({
      title: '«Дорога к храму»',
      meta: 'article',
      link: { url: 'https://www.merkurov.love/flow/doroga-k-hramu' },
    });
    expect(materials[1]).toMatchObject({
      title: '«Фото из мастерской»',
      meta: 'photo',
      link: { url: 'https://www.merkurov.love/flow/foto-iz-masterskoy' },
    });

    for (const material of materials) {
      expect(material.text).toBeUndefined();
    }
  });

  it('uses a source observation as commentary and a template line only as fallback', () => {
    const withObservation = normalized({
      ...FLOW_ONE,
      payload: {
        ...FLOW_ONE.payload,
        observation: 'Сегодня Flow и Temple говорят об одном и том же.',
      },
    });
    const fromSource = buildEveningDigest({
      events: [withObservation],
      now: NOW,
    });

    expect(fromSource.blocks).toContainEqual({
      kind: 'paragraph',
      text: 'Сегодня Flow и Temple говорят об одном и том же.',
    });

    const fromTemplate = buildEveningDigest({
      events: [normalized(FLOW_ONE)],
      now: NOW,
    });

    expect(fromTemplate.blocks).toContainEqual({
      kind: 'paragraph',
      text: DEFAULT_EVENING_DIGEST_TEMPLATE.commentary.fallback,
    });
  });

  it('keeps DB-configured headings and item limits', () => {
    const template = cloneTemplate();
    template.commentary.heading = 'Слово Пьеро';
    template.flow.heading = 'Поток';
    template.flow.maxItems = 1;
    template.temple.heading = 'Храм сегодня';

    const validation = normalizeEveningDigestTemplate(template);

    if (!validation.ok) throw new Error(validation.issues.join(' '));

    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO), normalized(TEMPLE_DAILY)],
      now: NOW,
      template: validation.template,
    });

    expect(composition.blocks).toContainEqual({
      kind: 'heading',
      level: 2,
      text: 'Слово Пьеро',
    });
    expect(composition.blocks).toContainEqual({
      kind: 'heading',
      level: 2,
      text: 'Поток',
    });
    expect(composition.blocks).toContainEqual({
      kind: 'heading',
      level: 2,
      text: 'Храм сегодня',
    });
    expect(materialBlocks(composition.blocks)).toHaveLength(1);
  });
});

describe('other editorial formats remain unchanged', () => {
  const CASES: Array<[EditorialFormat, EditorialEventInput[]]> = [
    ['project_update', [PROJECT]],
    ['flow_selection', [FLOW_ONE, FLOW_TWO, TEMPLE_DAILY]],
    ['temple_report', [TEMPLE]],
    ['personal_activity', [FLOW_ONE]],
    ['pierrot_note', [PIERROT_NOTE]],
  ];

  it.each(CASES)('does not apply the evening layout to %s', (format, events) => {
    const composed = composeDraft({
      format,
      events: events.map(normalized),
      now: NOW,
    });

    expect(composed.body).not.toContain(EVENING_DIGEST_TITLE);
    expect(composed.body).not.toContain(EVENING_DIGEST_SUBTITLE);
    expect(composed.body).not.toContain('Комментарий Пьеро');
    expect(composed.media).toEqual([]);
  });
});

describe('«Вечерний Перо» original media', () => {
  it.each(['link', 'photo', 'note', 'video'])(
    'handles a Flow %s without inventing media when none is attached',
    (type) => {
      const event = normalized(flowWithMedia({ type, title: `Материал ${type}` }));

      expect(extractOriginalEventMedia(event)).toEqual([]);
      expect(selectEveningDigestHeroMedia([event])).toEqual([]);

      const composition = buildEveningDigest({ events: [event], now: NOW });

      expect(materialBlocks(composition.blocks)[0]).toMatchObject({
        meta: type,
        link: { url: event.payload.url },
      });
      expect(composition.media).toEqual([]);
    }
  );

  it('selects at most one original Flow photo as hero', () => {
    const first = normalized(
      flowWithMedia({
        type: 'article',
        title: 'Статья',
        media: [{ url: PHOTO, alt: 'Оригинальный кадр' }],
      })
    );
    const second = normalized(
      flowWithMedia({
        type: 'photo',
        title: 'Второе фото',
        media: [SECOND_PHOTO],
      })
    );

    expect(selectEveningDigestHeroMedia([first, second])).toEqual([
      { kind: 'photo', url: PHOTO, alt: 'Оригинальный кадр' },
    ]);

    const composition = buildEveningDigest({ events: [first, second], now: NOW });

    expect(composition.media).toHaveLength(1);
    expect(composition.media[0].url).toBe(PHOTO);
  });

  it('selects the hero only from the current day Flow', () => {
    const previous = normalized(
      flowWithMedia({
        type: 'photo',
        title: 'Прошлый день',
        media: [SECOND_PHOTO],
        occurredAt: '2026-11-26T22:00:00.000Z',
      })
    );
    const current = normalized(
      flowWithMedia({
        type: 'photo',
        title: 'Сегодняшний кадр',
        media: [PHOTO],
        occurredAt: '2026-11-27T11:00:00.000Z',
      })
    );
    const composition = buildEveningDigest({
      events: [previous, current],
      now: NOW,
    });

    expect(materialBlocks(composition.blocks)).toHaveLength(1);
    expect(composition.media).toEqual([{ kind: 'photo', url: PHOTO }]);
    expect(selectEveningDigestHeroMedia([previous, current], undefined, NOW)).toEqual([
      { kind: 'photo', url: PHOTO },
    ]);
    expect(selectEveningDigestHeroMedia([previous], undefined, NOW)).toEqual([]);
  });

  it('ignores generated, placeholder and non-photo media', () => {
    const event = normalized(
      flowWithMedia({
        type: 'photo',
        media: [
          { url: 'https://cdn.merkurov.love/generated.png', generated: true },
          { url: 'https://cdn.merkurov.love/og-card.png', isGeneratedCard: true },
          { url: 'https://cdn.merkurov.love/placeholder.png', placeholder: true },
          { url: 'https://cdn.merkurov.love/video.mp4', kind: 'video' },
          { url: 'https://cdn.merkurov.love/video-thumb.jpg', kind: 'video', mime: 'image/jpeg' },
          { url: 'https://cdn.merkurov.love/clip.mov' },
          'https://cdn.merkurov.love/audio.mp3',
          { url: PHOTO, kind: 'photo' },
        ],
      })
    );

    expect(extractOriginalEventMedia(event)).toEqual([{ kind: 'photo', url: PHOTO }]);
  });

  it('prefers an explicit image MIME type over a misleading file extension', () => {
    const event = normalized(
      flowWithMedia({
        type: 'photo',
        media: [{ url: 'https://cdn.merkurov.love/rendered.jpg', mime: 'image/jpeg' }],
      })
    );

    expect(extractOriginalEventMedia(event)).toEqual([
      { kind: 'photo', url: 'https://cdn.merkurov.love/rendered.jpg' },
    ]);
  });

  it('attaches the same hero to the draft that preview and publication use', () => {
    const composed = composeDraft({
      format: 'daily_summary',
      events: [
        normalized(
          flowWithMedia({
            type: 'photo',
            title: 'Фото из мастерской',
            media: [PHOTO],
          })
        ),
        normalized(TEMPLE_DAILY),
      ],
      now: NOW,
    });

    expect(composed.media).toEqual([{ kind: 'photo', url: PHOTO }]);
  });

  it('keeps preview and publication operations byte-equivalent with the hero media', () => {
    const composed = composeDraft({
      format: 'daily_summary',
      events: [
        normalized(
          flowWithMedia({
            type: 'photo',
            title: 'Фото из мастерской',
            media: [{ url: PHOTO, alt: 'Оригинальный кадр' }],
          })
        ),
        normalized(TEMPLE_DAILY),
      ],
      now: NOW,
    });
    const draft = {
      format: 'daily_summary' as const,
      body: composed.body,
      media: composed.media,
    };
    const preview = buildEditorialPublicationPlan(draft);
    // The publication path reuses the stored preview parts verbatim and only
    // normalizes the persisted media reference.
    const published = {
      contentHash: editorialContentHash(draft),
      parts: preview.parts,
      media: normalizeEditorialMedia(draft.media),
    };

    expect(published.contentHash).toBe(preview.contentHash);
    expect(published.parts).toEqual(preview.parts);
    expect(published.media).toEqual(preview.media);
    expect(buildEditorialSendOperations(published)).toEqual(buildEditorialSendOperations(preview));
    expect(buildEditorialSendOperations(published)[0]).toMatchObject({
      kind: 'photo',
      url: PHOTO,
    });
  });
});

describe('«Вечерний Перо» Temple metrics', () => {
  it('prints the canonical daily metrics line with explicit labels', () => {
    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), normalized(TEMPLE_DAILY)],
      now: NOW,
    });

    expect(composition.blocks).toContainEqual({ kind: 'heading', level: 2, text: 'Храм' });
    expect(composition.blocks).toContainEqual({
      kind: 'paragraph',
      text: 'Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.',
    });
  });

  it('labels an unavailable individual metric instead of printing zero', () => {
    const composition = buildEveningDigest({
      events: [
        normalized(FLOW_ONE),
        normalized({
          ...TEMPLE_DAILY,
          payload: {
            ...TEMPLE_DAILY.payload,
            dailyStableIdentities: null,
          },
        }),
      ],
      now: NOW,
    });

    expect(composition.blocks).toContainEqual({
      kind: 'paragraph',
      text: 'Храм сегодня: 3 искры · нет данных по устойчивым идентичностям · 5 сессий.',
    });
  });

  it('keeps the Temple section visible when the source is unavailable', () => {
    const composition = buildEveningDigest({
      events: [
        normalized(FLOW_ONE),
        normalized({
          ...TEMPLE_DAILY,
          payload: {
            ...TEMPLE_DAILY.payload,
            dailyAvailable: false,
            dailySparks: null,
            dailySessions: null,
            dailyStableIdentities: null,
          },
        }),
      ],
      now: NOW,
    });

    expect(composition.blocks).toContainEqual({ kind: 'heading', level: 2, text: 'Храм' });
    expect(composition.blocks).toContainEqual({
      kind: 'paragraph',
      text: DEFAULT_EVENING_DIGEST_TEMPLATE.temple.unavailable,
    });
    expect(JSON.stringify(composition.blocks)).not.toContain('0 искр');
  });

  it('does not reuse a previous-day Temple event', () => {
    const previous = normalized({
      ...TEMPLE_DAILY,
      payload: {
        ...TEMPLE_DAILY.payload,
        day: '2026-11-26',
        windowStart: '2026-11-26T00:00:00.000Z',
        windowEnd: '2026-11-27T00:00:00.000Z',
      },
    });
    const composition = buildEveningDigest({
      events: [normalized(FLOW_ONE), previous],
      now: NOW,
    });

    expect(composition.templeEvent).toBeNull();
    expect(JSON.stringify(composition.blocks)).not.toContain('Храм сегодня:');
  });
});

describe('«Вечерний Перо» Telegram safety and limits', () => {
  it('escapes source text in the rendered Telegram HTML', () => {
    const event = normalized(
      flowWithMedia({
        type: 'note',
        title: '<script>alert("x")</script>',
        media: [],
      })
    );
    const eventWithObservation = normalized({
      ...event,
      payload: {
        ...event.payload,
        observation: 'A & B <unsafe>alert("x")</unsafe> & C',
      },
    });
    const composition = buildEveningDigest({
      events: [eventWithObservation],
      now: NOW,
    });
    const html = renderEditorialBlocksHtml(composition.blocks);

    expect(html).toContain('&lt;script&gt;alert("x")&lt;/script&gt;');
    expect(html).toContain('A &amp; B &lt;unsafe&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<unsafe>');
  });

  it('splits a long digest into Telegram-safe parts without losing links', () => {
    const events = Array.from({ length: 4 }, (_, index) =>
      normalized(
        flowWithMedia({
          type: 'article',
          title: `${'Очень длинное название '.repeat(12)}${index}`,
          media: [PHOTO],
        })
      )
    );
    const composition = buildEveningDigest({ events, now: NOW });
    const parts = renderEditorialBlocksParts(composition.blocks);

    expect(parts.length).toBeGreaterThan(1);

    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT);
      expect((part.match(/<a /g) ?? []).length).toBe((part.match(/<\/a>/g) ?? []).length);
    }

    expect(parts.join('\n')).toContain('https://www.merkurov.love/flow/');
  });

  it('round-trips the composed digest through the stored body', () => {
    const composed = composeDraft({
      format: 'daily_summary',
      events: [normalized(FLOW_ONE), normalized(TEMPLE_DAILY)],
      now: NOW,
    });
    const parsed = parseEditorialContent(composed.body, 'daily_summary');

    expect(composed.body.startsWith(EVENING_DIGEST_TITLE)).toBe(true);
    expect(parsed.blocks).toContainEqual({
      kind: 'paragraph',
      text: EVENING_DIGEST_SUBTITLE,
    });
    expect(renderEditorialBlocksHtml(parsed.blocks)).toContain(EVENING_DIGEST_SUBTITLE);
  });

  it('rejects copy with URLs, secrets or numbers', () => {
    const withUrl = cloneTemplate();
    withUrl.commentary.fallback = 'см. https://example.com';
    const withSecret = cloneTemplate();
    withSecret.flow.heading = 'service_role';
    const withNumber = cloneTemplate();
    withNumber.temple.unavailable = 'нет данных 2';

    expect(normalizeEveningDigestTemplate(withUrl).ok).toBe(false);
    expect(normalizeEveningDigestTemplate(withSecret).ok).toBe(false);
    expect(normalizeEveningDigestTemplate(withNumber).ok).toBe(false);
  });
});
