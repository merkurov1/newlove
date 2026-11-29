/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  claimTelegramUpdateLease,
  decideTelegramUpdateClaim,
  readTelegramUpdateLease,
  recoverExpiredTelegramLeases,
  resetTelegramLeaseTableCache,
  TELEGRAM_UPDATE_MAX_ATTEMPTS,
  type TelegramUpdateLease,
} from '../lifecycle';

function lease(overrides: Partial<TelegramUpdateLease> = {}): TelegramUpdateLease {
  return {
    updateId: '42',
    state: 'processing',
    attempts: 1,
    leaseOwner: 'worker-a',
    leaseExpiresAt: 10_000,
    errorCode: null,
    ...overrides,
  };
}

describe('Telegram update lifecycle decisions', () => {
  it('claims a new update', () => {
    expect(decideTelegramUpdateClaim({ existing: null, now: 1_000 })).toBe('claimed');
  });

  it('acknowledges a completed update as a duplicate', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ state: 'completed' }), now: 20_000 })
    ).toBe('duplicate');
  });

  it('blocks a parallel worker while the lease is live', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ leaseExpiresAt: 30_000 }), now: 20_000 })
    ).toBe('in_progress');
  });

  it('reclaims an expired lease after a crashed worker', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ leaseExpiresAt: 10_000 }), now: 20_000 })
    ).toBe('reclaim');
  });

  it('retries a failed update until the budget is exhausted', () => {
    expect(
      decideTelegramUpdateClaim({
        existing: lease({ state: 'failed', attempts: 2, leaseExpiresAt: null }),
        now: 20_000,
      })
    ).toBe('reclaim');

    expect(
      decideTelegramUpdateClaim({
        existing: lease({
          state: 'failed',
          attempts: TELEGRAM_UPDATE_MAX_ATTEMPTS,
          leaseExpiresAt: null,
        }),
        now: 20_000,
      })
    ).toBe('failed_permanent');
  });

  it('stops reclaiming an expired lease after the attempt budget', () => {
    expect(
      decideTelegramUpdateClaim({
        existing: lease({ attempts: TELEGRAM_UPDATE_MAX_ATTEMPTS, leaseExpiresAt: 1 }),
        now: 20_000,
      })
    ).toBe('failed_permanent');
  });
});

type QueryResult = { data?: unknown; error?: { code: string; message?: string } | null };

/**
 * Minimal PostgREST-shaped client: terminal calls (`maybeSingle`, `insert`)
 * consume the next queued result. This exercises the real query sequence without
 * a database.
 */
function fakeClient(queue: QueryResult[]) {
  const calls: string[] = [];
  let index = 0;
  const next = (name: string) => {
    calls.push(name);
    const result = queue[index] ?? { data: null, error: null };
    index += 1;
    return result;
  };
  const builder: Record<string, unknown> = {};
  Object.assign(builder, {
    select: () => builder,
    eq: () => builder,
    lt: () => builder,
    update: () => builder,
    insert: () => Promise.resolve(next('insert')),
    maybeSingle: () => Promise.resolve(next('maybeSingle')),
    then: (resolve: (value: QueryResult) => unknown) =>
      Promise.resolve(next('update')).then(resolve),
  });

  return {
    client: { from: (table: string) => (calls.push(`from:${table}`), builder) } as unknown as SupabaseClient,
    calls,
  };
}

describe('Telegram update lease storage', () => {
  let errorSpy: jest.SpiedFunction<typeof console.error>;

  beforeEach(() => {
    resetTelegramLeaseTableCache();
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    resetTelegramLeaseTableCache();
  });

  it('degrades silently when the optional lease table is absent', async () => {
    const { client, calls } = fakeClient([
      { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } },
    ]);

    await expect(claimTelegramUpdateLease(client, 42, { leaseOwner: 'worker-a' })).resolves.toBe(
      'unavailable'
    );
    await expect(readTelegramUpdateLease(client, 42)).resolves.toBeNull();
    expect(calls).toContain('maybeSingle');
    expect(calls).not.toContain('insert');
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('caches a missing table and avoids a failing insert on every update', async () => {
    const first = fakeClient([
      { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } },
    ]);
    await expect(
      claimTelegramUpdateLease(first.client, 43, { leaseOwner: 'worker-a' })
    ).resolves.toBe('unavailable');
    expect(first.calls).not.toContain('insert');

    const second = fakeClient([]);
    await expect(
      claimTelegramUpdateLease(second.client, 44, { leaseOwner: 'worker-b' })
    ).resolves.toBe('unavailable');
    expect(second.calls).toEqual([]);
    expect(errorSpy).not.toHaveBeenCalled();

    await expect(recoverExpiredTelegramLeases(first.client)).resolves.toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('claims an update when the table exists', async () => {
    const { client, calls } = fakeClient([
      { data: null, error: null },
      { data: null, error: null },
    ]);

    await expect(claimTelegramUpdateLease(client, 45, { leaseOwner: 'worker-a' })).resolves.toBe(
      'claimed'
    );
    expect(calls).toContain('insert');
  });

  it('blocks a second worker while the lease is live', async () => {
    const now = Date.now();
    const { client, calls } = fakeClient([
      {
        data: {
          update_id: '46',
          state: 'processing',
          attempts: 1,
          lease_owner: 'worker-a',
          lease_expires_at: new Date(now + 60_000).toISOString(),
          error_code: null,
        },
        error: null,
      },
    ]);

    await expect(
      claimTelegramUpdateLease(client, 46, { leaseOwner: 'worker-b', now })
    ).resolves.toBe('in_progress');
    expect(calls).not.toContain('insert');
  });

  it('acknowledges a completed update as a duplicate', async () => {
    const { client } = fakeClient([
      {
        data: {
          update_id: '47',
          state: 'completed',
          attempts: 1,
          lease_owner: 'worker-a',
          lease_expires_at: null,
          error_code: null,
        },
        error: null,
      },
    ]);

    await expect(claimTelegramUpdateLease(client, 47, { leaseOwner: 'worker-b' })).resolves.toBe(
      'duplicate'
    );
  });

  it('reclaims an expired processing lease', async () => {
    const now = Date.now();
    const { client, calls } = fakeClient([
      {
        data: {
          update_id: '48',
          state: 'processing',
          attempts: 1,
          lease_owner: 'worker-a',
          lease_expires_at: new Date(now - 1_000).toISOString(),
          error_code: null,
        },
        error: null,
      },
      { data: { update_id: '48' }, error: null },
    ]);

    await expect(
      claimTelegramUpdateLease(client, 48, { leaseOwner: 'worker-b', now })
    ).resolves.toBe('reclaim');
    expect(calls.filter((call) => call === 'maybeSingle')).toHaveLength(2);
  });
});
