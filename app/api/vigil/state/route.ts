import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { getVigilPublicState } from '@/lib/vigil/publicState';
import { withTimeout } from '@/lib/withTimeout';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The Temple polls this public aggregate every 30s per visitor. A short shared
// cache keeps a slow Supabase project from receiving one multi-scan query per
// visitor while preserving a live-enough flame/supporter count.
const STATE_CACHE_TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 15_000;
const STATE_QUERY_TIMEOUT_MS = 5_000;
const SUCCESS_CACHE_CONTROL = 'public, s-maxage=15, stale-while-revalidate=30';
const ERROR_CACHE_CONTROL = 'no-store';

type VigilPublicState = Awaited<ReturnType<typeof getVigilPublicState>>;

let stateCache: { state: VigilPublicState; expiresAt: number } | null = null;

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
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
  if (stateCache && stateCache.expiresAt > nowMs) {
    return NextResponse.json(stateCache.state, {
      headers: { 'Cache-Control': SUCCESS_CACHE_CONTROL },
    });
  }

  try {
    const state = await withTimeout(
      getVigilPublicState(supabaseAdmin),
      STATE_QUERY_TIMEOUT_MS,
      'Vigil state query'
    );

    if (STATE_CACHE_TTL_MS > 0) {
      stateCache = {
        state,
        expiresAt: Date.now() + STATE_CACHE_TTL_MS,
      };
    }

    return NextResponse.json(state, {
      headers: { 'Cache-Control': SUCCESS_CACHE_CONTROL },
    });
  } catch (error) {
    console.error(
      'Vigil state error:',
      error instanceof Error ? error.message : error
    );

    return NextResponse.json(
      { error: 'Vigil state unavailable' },
      { status: 503, headers: { 'Cache-Control': ERROR_CACHE_CONTROL } }
    );
  }
}
