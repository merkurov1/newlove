/** @jest-environment node */

import type { SupabaseClient } from '@supabase/supabase-js';

import { loadDailyStableIdentityCount } from '../loader.server';
import { computeTempleMetrics } from '../metrics/temple';
import { createUtcWindow } from '../metrics/windows';

type ClaimRow = { identity_key: string; last_spark_at: string };

/**
 * Minimal fake of the Supabase query builder used by the head count. It applies
 * the same half-open `[start, end)` comparison Postgres would apply, so the
 * test proves both the query bounds and the returned count.
 */
function fakeClaimsClient(rows: ClaimRow[], error: { message: string } | null = null) {
  const calls: Array<{ method: string; column?: string; value?: unknown }> = [];
  let start: string | null = null;
  let end: string | null = null;

  const builder = {
    select(_columns: string, options?: { count?: string; head?: boolean }) {
      calls.push({ method: 'select', value: options });
      return builder;
    },
    gte(column: string, value: string) {
      calls.push({ method: 'gte', column, value });
      start = value;
      return builder;
    },
    lt(column: string, value: string) {
      calls.push({ method: 'lt', column, value });
      end = value;

      if (error) return Promise.resolve({ count: null, error });

      const count = rows.filter((row) => {
        if (start !== null && row.last_spark_at < start) return false;
        if (end !== null && row.last_spark_at >= end) return false;
        return true;
      }).length;

      return Promise.resolve({ count, error: null });
    },
  };

  const client = {
    from(table: string) {
      calls.push({ method: 'from', value: table });
      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

describe('daily stable identity metric', () => {
  it('counts only claim rows inside the exact half-open UTC day', async () => {
    const window = createUtcWindow('2026-11-29T00:00:00.000Z', '2026-11-30T00:00:00.000Z');
    const { client, calls } = fakeClaimsClient([
      { identity_key: 'tg:1', last_spark_at: '2026-11-28T23:59:59.999Z' },
      { identity_key: 'tg:2', last_spark_at: '2026-11-29T00:00:00.000Z' },
      { identity_key: 'sb:3', last_spark_at: '2026-11-29T12:00:00.000Z' },
      { identity_key: 'lnk:4', last_spark_at: '2026-11-29T23:59:59.999Z' },
      { identity_key: 'tg:5', last_spark_at: '2026-11-30T00:00:00.000Z' },
      { identity_key: 'tg:epoch', last_spark_at: '1970-01-01T00:00:00.000Z' },
    ]);

    await expect(loadDailyStableIdentityCount(client, window)).resolves.toBe(3);

    expect(calls).toEqual(
      expect.arrayContaining([
        { method: 'from', value: 'vigil_spark_claims' },
        { method: 'gte', column: 'last_spark_at', value: '2026-11-29T00:00:00.000Z' },
        { method: 'lt', column: 'last_spark_at', value: '2026-11-30T00:00:00.000Z' },
      ])
    );
    expect(calls.find((call) => call.method === 'select')?.value).toMatchObject({
      count: 'exact',
      head: true,
    });
  });

  it('returns null instead of zero when the ledger is unavailable', async () => {
    const window = createUtcWindow('2026-11-29T00:00:00.000Z', '2026-11-30T00:00:00.000Z');
    const { client } = fakeClaimsClient([], { message: 'ledger unavailable' });

    await expect(loadDailyStableIdentityCount(client, window)).resolves.toBeNull();
  });

  it('keeps an unavailable identity metric distinct from a verified zero', () => {
    const window = createUtcWindow('2026-11-29T00:00:00.000Z', '2026-11-30T00:00:00.000Z');
    const base = {
      analyticsRows: [],
      sessionRows: [],
      outboxRows: [],
      lifetimeRow: null,
      letterRows: [],
      window,
      reliableSince: '2026-11-01T00:00:00.000Z',
    } as const;

    const unavailable = computeTempleMetrics(base);
    const zero = computeTempleMetrics({ ...base, stableIdentityCount: 0 });

    expect(unavailable.stableIdentities.value).toBeNull();
    expect(unavailable.stableIdentities.status).toBe('unavailable');
    expect(zero.stableIdentities.value).toBe(0);
    expect(zero.stableIdentities.status).toBe('ok');
  });
});
