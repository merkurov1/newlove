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

jest.mock('@/lib/telegram/notifications', () => ({
  isNotificationOwner: jest.fn((userId: number) => userId === 42),
  getNotificationOwnerId: jest.fn(() => 42),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => ({
  createEditorialStore: jest.fn(() => ({})),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/dashboard.server', () => ({
  loadEditorialDashboardSnapshot: jest.fn(),
}));

const { GET } = require('../route') as {
  GET: (req: Request) => Promise<Response>;
};
const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const dashboard = require('@/lib/telegram/ecosystem/editorial/dashboard.server') as {
  loadEditorialDashboardSnapshot: jest.Mock;
};

const SNAPSHOT = {
  generatedAt: '2026-11-29T10:00:00.000Z',
  storage: 'available',
  settings: { editorialEnabled: true, manualDay: false },
  lastRun: null,
  activeRun: null,
  drafts: [],
  journal: [],
  sources: [],
  formats: [],
};

function request(): Request {
  return new Request('http://localhost/api/telegram/ecosystem/editorial/status');
}

describe('GET /api/telegram/ecosystem/editorial/status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    dashboard.loadEditorialDashboardSnapshot.mockResolvedValue(SNAPSHOT);
  });

  it('rejects an unauthenticated read before touching storage', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(dashboard.loadEditorialDashboardSnapshot).not.toHaveBeenCalled();
  });

  it('rejects a non-owner Telegram admin', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(dashboard.loadEditorialDashboardSnapshot).not.toHaveBeenCalled();
  });

  it('returns the read-only snapshot with no public send', async () => {
    const response = await GET(request());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      mode: 'review',
      sent: false,
      publicSend: false,
      published: false,
      snapshot: { settings: { editorialEnabled: true, manualDay: false } },
    });
  });
});
