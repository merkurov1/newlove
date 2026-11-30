import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { loadHeartSummary } from '@/lib/heart/fragments.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TELEGRAM_PATTERN = /^tg-([1-9]\d{0,18})$/i;

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Public, read-only heart summary for one owner.
 *
 * The response is intentionally limited to `fragments`, `total` and `state`.
 * It never includes owner ids, seeds, event ids, source splits, Cast answers,
 * archetypes or any other private ritual field.
 */
export async function GET(req: Request, context: { params: Promise<{ owner: string }> }) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'heart-public',
  });

  if (limited) return limited;

  const supabaseAdmin = serverClient();

  if (!supabaseAdmin) {
    return NextResponse.json(
      { ok: false, available: false, error: 'unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { owner: rawOwner } = await context.params;
  const owner = decodeURIComponent(rawOwner || '').trim();

  if (!owner) {
    return NextResponse.json({ error: 'owner is required' }, { status: 400 });
  }

  let handle = owner;
  let source: 'site' | 'telegram' = 'site';
  let heartOwner:
    | { type: 'supabase'; id: string; supabaseUserId: string }
    | { type: 'telegram'; id: string; supabaseUserId: null }
    | null = null;

  const telegramMatch = TELEGRAM_PATTERN.exec(owner);

  if (telegramMatch) {
    heartOwner = { type: 'telegram', id: telegramMatch[1], supabaseUserId: null };
    handle = `tg-${telegramMatch[1]}`;
    source = 'telegram';
  } else {
    const query = supabaseAdmin.from('users').select('id,username').limit(1);

    const { data, error } = UUID_PATTERN.test(owner)
      ? await query.eq('id', owner).maybeSingle()
      : await query.eq('username', owner.toLowerCase()).maybeSingle();

    if (error) {
      console.error('[heart-public] profile lookup failed');
      return NextResponse.json(
        { ok: false, available: false, error: 'unavailable' },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const profile = data as { id?: unknown; username?: unknown } | null;

    if (!profile || typeof profile.id !== 'string') {
      return NextResponse.json({ error: 'owner not found' }, { status: 404 });
    }

    heartOwner = {
      type: 'supabase',
      id: profile.id,
      supabaseUserId: profile.id,
    };
    handle =
      typeof profile.username === 'string' && profile.username ? profile.username : profile.id;
  }

  const result = await loadHeartSummary(supabaseAdmin, heartOwner);

  if (!result.available) {
    return NextResponse.json(
      { ok: true, available: false, error: 'unavailable', owner: { handle, source } },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      available: true,
      owner: { handle, source },
      heart: {
        fragments: result.summary.fragments,
        total: result.summary.total,
        state: result.summary.state,
      },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=30, s-maxage=60',
      },
    }
  );
}
