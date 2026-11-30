import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { getCurrentUser } from '@/lib/serverAuth';
import { ensureSupabaseHeartProfile } from '@/lib/profile/heartProfile';
import { resolveTempleIdentity, type TempleIdentity } from '@/lib/temple/identity';
import { readTelegramBrowserProfile } from '@/lib/tg/browserEntry.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SupabaseIdentity = {
  source: 'supabase';
  id: string;
  email: string | null;
  displayName: string;
};

type TelegramIdentity = {
  source: 'telegram';
  id: string;
  displayName: string;
};

type HeartProfileIdentity = SupabaseIdentity | TelegramIdentity;

function serverClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function supabaseIdentity(input: {
  id: string;
  email?: string | null;
  profileName?: unknown;
  metadataName?: unknown;
}): SupabaseIdentity {
  const displayName =
    (typeof input.profileName === 'string' && input.profileName.trim()) ||
    (typeof input.metadataName === 'string' && input.metadataName.trim()) ||
    input.email?.split('@')[0]?.trim() ||
    '';

  return {
    source: 'supabase',
    id: input.id,
    email: input.email ?? null,
    displayName,
  };
}

async function resolveVerifiedIdentity(
  request: Request,
  supabaseAdmin: SupabaseClient
): Promise<HeartProfileIdentity | null> {
  // The normal browser session is a Supabase SSR cookie. Keep the same
  // precedence as /api/temple/me so an old Telegram cookie cannot override it.
  const current = await getCurrentUser();

  if (current) {
    return supabaseIdentity({
      id: current.id,
      email: current.email ?? null,
      profileName: current.profile?.name,
      metadataName: current.user?.user_metadata?.name,
    });
  }

  const identity: TempleIdentity | null = await resolveTempleIdentity(request, supabaseAdmin);

  if (identity?.source === 'supabase') {
    return supabaseIdentity({
      id: identity.userId,
      email: identity.email,
      profileName: identity.displayName,
    });
  }

  if (identity?.source === 'telegram') {
    return {
      source: 'telegram',
      id: identity.userId,
      displayName: identity.displayName,
    };
  }

  return null;
}

/**
 * Opens the caller's own public Heart Profile.
 *
 * The request body is ignored. Supabase identity comes only from the verified
 * SSR/bearer session; Telegram identity comes only from the signed
 * `temple_session` cookie/token. Telegram profiles keep their existing
 * `/you/tg-<telegram_id>` namespace and are never written into `public.users`.
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(getClientIp(request), {
    interval: 60 * 1000,
    maxRequests: 30,
    keyPrefix: 'temple-heart-profile',
  });

  if (limited) return limited;

  const supabaseAdmin = serverClient();

  if (!supabaseAdmin) {
    return json({ ok: false, error: 'Profile is unavailable.' }, 503);
  }

  const identity = await resolveVerifiedIdentity(request, supabaseAdmin);

  if (!identity) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }

  try {
    if (identity.source === 'telegram') {
      const profile = await readTelegramBrowserProfile(supabaseAdmin, identity.id);

      if (!profile) {
        return json({ ok: false, error: 'Profile is unavailable.' }, 404);
      }

      return json({
        ok: true,
        href: `/you/tg-${encodeURIComponent(profile.telegramId)}`,
        created: false,
      });
    }

    const profile = await ensureSupabaseHeartProfile(supabaseAdmin, {
      id: identity.id,
      email: identity.email,
      displayName: identity.displayName,
    });

    return json({
      ok: true,
      href: `/you/${encodeURIComponent(profile.username)}`,
      username: profile.username,
      created: profile.created,
    });
  } catch (error) {
    console.error(
      '[temple/heart-profile] profile creation failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return json({ ok: false, error: 'Profile is unavailable.' }, 500);
  }
}
