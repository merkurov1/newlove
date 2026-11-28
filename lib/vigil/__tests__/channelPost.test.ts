/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  VIGIL_CHANNEL_DESTINATION,
  VIGIL_CHANNEL_LINK_LABEL,
  VIGIL_CHANNEL_MESSAGE,
  VIGIL_CHANNEL_TOTAL_PREFIX,
  buildVigilChannelMessage,
  buildVigilChannelPost,
  getVigilChannelDestination,
  publishVigilChannelPost,
} from '../channelPost';
import { resolveTelegramStartParam } from '@/lib/telegram/miniAppRoutes';

const originalEnv = { ...process.env };

type FetchCall = {
  url: string;
  body: Record<string, unknown>;
};

function installFetch(
  handler: (call: FetchCall) => {
    ok: boolean;
    result?: unknown;
    description?: string;
  }
) {
  const calls: FetchCall[] = [];

  const fetcher = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const call = {
      url: String(url),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    };
    calls.push(call);

    const response = handler(call);

    return {
      ok: response.ok,
      status: response.ok ? 200 : 400,
      json: async () => ({
        ok: response.ok,
        result: response.result,
        description: response.description,
      }),
    } as unknown as Response;
  });

  return { calls, fetcher: fetcher as unknown as typeof fetch };
}

beforeEach(() => {
  process.env = { ...originalEnv };
  delete process.env.TEMPLE_BOT_TOKEN;
  delete process.env.TEMPLE_CHANNEL_ID;
  delete process.env.HEART_AND_ANGEL_CHANNEL_ID;
  delete process.env.TEMPLE_BOT_USERNAME;
  delete process.env.TELEGRAM_TEMPLE_BOT_USERNAME;
  delete process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
});

afterEach(() => {
  process.env = { ...originalEnv };
  jest.restoreAllMocks();
});

describe('Vigil channel post', () => {
  it('uses the exact copy with the dynamic authoritative total', () => {
    expect(buildVigilChannelMessage(137)).toBe('Зажгли ещё одно сердечко. ❤️\nВсего сейчас — 137');
    expect(buildVigilChannelMessage(138)).toBe(
      `${VIGIL_CHANNEL_MESSAGE}\n${VIGIL_CHANNEL_TOTAL_PREFIX}138`
    );
    expect(buildVigilChannelMessage(0)).toBe('Зажгли ещё одно сердечко. ❤️\nВсего сейчас — 0');
  });

  it('builds one short anonymous post that opens the Temple inside the Mini App', () => {
    expect(VIGIL_CHANNEL_DESTINATION).toBe('https://t.me/Love_Temple_bot/temple?startapp=temple');
    expect(buildVigilChannelPost(137, 'https://www.merkurov.love/')).toBe(
      `${buildVigilChannelMessage(137)}\n\n<a href="https://t.me/Love_Temple_bot/temple?startapp=temple">${VIGIL_CHANNEL_LINK_LABEL}</a>`
    );
    expect(getVigilChannelDestination()).toBe(
      'https://t.me/Love_Temple_bot/temple?startapp=temple'
    );

    const destination = new URL(getVigilChannelDestination());
    expect(destination.protocol).toBe('https:');
    expect(destination.hostname).toBe('t.me');
    expect(destination.pathname).toBe('/Love_Temple_bot/temple');

    const startParam = destination.searchParams.get('startapp');
    expect(startParam).toBe('temple');
    // The same allowlist the Mini App shell uses resolves this to /temple.
    expect(resolveTelegramStartParam(startParam)).toBe('/temple');
  });

  it('always opens the Temple route instead of the bot chat', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://staging.example.test';

    const post = buildVigilChannelPost(7, 'https://staging.example.test');

    expect(post).toContain('href="https://t.me/Love_Temple_bot/temple?startapp=temple"');
    expect(post).not.toContain('href="https://t.me/Love_Temple_bot"');
    expect(post).not.toContain('?profile');
    expect(post).not.toContain('merkurov.love/temple');
    expect(post).not.toContain('staging.example.test');
  });

  it('accepts a configured Temple bot username but never guesses one', () => {
    process.env.TEMPLE_BOT_USERNAME = '@Love_Temple_bot';

    expect(getVigilChannelDestination()).toBe(
      'https://t.me/Love_Temple_bot/temple?startapp=temple'
    );

    process.env.TEMPLE_BOT_USERNAME = 'not a username';

    expect(getVigilChannelDestination()).toBe(VIGIL_CHANNEL_DESTINATION);
  });

  it('sends through the Temple bot to the Heart & Angel channel', async () => {
    const { calls, fetcher } = installFetch(() => ({
      ok: true,
      result: { message_id: 42, chat: { id: -1001 } },
    }));

    const result = await publishVigilChannelPost({
      fetch: fetcher,
      token: 'temple-token',
      channelId: '@heartandangel',
      total: 137,
    });

    expect(result).toEqual({ ok: true, messageId: 42, chatId: -1001 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.telegram.org/bottemple-token/sendMessage');
    expect(calls[0].body).toEqual({
      chat_id: '@heartandangel',
      text: buildVigilChannelPost(137),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
    expect(calls[0].body.text).toContain('Всего сейчас — 137');
    expect(calls[0].body.text).toContain(
      'href="https://t.me/Love_Temple_bot/temple?startapp=temple"'
    );
    expect(calls[0].body.text).not.toContain('href="https://t.me/Love_Temple_bot"');
    expect(calls[0].body.text).not.toContain('Anna');
    expect(calls[0].body.text).not.toContain('intention');
  });

  it('does not call Telegram when the bot token is missing', async () => {
    const { calls, fetcher } = installFetch(() => ({ ok: true }));

    const result = await publishVigilChannelPost({
      fetch: fetcher,
      token: '',
      channelId: '@heartandangel',
      total: 3,
    });

    expect(result).toEqual({ ok: false, reason: 'not_configured' });
    expect(calls).toHaveLength(0);
  });

  it('does not send a guessed total', async () => {
    const { calls, fetcher } = installFetch(() => ({ ok: true }));

    const result = await publishVigilChannelPost({
      fetch: fetcher,
      token: 'temple-token',
      channelId: '@heartandangel',
      total: Number.NaN,
    });

    expect(result).toEqual({ ok: false, reason: 'request_failed' });
    expect(calls).toHaveLength(0);
  });

  it('reports a failed publish without throwing', async () => {
    const { calls, fetcher } = installFetch(() => ({
      ok: false,
      description: 'Forbidden: bot is not a member of the channel chat',
    }));

    const result = await publishVigilChannelPost({
      fetch: fetcher,
      token: 'temple-token',
      channelId: '@heartandangel',
      total: 12,
    });

    expect(result).toEqual({ ok: false, reason: 'request_failed' });
    expect(calls).toHaveLength(1);
  });

  it('reads the Temple bot configuration from the environment', async () => {
    process.env.TEMPLE_BOT_TOKEN = 'env-temple-token';
    process.env.TEMPLE_CHANNEL_ID = '@env-channel';

    const { calls, fetcher } = installFetch(() => ({
      ok: true,
      result: { message_id: 7, chat: { id: -1002 } },
    }));

    const result = await publishVigilChannelPost({ fetch: fetcher, total: 21 });

    expect(result).toEqual({ ok: true, messageId: 7, chatId: -1002 });
    expect(calls[0].url).toBe('https://api.telegram.org/botenv-temple-token/sendMessage');
    expect(calls[0].body.chat_id).toBe('@env-channel');
    expect(calls[0].body.text).toContain('Всего сейчас — 21');
  });
});
