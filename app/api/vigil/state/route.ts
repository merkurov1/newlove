import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { getVigilPublicState } from '@/lib/vigil/publicState';
import { withTimeout } from '@/lib/withTimeout';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The Temple polls this public aggregate every 30s per visitor. A shared cache
// keeps a slow Supabase project from receiving one multi-scan query per visitor
// while preserving a live-enough flame/supporter count.
const STATE_CACHE_TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 30_000;
const STATE_STALE_TTL_MS = 5 * 60_000;
const STATE_FAILURE_BACKOFF_MS = process.env.NODE_ENV === 'test' ? 0 : 5_000;
const STATE_QUERY_TIMEOUT_MS = Number(
  process.env.VIGIL_STATE_TIMEOUT_MS || 15_000
);
const SUCCESS_CACHE_CONTROL = 'public, s-maxage=30, stale-while-revalidate=60';
const STALE_CACHE_CONTROL = 'public, s-maxage=5, stale-while-revalidate=30';
const ERROR_CACHE_CONTROL = 'no-store';

type VigilPublicState = Awaited<ReturnType<typeof getVigilPublicState>>;

let stateCache: {
  state: VigilPublicState;
  freshUntil: number;
  staleUntil: number;
} | null = null;
let failureUntil = 0;

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
    // Abort the transport, not only the route promise. Otherwise a timed-out
    // request keeps a database session open and deepens an outage.
    db: { timeout: STATE_QUERY_TIMEOUT_MS, retry: false },
  });
}

function cachedResponse(state: VigilPublicState, stale: boolean) {
  return NextResponse.json(state, {
    headers: {
      'Cache-Control': stale ? STALE_CACHE_CONTROL : SUCCESS_CACHE_CONTROL,
      ...(stale ? { 'X-Vigil-Stale': '1' } : {}),
    },
  });
}

/**
 * Public, read-only Vigil state for the Temple heart.
 *
 * The count is computed by the server from the private claim table. Only the
 * aggregate count and public flame timestamp leave this route.
 */
export async function GET(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'vigil-state',
  });

  if (limited) return limited;

  const supabaseAdmin = serverClient();

  if (!supabaseAdmin) {
    console.error('Vigil state: missing server configuration');

    return NextResponse.json(
      { error: 'Vigil state unavailable' },
      { status: 500 }
    );
  }

  const nowMs = Date.now();

  if (stateCache && stateCache.freshUntil > nowMs) {
    return cachedResponse(stateCache.state, false);
  }

  // A recent failure means the database is still saturated. Fail fast instead
  // of making every visitor wait for the same timeout.
  if (failureUntil > nowMs) {
    if (stateCache && stateCache.staleUntil > nowMs) {
      return cachedResponse(stateCache.state, true);
    }

    return NextResponse.json(
      { error: 'Vigil state unavailable' },
      { status: 503, headers: { 'Cache-Control': ERROR_CACHE_CONTROL } }
    );
  }

  try {
    const controller = new AbortController();
    const state = await withTimeout(
      getVigilPublicState(supabaseAdmin, Date.now(), controller.signal),
      STATE_QUERY_TIMEOUT_MS + 1_000,
      'Vigil state query',
      {
        // The SDK timeout bounds each request; this also aborts the remaining
        // parallel reads if the route's overall deadline is reached.
        onTimeout: () => controller.abort(),
      }
    );

    if (STATE_CACHE_TTL_MS > 0) {
      const storedAt = Date.now();
      stateCache = {
        state,
        freshUntil: storedAt + STATE_CACHE_TTL_MS,
        staleUntil: storedAt + STATE_STALE_TTL_MS,
      };
    }

    failureUntil = 0;

    return cachedResponse(state, false);
  } catch (error) {
    failureUntil = Date.now() + STATE_FAILURE_BACKOFF_MS;

    console.error(
      'Vigil state error:',
      error instanceof Error ? error.message : error
    );

    if (stateCache && stateCache.staleUntil > Date.now()) {
      return cachedResponse(stateCache.state, true);
    }

    return NextResponse.json(
      { error: 'Vigil state unavailable' },
      { status: 503, headers: { 'Cache-Control': ERROR_CACHE_CONTROL } }
    );
  }
}
