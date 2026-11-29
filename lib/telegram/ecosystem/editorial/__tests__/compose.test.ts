/** @jest-environment node */

import {
  FLOW_ONE,
  FLOW_TWO,
  JOURNAL,
  PIERROT_NOTE,
  PROJECT,
  TEMPLE,
  TEMPLE_DAILY,
  allSourceEvents,
  normalized,
  NOW,
} from '../testing/fixtures';
import { composeDraft, ComposeError, FORMAT_LABELS, PIERROT_SIGNATURE } from '../compose';
import { validateDraft } from '../verify';
import { EDITORIAL_FORMATS, type EditorialEventInput, type EditorialFormat } from '../types';

const CASES: Record<EditorialFormat, EditorialEventInput[]> = {
  daily_summary: allSourceEvents(),
  project_update: [PROJECT],
  flow_selection: [FLOW_ONE, FLOW_TWO, TEMPLE_DAILY],
  temple_report: [TEMPLE],
  personal_activity: [FLOW_ONE],
  pierrot_note: [PIERROT_NOTE],
};

describe('six-format deterministic composer', () => {
  for (const format of EDITORIAL_FORMATS) {
    it(`composes ${format} only from source payload facts`, () => {
      const events = CASES[format].map(normalized);
      const composed = composeDraft({ format, events, now: NOW });
      const validation = validateDraft({
        id: '11111111-1111-4111-8111-111111111111',
        channelKey: 'main',
        format,
        body: composed.body,
        sourceKeys: composed.sourceKeys,
        events,
        recentDrafts: [],
        manualCovered: [],
        now: NOW,
      });

      expect(composed.body.startsWith(FORMAT_LABELS[format])).toBe(true);
      expect(composed.body.trim().endsWith(PIERROT_SIGNATURE)).toBe(true);
      expect(composed.body).not.toContain('— Антон');
      expect(composed.sourceKeys.length).toBeGreaterThan(0);
      if (!validation.ok) {
        throw new Error(`${format}: ${JSON.stringify(validation.violations)}`);
      }
      expect(validation).toMatchObject({ ok: true });
    });
  }

  it('is reproducible for the same input', () => {
    const events = allSourceEvents().map(normalized);

    expect(composeDraft({ format: 'daily_summary', events, now: NOW }).body).toBe(
      composeDraft({ format: 'daily_summary', events, now: NOW }).body
    );
  });

  it('uses a payload number, not an invented one', () => {
    const body = composeDraft({
      format: 'temple_report',
      events: [normalized(TEMPLE)],
      now: NOW,
    }).body;

    expect(body).toContain('31');
    expect(body).toContain('84');
  });

  it('refuses to invent a missing required fact', () => {
    const broken: EditorialEventInput = {
      ...PROJECT,
      payload: { project: 'Flow' },
    };

    expect(() =>
      composeDraft({ format: 'project_update', events: [normalized(broken)], now: NOW })
    ).toThrow(ComposeError);
  });

  it('keeps Pierrot in third person about Anton', () => {
    const body = composeDraft({
      format: 'personal_activity',
      events: [normalized(FLOW_ONE)],
      now: NOW,
    }).body;

    expect(body).toContain('Антон опубликовал');
    expect(body).not.toMatch(/\bя\s*[,—–-]?\s*Антон\b/u);
  });

  it('keeps the Pierrot voice when a Journal event is present', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(JOURNAL), normalized(FLOW_ONE)],
      now: NOW,
    }).body;

    expect(body).toContain('Комментарий Пьеро');
    expect(body).toContain('— Пьеро');
    expect(body).not.toContain('— Антон');
  });

  it('adds only the compact current-day Temple line to the Daily Summary', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(FLOW_ONE), normalized(TEMPLE_DAILY)],
      now: NOW,
    }).body;

    expect(body).toContain('Храм сегодня');
    expect(body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(body).not.toContain('Всего за всё время');
    expect(body).not.toContain('124');
    expect(body).not.toContain('56');
    expect(body).not.toContain('18 вернувшихся');
    expect(body).not.toContain('CALM');
    expect(body).not.toContain('VIGIL_SPARK');
    expect(body).not.toContain('завершений');
  });

  it('omits unavailable Temple groups instead of printing zero', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [
        normalized(FLOW_ONE),
        normalized({
          ...TEMPLE_DAILY,
          payload: {
            ...TEMPLE_DAILY.payload,
            dailyAvailable: false,
            dailySparks: null,
            dailySessions: null,
            dailyVisitors: null,
            dailyStableIdentities: null,
            dailyRituals: [],
            cumulativeAvailable: false,
            cumulativeSparks: null,
            cumulativeParticipants: null,
            cumulativeReturningParticipants: null,
          },
        }),
      ],
      now: NOW,
    }).body;

    expect(body).not.toContain('Сегодня в Храме');
    expect(body).not.toContain('0 искр');
  });

  it('keeps a verified zero as a real zero', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [
        normalized(FLOW_ONE),
        normalized({
          ...TEMPLE_DAILY,
          payload: {
            ...TEMPLE_DAILY.payload,
            dailySparks: 0,
            dailySessions: 0,
            dailyVisitors: 0,
            dailyStableIdentities: 0,
            dailyRituals: [],
            cumulativeAvailable: false,
            cumulativeSparks: null,
            cumulativeParticipants: null,
            cumulativeReturningParticipants: null,
          },
        }),
      ],
      now: NOW,
    }).body;

    expect(body).toContain('Храм сегодня');
    expect(body).toContain('Храм сегодня: 0 искр · 0 устойчивых идентичностей · 0 сессий.');
  });

  it('adds the compact current-day Temple line to Flow Selection', () => {
    const body = composeDraft({
      format: 'flow_selection',
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO), normalized(TEMPLE_DAILY)],
      now: NOW,
    }).body;

    expect(body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(body).toContain('Источники: Flow, Temple.');
    expect(body).not.toContain('За сегодня:');
    expect(body).not.toContain('CALM');
    expect(body).not.toContain('VIGIL_SPARK');
  });

  it('does not copy the previous day Temple metrics into Flow Selection', () => {
    const previousDay = {
      ...TEMPLE_DAILY,
      sourceId: 'temple-day:2026-11-26',
      payload: {
        ...TEMPLE_DAILY.payload,
        day: '2026-11-26',
        windowStart: '2026-11-26T00:00:00.000Z',
        windowEnd: '2026-11-27T00:00:00.000Z',
      },
    };
    const body = composeDraft({
      format: 'flow_selection',
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO), normalized(previousDay)],
      now: NOW,
    }).body;

    expect(body).not.toContain('Храм сегодня:');
  });

  it('replaces the generic Flow Selection framing with a substantive comment', () => {
    const body = composeDraft({
      format: 'flow_selection',
      events: [normalized(FLOW_ONE), normalized(FLOW_TWO), normalized(TEMPLE_DAILY)],
      now: NOW,
    }).body;

    expect(body).not.toContain('Выбор, а не зеркало ленты');
    expect(body).not.toContain('Несколько материалов с причиной прочитать каждый');
    expect(body).toContain('подборка разных наблюдений из Flow');
    expect(body).toContain('У каждого материала своя причина включения');
  });

  it('names an explicit common theme when the source provides one', () => {
    const themed = normalized({
      ...FLOW_ONE,
      payload: {
        ...FLOW_ONE.payload,
        theme: 'граница между интерфейсом и ритуалом',
      },
    });
    const body = composeDraft({
      format: 'flow_selection',
      events: [themed, normalized(FLOW_TWO)],
      now: NOW,
    }).body;

    expect(body).toContain(
      'Общая тема этой подборки — граница между интерфейсом и ритуалом.'
    );
    expect(body).not.toContain('подборка разных наблюдений');
  });

  it('keeps exactly one canonical link per Flow Selection material', () => {
    const withBareLink = normalized({
      ...FLOW_ONE,
      payload: {
        ...FLOW_ONE.payload,
        summary:
          'Дорога к храму: текст с лишней ссылкой https://example.com/inside и продолжением мысли.',
      },
    });
    const body = composeDraft({
      format: 'flow_selection',
      events: [withBareLink, normalized(FLOW_TWO)],
      now: NOW,
    }).body;
    const links = body.match(/https?:\/\/[^\s<>"')\]]+/gu) ?? [];

    expect(body).not.toContain('https://example.com/inside');
    expect(links).toHaveLength(2);
    expect(links).toContain('https://www.merkurov.love/flow/doroga-k-hramu');
    expect(links).toContain('https://www.merkurov.love/flow/foto-iz-masterskoy');
  });

  it('does not repeat a title at the start of a Flow Selection summary', () => {
    const repeated = normalized({
      ...FLOW_ONE,
      payload: {
        ...FLOW_ONE.payload,
        summary: 'Дорога к храму: Эссе о цифровом святилище и памяти.',
      },
    });
    const body = composeDraft({
      format: 'flow_selection',
      events: [repeated, normalized(FLOW_TWO)],
      now: NOW,
    }).body;

    expect(body).toContain('— Эссе о цифровом святилище и памяти.');
    expect(body).not.toContain('— Дорога к храму: Эссе');
  });

  it('fits an oversized Flow Selection into the 1200 character limit without losing titles or links', () => {
    const longSummary =
      'Этот материал объясняет, почему граница между интерфейсом и ритуалом важна для читателя и как ежедневная работа со словом меняет сам способ смотреть на вещи. ';

    const longFlowItems = Array.from({ length: 4 }, (_, index) =>
      normalized({
        ...FLOW_ONE,
        id: `evt-long-flow-${index}`,
        sourceId: `item-long-flow-${index}`,
        occurredAt: `2026-11-27T${String(10 + index).padStart(2, '0')}:00:00.000Z`,
        payload: {
          ...FLOW_ONE.payload,
          itemId: `item-long-flow-${index}`,
          title: `Длинный материал ${index + 1}`,
          url: `https://www.merkurov.love/flow/long-${index}`,
          summary: longSummary.repeat(4),
        },
      })
    );

    const composed = composeDraft({ format: 'flow_selection', events: longFlowItems, now: NOW });
    const validation = validateDraft({
      id: '11111111-1111-4111-8111-111111111111',
      channelKey: 'main',
      format: 'flow_selection',
      body: composed.body,
      sourceKeys: composed.sourceKeys,
      events: longFlowItems,
      recentDrafts: [],
      manualCovered: [],
      now: NOW,
    });

    expect(composed.body.length).toBeGreaterThanOrEqual(300);
    expect(composed.body.length).toBeLessThanOrEqual(1200);
    expect(composed.body).toContain('…');

    for (const [index] of longFlowItems.entries()) {
      expect(composed.body).toContain(`«Длинный материал ${index + 1}»`);
      expect(composed.body).toContain(`https://www.merkurov.love/flow/long-${index}`);
    }

    expect(validation.ok).toBe(true);
    expect(validation.violations.map((violation) => violation.code)).not.toContain('too_long');
  });
});
