/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockConsume = jest.fn();
const mockProfile = jest.fn();
const mockSignSession = jest.fn();

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: () => null,
  getClientIp: () => '203.0.113.10',
}));

jest.mock('@/lib/session', () => ({
  signSession: (...args: unknown[]) => mockSignSession(...args),
}));

jest.mock('@/lib/tg/browserEntry.server', () => ({
  consumeTelegramBrowserEntry: (...args: unknown[]) => mockConsume(...args),
  readTelegramBrowserProfile: (...args: unknown[]) => mockProfile(...args),
  telegramDisplayName: (telegramId: string) => `user_${telegramId.slice(-4)}`,
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({}),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function jsonRequest(body: unknown) {
  return new Request('http://localhost/api/tg/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function formRequest(body: string) {
  return new Request('http://localhost/api/tg/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
}

function setCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };

  return typeof headers.getSetCookie === 'function'
    ? headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  mockConsume.mockReset();
  mockProfile.mockReset();
  mockSignSession.mockReset();
  mockSignSession.mockReturnValue('signed-temple-session');
  mockProfile.mockResolvedValue({
    telegramId: '100200300',
    username: 'anna',
    firstName: 'Anna',
    displayName: 'anna',
  });
});

describe('POST /api/tg/session', () => {
  it('exchanges a valid one-time token for the existing HttpOnly session cookie', async () => {
    mockConsume.mockResolvedValue({
      ok: true,
      telegramId: '100200300',
      issuedAt: 1_800_000_000,
      nonce: 'nonce_abcdefghijklmnopqrstuvwxyz012345',
    });

    const response = await POST(jsonRequest({ token: 'signed-browser-token' }));
    const payload = (await response.json()) as Record<string, unknown>;
    const cookies = setCookies(response).join('\n');

    expect(response.status).toBe(200);
    expect(payload).toEqual({
      ok: true,
      userId: '100200300',
      displayName: 'anna',
      redirect: '/you/tg-100200300',
    });
    expect(mockSignSession).toHaveBeenCalledWith({
      userId: '100200300',
      displayName: 'anna',
    });
    expect(cookies).toContain('temple_session=signed-temple-session');
    expect(cookies).toContain('Path=/');
    expect(cookies).toContain('Max-Age=2592000');
    expect(cookies).toContain('SameSite=None');
    expect(cookies).toContain('HttpOnly');
    expect(cookies).toContain('temple_browser_entry=1');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('supports a native form POST and redirects after minting the cookie', async () => {
    mockConsume.mockResolvedValue({
      ok: true,
      telegramId: '100200300',
      issuedAt: 1_800_000_000,
      nonce: 'nonce_abcdefghijklmnopqrstuvwxyz012345',
    });

    const response = await POST(
      formRequest('token=signed-browser-token')
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/you/tg-100200300');
    expect(setCookies(response).join('\n')).toContain(
      'temple_session=signed-temple-session'
    );
    expect(mockConsume).toHaveBeenCalledWith(expect.anything(), 'signed-browser-token');
  });

  it('rejects a replayed nonce without setting a cookie', async () => {
    mockConsume.mockResolvedValue({ ok: false, reason: 'replay' });

    const response = await POST(jsonRequest({ token: 'signed-browser-token' }));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(401);
    expect(payload).toEqual({
      ok: false,
      error: 'This entrance link is invalid or has expired.',
    });
    expect(setCookies(response).join('\n')).not.toContain('temple_session=');
    expect(mockSignSession).not.toHaveBeenCalled();
  });

  it('rejects an expired token without setting a cookie', async () => {
    mockConsume.mockResolvedValue({ ok: false, reason: 'expired' });

    const response = await POST(jsonRequest({ token: 'signed-browser-token' }));

    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('rejects a missing or malformed token without touching the nonce store', async () => {
    const response = await POST(jsonRequest({}));

    expect(response.status).toBe(401);
    expect(mockConsume).not.toHaveBeenCalled();
  });

  it('fails closed when the nonce store is unavailable', async () => {
    mockConsume.mockResolvedValue({ ok: false, reason: 'store_error' });

    const response = await POST(jsonRequest({ token: 'signed-browser-token' }));

    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
