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
  flow_selection: [FLOW_ONE, FLOW_TWO],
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

  it('uses Journal facts without treating them as Anton first person', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(JOURNAL), normalized(FLOW_ONE)],
      now: NOW,
    }).body;

    expect(body).toContain('Journal');
    expect(body).not.toContain('— Антон');
  });

  it('adds only the compact current-day Temple line to the Daily Summary', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(FLOW_ONE), normalized(TEMPLE_DAILY)],
      now: NOW,
    }).body;

    expect(body).toContain('Сегодня в Храме');
    expect(body).toContain('За сегодня: 3 искры, 2 устойчивые идентичности, 5 сессий.');
    expect(body).not.toContain('Всего за всё время');
    expect(body).not.toContain('124');
    expect(body).not.toContain('56');
    expect(body).not.toContain('18 вернувшихся');
    expect(body).not.toContain('CALM');
    expect(body).not.toContain('VIGIL_SPARK');
    expect(body).not.toContain('завершений');
    expect(body).not.toContain('Храм\n');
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

    expect(body).toContain('Сегодня в Храме');
    expect(body).toContain('За сегодня: 0 искр, 0 устойчивых идентичностей, 0 сессий.');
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
