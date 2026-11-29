/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import { buildChannelRegistry } from '@/lib/telegram/ecosystem/channels';
import { draftFor, DRAFT_ID } from '../testing/fixtures';
import {
  buildEditorialPublicationPlan,
  buildEditorialPublishBlocks,
  buildEditorialPublishCallbackData,
  buildEditorialPublishKeyboard,
  buildEditorialSendOperations,
  editorialContentHash,
  normalizeEditorialMedia,
  parseEditorialPublishCallback,
  resolveEditorialPublishTarget,
} from '../publication';
import { parseEditorialReviewCallback } from '../review';

describe('editorial publication contract', () => {
  it('accepts exactly ed:publish:<uuid> and refuses identity fields', () => {
    expect(parseEditorialPublishCallback(`ed:publish:${DRAFT_ID}`)).toEqual({
      draftId: DRAFT_ID,
    });
    expect(buildEditorialPublishCallbackData(DRAFT_ID)).toBe(`ed:publish:${DRAFT_ID}`);
    expect(buildEditorialPublishCallbackData('not-a-uuid')).toBeNull();

    expect(parseEditorialPublishCallback(`ed:publish:${DRAFT_ID}:owner:999`)).toBeNull();
    expect(parseEditorialPublishCallback(`ed:publish:${DRAFT_ID}:chat:123`)).toBeNull();
    expect(parseEditorialPublishCallback(`ed:publish:${DRAFT_ID}?channel=@x`)).toBeNull();
    expect(parseEditorialPublishCallback(`ed:approve:${DRAFT_ID}`)).toBeNull();
    expect(parseEditorialReviewCallback(`ed:publish:${DRAFT_ID}`)).toBeNull();
  });

  it('renders channel-ready content without the review wrapper', () => {
    const draft = draftFor('daily_summary');
    const plan = buildEditorialPublicationPlan(draft);
    const blocks = buildEditorialPublishBlocks(draft);

    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(plan.parts.join('\n')).not.toContain('Черновик на проверку');
    expect(plan.parts.join('\n')).not.toContain('review-only');
    expect(plan.parts.join('\n')).toContain('Пьеро · сводка дня');
    expect(plan.parts.join('\n')).toContain('— Пьеро');
  });

  it('hashes body and media deterministically and invalidates on edit', () => {
    const draft = draftFor('daily_summary');
    const base = editorialContentHash(draft);

    expect(editorialContentHash({ ...draft })).toBe(base);
    expect(editorialContentHash({ ...draft, body: `${draft.body}\n\nНовая строка.` })).not.toBe(
      base
    );
    expect(
      editorialContentHash({
        ...draft,
        media: [{ kind: 'photo', url: 'https://www.merkurov.love/photo-1.jpg' }],
      })
    ).not.toBe(base);
  });

  it('normalizes only absolute http(s) photo URLs', () => {
    expect(
      normalizeEditorialMedia([
        { kind: 'photo', url: 'https://www.merkurov.love/a.jpg' },
        { kind: 'photo', url: 'javascript:alert(1)' },
        { kind: 'video', url: 'https://www.merkurov.love/a.mp4' },
      ])
    ).toEqual([{ kind: 'photo', url: 'https://www.merkurov.love/a.jpg' }]);
  });

  it('puts the first text part into a short media caption exactly once', () => {
    const operations = buildEditorialSendOperations({
      parts: ['<b>Короткий текст</b>', '<p>Второй блок</p>'],
      media: [{ kind: 'photo', url: 'https://www.merkurov.love/a.jpg' }],
    });

    expect(operations).toEqual([
      {
        kind: 'photo',
        url: 'https://www.merkurov.love/a.jpg',
        caption: '<b>Короткий текст</b>',
      },
      { kind: 'message', text: '<p>Второй блок</p>' },
    ]);
  });

  it('resolves only the allowlisted registry channel', () => {
    const registry = buildChannelRegistry({
      env: {} as NodeJS.ProcessEnv,
      rows: [],
      tableAvailable: false,
    });

    expect(resolveEditorialPublishTarget(registry, 'main')).toMatchObject({
      ok: true,
      channelKey: 'main',
      target: '@merkurov_am',
      tokenEnvName: 'PIERROT_BOT_TOKEN',
    });
    expect(resolveEditorialPublishTarget(registry, 'unframed')).toMatchObject({
      ok: false,
      code: 'channel_not_allowed',
    });
    expect(resolveEditorialPublishTarget(registry, '@merkurov_am')).toMatchObject({
      ok: false,
      code: 'channel_not_allowed',
    });
  });

  it('builds a publish keyboard containing only the draft id', () => {
    const keyboard = buildEditorialPublishKeyboard(DRAFT_ID);

    expect(keyboard?.inline_keyboard[0][0]).toEqual({
      text: '📣 Опубликовать в канал',
      callback_data: `ed:publish:${DRAFT_ID}`,
    });
    expect(JSON.stringify(keyboard)).not.toMatch(/owner|chat|channel|recipient/i);
  });
});
