/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { verifySession } from '@/lib/session';

const mockVerifyInitData = jest.fn();

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: () => null,
  getClientIp: () => '203.0.113.11',
}));

jest.mock('@/lib/telegram/initData', () => ({
  verifyTelegramInitData: (...args: unknown[]) => mockVerifyInitData(...args),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from(table: string) {
      if (table === 'temple_users') {
        return {
          upsert: async () => ({ error: null }),
        };
      }

      return {
        insert: () => ({
          then: (onFulfilled: () => unknown, onRejected: () => unknown) =>
            Promise.resolve({}).then(onFulfilled, onRejected),
        }),
      };
    },
  }),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function request(body: unknown) {
  return new Request('http://localhost/api/temple/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  process.env.TEMPLE_BOT_TOKEN = '123456:test-temple-bot-token';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.NEXT_JWT_SECRET =
    'test-temple-session-secret-with-at-least-32-characters';
  mockVerifyInitData.mockReset();
  mockVerifyInitData.mockReturnValue({
    ok: true,
    authDate: 1_800_000_000,
    queryId: null,
    chat: null,
    user: {
      id: '100200300',
      username: 'anna',
      firstName: 'Anna',
      lastName: null,
      languageCode: null,
      isPremium: false,
    },
  });
});

describe('POST /api/temple/auth compatibility', () => {
  it('keeps the Mini App initData exchange and mints the same 30-day cookie', async () => {
    const response = await POST(request({ initData: 'signed-init-data' }));
    const payload = (await response.json()) as {
      success: boolean;
      userId: string;
      displayName: string;
      token: string;
    };
    const cookie = response.headers.get('set-cookie') || '';

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      success: true,
      userId: '100200300',
      displayName: 'anna',
    });
    expect(mockVerifyInitData).toHaveBeenCalledWith(
      'signed-init-data',
      '123456:test-temple-bot-token'
    );
    expect(cookie).toContain(`temple_session=${payload.token}`);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).toContain('SameSite=None');
    expect(cookie).toContain('HttpOnly');
    expect(verifySession(payload.token)).toMatchObject({
      userId: '100200300',
      displayName: 'anna',
    });
  });

  it('still rejects a body-supplied identity when initData is invalid', async () => {
    mockVerifyInitData.mockReturnValue({ ok: false, reason: 'invalid_hash' });

    const response = await POST(
      request({ initData: 'forged', telegram_id: '999999999', username: 'mallory' })
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
