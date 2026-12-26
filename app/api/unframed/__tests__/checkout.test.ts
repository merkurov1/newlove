/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

type MockFn = {
  mock: { calls: unknown[][] };
  mockResolvedValue: (value: unknown) => void;
  mockRejectedValue: (value: unknown) => void;
};

const mockCreate = jest.fn() as unknown as MockFn;

jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({ checkout: { sessions: { create: mockCreate } } })),
}));

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: jest.fn(() => null),
  getClientIp: jest.fn(() => 'test-client'),
}));

jest.mock('@/lib/pierrot/serverStore', () => ({
  createPierrotStore: jest.fn(() => ({ mocked: true })),
  recordPierrotEventByConversationId: jest.fn(async () => true),
}));

const { POST } = require('../checkout/route') as {
  POST: (request: Request) => Promise<Response>;
};
const eventStore = require('@/lib/pierrot/serverStore') as {
  recordPierrotEventByConversationId: MockFn;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCreate.mockResolvedValue({ id: 'session-1', url: 'https://checkout.stripe.com/session' });
  process.env.STRIPE_SECRET_KEY = 'sk_test_123';
  delete process.env.NEXT_PUBLIC_SITE_URL;
});

describe('POST /api/unframed/checkout', () => {
  it('uses the server-side manuscript access amount, not a client amount', async () => {
    const response = await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://merkurov.love' },
        body: JSON.stringify({
          amount: 1,
          pierrotAttribution: 'punf_11111111-1111-4111-8111-111111111111',
        }),
      })
    );

    expect(response.status).toBe(200);
    const [session] = mockCreate.mock.calls[0] as [Record<string, any>];
    expect(session.line_items[0].price_data.unit_amount).toBe(499);
    expect(session.payment_method_types).toEqual(['card', 'link']);
    expect(session.wallet_options).toEqual({ link: { display: 'auto' } });
    expect(session.metadata.type).toBe('unframed_book');
    expect(session.metadata.pierrotAttribution).toBe('punf_11111111-1111-4111-8111-111111111111');
    expect(eventStore.recordPierrotEventByConversationId).toHaveBeenCalledWith(
      { mocked: true },
      expect.objectContaining({
        conversationId: '11111111-1111-4111-8111-111111111111',
        eventName: 'checkout_started',
        eventKey: 'checkout_started:session-1',
      })
    );
  });

  it('passes sanitized UTM labels into Stripe metadata', async () => {
    await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          utm: {
            utm_source: 'threads',
            utm_medium: 'social',
            utm_campaign: 'launch-dec',
            utm_content: 'buyer@example.com',
            email: 'buyer@example.com',
          },
        }),
      })
    );

    const [session] = mockCreate.mock.calls[0] as [Record<string, any>];
    expect(session.metadata.utm_source).toBe('threads');
    expect(session.metadata.utm_medium).toBe('social');
    expect(session.metadata.utm_campaign).toBe('launch-dec');
    // Values that look like personal data / unknown keys never reach Stripe.
    expect(session.metadata).not.toHaveProperty('utm_content');
    expect(session.metadata).not.toHaveProperty('email');
  });

  it('drops a malformed attribution', async () => {
    await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://merkurov.love' },
        body: JSON.stringify({ pierrotAttribution: 'person@example.com' }),
      })
    );

    const [session] = mockCreate.mock.calls[0] as [Record<string, any>];
    expect(session.metadata).not.toHaveProperty('pierrotAttribution');
  });

  it('ignores a spoofed Origin header for Stripe redirects', async () => {
    await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://attacker.example',
        },
        body: JSON.stringify({}),
      })
    );

    const [session] = mockCreate.mock.calls[0] as [Record<string, any>];
    expect(session.success_url).toBe(
      'https://www.merkurov.love/unframed/book?session_id={CHECKOUT_SESSION_ID}'
    );
    expect(session.cancel_url).toBe('https://www.merkurov.love/unframed/book?checkout=cancelled');
  });

  it('uses a configured application URL when it is a valid HTTP(S) origin', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://preview.merkurov.love/some/path';

    await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://attacker.example',
        },
        body: JSON.stringify({}),
      })
    );

    const [session] = mockCreate.mock.calls[0] as [Record<string, any>];
    expect(session.success_url).toBe(
      'https://preview.merkurov.love/unframed/book?session_id={CHECKOUT_SESSION_ID}'
    );
    expect(session.cancel_url).toBe(
      'https://preview.merkurov.love/unframed/book?checkout=cancelled'
    );
  });

  it('returns a generic 503 without leaking Stripe errors', async () => {
    mockCreate.mockRejectedValue(new Error('secret Stripe diagnostic'));

    const response = await POST(
      new Request('http://localhost/api/unframed/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: 'Checkout temporarily unavailable',
    });
  });
});
