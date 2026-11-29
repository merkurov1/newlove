/** @jest-environment node */

import { composeDraft } from '../compose';
import {
  DEFAULT_DAILY_SUMMARY_TEMPLATE,
  normalizeDailySummaryTemplate,
  type DailySummaryTemplate,
} from '../dailySummaryTemplate';
import { allSourceEvents, FLOW_ONE, NOW, TEMPLE_DAILY, normalized } from '../testing/fixtures';

function cloneDefault(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

function customTemplate(): DailySummaryTemplate {
  const template = cloneDefault();
  const flow = template.blocks.find((block) => block.type === 'flow');
  const temple = template.blocks.find((block) => block.type === 'temple');
  const projects = template.blocks.find((block) => block.type === 'projects');
  const observation = template.blocks.find((block) => block.type === 'observation');
  const sources = template.blocks.find((block) => block.type === 'sources');

  if (!flow || !temple || !projects || !observation || !sources) {
    throw new Error('fixture blocks missing');
  }

  flow.heading = 'Поток недели';
  temple.heading = 'Храм: сегодня';
  projects.enabled = false;
  observation.prefix = 'Комментарий Пьеро: ';
  observation.multipleFacts = 'сводка собрана из нескольких источников.';
  sources.prefix = 'Основания: ';

  const validation = normalizeDailySummaryTemplate(template);

  if (!validation.ok) throw new Error(validation.issues.join(' '));

  return validation.template;
}

const CURRENT_DAILY_BODY = `Пьеро · сводка дня

# [Дорога к храму](https://www.merkurov.love/flow/doroga-k-hramu)

Контекст: Эссе о том, зачем строить цифровое святилище: как интерфейс, ритуал и память соединяются в одном пространстве, где у каждого действия есть последствие, а не только кнопка.

## Flow

- [«Фото из мастерской»](https://www.merkurov.love/flow/foto-iz-masterskoy) · photo — Эскиз витража, который пока не вошёл в мир: свет, стекло и рабочий стол как продолжение разговора о храме.

## Сегодня в Храме

Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.

## Проекты

- Flow: Редактор уменьшает число пустых публикаций и показывает, какие ссылки действительно откроются у читателя. Это меняет ежедневную работу с текстом, а не только внешний вид формы.

- Тишина как часть интерфейса.

> Наблюдение: это не рейтинг и не отчёт о качестве, а срез того, что произошло в разных частях экосистемы за один период.

Источники: Flow, Temple, заметка владельца, Journal. Период: 2026-11-27 — 2026-11-28 UTC.

— Пьеро`;

describe('Daily Summary composed from the database template', () => {
  it('keeps the current issue format when no template is supplied', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
    }).body;

    expect(body).toBe(CURRENT_DAILY_BODY);

    const explicitDefault = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: cloneDefault(),
    }).body;

    expect(explicitDefault).toBe(body);
  });

  it('applies order, headings, enablement and static text from the template', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    expect(body).toContain('## Поток недели');
    expect(body).toContain('## Храм: сегодня');
    expect(body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(body).toContain('Комментарий Пьеро: сводка собрана из нескольких источников.');
    expect(body).toContain('Основания: Flow, Temple, заметка владельца, Journal.');
    expect(body).not.toContain('## Проекты');
    expect(body).not.toContain('Наблюдение:');
  });

  it('applies block order from the template', () => {
    const template = cloneDefault();
    const sources = template.blocks.find((block) => block.type === 'sources');
    const observation = template.blocks.find((block) => block.type === 'observation');

    if (!sources || !observation) throw new Error('fixture blocks missing');

    template.blocks = [
      sources,
      observation,
      ...template.blocks.filter(
        (block) => block.type !== 'sources' && block.type !== 'observation'
      ),
    ];

    const validation = normalizeDailySummaryTemplate(template);
    if (!validation.ok) throw new Error(validation.issues.join(' '));

    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: validation.template,
    }).body;

    expect(body.indexOf('Источники: Flow, Temple')).toBeLessThan(body.indexOf('> Наблюдение:'));
    expect(body.indexOf('> Наблюдение:')).toBeLessThan(body.indexOf('# [Дорога к храму]'));
  });

  it('still builds Flow, Temple, project and source facts from current events', () => {
    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: customTemplate(),
    }).body;

    // These values exist only in the source payloads, not in the template.
    expect(body).toContain('«Фото из мастерской»');
    expect(body).toContain('https://www.merkurov.love/flow/foto-iz-masterskoy');
    expect(body).toContain('3 искры');
    expect(body).toContain('2 устойчивые идентичности');
    expect(body).toContain('5 сессий');
    expect(body).toContain('заметка владельца');
    expect(body).toContain('Journal');
  });

  it('can disable optional source blocks without losing the core issue', () => {
    const template = cloneDefault();
    const flow = template.blocks.find((block) => block.type === 'flow');
    const temple = template.blocks.find((block) => block.type === 'temple');

    if (!flow || !temple) throw new Error('fixture blocks missing');
    flow.enabled = false;
    temple.enabled = false;

    const validation = normalizeDailySummaryTemplate(template);
    if (!validation.ok) throw new Error(validation.issues.join(' '));

    const body = composeDraft({
      format: 'daily_summary',
      events: allSourceEvents().map(normalized),
      now: NOW,
      dailySummaryTemplate: validation.template,
    }).body;

    expect(body).not.toContain('## Flow');
    expect(body).not.toContain('## Сегодня в Храме');
    expect(body).toContain('## Проекты');
    expect(body).toContain('Flow: Редактор уменьшает');
    expect(body).toContain('Источники: Flow, Temple, заметка владельца, Journal.');
  });

  it('keeps the Temple block empty when the current-day source has no values', () => {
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

    expect(body).not.toContain('## Храм: сегодня');
    expect(body).not.toContain('0 искр');
  });
});
