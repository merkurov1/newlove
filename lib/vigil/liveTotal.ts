import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';

assertServerOnly('lib/vigil/liveTotal');

export const VIGIL_METRICS_VIEW = 'vigil_spark_metrics';
export const VIGIL_STATS_TABLE = 'vigil_spark_stats';
export const VIGIL_LOG_TABLE = 'temple_log';
export const VIGIL_LOG_EVENT_TYPES = ['VIGIL', 'VIGIL_SPARK'] as const;

export function normalizeVigilHeartTotal(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;

  const total = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(total) || total < 0) return null;

  return Math.floor(total);
}

type CountResult = {
  count: number | null;
  error: { message?: string } | null;
};

type SingleResult = {
  data: Record<string, unknown> | null;
  error: { message?: string } | null;
};

/**
 * Reads the one authoritative live heart total.
 *
 * Preference order:
 *   1. `vigil_spark_metrics.lifetime_total` — the view over the atomic singleton
 *      counter advanced by the claim trigger in the same transaction.
 *   2. `vigil_spark_stats.lifetime_total` — the same counter when the view is
 *      not deployed yet.
 *   3. A count of committed canonical VIGIL/VIGIL_SPARK log rows — the same
 *      historical source the counter is seeded from, used only before the
 *      additive metrics migration exists.
 *
 * A read failure returns `null`; the caller must not invent or guess a number.
 * No identity, name or row detail leaves this helper.
 */
export async function getVigilLiveHeartTotal(
  supabaseAdmin: SupabaseClient
): Promise<number | null> {
  try {
    const { data, error } = (await supabaseAdmin
      .from(VIGIL_METRICS_VIEW)
      .select('lifetime_total')
      .maybeSingle()) as SingleResult;

    if (!error && data) {
      const total = normalizeVigilHeartTotal(data.lifetime_total);

      if (total !== null) return total;
    }
  } catch {
    // Fall through to the counter table and then the canonical log.
  }

  try {
    const { data, error } = (await supabaseAdmin
      .from(VIGIL_STATS_TABLE)
      .select('lifetime_total')
      .eq('id', 1)
      .maybeSingle()) as SingleResult;

    if (!error && data) {
      const total = normalizeVigilHeartTotal(data.lifetime_total);

      if (total !== null) return total;
    }
  } catch {
    // Fall through to the canonical committed log count.
  }

  try {
    const { count, error } = (await supabaseAdmin
      .from(VIGIL_LOG_TABLE)
      .select('*', { count: 'exact', head: true })
      .in('event_type', [...VIGIL_LOG_EVENT_TYPES])) as CountResult;

    if (!error && typeof count === 'number') {
      return normalizeVigilHeartTotal(count);
    }
  } catch {
    // A missing log table must not turn into a made-up total.
  }

  return null;
}
