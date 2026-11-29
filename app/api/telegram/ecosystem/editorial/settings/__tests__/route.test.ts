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

jest.mock('@/lib/telegram/ecosystem/editorial/service.server', () => ({
  updateEditorialSetting: jest.fn(async () => undefined),
}));

jest.mock('@/lib/telegram/ecosystem/editorial/store.server', () => {
  const store = {
    getSettings: jest.fn(async () => ({ editorialEnabled: true, manualDay: false })),
    getLastRun: jest.fn(async () => null),
    setSetting: jest.fn(async () => undefined),
  };

  return { createEditorialStore: jest.fn(() => store), __store: store };
});

const { GET, POST } = require('../route') as {
  GET: (req: Request) => Promise<Response>;
  POST: (req: Request) => Promise<Response>;
};

const serverAuth = require('@/lib/serverAuth') as { requireAdminFromRequest: jest.Mock };
const service = require('@/lib/telegram/ecosystem/editorial/service.server') as {
  updateEditorialSetting: jest.Mock;
};
const storeModule = require('@/lib/telegram/ecosystem/editorial/store.server') as {
  __store: {
    getSettings: jest.Mock;
    getLastRun: jest.Mock;
  };
};

function request(method: 'GET' | 'POST', body?: unknown): Request {
  return new Request('http://localhost/api/telegram/ecosystem/editorial/settings', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('/api/telegram/ecosystem/editorial/settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serverAuth.requireAdminFromRequest.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
    storeModule.__store.getSettings.mockResolvedValue({
      editorialEnabled: true,
      manualDay: false,
    });
    storeModule.__store.getLastRun.mockResolvedValue(null);
  });

  it('rejects an unauthenticated read', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await GET(request('GET'));

    expect(response.status).toBe(401);
    expect(storeModule.__store.getSettings).not.toHaveBeenCalled();
  });

  it('rejects a non-owner Telegram admin', async () => {
    serverAuth.requireAdminFromRequest.mockResolvedValueOnce({
      id: 'telegram-999',
      role: 'ADMIN',
      profile: { role: 'ADMIN', telegram_id: 999 },
    });

    const response = await POST(request('POST', { key: 'editorial_enabled', value: false }));

    expect(response.status).toBe(403);
    expect(service.updateEditorialSetting).not.toHaveBeenCalled();
  });

  it('returns persisted values rather than client defaults', async () => {
    const response = await GET(request('GET'));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      ok: true,
      settings: { editorialEnabled: true, manualDay: false },
      publicSend: false,
      published: false,
    });
  });

  it('rejects unknown keys and non-boolean values', async () => {
    const badKey = await POST(request('POST', { key: 'timezone', value: 'UTC' }));
    const badValue = await POST(request('POST', { key: 'manual_day', value: 'yes' }));

    expect(badKey.status).toBe(400);
    expect(badValue.status).toBe(400);
    expect(service.updateEditorialSetting).not.toHaveBeenCalled();
  });

  it('persists editorial_enabled through the service', async () => {
    const response = await POST(request('POST', { key: 'editorial_enabled', value: true }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(service.updateEditorialSetting).toHaveBeenCalledWith(
      expect.anything(),
      'editorial_enabled',
      true
    );
    expect(json).toMatchObject({
      ok: true,
      key: 'editorial_enabled',
      value: true,
      publicSend: false,
      published: false,
    });
  });

  it('persists manual_day through the service', async () => {
    await POST(request('POST', { key: 'manual_day', value: true }));

    expect(service.updateEditorialSetting).toHaveBeenCalledWith(
      expect.anything(),
      'manual_day',
      true
    );
  });
});
