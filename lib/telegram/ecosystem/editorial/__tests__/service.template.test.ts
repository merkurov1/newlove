/** @jest-environment node */

import { DEFAULT_DAILY_SUMMARY_TEMPLATE, type DailySummaryTemplate } from '../dailySummaryTemplate';
import { DEFAULT_EVENING_DIGEST_TEMPLATE, type EveningDigestTemplate } from '../eveningDigest';
import { normalizeEvents } from '../events';
import { InMemoryEditorialRepository } from '../memoryStore';
import { generateEditorialDrafts } from '../service.server';
import { allSourceEvents, NOW } from '../testing/fixtures';
import type { EditorialSettings } from '../types';

const ENABLED: EditorialSettings = { editorialEnabled: true, manualDay: false };

function cloneDefault(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

function cloneEvening(): EveningDigestTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_EVENING_DIGEST_TEMPLATE)) as EveningDigestTemplate;
}

function ids() {
  let sequence = 0;

  return () => `3333333${String(sequence++).padStart(4, '0')}-1111-4111-8111-111111111111`;
}

describe('editorial service template wiring', () => {
  it('composes the next Daily Summary with the active repository template', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    const template = cloneDefault();
    const evening = cloneEvening();
    evening.flow.heading = 'Поток из базы';
    evening.commentary.heading = 'Слово из базы';
    template.eveningDigest = evening;

    repository.useDailySummaryTemplate(template, 7);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const daily = generated.pipeline.drafts.find((draft) => draft.format === 'daily_summary');

    if (!daily) throw new Error('daily summary missing');

    expect(daily.body).toContain('## Поток из базы');
    expect(daily.body).toContain('## Слово из базы');
    expect(daily.body).toContain('https://www.merkurov.love/flow/foto-iz-masterskoy');
    expect(daily.body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(daily.body).toContain('— Пьеро');
  });

  it('uses the built-in evening layout when the active config is invalid', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);

    repository.useDailySummaryTemplate({ blocks: [{ type: 'headline' }] }, 8);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const daily = generated.pipeline.drafts.find((draft) => draft.format === 'daily_summary');

    expect(daily?.body).toContain('## Комментарий Пьеро');
    expect(daily?.body).toContain('## Сегодня в Flow');
    expect(daily?.body).toContain('## Храм');
    expect(daily?.body).not.toContain('## Проекты');
  });
});
