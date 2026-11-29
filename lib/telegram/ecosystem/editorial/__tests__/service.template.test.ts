/** @jest-environment node */

import { DEFAULT_DAILY_SUMMARY_TEMPLATE, type DailySummaryTemplate } from '../dailySummaryTemplate';
import { normalizeEvents } from '../events';
import { InMemoryEditorialRepository } from '../memoryStore';
import { generateEditorialDrafts } from '../service.server';
import { allSourceEvents, NOW } from '../testing/fixtures';
import type { EditorialSettings } from '../types';

const ENABLED: EditorialSettings = { editorialEnabled: true, manualDay: false };

function cloneDefault(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

function ids() {
  let sequence = 0;

  return () => `3333333${String(sequence++).padStart(4, '0')}-1111-4111-8111-111111111111`;
}

describe('editorial service template wiring', () => {
  it('composes the next Daily Summary with the active repository template', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);
    const template = cloneDefault();
    const flow = template.blocks.find((block) => block.type === 'flow');

    if (!flow) throw new Error('flow missing');
    flow.heading = 'Поток из базы';

    repository.useDailySummaryTemplate(template, 7);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const daily = generated.pipeline.drafts.find((draft) => draft.format === 'daily_summary');

    if (!daily) throw new Error('daily summary missing');

    expect(daily.body).toContain('## Поток из базы');
    expect(daily.body).toContain('«Фото из мастерской»');
    expect(daily.body).toContain('Храм сегодня: 3 искры · 2 устойчивые идентичности · 5 сессий.');
    expect(daily.body).toContain('Источники: ');
    expect(daily.body).toContain('Flow');
    expect(daily.body).toContain('Temple');
    expect(daily.body).toContain('заметка владельца');
  });

  it('uses the built-in template when the active config is invalid', async () => {
    const repository = new InMemoryEditorialRepository(ENABLED);

    repository.useDailySummaryTemplate({ blocks: [{ type: 'headline' }] }, 8);
    await repository.upsertEvents(normalizeEvents(allSourceEvents()).events);

    const generated = await generateEditorialDrafts(repository, {
      now: NOW,
      createDraftId: ids(),
    });
    const daily = generated.pipeline.drafts.find((draft) => draft.format === 'daily_summary');

    expect(daily?.body).toContain('## Flow');
    expect(daily?.body).toContain('## Сегодня в Храме');
    expect(daily?.body).toContain('## Проекты');
  });
});
