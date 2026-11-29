import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  detectChannelIdentityMismatch,
  type ChannelIdentityDiagnostic,
  type ChannelRegistry,
} from '@/lib/telegram/ecosystem/channels';
import { loadChannelRegistry } from '@/lib/telegram/ecosystem/channels.server';
import {
  computeFlowMetrics,
  type FlowMetrics,
  type FlowMetricRow,
} from '@/lib/telegram/ecosystem/metrics/flow';
import {
  computeTempleMetrics,
  type LetterMetricRow,
  type TempleAnalyticsMetricRow,
  type TempleMetrics,
  type TempleSessionMetricRow,
  type VigilOutboxMetricRow,
} from '@/lib/telegram/ecosystem/metrics/temple';
import {
  DAY_MS,
  createUtcWindow,
  isoOrNull,
  parseTimestamp,
  previousEqualWindow,
  type UtcWindow,
} from '@/lib/telegram/ecosystem/metrics/windows';

assertServerOnly('lib/telegram/ecosystem/loader.server');

const ITEM_COLUMNS = 'id,type,lang,status,visibility,published_at,created_at,source_url,metadata';
const ANALYTICS_COLUMNS = 'event_key,event_name,occurred_at,ritual,visitor_key,session_key,channel';
const SESSION_COLUMNS = 'session_key,visitor_key,started_at,last_seen_at,channel';
const OUTBOX_COLUMNS = 'event_key,status,spark_at,sent_at';

async function loadFlowRows(
  supabase: SupabaseClient,
  from: string,
  to: string
): Promise<FlowMetricRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('items')
      .select(ITEM_COLUMNS)
      .eq('status', 'published')
      .eq('visibility', 'public')
      .gte('published_at', from)
      .lte('published_at', to)
      .order('published_at', { ascending: false });

    if (error) return null;

    return (data ?? []) as FlowMetricRow[];
  } catch {
    return null;
  }
}

async function loadFlowReliableSince(
  supabase: SupabaseClient,
  env: NodeJS.ProcessEnv
): Promise<string | null> {
  const configured = isoOrNull(env.FLOW_STARTED_AT || env.NEXT_PUBLIC_FLOW_STARTED_AT);

  if (configured) return configured;

  try {
    const { data, error } = await supabase
      .from('items')
      .select('created_at,published_at')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;

    return (
      isoOrNull((data as { created_at?: unknown }).created_at) ??
      isoOrNull((data as { published_at?: unknown }).published_at)
    );
  } catch {
    return null;
  }
}

async function loadTempleAnalyticsRows(
  supabase: SupabaseClient,
  from: string,
  to: string
): Promise<TempleAnalyticsMetricRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('temple_analytics_events')
      .select(ANALYTICS_COLUMNS)
      .gte('occurred_at', from)
      .lte('occurred_at', to)
      .order('occurred_at', { ascending: false });

    if (error) return null;

    return (data ?? []) as TempleAnalyticsMetricRow[];
  } catch {
    return null;
  }
}

async function loadTempleReliableSince(
  supabase: SupabaseClient,
  env: NodeJS.ProcessEnv
): Promise<string | null> {
  const configured = isoOrNull(env.TEMPLE_ANALYTICS_RELIABLE_SINCE);

  if (configured) return configured;

  try {
    const { data, error } = await supabase
      .from('temple_analytics_events')
      .select('occurred_at')
      .order('occurred_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;

    return isoOrNull((data as { occurred_at?: unknown }).occurred_at);
  } catch {
    return null;
  }
}

async function loadTempleSessionRows(
  supabase: SupabaseClient,
  window: UtcWindow
): Promise<TempleSessionMetricRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('temple_analytics_sessions')
      .select(SESSION_COLUMNS)
      .gte('started_at', window.start)
      .lt('started_at', window.end);

    if (error) return null;

    return (data ?? []) as TempleSessionMetricRow[];
  } catch {
    return null;
  }
}

async function loadVigilOutboxRows(
  supabase: SupabaseClient,
  window: UtcWindow
): Promise<VigilOutboxMetricRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('vigil_channel_outbox')
      .select(OUTBOX_COLUMNS)
      .gte('sent_at', window.start)
      .lt('sent_at', window.end);

    if (error) return null;

    return (data ?? []) as VigilOutboxMetricRow[];
  } catch {
    return null;
  }
}

async function loadVigilLifetimeRow(
  supabase: SupabaseClient
): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await supabase
      .from('vigil_spark_metrics')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;

    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Counts stable identity keys whose latest successful Vigil spark falls inside
 * the current UTC-day window.
 *
 * The claim ledger has one row per stable `tg:` / `sb:` / `lnk:` identity and
 * the server enforces a 24h cooldown, so a `last_spark_at` inside the window is
 * exactly one successful spark by that identity today. The window is
 * `[start, end)` — the same half-open UTC day used for every other metric.
 *
 * This is deliberately not `temple_analytics_events.visitor_key`: a visitor key
 * is a pseudonymous visit/session key, not a stable identity. Identity keys are
 * never read into application memory; only an exact head count leaves Postgres.
 *
 * A failed read returns `null` so the editorial block can say the metric is
 * unavailable instead of printing a fabricated zero.
 */
export async function loadDailyStableIdentityCount(
  supabase: SupabaseClient,
  window: UtcWindow
): Promise<number | null> {
  try {
    const { count, error } = await supabase
      .from('vigil_spark_claims')
      .select('identity_key', { count: 'exact', head: true })
      .gte('last_spark_at', window.start)
      .lt('last_spark_at', window.end);

    if (error || typeof count !== 'number' || !Number.isFinite(count)) return null;

    return count;
  } catch {
    return null;
  }
}

async function loadLetterRows(supabase: SupabaseClient): Promise<LetterMetricRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('letters')
      .select('id,kind,published,publishedAt')
      .eq('kind', 'issue');

    if (error) return null;

    return (data ?? []) as LetterMetricRow[];
  } catch {
    return null;
  }
}

export type DailySummaryInputs = {
  window: UtcWindow;
  previousWindow: UtcWindow;
  registry: ChannelRegistry;
  channelDiagnostic: ChannelIdentityDiagnostic;
  flow: FlowMetrics;
  temple: TempleMetrics;
  sources: {
    flowAvailable: boolean;
    templeAvailable: boolean;
    outboxAvailable: boolean;
    sessionsAvailable: boolean;
    lifetimeAvailable: boolean;
    identitiesAvailable: boolean;
    lettersAvailable: boolean;
    registryTableAvailable: boolean;
  };
};

/**
 * Read-only metric load. Every source is loaded independently: a missing table
 * marks only that source unavailable and therefore only its metrics `null`.
 */
export async function loadDailySummaryInputs(
  supabase: SupabaseClient,
  options: {
    now?: Date;
    window?: UtcWindow;
    env?: NodeJS.ProcessEnv;
  } = {}
): Promise<DailySummaryInputs> {
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const window = options.window ?? createUtcWindow(now.getTime() - DAY_MS, now.getTime());
  const previousWindow = previousEqualWindow(window);
  const from = previousWindow.start;
  const to = window.end;

  const registry = await loadChannelRegistry(supabase, env);
  const channelDiagnostic = detectChannelIdentityMismatch(registry);

  const unframed =
    channelDiagnostic.status === 'ok' && registry.entries.unframed.chatId !== null
      ? {
          chatId: registry.entries.unframed.chatId,
          status: 'resolved' as const,
          reason: null,
        }
      : {
          chatId: null,
          status:
            channelDiagnostic.status === 'mismatch'
              ? ('mismatch' as const)
              : ('unresolved' as const),
          reason: channelDiagnostic.message,
        };

  const [
    flowRows,
    flowReliableSince,
    analyticsRows,
    templeReliableSince,
    sessionRows,
    outboxRows,
    lifetimeRow,
    stableIdentityCount,
    letterRows,
  ] = await Promise.all([
    loadFlowRows(supabase, from, to),
    loadFlowReliableSince(supabase, env),
    loadTempleAnalyticsRows(supabase, from, to),
    loadTempleReliableSince(supabase, env),
    loadTempleSessionRows(supabase, window),
    loadVigilOutboxRows(supabase, window),
    loadVigilLifetimeRow(supabase),
    loadDailyStableIdentityCount(supabase, window),
    loadLetterRows(supabase),
  ]);

  const flow = computeFlowMetrics({
    rows: flowRows,
    window,
    previousWindow,
    reliableSince: flowReliableSince,
    unframed,
  });

  const temple = computeTempleMetrics({
    analyticsRows,
    sessionRows,
    outboxRows,
    lifetimeRow,
    stableIdentityCount,
    letterRows,
    window,
    previousWindow,
    reliableSince: templeReliableSince,
  });

  return {
    window,
    previousWindow,
    registry,
    channelDiagnostic,
    flow,
    temple,
    sources: {
      flowAvailable: flowRows !== null,
      templeAvailable: analyticsRows !== null,
      outboxAvailable: outboxRows !== null,
      sessionsAvailable: sessionRows !== null,
      lifetimeAvailable: lifetimeRow !== null,
      identitiesAvailable: stableIdentityCount !== null,
      lettersAvailable: letterRows !== null,
      registryTableAvailable: registry.tableAvailable,
    },
  };
}

/** Exposed for diagnostics only; never used for a public send. */
export function describeSourceAvailability(input: DailySummaryInputs): string {
  const entries = Object.entries(input.sources).map(([key, value]) => `${key}=${value}`);
  const generated = parseTimestamp(input.window.end);

  return `${entries.join(', ')}; windowEnd=${generated === null ? 'unknown' : new Date(generated).toISOString()}`;
}
