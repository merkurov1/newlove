import type { SupabaseClient } from '@supabase/supabase-js';
import {
  TEMPLE_AGGREGATE_MAX_ROWS,
  TEMPLE_AGGREGATE_PAGE_SIZE,
  TEMPLE_CHRONICLES_WINDOW_DAYS,
  TEMPLE_CHRONICLES_WINDOW_MS,
  TEMPLE_FEED_TTL_MS,
  TEMPLE_RITUAL_OR_FILTER,
  TEMPLE_TRACE_FETCH_LIMIT,
  TEMPLE_TRACE_LIMIT,
  aggregateTempleRows,
  selectTempleTraces,
  type TempleChroniclesStats,
  type TempleFeedPayload,
  type TempleLogRow,
  type TemplePublicAggregates,
} from '@/lib/temple/feed';
import { TtlCache } from '@/lib/temple/feedCache';
import { withTimeout } from '@/lib/withTimeout';

type QueryClient = Pick<SupabaseClient, 'from'>;

/**
 * The public Sanctuary must render even when Supabase is slow or unreachable.
 * The client retries and keeps its last known good snapshot; the server must
 * not hold the page open for the platform timeout. The route runs on demand,
 * so it can wait a little longer than a page render while still aborting a
 * request that would otherwise pin a database session.
 */
export const TEMPLE_FEED_QUERY_TIMEOUT_MS = 15_000;

export type TempleFeedQueryClient = QueryClient;

export type TempleFeedCacheStatus = 'hit' | 'miss' | 'stale' | 'error';

export type TempleFeedResolution = {
  payload: TempleFeedPayload | null;
  cache: TempleFeedCacheStatus;
  error: string | null;
};

export const templeFeedCache = new TtlCache<TempleFeedPayload>(
  TEMPLE_FEED_TTL_MS
);

export function invalidateTempleFeedCache(): void {
  templeFeedCache.invalidate();
}

export function templeFeedCacheTtlMs(): number {
  return TEMPLE_FEED_TTL_MS;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
  }
  return String(error);
}

function abortedError(): Error {
  const error = new Error('Temple feed aborted before the next page');
  error.name = 'AbortError';
  return error;
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortedError();
}

/**
 * The seven-ish most recent eligible ritual rows are selected by PostgREST:
 * case-insensitive include patterns, newest first, bounded fetch. The canonical
 * classifier then guards against a pattern matching an unexpected legacy value.
 */
export async function fetchRecentRitualRows(
  client: QueryClient,
  nowMs: number = Date.now(),
  limit: number = TEMPLE_TRACE_FETCH_LIMIT,
  signal?: AbortSignal
): Promise<TempleLogRow[]> {
  assertNotAborted(signal);

  let query = client
    .from('temple_log')
    .select('id,event_type,author,created_at,audio_url,is_public_identity')
    .or(TEMPLE_RITUAL_OR_FILTER)
    .lte('created_at', iso(nowMs))
    .order('created_at', { ascending: false })
    .limit(limit);

  if (signal) query = query.abortSignal(signal);

  const { data, error } = await query;

  if (error) throw error;

  return (data ?? []) as TempleLogRow[];
}

/**
 * Reads every eligible ritual row in the inclusive Chronicles window, paging
 * server-side rather than sampling the latest ten records. The stored message
 * column is deliberately not selected: public aggregates never need it.
 */
export async function fetchWindowRitualRows(
  client: QueryClient,
  windowStartMs: number,
  windowEndMs: number,
  signal?: AbortSignal
): Promise<{ rows: TempleLogRow[]; truncated: boolean }> {
  const rows: TempleLogRow[] = [];
  let from = 0;
  let truncated = false;

  // A deadline must stop the whole paging loop, not just the HTTP call that
  // happened to be in flight. Without this check the loop would keep opening
  // new PostgREST requests after the route had already returned a timeout.
  while (true) {
    assertNotAborted(signal);

    let query = client
      .from('temple_log')
      .select('id,event_type,author,created_at,is_public_identity')
      .or(TEMPLE_RITUAL_OR_FILTER)
      .gte('created_at', iso(windowStartMs))
      .lte('created_at', iso(windowEndMs))
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + TEMPLE_AGGREGATE_PAGE_SIZE - 1);

    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query;

    assertNotAborted(signal);

    if (error) throw error;

    const page = (data ?? []) as TempleLogRow[];
    rows.push(...page);

    if (page.length < TEMPLE_AGGREGATE_PAGE_SIZE) break;

    if (rows.length >= TEMPLE_AGGREGATE_MAX_ROWS) {
      truncated = true;
      break;
    }

    from += TEMPLE_AGGREGATE_PAGE_SIZE;
  }

  return { rows, truncated };
}

export type TempleAggregateStats = {
  aggregates: TemplePublicAggregates;
  truncated: boolean;
};

/**
 * The public aggregate panel is intentionally small: completed rituals, public
 * names and Vigil sparks inside the same rolling window. It never returns
 * exclusion counts, cache details or implementation labels.
 */
export async function loadTemplePublicAggregates(
  client: QueryClient,
  nowMs: number = Date.now(),
  signal?: AbortSignal
): Promise<TempleAggregateStats> {
  const windowStartMs = nowMs - TEMPLE_CHRONICLES_WINDOW_MS;
  const windowEndMs = nowMs;
  const result = await fetchWindowRitualRows(
    client,
    windowStartMs,
    windowEndMs,
    signal
  );
  const aggregate = aggregateTempleRows(
    result.rows,
    windowStartMs,
    windowEndMs
  );

  return {
    aggregates: {
      ...aggregate,
      windowDays: TEMPLE_CHRONICLES_WINDOW_DAYS,
      windowStart: iso(windowStartMs),
      windowEnd: iso(windowEndMs),
      truncated: result.truncated,
    },
    truncated: result.truncated,
  };
}

export type LoadTempleFeedOptions = {
  nowMs?: number;
  signal?: AbortSignal;
};

export async function loadTempleFeed(
  client: QueryClient,
  options: LoadTempleFeedOptions = {}
): Promise<TempleFeedPayload> {
  const nowMs = options.nowMs ?? Date.now();
  const signal = options.signal;

  const [traceRows, aggregate] = await Promise.all([
    fetchRecentRitualRows(client, nowMs, TEMPLE_TRACE_FETCH_LIMIT, signal),
    loadTemplePublicAggregates(client, nowMs, signal),
  ]);

  const traces = selectTempleTraces(traceRows, TEMPLE_TRACE_LIMIT);

  const stats: TempleChroniclesStats = aggregate.aggregates;

  return {
    ok: true,
    data: traces,
    stats,
    meta: {
      generatedAt: iso(nowMs),
      stale: false,
    },
    error: null,
  };
}

function withCacheMeta(
  payload: TempleFeedPayload,
  stale: boolean
): TempleFeedPayload {
  return {
    ...payload,
    meta: {
      ...payload.meta,
      stale,
    },
  };
}

export type ResolveTempleFeedOptions = {
  getClient: () => QueryClient;
  nowMs?: number;
  cache?: TtlCache<TempleFeedPayload>;
};

/**
 * Shared route logic:
 * 1. reuse a fresh in-process cache;
 * 2. refresh from the database on TTL expiry;
 * 3. if the database fails, return the last known good payload marked stale;
 * 4. only return no payload when there has never been a successful read.
 */
export async function resolveTempleFeed(
  options: ResolveTempleFeedOptions
): Promise<TempleFeedResolution> {
  const nowMs = options.nowMs ?? Date.now();
  const cache = options.cache ?? templeFeedCache;
  const cached = cache.get(nowMs);

  if (cached) {
    return {
      payload: withCacheMeta(cached.value, false),
      cache: 'hit',
      error: null,
    };
  }

  try {
    const controller = new AbortController();
    const payload = await withTimeout(
      loadTempleFeed(options.getClient(), {
        nowMs,
        signal: controller.signal,
      }),
      TEMPLE_FEED_QUERY_TIMEOUT_MS,
      'Temple feed',
      {
        // Promise.race() alone would leave the paging loop running. Abort the
        // active PostgREST request and make the loop stop before page N+1.
        onTimeout: () => controller.abort(),
      }
    );
    cache.set(payload, nowMs);

    return {
      payload: withCacheMeta(payload, false),
      cache: 'miss',
      error: null,
    };
  } catch (error) {
    const stale = cache.peek();

    if (stale) {
      return {
        payload: withCacheMeta(stale.value, true),
        cache: 'stale',
        error: messageOf(error),
      };
    }

    return { payload: null, cache: 'error', error: messageOf(error) };
  }
}
