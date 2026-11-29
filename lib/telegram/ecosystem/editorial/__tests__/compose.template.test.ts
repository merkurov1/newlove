/** @jest-environment node */

import { composeDraft } from '../compose';
import {
  DEFAULT_DAILY_SUMMARY_TEMPLATE,
  normalizeDailySummaryTemplate,
  type DailySummaryTemplate,
} from '../dailySummaryTemplate';
import { DEFAULT_EVENING_DIGEST_TEMPLATE, type EveningDigestTemplate } from '../eveningDigest';
import { allSourceEvents, FLOW_ONE, NOW, TEMPLE_DAILY, normalized } from '../testing/fixtures';

function cloneDefault(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

function cloneEvening(): EveningDigestTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_EVENING_DIGEST_TEMPLATE)) as EveningDigestTemplate;
}

function customTemplate(): DailySummaryTemplate {
  const template = cloneDefault();
  const evening = cloneEvening();

  evening.title = 'Вечерний Перо: из базы';
  evening.subtitle = 'Хроники из базы';
  evening.commentary.heading = 'Слово Пьеро';
  evening.commentary.fallback = 'Комментарий из базы.';
  evening.flow.heading = 'Поток недели';
  evening.flow.maxItems = 1;
  evening.temple.heading = 'Храм: сегодня';
  template.eveningDigest = evening;

  const validation = normalizeDailySummaryTemplate(template);

  if (!validation.ok) throw new Error(validation.issues.join(' '));

  return validation.template;
}

describe('Daily Summary composed from the database template', () => {
  it('keeps the approved evening layout when no template is supplied', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
    }).body;

    expect(body.startsWith('Вечерний Перо')).toBe(true);
    expect(body).toContain('Ежедневные хроники');
    expect(body).toContain('## Комментарий Пьеро');
    expect(body).toContain('## Сегодня в Flow');
    expect(body).toContain('## Храм');
    expect(body).not.toContain('## Проекты');
    expect(body).not.toContain('## Контекст');

    const explicitDefault = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: cloneDefault(),
    }).body;

    expect(explicitDefault).toBe(body);
  });

  it('applies title, subtitle, headings, limits and static text from the database', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    expect(body.startsWith('Вечерний Перо')).toBe(true);
    expect(body).toContain('# Вечерний Перо: из базы');
    expect(body).toContain('Хроники из базы');
    expect(body).toContain('## Слово Пьеро');
    expect(body).toContain('## Поток недели');
    expect(body).toContain('## Храм: сегодня');
    expect(body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(body).not.toContain('## Сегодня в Flow');
  });

  it('keeps the configured Flow limit and still builds facts from current events', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    expect(body).toContain('«Дорога к храму»');
    expect(body).not.toContain('«Фото из мастерской»');
    expect(body).toContain('3 искры');
    expect(body).toContain('2 устойчивые идентичности');
    expect(body).toContain('5 сессий');
  });

  it('uses the fallback commentary only when the sources have no observation', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: [normalized(FLOW_ONE)],
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    expect(body).toContain('Комментарий из базы.');
  });

  it('renders unavailable Temple metrics explicitly without inventing zero', () => {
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
          },
        }),
      ],
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    expect(body).toContain('## Храм: сегодня');
    expect(body).toContain('Метрики Храма сегодня недоступны');
    expect(body).not.toContain('0 искр');
  });
});
