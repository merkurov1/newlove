import type { SupabaseClient } from '@supabase/supabase-js';
import { assertServerOnly } from '@/lib/serverOnly';
import {
  EMPTY_VIGIL_METRICS,
  buildVigilMetrics,
} from '@/lib/vigil/analytics';
import { VIGIL_CANONICAL_HEART_ID } from '@/lib/vigil/heart';
import {
  globalFlameExpiresAt,
  globalFlameRemainingMs,
} from '@/lib/vigil/flame';
import {
  VIGIL_SUPPORTER_WINDOW_MS,
  normalizeSupporterCount,
  type VigilPublicState,
} from '@/lib/vigil/supporters';

assertServerOnly('lib/vigil/publicState');

const METRICS_VIEW = 'vigil_spark_metrics';

type CountResult = {
  count: number | null;
  error: { message?: string } | null;
};

type FlameResult = {
  data: { last_lit_at?: string | null } | null;
  error: { message?: string } | null;
};

type MetricsResult = {
  data: Record<string, unknown> | null;
  error: { message?: string } | null;
};

/**
 * Reads the authoritative Vigil state with the service role.
 *
 * Supports are counted from the private per-identity claim table rather than
 * a client-supplied value or a display name. The shared flame comes from the
 * single public heart row. No identity, name or claim details leave this
 * function.
 */
export async function getVigilPublicState(
  supabaseAdmin: SupabaseClient,
  nowMs: number = Date.now(),
  signal?: AbortSignal
): Promise<VigilPublicState> {
  const windowStartedAt = new Date(
    nowMs - VIGIL_SUPPORTER_WINDOW_MS
  ).toISOString();

  const claimQuery = supabaseAdmin
    .from('vigil_spark_claims')
    .select('*', { count: 'exact', head: true })
    .gt('last_spark_at', windowStartedAt);
  const flameQuery = supabaseAdmin
    .from('vigil_hearts')
    .select('last_lit_at')
    .eq('id', VIGIL_CANONICAL_HEART_ID);
  const metricsQuery = supabaseAdmin
    .from(METRICS_VIEW)
    .select('*');

  if (signal) {
    claimQuery.abortSignal(signal);
    flameQuery.abortSignal(signal);
    metricsQuery.abortSignal(signal);
  }

  const [claimResult, flameResult, metricsResult] = await Promise.all([
    claimQuery as unknown as Promise<CountResult>,
    flameQuery.maybeSingle() as unknown as Promise<FlameResult>,
    metricsQuery.maybeSingle() as unknown as Promise<MetricsResult>,
  ]);

  if (claimResult.error) {
    throw new Error(
      `Vigil supporter count failed: ${claimResult.error.message || 'unknown error'}`
    );
  }

  if (flameResult.error) {
    throw new Error(
      `Vigil flame read failed: ${flameResult.error.message || 'unknown error'}`
    );
  }

  // Analytics is additive. A missing migration or view must not take the
  // shared flame down with it; the UI hides the lifetime row until it exists.
  if (metricsResult.error) {
    console.warn(
      'Vigil metrics unavailable:',
      metricsResult.error.message || 'unknown error'
    );
  }

  const metrics = metricsResult.error
    ? { ...EMPTY_VIGIL_METRICS }
    : buildVigilMetrics(metricsResult.data);
  const lastLitAt = flameResult.data?.last_lit_at ?? null;

  return {
    supporterCount: normalizeSupporterCount(claimResult.count),
    lastLitAt,
    flameExpiresAt: globalFlameExpiresAt(lastLitAt),
    flameLit: globalFlameRemainingMs(lastLitAt, nowMs) > 0,
    windowStartedAt,
    updatedAt: new Date(nowMs).toISOString(),
    ...metrics,
  };
}
