import type { SupabaseClient } from '@supabase/supabase-js';
import { assertServerOnly } from '@/lib/serverOnly';
import { buildTempleAnalyticsReport, type TempleAnalyticsReport } from '@/lib/temple/analytics';
import { loadTempleAnalyticsEvents } from '@/lib/temple/analytics.server';
import {
  buildTempleTelegramAudience,
  type TempleTelegramAudience,
  type TempleTelegramProfileRow,
} from '@/lib/temple/telegramAudience';

assertServerOnly('lib/temple/audience.server');

export const TEMPLE_PROFILES_TABLE = 'temple_users';
export const TEMPLE_TRIBUTES_TABLE = 'tributes';

export type TempleTelegramProfileLoad = {
  rows: TempleTelegramProfileRow[];
  historyField: 'first_seen_at' | 'created_at' | null;
};

type QueryClient = Pick<SupabaseClient, 'from'>;

function hasTimestamp(rows: readonly TempleTelegramProfileRow[], field: string): boolean {
  return rows.some((row) => {
    const value = (row as Record<string, unknown>)[field];

    return typeof value === 'string' && Number.isFinite(Date.parse(value));
  });
}

/**
 * Reads the private Telegram profile ledger. Older deployments may only have
 * `telegram_id,last_seen_at`; the loader narrows the projection instead of
 * failing the whole report. Raw ids stay in server memory and are only counted.
 */
export async function loadTempleTelegramProfiles(
  client: QueryClient
): Promise<TempleTelegramProfileLoad | null> {
  const attempts: Array<{
    columns: string;
    historyField: 'first_seen_at' | 'created_at' | null;
  }> = [
    {
      columns: 'telegram_id,last_seen_at,first_seen_at,created_at',
      historyField: null,
    },
    { columns: 'telegram_id,last_seen_at,created_at', historyField: 'created_at' },
    { columns: 'telegram_id,last_seen_at', historyField: null },
  ];

  for (const attempt of attempts) {
    try {
      const { data, error } = await client.from(TEMPLE_PROFILES_TABLE).select(attempt.columns);

      if (error) continue;

      const rows = (data ?? []) as TempleTelegramProfileRow[];
      let historyField = attempt.historyField;

      if (attempt.columns.includes('first_seen_at') && hasTimestamp(rows, 'first_seen_at')) {
        historyField = 'first_seen_at';
      } else if (attempt.columns.includes('created_at') && hasTimestamp(rows, 'created_at')) {
        historyField = 'created_at';
      }

      return { rows, historyField };
    } catch {
      // Try the next narrower projection.
    }
  }

  return null;
}

/**
 * Counts confirmed Tributes in the window from the private ledger. This is the
 * only source for Tribute completions; the analytics event API cannot inflate
 * them and no donor data is read.
 */
export async function loadTempleTributeCompletions(
  client: QueryClient,
  options: { sinceMs: number; untilMs: number }
): Promise<number | null> {
  try {
    const { count, error } = await client
      .from(TEMPLE_TRIBUTES_TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('status', 'succeeded')
      .gte('created_at', new Date(options.sinceMs).toISOString())
      .lte('created_at', new Date(options.untilMs).toISOString());

    if (error || typeof count !== 'number' || !Number.isFinite(count)) return null;

    return count;
  } catch {
    return null;
  }
}

export type TempleAudienceSnapshot = {
  report: TempleAnalyticsReport;
  telegram: TempleTelegramAudience;
  sources: {
    analyticsEvents: boolean;
    telegramProfiles: boolean;
    tributeLedger: boolean;
  };
};

/**
 * Loads every owner-only source independently. A missing analytics table,
 * profile ledger or Tribute ledger marks only that source unavailable; it does
 * not throw and it never exposes a raw identity.
 */
export async function loadTempleAudienceSnapshot(
  client: QueryClient,
  options: { nowMs?: number; windowDays?: number } = {}
): Promise<TempleAudienceSnapshot> {
  const nowMs = options.nowMs ?? Date.now();
  const windowDays = Math.max(1, Math.min(90, Math.floor(options.windowDays ?? 30)));
  const sinceMs = nowMs - windowDays * 86_400_000;

  const [eventsResult, profilesResult, tributesResult] = await Promise.allSettled([
    loadTempleAnalyticsEvents(client as SupabaseClient, {
      sinceMs,
      untilMs: nowMs,
    }),
    loadTempleTelegramProfiles(client),
    loadTempleTributeCompletions(client, { sinceMs, untilMs: nowMs }),
  ]);

  const events = eventsResult.status === 'fulfilled' ? eventsResult.value : [];
  const profiles = profilesResult.status === 'fulfilled' ? profilesResult.value : null;
  const tributeCompletions = tributesResult.status === 'fulfilled' ? tributesResult.value : null;

  const report = buildTempleAnalyticsReport(events, {
    nowMs,
    windowDays,
    tributeCompletions,
  });
  const telegram = buildTempleTelegramAudience(profiles?.rows ?? null, {
    nowMs,
    windowDays,
    historyField: profiles?.historyField ?? null,
  });

  return {
    report,
    telegram,
    sources: {
      analyticsEvents: eventsResult.status === 'fulfilled',
      telegramProfiles: profiles !== null,
      tributeLedger: tributeCompletions !== null,
    },
  };
}
