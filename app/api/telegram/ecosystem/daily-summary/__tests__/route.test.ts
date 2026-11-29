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

jest.mock('@/lib/telegram/ecosystem/loader.server', () => ({
  loadDailySummaryInputs: jest.fn(),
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
const loader = require('@/lib/telegram/ecosystem/loader.server') as {
  loadDailySummaryInputs: jest.Mock;
};

const { buildChannelRegistry, detectChannelIdentityMismatch } =
  require('@/lib/telegram/ecosystem/channels') as {
    buildChannelRegistry: typeof import('@/lib/telegram/ecosystem/channels').buildChannelRegistry;
    detectChannelIdentityMismatch: typeof import('@/lib/telegram/ecosystem/channels').detectChannelIdentityMismatch;
  };
const { computeFlowMetrics } = require('@/lib/telegram/ecosystem/metrics/flow') as {
  computeFlowMetrics: typeof import('@/lib/telegram/ecosystem/metrics/flow').computeFlowMetrics;
};
const { computeTempleMetrics } = require('@/lib/telegram/ecosystem/metrics/temple') as {
  computeTempleMetrics: typeof import('@/lib/telegram/ecosystem/metrics/temple').computeTempleMetrics;
};
const { createUtcWindow } = require('@/lib/telegram/ecosystem/metrics/windows') as {
  createUtcWindow: typeof import('@/lib/telegram/ecosystem/metrics/windows').createUtcWindow;
};

function inputs() {
  const window = createUtcWindow('2026-11-28T00:00:00.000Z', '2026-11-29T00:00:00.000Z');
  const previousWindow = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');
  const registry = buildChannelRegistry({
    env: { TELEGRAM_CHANNEL_ID: '-1001111111111' } as NodeJS.ProcessEnv,
    rows: [
      {
        channel_key: 'unframed',
        telegram_chat_id: -1001111111111,
        username: 'unframed_am',
        role: 'unframed',
        bot_token_env: 'PIERROT_BOT_TOKEN',
        enabled: true,
      },
    ],
    tableAvailable: true,
  });

  return {
    window,
    previousWindow,
    registry,
    channelDiagnostic: detectChannelIdentityMismatch(registry),
    flow: computeFlowMetrics({
      rows: [],
      window,
      previousWindow,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: { chatId: -1001111111111, status: 'resolved', reason: null },
    }),
    temple: computeTempleMetrics({
      analyticsRows: [],
      sessionRows: [],
      outboxRows: [],
      lifetimeRow: null,
      stableIdentityCount: 0,
      letterRows: [],
      window,
      previousWindow,
      reliableSince: '2026-11-01T00:00:00.000Z',
    }),
    sources: {
      flowAvailable: true,
      templeAvailable: true,
      outboxAvailable: true,
      sessionsAvailable: true,
      lifetimeAvailable: false,
      identitiesAvailable: true,
      lettersAvailable: true,
      registryTableAvailable: true,
    },
  };
}

function request(path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('/api/telegram/ecosystem/daily-summary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    notifications.getNotificationOwnerId.mockReturnValue(42);
    loader.loadDailySummaryInputs.mockResolvedValue(inputs());
  });

  it('rejects unauthenticated requests before reading or sending', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request('/api/telegram/ecosystem/daily-summary', {}));

    expect(response.status).toBe(401);
    expect(loader.loadDailySummaryInputs).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rejects a verified Telegram admin who is not the configured owner', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request('/api/telegram/ecosystem/daily-summary', { chatId: 999 }));

    expect(response.status).toBe(403);
    expect(loader.loadDailySummaryInputs).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('GET returns a dry-run preview and never sends a Telegram message', async () => {
    const response = await GET(request('/api/telegram/ecosystem/daily-summary'));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ ok: true, dryRun: true, sent: false, audience: 'owner_private' });
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('POST ignores body-supplied user/chat ids and sends only to the server owner', async () => {
    const response = await POST(
      request('/api/telegram/ecosystem/daily-summary', {
        chatId: -1009999999999,
        userId: 999,
        ownerId: 999,
        telegramUserId: 999,
      })
    );

    expect(response.status).toBe(200);
    expect(notifications.getNotificationOwnerId).toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      42,
      expect.stringContaining('dry-run daily summary'),
      expect.any(Object)
    );
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalledWith(
      -1009999999999,
      expect.anything(),
      expect.anything()
    );
  });

  it('does not send when the owner id is not configured', async () => {
    notifications.getNotificationOwnerId.mockReturnValue(null);

    const response = await POST(request('/api/telegram/ecosystem/daily-summary', { chatId: 999 }));

    expect(response.status).toBe(503);
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });
});
