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
  getNotificationOwnerId: jest.fn(() => 42),
  isNotificationOwner: jest.fn((userId: number) => userId === 42),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => {
  const store = {
    upsertEvents: jest.fn(async () => []),
    tryAcquireRunLock: jest.fn(async () => true),
    releaseRunLock: jest.fn(async () => undefined),
    setLastRun: jest.fn(async () => undefined),
  };

  return {
    createEditorialStore: jest.fn(() => store),
    __store: store,
  };
});

jest.mock('@/lib/telegram/ecosystem/editorial/ingest.server', () => ({
  loadEditorialSourceEvents: jest.fn(async () => ({
    events: [],
    sources: { flow: false, journal: false, temple: false },
  })),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/events', () => ({
  normalizeEvents: jest.fn(() => ({ events: [], duplicates: [], rejected: [] })),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/service.server', () => ({
  generateEditorialDrafts: jest.fn(),
  persistEditorialGeneration: jest.fn(),
  attachReviewMessage: jest.fn(async (store, draft) => draft),
}));

const { GET, POST } = require('../route') as {
  GET: (req: Request) => Promise<Response>;
  POST: (req: Request) => Promise<Response>;
};

const serverAuth = require('@/lib/serverAuth') as {
  requireAdminFromRequest: jest.Mock;
};
const telegram = require('@/lib/telegram') as {
  sendTelegramMessage: jest.Mock;
};
const notifications = require('@/lib/telegram/notifications') as {
  getNotificationOwnerId: jest.Mock;
};
const ingestion = require('@/lib/telegram/ecosystem/editorial/ingest.server') as {
  loadEditorialSourceEvents: jest.Mock;
};
const service = require('@/lib/telegram/ecosystem/editorial/service.server') as {
  generateEditorialDrafts: jest.Mock;
  persistEditorialGeneration: jest.Mock;
  attachReviewMessage: jest.Mock;
};
const editorialStore = require('@/lib/telegram/ecosystem/editorial/store.server') as {
  __store: {
    tryAcquireRunLock: jest.Mock;
    releaseRunLock: jest.Mock;
    setLastRun: jest.Mock;
  };
};

const DRAFT = {
  id: '11111111-1111-4111-8111-111111111111',
  channelKey: 'main',
  format: 'daily_summary',
  status: 'draft',
  body: 'Пьеро · сводка дня\n\nТекст.\n\n— Пьеро',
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
  createdAt: '',
  updatedAt: '',
};

function emptyPipeline(drafts: unknown[] = []) {
  return {
    pipeline: {
      drafts,
      blocked: [],
      skipped: [],
      duplicateEvents: [],
      rejectedEvents: [],
      publicSend: false,
      published: false,
    },
    journal: [],
  };
}

function request(path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('/api/telegram/ecosystem/editorial', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    notifications.getNotificationOwnerId.mockReturnValue(42);
    ingestion.loadEditorialSourceEvents.mockResolvedValue({
      events: [],
      sources: { flow: false, journal: false, temple: false },
    });
    service.generateEditorialDrafts.mockResolvedValue(emptyPipeline());
    service.persistEditorialGeneration.mockResolvedValue([]);
    editorialStore.__store.tryAcquireRunLock.mockResolvedValue(true);
    editorialStore.__store.releaseRunLock.mockResolvedValue(undefined);
    editorialStore.__store.setLastRun.mockResolvedValue(undefined);
  });

  it('rejects unauthenticated requests before reading or sending', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request('/api/telegram/ecosystem/editorial', {}));

    expect(response.status).toBe(401);
    expect(ingestion.loadEditorialSourceEvents).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rejects a verified Telegram admin who is not the configured owner', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request('/api/telegram/ecosystem/editorial', { chatId: 999 }));

    expect(response.status).toBe(403);
    expect(ingestion.loadEditorialSourceEvents).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('GET returns a dry-run preview and never sends a Telegram message', async () => {
    service.generateEditorialDrafts.mockResolvedValue(emptyPipeline([DRAFT]));

    const response = await GET(request('/api/telegram/ecosystem/editorial'));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      mode: 'review',
      dryRun: true,
      sent: false,
      publicSend: false,
      published: false,
    });
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
    expect(editorialStore.__store.tryAcquireRunLock).not.toHaveBeenCalled();
    expect(editorialStore.__store.setLastRun).not.toHaveBeenCalled();
  });

  it('POST ignores body identity and sends only to the server owner', async () => {
    service.persistEditorialGeneration.mockResolvedValue([DRAFT]);

    const response = await POST(
      request('/api/telegram/ecosystem/editorial', {
        chatId: -1009999999999,
        userId: 999,
        ownerId: 999,
        telegramUserId: 999,
      })
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      mode: 'review',
      sent: false,
      publicSend: false,
      published: false,
      audience: 'owner_private',
      delivery: { ownerDrafts: 1, failures: 0 },
    });
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      42,
      expect.stringContaining('Черновик на проверку'),
      expect.any(Object)
    );
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalledWith(
      -1009999999999,
      expect.anything(),
      expect.anything()
    );
    expect(service.attachReviewMessage).toHaveBeenCalledTimes(1);
  });

  it('does not send when the owner id is not configured', async () => {
    notifications.getNotificationOwnerId.mockReturnValue(null);

    const response = await POST(request('/api/telegram/ecosystem/editorial', { chatId: 999 }));

    expect(response.status).toBe(503);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('returns no public send even when generation has drafts', async () => {
    service.persistEditorialGeneration.mockResolvedValue([DRAFT]);

    const response = await POST(request('/api/telegram/ecosystem/editorial'));
    const json = await response.json();

    expect(json.published).toBe(false);
    expect(json.publicSend).toBe(false);
    expect(json.drafts[0]).not.toHaveProperty('publicSend', true);
    expect(json.run).toMatchObject({
      status: 'completed',
      draftCount: 1,
      mode: 'review',
      publicSend: false,
      published: false,
    });
  });

  it('rejects a concurrent run with 409 before ingest, persist or send', async () => {
    editorialStore.__store.tryAcquireRunLock.mockResolvedValue(false);

    const response = await POST(request('/api/telegram/ecosystem/editorial'));
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json).toMatchObject({
      ok: false,
      error: 'run_in_progress',
      publicSend: false,
      published: false,
    });
    expect(ingestion.loadEditorialSourceEvents).not.toHaveBeenCalled();
    expect(service.persistEditorialGeneration).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
    expect(editorialStore.__store.releaseRunLock).not.toHaveBeenCalled();
  });

  it('releases the run lock after a completed run', async () => {
    await POST(request('/api/telegram/ecosystem/editorial'));

    expect(editorialStore.__store.tryAcquireRunLock).toHaveBeenCalledTimes(1);
    expect(editorialStore.__store.releaseRunLock).toHaveBeenCalledTimes(1);
    expect(editorialStore.__store.setLastRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', publicSend: false, published: false })
    );
  });

  it('releases the run lock and records a failed run when generation throws', async () => {
    service.persistEditorialGeneration.mockRejectedValueOnce(new Error('insert failed'));

    const response = await POST(request('/api/telegram/ecosystem/editorial'));
    const json = await response.json();

    expect(response.status).toBe(503);
    expect(json.run).toMatchObject({
      status: 'failed',
      error: 'editorial_generation_unavailable',
      publicSend: false,
      published: false,
    });
    expect(editorialStore.__store.releaseRunLock).toHaveBeenCalledTimes(1);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });
});
