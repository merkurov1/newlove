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
  sendTelegramMessage: jest.fn(),
}));

jest.mock('@/lib/telegram/notifications', () => ({
  getNotificationOwnerId: jest.fn(() => 42),
  isNotificationOwner: jest.fn((userId: number) => userId === 42),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => {
  const store = {
    tryAcquireRunLock: jest.fn(async () => true),
    releaseRunLock: jest.fn(async () => undefined),
    setLastRun: jest.fn(async () => undefined),
    setLastRefresh: jest.fn(async () => undefined),
  };

  return {
    createEditorialStore: jest.fn(() => store),
    __store: store,
  };
});

jest.mock('@/lib/telegram/ecosystem/editorial/refresh.server', () => ({
  refreshEditorialSources: jest.fn(),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/dashboard.server', () => ({
  loadEditorialDashboardSnapshot: jest.fn(),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/service.server', () => ({
  generateEditorialDrafts: jest.fn(),
  persistEditorialGeneration: jest.fn(),
}));

const { POST } = require('../route') as {
  POST: (req: Request) => Promise<Response>;
};

const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const telegram = require('@/lib/telegram') as { sendTelegramMessage: jest.Mock };
const refresh = require('@/lib/telegram/ecosystem/editorial/refresh.server') as {
  refreshEditorialSources: jest.Mock;
};
const dashboard = require('@/lib/telegram/ecosystem/editorial/dashboard.server') as {
  loadEditorialDashboardSnapshot: jest.Mock;
};
const service = require('@/lib/telegram/ecosystem/editorial/service.server') as {
  generateEditorialDrafts: jest.Mock;
  persistEditorialGeneration: jest.Mock;
};
const editorialStore = require('@/lib/telegram/ecosystem/editorial/store.server') as {
  __store: {
    tryAcquireRunLock: jest.Mock;
    releaseRunLock: jest.Mock;
  };
};

const NOW = '2026-11-29T10:00:00.000Z';

function source(
  key: 'flow' | 'journal' | 'temple',
  status: 'success' | 'empty' | 'error',
  eventCount: number,
  error: string | null = null
) {
  return { key, status, eventCount, fetchedAt: NOW, lastSuccessAt: NOW, error };
}

function outcome(status: 'completed' | 'partial' | 'failed') {
  return {
    record: {
      id: 'refresh-1',
      status,
      startedAt: NOW,
      finishedAt: NOW,
      actorTelegramId: 42,
      sources: {
        flow: source('flow', status === 'failed' ? 'error' : 'success', 2),
        journal: source('journal', status === 'failed' ? 'error' : 'empty', 0),
        temple: source(
          'temple',
          status === 'completed' ? 'success' : 'error',
          0,
          status === 'completed' ? null : 'Temple request failed: timeout'
        ),
      },
      eventCount: status === 'failed' ? 0 : 2,
      storedEventCount: status === 'failed' ? 0 : 2,
      error: status === 'completed' ? null : `Source refresh ${status}: temple`,
      mode: 'review',
      publicSend: false,
      published: false,
    },
    duplicates: [],
    rejected: [],
    storedEventCount: status === 'failed' ? 0 : 2,
  };
}

function request(body: unknown = {}): Request {
  return new Request('http://localhost/api/telegram/ecosystem/editorial/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const SNAPSHOT = {
  generatedAt: NOW,
  storage: 'available',
  settings: { editorialEnabled: true, manualDay: false },
  lastRun: null,
  lastRefresh: outcome('completed').record,
  activeRun: null,
  drafts: [],
  publications: [],
  journal: [],
  sources: [],
  formats: [],
};

describe('POST /api/telegram/ecosystem/editorial/refresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    refresh.refreshEditorialSources.mockResolvedValue(outcome('completed'));
    dashboard.loadEditorialDashboardSnapshot.mockResolvedValue(SNAPSHOT);
    editorialStore.__store.tryAcquireRunLock.mockResolvedValue(true);
    editorialStore.__store.releaseRunLock.mockResolvedValue(undefined);
  });

  it('rejects an unauthenticated request before refreshing storage', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(refresh.refreshEditorialSources).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rejects a verified Telegram admin who is not the configured owner', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(refresh.refreshEditorialSources).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('refreshes sources and returns diagnostics without generating drafts or sending Telegram', async () => {
    const response = await POST(request({ chatId: 999 }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      mode: 'review',
      sent: false,
      publicSend: false,
      published: false,
      refresh: { status: 'completed' },
      ingest: { eventCount: 2, storedEventCount: 2 },
    });
    expect(refresh.refreshEditorialSources).toHaveBeenCalledTimes(1);
    expect(service.generateEditorialDrafts).not.toHaveBeenCalled();
    expect(service.persistEditorialGeneration).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
    expect(editorialStore.__store.releaseRunLock).toHaveBeenCalledTimes(1);
  });

  it('reports partial success as partial rather than full success', async () => {
    refresh.refreshEditorialSources.mockResolvedValueOnce(outcome('partial'));

    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.refresh.status).toBe('partial');
    expect(json.refresh.sources.temple.status).toBe('error');
    expect(json.refresh.sources.flow.status).toBe('success');
  });

  it('returns 502 when every source failed while still returning diagnostics', async () => {
    refresh.refreshEditorialSources.mockResolvedValueOnce(outcome('failed'));

    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json.ok).toBe(false);
    expect(json.error).toBe('source_refresh_failed');
    expect(json.refresh.status).toBe('failed');
    expect(json.refresh.sources.flow.status).toBe('error');
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rejects a concurrent run before touching sources', async () => {
    editorialStore.__store.tryAcquireRunLock.mockResolvedValueOnce(false);

    const response = await POST(request());
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toBe('run_in_progress');
    expect(refresh.refreshEditorialSources).not.toHaveBeenCalled();
    expect(editorialStore.__store.releaseRunLock).not.toHaveBeenCalled();
  });
});
