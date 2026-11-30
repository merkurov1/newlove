/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetCurrentUser = jest.fn();
const mockResolveTempleIdentity = jest.fn();
const mockEnsureSupabaseHeartProfile = jest.fn();
const mockReadTelegramBrowserProfile = jest.fn();
const mockCheckRateLimit = jest.fn();
const mockAdmin = { from: jest.fn() };

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => mockAdmin,
}));

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  getClientIp: () => '127.0.0.1',
}));

jest.mock('@/lib/serverAuth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

jest.mock('@/lib/temple/identity', () => ({
  resolveTempleIdentity: (...args: unknown[]) => mockResolveTempleIdentity(...args),
}));

jest.mock('@/lib/profile/heartProfile', () => ({
  ensureSupabaseHeartProfile: (...args: unknown[]) => mockEnsureSupabaseHeartProfile(...args),
}));

jest.mock('@/lib/tg/browserEntry.server', () => ({
  readTelegramBrowserProfile: (...args: unknown[]) => mockReadTelegramBrowserProfile(...args),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function request(body: unknown = {}) {
  return new Request('http://localhost/api/temple/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCheckRateLimit.mockReturnValue(null);
  mockGetCurrentUser.mockResolvedValue(null);
  mockResolveTempleIdentity.mockResolvedValue(null);
  mockReadTelegramBrowserProfile.mockResolvedValue(null);
  mockEnsureSupabaseHeartProfile.mockResolvedValue({
    id: 'profile',
    username: 'pilgrim',
    created: false,
  });
});

describe('POST /api/temple/profile', () => {
  it('rejects an unverified identity before creating a profile', async () => {
    const response = await POST(request({ initData: 'forged', username: 'Mallory' }));

    expect(response.status).toBe(401);
    expect(mockEnsureSupabaseHeartProfile).not.toHaveBeenCalled();
  });

  it('opens the verified Supabase cookie profile', async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'Pilgrim.Love@example.com',
      profile: { name: 'Pilgrim' },
      user: { user_metadata: { name: 'Pilgrim' } },
    });

    const response = await POST(request({ id: 'attacker', username: 'not-mine' }));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      href: '/you/pilgrim',
      username: 'pilgrim',
      created: false,
    });
    expect(mockEnsureSupabaseHeartProfile).toHaveBeenCalledWith(mockAdmin, {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'Pilgrim.Love@example.com',
      displayName: 'Pilgrim',
    });
  });

  it('accepts the verified Supabase bearer identity when no cookie exists', async () => {
    const id = '22222222-2222-4222-8222-222222222222';

    mockResolveTempleIdentity.mockResolvedValue({
      source: 'supabase',
      userId: id,
      email: 'bearer@example.com',
      displayName: 'Bearer Pilgrim',
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mockEnsureSupabaseHeartProfile).toHaveBeenCalledWith(mockAdmin, {
      id,
      email: 'bearer@example.com',
      displayName: 'Bearer Pilgrim',
    });
  });

  it('uses the existing /you/tg-<id> namespace for a signed Telegram session', async () => {
    mockResolveTempleIdentity.mockResolvedValue({
      source: 'telegram',
      userId: '123456789',
      displayName: 'Verified Anna',
      email: null,
    });
    mockReadTelegramBrowserProfile.mockResolvedValue({
      telegramId: '123456789',
      username: 'VerifiedAnna',
      firstName: 'Anna',
      displayName: 'VerifiedAnna',
    });

    const response = await POST(request({ username: 'Mallory', telegramId: '999999' }));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      href: '/you/tg-123456789',
      created: false,
    });
    expect(mockReadTelegramBrowserProfile).toHaveBeenCalledWith(mockAdmin, '123456789');
    expect(mockEnsureSupabaseHeartProfile).not.toHaveBeenCalled();
  });

  it('does not invent a Telegram profile when the verified row is missing', async () => {
    mockResolveTempleIdentity.mockResolvedValue({
      source: 'telegram',
      userId: '987654321',
      displayName: 'No Handle',
      email: null,
    });

    const response = await POST(request());

    expect(response.status).toBe(404);
    expect(mockEnsureSupabaseHeartProfile).not.toHaveBeenCalled();
  });
});
