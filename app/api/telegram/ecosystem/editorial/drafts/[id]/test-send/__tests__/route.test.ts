/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(async () => ({ id: 'admin-1', role: 'ADMIN' })),
  isAuthenticationError: jest.fn((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    return message === 'Unauthorized';
  }),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram', () => ({
  sendTelegramMessage: jest.fn(async () => ({ chatId: 42, messageId: 7 })),
}));

jest.mock('@/lib/telegram/notifications', () => ({
  isNotificationOwner: jest.fn((userId: number) => userId === 42),
  getNotificationOwnerId: jest.fn(() => 42),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => {
  const store = {
    getDraft: jest.fn(),
  };

  return {
    createEditorialStore: jest.fn(() => store),
    __store: store,
  };
});

const { POST } = require('../route') as {
  POST: (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};
const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const telegram = require('@/lib/telegram') as { sendTelegramMessage: jest.Mock };
const notifications = require('@/lib/telegram/notifications') as {
  getNotificationOwnerId: jest.Mock;
};
const editorialStore = require('@/lib/telegram/ecosystem/editorial/store.server') as {
  __store: { getDraft: jest.Mock };
};

const DRAFT_ID = '11111111-1111-4111-8111-111111111111';

function draft(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT_ID,
    channelKey: 'main',
    format: 'daily_summary',
    status: 'draft',
    body: 'Пьеро · сводка дня\n\nИсходный текст.\n\n— Пьеро',
    bodyHash: 'hash',
    fingerprint: 'fingerprint',
    sourceKeys: ['main:flow:1'],
    sourceEventIds: [],
    topicKeys: [],
    mode: 'review',
    reason: null,
    approvedBy: null,
    approvedAt: null,
    delayedUntil: null,
    reviewChatId: null,
    reviewMessageId: null,
    validation: {
      ok: true,
      checkedAt: '',
      fingerprint: 'fingerprint',
      bodyHash: 'hash',
      violations: [],
    },
    createdAt: '2026-11-29T09:00:00.000Z',
    updatedAt: '2026-11-29T09:00:00.000Z',
    ...overrides,
  };
}

function request(body: unknown = {}): Request {
  return new Request(
    `http://localhost/api/telegram/ecosystem/editorial/drafts/${DRAFT_ID}/test-send`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
}

function context(id = DRAFT_ID) {
  return { params: Promise.resolve({ id }) };
}

describe('POST /api/telegram/ecosystem/editorial/drafts/[id]/test-send', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    notifications.getNotificationOwnerId.mockReturnValue(42);
    telegram.sendTelegramMessage.mockResolvedValue({ chatId: 42, messageId: 7 });
    editorialStore.__store.getDraft.mockResolvedValue(draft());
  });

  it('rejects an unauthenticated request before loading or sending', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request(), context());

    expect(response.status).toBe(401);
    expect(editorialStore.__store.getDraft).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rejects a verified Telegram admin who is not the owner', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request({ chatId: 999 }), context());

    expect(response.status).toBe(403);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('does not send when the owner id is not configured', async () => {
    notifications.getNotificationOwnerId.mockReturnValue(null);

    const response = await POST(request({ chatId: 999 }), context());

    expect(response.status).toBe(503);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('sends the test only to the server-derived owner, ignoring body identity', async () => {
    const response = await POST(
      request({
        chatId: -1009999999999,
        userId: 999,
        ownerId: 999,
        telegramUserId: 999,
        recipient: '@public_channel',
      }),
      context()
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      test: true,
      mode: 'review',
      sent: true,
      publicSend: false,
      published: false,
      audience: 'owner_private',
      draft: { id: DRAFT_ID, status: 'draft' },
      delivery: { chatId: 42, failures: 0 },
    });
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      42,
      expect.stringContaining('Тестовая отправка'),
      expect.objectContaining({ disableLinkPreview: true })
    );
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      42,
      expect.stringContaining('Исходный текст.'),
      expect.anything()
    );
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalledWith(
      -1009999999999,
      expect.anything(),
      expect.anything()
    );
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalledWith(
      999,
      expect.anything(),
      expect.anything()
    );
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalledWith(
      '@public_channel',
      expect.anything(),
      expect.anything()
    );
  });

  it('never changes the draft status or attaches a review keyboard', async () => {
    await POST(request(), context());

    expect(editorialStore.__store.getDraft).toHaveBeenCalledWith(DRAFT_ID);
    expect(telegram.sendTelegramMessage.mock.calls[0][2]).not.toHaveProperty('replyMarkup');
    expect(telegram.sendTelegramMessage.mock.calls[0][1]).toContain('черновик не одобряется');
  });

  it('repeats safely and uses the latest edited body from storage', async () => {
    await POST(request(), context());
    editorialStore.__store.getDraft.mockResolvedValueOnce(
      draft({ body: 'Пьеро · сводка дня\n\nОтредактированный текст.\n\n— Пьеро' })
    );
    await POST(request(), context());

    expect(editorialStore.__store.getDraft).toHaveBeenCalledTimes(2);
    expect(telegram.sendTelegramMessage.mock.calls[0][1]).toContain('Исходный текст.');
    expect(telegram.sendTelegramMessage.mock.calls[1][1]).toContain('Отредактированный текст.');
    expect(telegram.sendTelegramMessage.mock.calls[1][1]).not.toContain('Исходный текст.');
  });

  it('returns a clear failure when the draft does not exist', async () => {
    editorialStore.__store.getDraft.mockResolvedValue(null);

    const response = await POST(request(), context());

    expect(response.status).toBe(404);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('does not test-send terminal drafts', async () => {
    editorialStore.__store.getDraft.mockResolvedValue(draft({ status: 'skipped' }));

    const response = await POST(request(), context());

    expect(response.status).toBe(409);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('reports a failed Telegram delivery without changing the draft', async () => {
    telegram.sendTelegramMessage.mockResolvedValue(null);

    const response = await POST(request(), context());
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json).toMatchObject({
      ok: false,
      sent: false,
      publicSend: false,
      published: false,
    });
  });
});
