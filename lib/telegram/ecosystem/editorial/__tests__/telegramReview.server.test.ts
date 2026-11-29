/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: jest.fn(() => ({ supabase: true })),
}));

jest.mock('@/lib/telegram/notifications', () => ({
  getNotificationOwnerId: jest.fn(() => 42),
}));

jest.mock('@/lib/telegram/ecosystem/channels.server', () => ({
  loadChannelRegistry: jest.fn(async () => ({
    entries: {},
    configuredFlowTarget: null,
    tableAvailable: true,
  })),
}));

jest.mock('../store.server', () => ({
  createEditorialStore: jest.fn(() => ({ store: true })),
}));

jest.mock('../service.server', () => ({
  reviewStoredDraft: jest.fn(),
}));

jest.mock('../publication.server', () => ({
  deliverApprovedPreviewToOwner: jest.fn(),
  publishEditorialDraft: jest.fn(),
}));

const { handleEditorialPublishCallback, handleEditorialReviewCallback } =
  require('../telegramReview.server') as {
    handleEditorialPublishCallback: (ctx: unknown, draftId: string) => Promise<void>;
    handleEditorialReviewCallback: (
      ctx: unknown,
      action: 'approve' | 'edit' | 'skip' | 'delay',
      draftId: string
    ) => Promise<void>;
  };
const notifications = require('@/lib/telegram/notifications') as {
  getNotificationOwnerId: jest.Mock;
};
const service = require('../service.server') as { reviewStoredDraft: jest.Mock };
const publication = require('../publication.server') as {
  deliverApprovedPreviewToOwner: jest.Mock;
  publishEditorialDraft: jest.Mock;
};

const DRAFT_ID = '11111111-1111-4111-8111-111111111111';

const DRAFT = {
  id: DRAFT_ID,
  channelKey: 'main',
  format: 'daily_summary',
  status: 'approved',
  body: 'Пьеро · сводка дня\n\nТекст.\n\n— Пьеро',
  bodyHash: 'hash',
  fingerprint: 'hash',
  sourceKeys: [],
  sourceEventIds: [],
  topicKeys: [],
  mode: 'review',
  reason: null,
  approvedBy: 42,
  approvedAt: '2026-11-29T10:00:00.000Z',
  delayedUntil: null,
  reviewChatId: null,
  reviewMessageId: null,
  validation: {
    ok: true,
    checkedAt: '',
    fingerprint: 'hash',
    bodyHash: 'hash',
    violations: [],
  },
  createdAt: '2026-11-29T09:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};

function context(userId = 42, chatType = 'private') {
  return {
    from: { id: userId },
    chat: { id: userId, type: chatType },
    answerCallbackQuery: jest.fn(async () => undefined),
    reply: jest.fn(async () => undefined),
    editMessageText: jest.fn(async () => undefined),
    editMessageReplyMarkup: jest.fn(async () => undefined),
  };
}

function publishResult(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    alreadyPublished: false,
    delivered: 1,
    publication: {
      draftId: DRAFT_ID,
      channelKey: 'main',
      status: 'sent',
      contentHash: 'hash',
      previewHash: 'hash',
      channelTarget: '-1001111111111',
      telegramChatId: -1001111111111,
      telegramMessageId: 777,
      telegramMessageIds: [777],
      attempts: 1,
      requestedBy: 42,
      error: null,
      createdAt: '2026-11-29T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
      sentAt: '2026-11-29T10:00:00.000Z',
    },
    ...overrides,
  };
}

describe('Telegram editorial callbacks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    notifications.getNotificationOwnerId.mockReturnValue(42);
    publication.publishEditorialDraft.mockResolvedValue(publishResult());
    publication.deliverApprovedPreviewToOwner.mockImplementation(async (_store, draft) => ({
      ok: true,
      draft: { ...draft, previewHash: 'hash', previewParts: ['<b>preview</b>'] },
      contentHash: 'hash',
      delivered: 1,
      messageId: 777,
    }));
    service.reviewStoredDraft.mockResolvedValue({
      ok: true,
      code: null,
      draft: DRAFT,
      journal: { action: 'approve', status: 'approved' },
      published: false,
      publicSend: false,
    });
  });

  it('rejects a publish callback from a verified non-owner', async () => {
    const ctx = context(999);

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(publication.publishEditorialDraft).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Unauthorized' });
  });

  it('rejects a publish callback outside the owner DM', async () => {
    const ctx = context(42, 'channel');

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(publication.publishEditorialDraft).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Owner DM only' });
  });

  it('uses server-derived identity and reports the confirmed message id', async () => {
    const ctx = context();

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(publication.publishEditorialDraft).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        draftId: DRAFT_ID,
        ownerId: 42,
        actorUserId: 42,
      })
    );
    expect(ctx.editMessageReplyMarkup).toHaveBeenCalledTimes(1);
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Published' });
    expect((ctx.reply.mock.calls[0] as unknown[])[0]).toContain('message_id: 777');
  });

  it('does not send again when the publication already exists', async () => {
    publication.publishEditorialDraft.mockResolvedValueOnce(
      publishResult({ alreadyPublished: true, delivered: 0 })
    );
    const ctx = context();

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith({ text: 'Already published' });
    expect((ctx.reply.mock.calls[0] as unknown[])[0]).toContain(
      'Повторная отправка не выполнялась'
    );
  });

  it('keeps the publish button after a delivery failure for an explicit retry', async () => {
    publication.publishEditorialDraft.mockResolvedValueOnce({
      ok: false,
      code: 'delivery_failed',
      message: 'Telegram did not confirm',
      delivered: 0,
      publication: { status: 'failed', error: 'telegram_rejected' },
    });
    const ctx = context();

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(ctx.editMessageReplyMarkup).not.toHaveBeenCalled();
    expect((ctx.reply.mock.calls[0] as unknown[])[0]).toContain('не подтверждена Telegram');
  });

  it('removes the button when the preview is stale', async () => {
    publication.publishEditorialDraft.mockResolvedValueOnce({
      ok: false,
      code: 'preview_stale',
      message: 'Approve again',
      delivered: 0,
      publication: null,
    });
    const ctx = context();

    await handleEditorialPublishCallback(ctx, DRAFT_ID);

    expect(ctx.editMessageReplyMarkup).toHaveBeenCalledTimes(1);
    expect((ctx.reply.mock.calls[0] as unknown[])[0]).toContain('preview_stale');
  });

  it('approve sends a preview and never calls the channel publisher', async () => {
    const ctx = context();

    await handleEditorialReviewCallback(ctx, 'approve', DRAFT_ID);

    expect(service.reviewStoredDraft).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'approve', actorUserId: 42, ownerId: 42 })
    );
    expect(publication.deliverApprovedPreviewToOwner).toHaveBeenCalledWith(
      expect.anything(),
      DRAFT,
      expect.objectContaining({ ownerId: 42 })
    );
    expect(publication.publishEditorialDraft).not.toHaveBeenCalled();
    expect(ctx.editMessageText).toHaveBeenCalledWith(
      expect.stringContaining('отдельной кнопкой'),
      expect.objectContaining({ reply_markup: { inline_keyboard: [] } })
    );
  });

  it('keeps the Approve button when preview delivery fails', async () => {
    publication.deliverApprovedPreviewToOwner.mockResolvedValueOnce({
      ok: false,
      code: 'telegram_rejected',
      message: 'preview failed',
      delivered: 0,
      contentHash: null,
    });
    const ctx = context();

    await handleEditorialReviewCallback(ctx, 'approve', DRAFT_ID);

    expect(publication.publishEditorialDraft).not.toHaveBeenCalled();
    expect(ctx.editMessageText).not.toHaveBeenCalled();
    expect((ctx.reply.mock.calls[0] as unknown[])[0]).toContain('Публикация запрещена');
  });
});
