/** @jest-environment node */

import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockLink = jest.fn();
const mockUnlink = jest.fn();
const mockGetUser = jest.fn();

jest.mock('@/lib/temple/identityLinks', () => ({
  linkTempleIdentities: (...args: unknown[]) => mockLink(...args),
  unlinkTempleIdentities: (...args: unknown[]) => mockUnlink(...args),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
    },
  })),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

const BOT_TOKEN = '123456:temple-bot-token';
const SUPABASE_USER_ID = '11111111-1111-4111-8111-111111111111';

function signedInitData(
  fields: Record<string, string>,
  botToken = BOT_TOKEN
): string {
  const params = new URLSearchParams(fields);

  if (botToken) {
    const dataCheckString = Array.from(params.entries())
      .map(([key, value]) => [key, value] as const)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
    const secretKey = createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    params.set(
      'hash',
      createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
    );
  }

  return params.toString();
}

function telegramInitData(overrides: Record<string, string> = {}) {
  return signedInitData({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: 100200300, first_name: 'Anna' }),
    ...overrides,
  });
}

function makeRequest(body: Record<string, unknown>) {
  return new Request('http://localhost/api/temple/identity/link', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer supabase-access-token',
    },
    body: JSON.stringify(body),
  });
}

beforeAll(() => {
  process.env.TEMPLE_BOT_TOKEN = BOT_TOKEN;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: SUPABASE_USER_ID } },
    error: null,
  });
  mockLink.mockResolvedValue({
    ok: true,
    linkId: 'link-1',
    canonicalKey: 'lnk:link-1',
    alreadyLinked: false,
  });
  mockUnlink.mockResolvedValue({
    ok: true,
    linkId: 'link-1',
    canonicalKey: 'lnk:link-1',
    alreadyLinked: false,
  });
});

describe('/api/temple/identity/link', () => {
  it('requires explicit confirmation and both proofs', async () => {
    expect(
      (
        await POST(
          makeRequest({
            action: 'link',
            initData: telegramInitData(),
          })
        )
      ).status
    ).toBe(400);

    expect(mockLink).not.toHaveBeenCalled();
  });

  it('rejects forged Telegram initData', async () => {
    const forged = signedInitData(
      {
        auth_date: String(Math.floor(Date.now() / 1000)),
        user: JSON.stringify({ id: 999 }),
      },
      '654321:wrong-bot-token'
    );

    const response = await POST(
      makeRequest({
        action: 'link',
        confirm: true,
        initData: forged,
      })
    );

    expect(response.status).toBe(401);
    expect(mockLink).not.toHaveBeenCalled();
  });

  it('rejects a missing Supabase session', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: new Error('invalid') });

    const response = await POST(
      makeRequest({
        action: 'link',
        confirm: true,
        initData: telegramInitData(),
      })
    );

    expect(response.status).toBe(401);
    expect(mockLink).not.toHaveBeenCalled();
  });

  it('links the verified Telegram id to the verified Supabase user id, ignoring body ids', async () => {
    const response = await POST(
      makeRequest({
        action: 'link',
        confirm: true,
        initData: telegramInitData(),
        telegramUserId: 'attacker',
        supabaseUserId: 'attacker',
      })
    );

    expect(response.status).toBe(200);
    expect(mockLink).toHaveBeenCalledWith(expect.anything(), {
      telegramUserId: '100200300',
      supabaseUserId: SUPABASE_USER_ID,
    });
  });

  it('returns a generic conflict without merging accounts', async () => {
    mockLink.mockResolvedValue({ ok: false, reason: 'conflict' });

    const response = await POST(
      makeRequest({
        action: 'link',
        confirm: true,
        initData: telegramInitData(),
      })
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false });
  });

  it('unlinks only with both verified proofs', async () => {
    const response = await POST(
      makeRequest({
        action: 'unlink',
        confirm: true,
        initData: telegramInitData(),
      })
    );

    expect(response.status).toBe(200);
    expect(mockUnlink).toHaveBeenCalledWith(expect.anything(), {
      telegramUserId: '100200300',
      supabaseUserId: SUPABASE_USER_ID,
    });
  });

  it('returns 404 when there is no active link to remove', async () => {
    mockUnlink.mockResolvedValue({ ok: false, reason: 'not_linked' });

    const response = await POST(
      makeRequest({
        action: 'unlink',
        confirm: true,
        initData: telegramInitData(),
      })
    );

    expect(response.status).toBe(404);
  });
});
