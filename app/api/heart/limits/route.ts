import { NextResponse } from 'next/server';

import { getCurrentUser, getServerSupabaseClient } from '@/lib/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { resolveTempleIdentity, type TempleIdentity } from '@/lib/temple/identity';
import { loadHeartLimits } from '@/lib/heart/limits.server';
import { resolveHeartOwner } from '@/lib/heart/fragments.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Owner-only remaining allowance for the profile heart.
 *
 * Authentication uses the existing verified Supabase session or signed
 * `temple_session`; no new header, query parameter or JWT claim can prove an
 * identity. The response contains limits only: no Cast answers, archetypes,
 * capture tokens or raw award rows.
 */
export async function GET(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 60,
    keyPrefix: 'heart-limits',
  });

  if (limited) return limited;

  const supabaseAdmin = getServerSupabaseClient({ useServiceRole: true });

  let identity: TempleIdentity | null = null;

  try {
    const current = await getCurrentUser();

    if (current?.user?.id) {
      identity = {
        key: `sb:${current.user.id}`,
        userId: current.user.id,
        displayName: current.profile?.name || current.user.email?.split('@')[0] || 'Profile owner',
        source: 'supabase',
        email: current.user.email ?? null,
      };
    }
  } catch {
    identity = null;
  }

  if (!identity) {
    try {
      identity = await resolveTempleIdentity(req, supabaseAdmin);
    } catch {
      identity = null;
    }
  }

  if (!identity) {
    return NextResponse.json(
      { ok: false, available: false, error: 'unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const owner = await resolveHeartOwner(supabaseAdmin, identity);
  const result = await loadHeartLimits(supabaseAdmin, owner);

  if (!result.available) {
    return NextResponse.json(
      {
        ok: true,
        available: false,
        error: result.error,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      available: true,
      limits: result.limits,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
