/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockPrepare = jest.fn();
const mockRateLimit = jest.fn();

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: () => ({}),
}));

jest.mock('@/lib/tg/browserEntry.server', () => ({
  prepareTelegramBrowserEntry: (...args: unknown[]) => mockPrepare(...args),
}));

const { POST } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
};

function request(body: unknown, secret = 'webhook-secret') {
  return new Request('https://www.merkurov.love/api/temple/bot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-telegram-bot-api-secret-token': secret,
    },
    body: JSON.stringify(body),
  });
}

function update(overrides: Record<string, unknown> = {}) {
  return {
    message: {
      text: '/heart',
      chat: { id: 777, type: 'private' },
      from: {
        id: 100200300,
        is_bot: false,
        username: 'anna',
        first_name: 'Anna',
      },
      ...overrides,
    },
  };
}

beforeEach(() => {
  process.env.TEMPLE_BOT_WEBHOOK_SECRET = 'webhook-secret';
  process.env.TEMPLE_BOT_TOKEN = '123456:test-temple-bot-token';
  process.env.NEXT_PUBLIC_SITE_URL = 'https://www.merkurov.love';
  mockPrepare.mockReset();
  mockRateLimit.mockReset();
  mockRateLimit.mockReturnValue(null);
  mockPrepare.mockResolvedValue({
    ok: true,
    token: 'tg_100200300.1800000000.nonce_abcdefghijklmnopqrstuvwxyz012345.' + 'a'.repeat(64),
    telegramId: '100200300',
    expiresAt: '2026-12-02T10:00:00.000Z',
    displayName: 'anna',
  });
  global.fetch = jest.fn(async () => ({ ok: true })) as unknown as typeof fetch;
});

describe('POST /api/temple/bot', () => {
  it('creates a one-time browser link for a private /heart command', async () => {
    const response = await POST(request(update()));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true });
    expect(mockPrepare).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        telegramId: '100200300',
        username: 'anna',
        firstName: 'Anna',
      })
    );

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(String((init as RequestInit).body));

    expect(String(url)).toContain('/sendMessage');
    expect(body.chat_id).toBe('777');
    expect(body.reply_markup.inline_keyboard[0][0].url).toMatch(
      /^https:\/\/www\.merkurov\.love\/tg\/enter#tg_100200300\./
    );
  });

  it('rejects a forged webhook secret', async () => {
    const response = await POST(request(update(), 'wrong-secret'));

    expect(response.status).toBe(401);
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it('ignores commands outside a private chat', async () => {
    const response = await POST(
      request(
        update({
          chat: { id: -100, type: 'supergroup' },
        })
      )
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toEqual({ ok: true, ignored: true });
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it('ignores non-/heart messages and bots', async () => {
    const other = await POST(request(update({ text: '/start' })));
    const bot = await POST(
      request(
        update({
          from: {
            id: 100200300,
            is_bot: true,
            username: 'bot',
            first_name: 'Bot',
          },
        })
      )
    );

    expect(((await other.json()) as Record<string, unknown>).ignored).toBe(true);
    expect(((await bot.json()) as Record<string, unknown>).ignored).toBe(true);
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it('rate limits repeated link creation', async () => {
    mockRateLimit.mockReturnValue(
      new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
      })
    );

    const response = await POST(request(update()));

    expect(response.status).toBe(429);
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it('fails closed when the webhook secret is not configured', async () => {
    delete process.env.TEMPLE_BOT_WEBHOOK_SECRET;

    const response = await POST(request(update()));

    expect(response.status).toBe(503);
    expect(mockPrepare).not.toHaveBeenCalled();
  });
});
