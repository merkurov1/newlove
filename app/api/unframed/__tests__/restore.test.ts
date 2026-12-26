/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

type MockFn = {
  mock: { calls: unknown[][] };
  mockResolvedValue: (value: unknown) => void;
  mockImplementation: (fn: (...args: never[]) => unknown) => void;
};

const mockFindOrder = jest.fn() as unknown as MockFn;
const mockRecordOrder = jest.fn() as unknown as MockFn;
const mockSendEmail = jest.fn() as unknown as MockFn;
const mockListSessions = jest.fn() as unknown as MockFn;
const mockCookieSet = jest.fn() as unknown as MockFn;

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: jest.fn(() => null),
  getClientIp: jest.fn(() => 'test-client'),
}));

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: jest.fn(() => ({ mocked: true })),
}));

jest.mock('@/lib/unframed/orders', () => {
  const actual = jest.requireActual('@/lib/unframed/orders') as Record<string, unknown>;
  return {
    ...actual,
    findUnframedOrderByEmail: (...args: unknown[]) => mockFindOrder(...(args as never[])),
    recordUnframedOrder: (...args: unknown[]) => mockRecordOrder(...(args as never[])),
  };
});

jest.mock('@/lib/unframed/sendRestoreEmail', () => ({
  sendUnframedRestoreEmail: (...args: unknown[]) => mockSendEmail(...(args as never[])),
}));

jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    checkout: { sessions: { list: mockListSessions } },
  })),
}));

jest.mock('next/headers', () => ({
  cookies: jest.fn(async () => ({ set: mockCookieSet })),
}));

const { POST } = require('../restore/route') as {
  POST: (request: Request) => Promise<Response>;
};
const { GET: claim } = require('../restore/claim/route') as {
  GET: (request: Request) => Promise<Response>;
};
const { signUnframedRestoreToken } = require('@/lib/unframed/access') as {
  signUnframedRestoreToken: (email: string) => string;
};

function restoreRequest(email: string) {
  return new Request('http://localhost/api/unframed/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.STRIPE_SECRET_KEY = 'sk_test_123';
  process.env.NEXTAUTH_SECRET = 'test-unframed-access-secret-32-chars';
  delete process.env.NEXT_PUBLIC_SITE_URL;
  mockFindOrder.mockResolvedValue({ order: null, lookupFailed: false });
  mockRecordOrder.mockResolvedValue({ recorded: true });
  mockSendEmail.mockResolvedValue({ status: 'sent', providerId: 'email-1' });
  mockListSessions.mockResolvedValue({ data: [] });
});

describe('POST /api/unframed/restore', () => {
  it('emails a restore link when the registry has a paid order', async () => {
    mockFindOrder.mockResolvedValue({
      order: { email: 'buyer@example.com', stripe_session_id: 'cs_1', status: 'paid' },
      lookupFailed: false,
    });

    const response = await POST(restoreRequest('Buyer@Example.com'));

    expect(response.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const [sent] = mockSendEmail.mock.calls[0] as [{ email: string; restoreUrl: string }];
    expect(sent.email).toBe('buyer@example.com');
    expect(sent.restoreUrl).toContain('/api/unframed/restore/claim?token=restore.');
    expect(mockListSessions).not.toHaveBeenCalled();
  });

  it('answers identically and sends nothing for an unknown email', async () => {
    const response = await POST(restoreRequest('nobody@example.com'));
    const body = (await response.json()) as { success: boolean; message: string };

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toContain('If this email bought UNFRAMED');
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('recovers a pre-registry buyer from their paid Stripe session and backfills', async () => {
    mockListSessions.mockResolvedValue({
      data: [
        {
          id: 'cs_legacy',
          payment_status: 'paid',
          amount_total: 1500,
          currency: 'usd',
          customer_details: { email: 'legacy@example.com' },
          metadata: { type: 'unframed_book' },
        },
      ],
    });

    const response = await POST(restoreRequest('legacy@example.com'));

    expect(response.status).toBe(200);
    expect(mockRecordOrder).toHaveBeenCalledTimes(1);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
  });

  it('does not restore from an unpaid or unrelated Stripe session', async () => {
    mockListSessions.mockResolvedValue({
      data: [
        {
          id: 'cs_unpaid',
          payment_status: 'unpaid',
          metadata: { type: 'unframed_book' },
        },
        {
          id: 'cs_postcard',
          payment_status: 'paid',
          metadata: { type: 'postcard_v1' },
        },
      ],
    });

    await POST(restoreRequest('legacy@example.com'));

    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

describe('GET /api/unframed/restore/claim', () => {
  it('re-issues the access cookie for a valid emailed token', async () => {
    const token = signUnframedRestoreToken('buyer@example.com');
    const response = await claim(
      new Request(
        `http://localhost/api/unframed/restore/claim?token=${encodeURIComponent(token)}`
      )
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('/unframed/book?restore=ok');
    expect(mockCookieSet).toHaveBeenCalledTimes(1);
    const [cookie] = mockCookieSet.mock.calls[0] as [{ name: string; maxAge: number }];
    expect(cookie.name).toBe('unframed_access');
    expect(cookie.maxAge).toBe(60 * 60 * 24 * 365);
  });

  it('rejects a tampered token without setting a cookie', async () => {
    const token = signUnframedRestoreToken('buyer@example.com');
    const response = await claim(
      new Request(
        `http://localhost/api/unframed/restore/claim?token=${encodeURIComponent(`${token}x`)}`
      )
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('restore=invalid');
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});
