/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  readTelegramStartParamFromUrl,
  resolveTelegramStartParam,
} from '@/lib/telegram/miniAppRoutes';
import { notifyVigilChannelSpark } from '../channelNotification';

const originalEnv = { ...process.env };

type OutboxRow = {
  event_key: string;
  status: 'pending' | 'sending' | 'sent';
  attempts: number;
};

type AdminStub = {
  from: (table: string) => unknown;
};

/**
 * Minimal service-role stub that follows the outbox claim/update protocol.
 * It exists to exercise the real publisher instead of mocking it, so the test
 * covers the same Telegram payload production receives.
 */
function createOutboxAdmin(total: number) {
  const row: OutboxRow = {
    event_key: '',
    status: 'pending',
    attempts: 0,
  };

  const admin: AdminStub = {
    from(table: string) {
      if (table === 'vigil_spark_metrics') {
        return {
          select: () => ({
            maybeSingle: async () => ({
              data: { lifetime_total: total },
              error: null,
            }),
          }),
        };
      }

      if (table !== 'vigil_channel_outbox') {
        throw new Error(`Unexpected table ${table}`);
      }

      return {
        upsert(payload: Record<string, unknown>) {
          row.event_key = String(payload.event_key ?? '');
          return Promise.resolve({ error: null });
        },
        select() {
          const chain = {
            eq() {
              return chain;
            },
            maybeSingle: async () => ({ data: { ...row }, error: null }),
          };

          return chain;
        },
        update(payload: Record<string, any>) {
          const chain = {
            eq() {
              return chain;
            },
            select() {
              return chain;
            },
            maybeSingle: async () => {
              if (payload.status === 'sending') {
                if (row.status !== 'pending') {
                  return { data: null, error: null };
                }

                row.status = 'sending';
                row.attempts = Number(payload.attempts ?? row.attempts);

                return { data: { event_key: row.event_key }, error: null };
              }

              Object.assign(row, payload);
              return { data: null, error: null };
            },
            then(resolve: any, reject: any) {
              Object.assign(row, payload);
              return Promise.resolve({ data: null, error: null }).then(resolve, reject);
            },
          };

          return chain;
        },
      };
    },
  };

  return { admin: admin as unknown as SupabaseClient, row };
}

function installFetch() {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

  const fetcher = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });

    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: { message_id: 42, chat: { id: -1001 } },
      }),
    } as unknown as Response;
  });

  return { calls, fetcher: fetcher as unknown as typeof fetch };
}

beforeEach(() => {
  process.env = { ...originalEnv };
  delete process.env.TEMPLE_BOT_USERNAME;
  delete process.env.TELEGRAM_TEMPLE_BOT_USERNAME;
});

afterEach(() => {
  process.env = { ...originalEnv };
  jest.restoreAllMocks();
});

describe('Vigil channel delivery integration', () => {
  it('sends the direct Temple Mini App link through the outbox path', async () => {
    // Production deployment configuration for the Temple bot.
    process.env.TEMPLE_BOT_USERNAME = '@Love_Temple_bot';

    const { admin, row } = createOutboxAdmin(137);
    const { calls, fetcher } = installFetch();

    const result = await notifyVigilChannelSpark(
      admin,
      {
        identityKey: 'tg:100200300',
        sparkAt: '2026-11-29T07:05:55.000Z',
      },
      {
        fetch: fetcher,
        token: 'test-token',
        channelId: '@heartandangel',
      }
    );

    expect(result).toMatchObject({ ok: true, delivered: true, durable: true });
    expect(row.status).toBe('sent');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.telegram.org/bottest-token/sendMessage');
    expect(calls[0].body).toEqual({
      chat_id: '@heartandangel',
      text: [
        'Зажгли ещё одно сердечко. ❤️',
        'Всего сейчас — 137',
        '',
        '<a href="https://t.me/Love_Temple_bot/temple?startapp=temple">Открыть храм</a>',
      ].join('\n'),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });

    const text = String(calls[0].body.text);
    expect(text).not.toContain('?profile');
    expect(text).not.toMatch(/https:\/\/t\.me\/Love_Temple_bot(?:\?|["'<\s]|$)/);

    const href = text.match(/href="([^"]+)"/)?.[1];
    expect(href).toBe('https://t.me/Love_Temple_bot/temple?startapp=temple');

    // The same allowlist the Mini App shell uses resolves the direct link's
    // start parameter to the Temple route, not the bot chat.
    const startParam = readTelegramStartParamFromUrl(href as string);
    expect(startParam).toBe('temple');
    expect(resolveTelegramStartParam(startParam)).toBe('/temple');
  });
});
