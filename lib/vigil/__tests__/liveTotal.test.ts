/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  VIGIL_LOG_TABLE,
  VIGIL_METRICS_VIEW,
  VIGIL_STATS_TABLE,
  getVigilLiveHeartTotal,
} from '../liveTotal';

type TableResult = {
  data?: Record<string, unknown> | null;
  count?: number | null;
  error?: { message?: string } | null;
};

function adminWith(results: Record<string, TableResult | Error>) {
  const calls: string[] = [];

  return {
    calls,
    from(table: string) {
      calls.push(table);

      const result = results[table];
      const builder: Record<string, unknown> = {};

      builder.select = () => builder;
      builder.eq = () => builder;
      builder.in = () => {
        if (result instanceof Error) return Promise.reject(result);

        return Promise.resolve({
          count: result?.count ?? null,
          error: result?.error ?? null,
        });
      };
      builder.maybeSingle = () => {
        if (result instanceof Error) return Promise.reject(result);

        return Promise.resolve({
          data: result?.data ?? null,
          error: result?.error ?? null,
        });
      };

      return builder;
    },
  };
}

describe('authoritative live Vigil heart total', () => {
  it('prefers the atomic metrics view over every fallback', async () => {
    const admin = adminWith({
      [VIGIL_METRICS_VIEW]: { data: { lifetime_total: '420' } },
      [VIGIL_STATS_TABLE]: { data: { lifetime_total: 999 } },
      [VIGIL_LOG_TABLE]: { count: 999 },
    });

    await expect(getVigilLiveHeartTotal(admin as never)).resolves.toBe(420);
    expect(admin.calls).toEqual([VIGIL_METRICS_VIEW]);
  });

  it('falls back to the singleton counter when the view is missing', async () => {
    const admin = adminWith({
      [VIGIL_METRICS_VIEW]: { error: { message: 'relation does not exist' } },
      [VIGIL_STATS_TABLE]: { data: { lifetime_total: 314 } },
      [VIGIL_LOG_TABLE]: { count: 300 },
    });

    await expect(getVigilLiveHeartTotal(admin as never)).resolves.toBe(314);
    expect(admin.calls).toEqual([VIGIL_METRICS_VIEW, VIGIL_STATS_TABLE]);
  });

  it('uses committed canonical log rows before the additive migration exists', async () => {
    const admin = adminWith({
      [VIGIL_METRICS_VIEW]: new Error('unavailable'),
      [VIGIL_STATS_TABLE]: new Error('unavailable'),
      [VIGIL_LOG_TABLE]: { count: 208 },
    });

    await expect(getVigilLiveHeartTotal(admin as never)).resolves.toBe(208);
    expect(admin.calls).toEqual([
      VIGIL_METRICS_VIEW,
      VIGIL_STATS_TABLE,
      VIGIL_LOG_TABLE,
    ]);
  });

  it('never invents a total when no authoritative source is readable', async () => {
    const admin = adminWith({
      [VIGIL_METRICS_VIEW]: { error: { message: 'permission denied' } },
      [VIGIL_STATS_TABLE]: { error: { message: 'permission denied' } },
      [VIGIL_LOG_TABLE]: { error: { message: 'permission denied' } },
    });

    await expect(getVigilLiveHeartTotal(admin as never)).resolves.toBeNull();
  });

  it('rejects malformed negative or non-finite counter values', async () => {
    const negative = adminWith({
      [VIGIL_METRICS_VIEW]: { data: { lifetime_total: -5 } },
      [VIGIL_STATS_TABLE]: { data: { lifetime_total: 'not-a-number' } },
      [VIGIL_LOG_TABLE]: { count: 4 },
    });

    await expect(getVigilLiveHeartTotal(negative as never)).resolves.toBe(4);

    const infinite = adminWith({
      [VIGIL_METRICS_VIEW]: { data: { lifetime_total: Infinity } },
      [VIGIL_STATS_TABLE]: { data: { lifetime_total: null } },
      [VIGIL_LOG_TABLE]: { count: null },
    });

    await expect(getVigilLiveHeartTotal(infinite as never)).resolves.toBeNull();
  });
});
