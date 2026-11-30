/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

const mockLoadEvents = jest.fn();

jest.mock('@/lib/temple/analytics.server', () => ({
  loadTempleAnalyticsEvents: (...args: unknown[]) => mockLoadEvents(...args),
}));

const { loadTempleAudienceSnapshot, loadTempleTelegramProfiles } =
  require('@/lib/temple/audience.server') as {
    loadTempleAudienceSnapshot: (
      client: unknown,
      options?: { nowMs?: number; windowDays?: number }
    ) => Promise<{
      report: Record<string, unknown>;
      telegram: Record<string, unknown>;
      sources: Record<string, boolean>;
    }>;
    loadTempleTelegramProfiles: (client: unknown) => Promise<{
      rows: Array<Record<string, unknown>>;
      historyField: string | null;
    } | null>;
  };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');

type SelectResult = { data: unknown; error: unknown };

function profileClient(results: SelectResult[]): SupabaseClient {
  let index = 0;

  return {
    from() {
      return {
        select: async () => {
          const result = results[index] ?? { data: null, error: { message: 'missing' } };
          index += 1;
          return result;
        },
      };
    },
  } as unknown as SupabaseClient;
}

function snapshotClient(options: {
  profiles?: SelectResult[];
  tributeCount?: number | null;
}): SupabaseClient {
  let profileIndex = 0;

  return {
    from(table: string) {
      if (table === 'temple_users') {
        return {
          select: async () => {
            const result = options.profiles?.[profileIndex] ?? {
              data: [
                {
                  telegram_id: 'tg-1',
                  last_seen_at: new Date(NOW - 3_600_000).toISOString(),
                },
              ],
              error: null,
            };
            profileIndex += 1;
            return result;
          },
        };
      }

      if (table === 'tributes') {
        return {
          select() {
            const query = {
              eq() {
                return query;
              },
              gte() {
                return query;
              },
              lte: async () => ({
                count: options.tributeCount ?? null,
                error: options.tributeCount === null ? { message: 'missing' } : null,
              }),
            };
            return query;
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLoadEvents.mockResolvedValue([]);
});

describe('Temple audience source loaders', () => {
  it('narrows the temple_users projection when newer columns are absent', async () => {
    const client = profileClient([
      { data: null, error: { code: '42703', message: 'first_seen_at does not exist' } },
      {
        data: [{ telegram_id: 'tg-1', last_seen_at: '2026-11-30T10:00:00.000Z' }],
        error: null,
      },
    ]);

    const result = await loadTempleTelegramProfiles(client);

    expect(result).toMatchObject({ historyField: 'created_at' });
    expect(result?.rows).toHaveLength(1);
  });

  it('returns null when even the minimal profile projection is unavailable', async () => {
    const client = profileClient([
      { data: null, error: { message: 'missing first_seen_at' } },
      { data: null, error: { message: 'missing created_at' } },
      { data: null, error: { message: 'missing table' } },
    ]);

    await expect(loadTempleTelegramProfiles(client)).resolves.toBeNull();
  });

  it('marks each source independently and never throws on a partial outage', async () => {
    const client = snapshotClient({
      profiles: [
        { data: null, error: { message: 'missing first_seen_at' } },
        { data: null, error: { message: 'missing created_at' } },
        { data: null, error: { message: 'missing table' } },
      ],
      tributeCount: null,
    });

    const snapshot = await loadTempleAudienceSnapshot(client, {
      nowMs: NOW,
      windowDays: 7,
    });

    expect(snapshot.sources).toEqual({
      analyticsEvents: true,
      telegramProfiles: false,
      tributeLedger: false,
    });
    expect(snapshot.telegram.available).toBe(false);
    expect(snapshot.report.windowDays).toBe(7);
  });

  it('combines profile activity with the verified Tribute ledger when available', async () => {
    const client = snapshotClient({
      tributeCount: 3,
    });

    const snapshot = await loadTempleAudienceSnapshot(client, {
      nowMs: NOW,
      windowDays: 30,
    });

    expect(snapshot.sources).toEqual({
      analyticsEvents: true,
      telegramProfiles: true,
      tributeLedger: true,
    });
    expect(snapshot.telegram).toMatchObject({
      available: true,
      totalProfiles: 1,
      active: { day: 1, week: 1, month: 1 },
    });
    expect(snapshot.report.tributeCompletions).toBe(3);
    expect((snapshot.report.byRitual as Record<string, unknown>).TRIBUTE).toEqual({
      starts: 0,
      completions: 3,
    });
  });
});
