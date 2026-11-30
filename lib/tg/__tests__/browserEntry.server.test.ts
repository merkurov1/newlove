/** @jest-environment node */

import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  consumeTelegramBrowserEntry,
  prepareTelegramBrowserEntry,
} from '../browserEntry.server';
import {
  signTgBrowserToken,
  verifyTgBrowserToken,
} from '../browserToken';

const SECRET = 'tg-browser-entry-test-secret-with-32-chars';
const NOW = new Date('2026-12-01T10:00:00.000Z');

type Call = {
  table: string;
  action: string;
  payload?: unknown;
};

function mockSupabase(options: {
  consumeNonce?: { nonce: string } | null;
  insertError?: unknown;
  updateError?: unknown;
  upsertError?: unknown;
} = {}) {
  const calls: Call[] = [];
  const eqCalls: Array<[string, unknown]> = [];
  const filters: Record<string, unknown> = {};

  return {
    calls,
    eqCalls,
    filters,
    client: {
      from(table: string) {
        return {
          async upsert(payload: unknown) {
            calls.push({ table, action: 'upsert', payload });
            return { error: options.upsertError ?? null };
          },
          async insert(payload: unknown) {
            calls.push({ table, action: 'insert', payload });
            return { error: options.insertError ?? null };
          },
          update(payload: unknown) {
            calls.push({ table, action: 'update', payload });

            const chain = {
              eq(column: string, value: unknown) {
                eqCalls.push([column, value]);
                return chain;
              },
              is(column: string, value: unknown) {
                filters[column] = value;
                return chain;
              },
              gt(column: string, value: unknown) {
                filters[column] = value;
                return chain;
              },
              select() {
                return {
                  async maybeSingle() {
                    return {
                      data:
                        options.consumeNonce === undefined
                          ? { nonce: 'consumed' }
                          : options.consumeNonce,
                      error: options.updateError ?? null,
                    };
                  },
                };
              },
            };

            return chain;
          },
        };
      },
    } as any,
  };
}

beforeEach(() => {
  process.env.TG_BROWSER_ENTRY_SECRET = SECRET;
});

describe('Telegram browser entry server helpers', () => {
  it('updates display metadata by telegram_id and stores a 24h nonce', async () => {
    const supabase = mockSupabase();
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      username: 'anna',
      firstName: 'Anna',
      now: NOW,
    });

    expect(prepared.ok).toBe(true);

    if (!prepared.ok) return;

    expect(prepared.telegramId).toBe('100200300');
    expect(prepared.expiresAt).toBe('2026-12-02T10:00:00.000Z');
    expect(
      verifyTgBrowserToken(prepared.token, {
        nowSeconds: Math.floor(NOW.getTime() / 1000),
      })
    ).toMatchObject({ ok: true, telegramId: '100200300' });

    const upsert = supabase.calls.find((call) => call.action === 'upsert');
    const insert = supabase.calls.find((call) => call.action === 'insert');

    expect(upsert?.table).toBe('temple_users');
    expect(upsert?.payload).toMatchObject({
      telegram_id: '100200300',
      username: 'anna',
      first_name: 'Anna',
    });
    expect(insert?.table).toBe('tg_browser_entry_nonces');
    expect(insert?.payload).toMatchObject({
      telegram_id: '100200300',
      created_at: NOW.toISOString(),
      expires_at: '2026-12-02T10:00:00.000Z',
      used_at: null,
    });
  });

  it('atomically consumes the nonce only for the signed telegram_id', async () => {
    const supabase = mockSupabase();
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      username: 'anna',
      now: NOW,
    });

    if (!prepared.ok) throw new Error(prepared.reason);

    const consumed = await consumeTelegramBrowserEntry(
      supabase.client,
      prepared.token,
      { now: NOW }
    );

    expect(consumed).toMatchObject({
      ok: true,
      telegramId: '100200300',
    });
    expect(supabase.eqCalls).toContainEqual(['nonce', consumed.ok ? consumed.nonce : '']);
    expect(supabase.eqCalls).toContainEqual(['telegram_id', '100200300']);
    expect(supabase.filters.used_at).toBeNull();
    expect(supabase.filters.expires_at).toBe(NOW.toISOString());
  });

  it('rejects a replayed or expired nonce when the atomic update returns no row', async () => {
    const supabase = mockSupabase({ consumeNonce: null });
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      now: NOW,
    });

    if (!prepared.ok) throw new Error(prepared.reason);

    expect(
      await consumeTelegramBrowserEntry(supabase.client, prepared.token, {
        now: NOW,
      })
    ).toEqual({ ok: false, reason: 'replay' });
  });

  it('rejects a token whose signed owner id does not match the stored nonce binding', async () => {
    const supabase = mockSupabase({ consumeNonce: null });
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      now: NOW,
    });

    if (!prepared.ok) throw new Error(prepared.reason);

    const verified = verifyTgBrowserToken(prepared.token, {
      nowSeconds: Math.floor(NOW.getTime() / 1000),
    });

    if (!verified.ok) throw new Error(verified.reason);

    // A validly signed token carries a different id than the stored nonce row.
    // The conditional update filters by telegram_id, so no row can be consumed.
    const foreignToken = signTgBrowserToken({
      telegramId: '999999999',
      issuedAt: verified.issuedAt,
      nonce: verified.nonce,
    }).token;

    expect(
      await consumeTelegramBrowserEntry(supabase.client, foreignToken, {
        now: NOW,
      })
    ).toEqual({ ok: false, reason: 'replay' });
    expect(supabase.eqCalls).toContainEqual(['telegram_id', '999999999']);
  });

  it('does not touch the nonce table for an expired token', async () => {
    const supabase = mockSupabase();
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      now: NOW,
    });

    if (!prepared.ok) throw new Error(prepared.reason);

    const afterExpiry = new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1000);

    expect(
      await consumeTelegramBrowserEntry(supabase.client, prepared.token, {
        now: afterExpiry,
      })
    ).toEqual({ ok: false, reason: 'expired' });
    expect(
      supabase.calls.some((call) => call.action === 'update')
    ).toBe(false);
  });

  it('fails closed when the nonce insert fails', async () => {
    const supabase = mockSupabase({ insertError: { code: 'denied' } });
    const prepared = await prepareTelegramBrowserEntry(supabase.client, {
      telegramId: '100200300',
      now: NOW,
    });

    expect(prepared).toEqual({ ok: false, reason: 'store_error' });
  });
});
