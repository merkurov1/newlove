/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { buildChannelRegistry } from '@/lib/telegram/ecosystem/channels';
import { hashFingerprint } from '../fingerprint';
import { InMemoryEditorialRepository } from '../memoryStore';
import {
  deliverApprovedPreviewToOwner,
  publishEditorialDraft,
  type EditorialTelegramSender,
} from '../publication.server';
import { editorialContentHash } from '../publication';
import { applyEditorialReview } from '../review';
import { allSourceEvents, draftFor, NOW, normalized } from '../testing/fixtures';
import type { EditorialDraft } from '../types';

const OWNER = 42;

function approvedDraft(overrides: Partial<EditorialDraft> = {}): EditorialDraft {
  const base = draftFor('daily_summary');
  const result = applyEditorialReview({
    draft: { ...base, ...overrides },
    action: 'approve',
    ownerId: OWNER,
    actorUserId: OWNER,
    now: NOW,
    events: allSourceEvents().map(normalized),
    recentDrafts: [],
    manualCovered: [],
  });

  if (!result.ok) throw new Error(`fixture approval failed: ${result.code}`);

  return result.draft;
}

function registry() {
  return buildChannelRegistry({
    env: { PIERROT_BOT_TOKEN: 'test-token' } as NodeJS.ProcessEnv,
    rows: [
      {
        channel_key: 'main',
        telegram_chat_id: -1001111111111,
        username: 'merkurov_am',
        role: 'main',
        bot_token_env: 'PIERROT_BOT_TOKEN',
        enabled: true,
        evidence: 'registry_table',
      },
    ],
    tableAvailable: true,
  });
}

type Call = Parameters<EditorialTelegramSender>[0];

function recordingSender(
  options: { failAt?: number; missingMessageId?: boolean; delayMs?: number } = {}
) {
  const calls: Call[] = [];
  let nextMessageId = 100;

  const sender: EditorialTelegramSender = async (input) => {
    calls.push(input);
    const callIndex = calls.length;

    if (options.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    }

    if (options.failAt === callIndex) {
      return { ok: false, error: 'telegram_rejected' };
    }

    return {
      ok: true,
      messageId: options.missingMessageId ? 0 : nextMessageId++,
      chatId: typeof input.target === 'number' ? input.target : -1001111111111,
    };
  };

  return { sender, calls };
}

async function storeWith(draft: EditorialDraft) {
  const repository = new InMemoryEditorialRepository();
  await repository.insertDraft(draft);

  return repository;
}

describe('editorial preview and publication flow', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the exact channel preview to the owner and stores its hash', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    const preview = await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });

    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error('expected preview');

    expect(preview.contentHash).toBe(editorialContentHash(draft));
    expect(preview.draft.previewHash).toBe(preview.contentHash);
    expect(preview.draft.previewParts?.join('\n')).toContain('Вечерний Перо');
    expect(preview.draft.previewParts?.join('\n')).not.toContain('Черновик на проверку');
    expect(calls).toHaveLength(1);
    expect(calls[0].target).toBe(OWNER);
    expect(calls[0].replyMarkup).toMatchObject({
      inline_keyboard: [[{ callback_data: `ed:publish:${draft.id}` }]],
    });
  });

  it('publishes exactly the stored preview once and records the message id', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    const preview = await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });
    if (!preview.ok) throw new Error('expected preview');

    const previewCalls = calls.splice(0);

    const result = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`expected publish: ${result.code}`);

    expect(result.alreadyPublished).toBe(false);
    expect(result.publication.status).toBe('sent');
    expect(result.publication.telegramMessageId).toBeGreaterThan(0);
    expect(result.publication.contentHash).toBe(preview.contentHash);
    expect(result.publication.previewHash).toBe(preview.contentHash);
    expect(calls.map((call) => call.operation)).toEqual(previewCalls.map((call) => call.operation));
    expect(calls.every((call) => call.replyMarkup === undefined)).toBe(true);
    expect(calls[0].target).toBe(-1001111111111);

    const storedDraft = await repository.getDraft(draft.id);
    expect(storedDraft?.publishedAt).toBe(NOW);
  });

  it('does not send a second publication for a repeated callback', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });
    calls.splice(0);

    const first = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });
    const callsAfterFirst = calls.length;
    const second = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({
      ok: false,
      code: 'already_published',
    });
    expect(calls).toHaveLength(callsAfterFirst);
  });

  it('allows only one sender for concurrent callbacks', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const previewSender = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender: previewSender.sender,
    });

    const { sender, calls } = recordingSender({ delayMs: 10 });
    const previewCalls = 0;

    const [left, right] = await Promise.all([
      publishEditorialDraft(repository, {
        draftId: draft.id,
        ownerId: OWNER,
        actorUserId: OWNER,
        registry: registry(),
        now: NOW,
        sender,
      }),
      publishEditorialDraft(repository, {
        draftId: draft.id,
        ownerId: OWNER,
        actorUserId: OWNER,
        registry: registry(),
        now: NOW,
        sender,
      }),
    ]);

    const outcomes = [left, right];
    expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => !outcome.ok && outcome.code === 'publish_in_progress')
    ).toHaveLength(1);
    expect(calls.length - previewCalls).toBe(1);
  });

  it('invalidates the preview after an edit and requires a new approve', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });

    const stored = await repository.getDraft(draft.id);
    if (!stored) throw new Error('missing draft');

    const edited = applyEditorialReview({
      draft: stored,
      action: 'edit',
      ownerId: OWNER,
      actorUserId: OWNER,
      now: NOW,
      events: allSourceEvents().map(normalized),
      recentDrafts: [],
      manualCovered: [],
      editedBody: stored.body.replace('Дорога к храму', 'Дорога к храму: новая версия'),
    });

    if (!edited.ok) throw new Error(`expected edit: ${edited.code}`);

    expect(edited.draft.previewHash).toBeNull();
    expect(edited.draft.previewParts).toEqual([]);
    await repository.updateDraft(edited.draft);

    const publish = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });

    expect(publish).toMatchObject({ ok: false, code: 'invalid_status' });
    expect(calls).toHaveLength(1);
  });

  it('rejects a stale preview hash even when the draft is still approved', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    const preview = await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });
    if (!preview.ok) throw new Error('expected preview');

    await repository.updateDraft({
      ...preview.draft,
      body: `${preview.draft.body}\n\nДописано в обход approve.`,
    });

    const publish = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });

    expect(publish).toMatchObject({ ok: false, code: 'preview_stale' });
    expect(calls).toHaveLength(1);
  });

  it('saves a failed delivery and allows an explicit retry', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const previewSender = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender: previewSender.sender,
    });

    const failing = recordingSender({ failAt: 1 });
    const failed = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender: failing.sender,
    });

    expect(failed).toMatchObject({ ok: false, code: 'delivery_failed' });
    if (failed.ok) throw new Error('expected failure');
    expect(failed.publication?.status).toBe('failed');
    expect(failed.publication?.error).toBe('telegram_rejected');
    expect((await repository.getDraft(draft.id))?.publishedAt).toBeUndefined();

    const retrySender = recordingSender();
    const retried = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender: retrySender.sender,
    });

    expect(retried.ok).toBe(true);
    if (!retried.ok) throw new Error(`expected retry: ${retried.code}`);
    expect(retried.publication.status).toBe('sent');
    expect(retried.publication.attempts).toBe(2);
  });

  it('never marks sent without a confirmed Telegram message id', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const previewSender = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender: previewSender.sender,
    });

    const missingId = recordingSender({ missingMessageId: true });
    const result = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender: missingId.sender,
    });

    expect(result).toMatchObject({ ok: false, code: 'delivery_failed' });
    if (result.ok) throw new Error('expected failure');
    expect(result.publication?.status).toBe('failed');
    expect(result.publication?.telegramMessageId).toBeNull();
    expect((await repository.getDraft(draft.id))?.publishedAt).toBeUndefined();
  });

  it('rejects a non-owner callback before any send', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const previewSender = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender: previewSender.sender,
    });

    const publishSender = recordingSender();
    const result = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: 999,
      registry: registry(),
      now: NOW,
      sender: publishSender.sender,
    });

    expect(result).toMatchObject({ ok: false, code: 'not_owner' });
    expect(publishSender.calls).toHaveLength(0);
  });

  it('refuses a channel outside the server allowlist', async () => {
    // Build a valid main draft first, then simulate a stored row whose channel
    // was changed outside the allowlist.
    const draft = { ...approvedDraft(), channelKey: 'unframed' };
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });
    calls.splice(0);

    const result = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });

    expect(result).toMatchObject({ ok: false, code: 'channel_not_allowed' });
    expect(calls).toHaveLength(0);
  });

  it('does not store a preview when delivery fails', async () => {
    const draft = approvedDraft();
    const repository = await storeWith(draft);
    const { sender } = recordingSender({ failAt: 1 });

    const preview = await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });

    expect(preview).toMatchObject({ ok: false, code: 'telegram_rejected' });
    expect((await repository.getDraft(draft.id))?.previewHash).toBeNull();
    expect((await repository.getDraft(draft.id))?.previewParts).toEqual([]);
  });

  it('keeps the content hash independent from the rendered preview hash', () => {
    const draft = approvedDraft();
    expect(editorialContentHash(draft)).toBe(hashFingerprint(`${draft.body}\n\n`));
  });

  it('publishes exactly the previewed content and hero media', async () => {
    const media = [
      {
        kind: 'photo' as const,
        url: 'https://cdn.merkurov.love/flow/original-photo.jpg',
        alt: 'Оригинальный кадр из Flow',
      },
    ];
    const draft = approvedDraft({ media });
    const repository = await storeWith(draft);
    const { sender, calls } = recordingSender();

    const preview = await deliverApprovedPreviewToOwner(repository, draft, {
      ownerId: OWNER,
      now: NOW,
      sender,
    });
    if (!preview.ok) throw new Error('expected preview');

    expect(preview.draft.media).toEqual(media);
    expect(preview.contentHash).toBe(editorialContentHash({ ...draft, media }));

    const previewOperations = calls.map((call) => call.operation);
    calls.splice(0);

    const result = await publishEditorialDraft(repository, {
      draftId: draft.id,
      ownerId: OWNER,
      actorUserId: OWNER,
      registry: registry(),
      now: NOW,
      sender,
    });
    if (!result.ok) throw new Error(`expected publish: ${result.code}`);

    expect(calls.map((call) => call.operation)).toEqual(previewOperations);
    expect(calls[0].operation).toMatchObject({
      kind: 'photo',
      url: media[0].url,
    });
    expect(result.publication.contentHash).toBe(preview.contentHash);
    expect((await repository.getDraft(draft.id))?.media).toEqual(media);
  });
});
