import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  linkTempleIdentities,
  unlinkTempleIdentities,
} from '@/lib/temple/identityLinks';
import { verifyTelegramInitData } from '@/lib/telegram/initData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LINK_INIT_DATA_MAX_AGE_SECONDS = 5 * 60;

function serverClient() {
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

/**
 * Explicit linking ceremony.
 *
 * A request must prove control of BOTH sessions in the same call:
 * - a valid Supabase Auth access token (Authorization bearer or body token);
 * - fresh HMAC-signed Telegram `initData` (5-minute window) for the same bot.
 *
 * `confirm: true` is required, and the client cannot supply either provider id
 * as an identity. The endpoint never looks up email, username or display name.
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(getClientIp(request), {
    interval: 60 * 1000,
    maxRequests: 10,
    keyPrefix: 'temple-identity-link',
  });

  if (limited) return limited;

  const botToken = (process.env.TEMPLE_BOT_TOKEN || '').trim();
  const supabaseAdmin = serverClient();

  if (!botToken || !supabaseAdmin) {
    return json({ ok: false, error: 'Linking is unavailable.' }, 503);
  }

  const body = (await request.json().catch(() => null)) as
    | {
        action?: unknown;
        confirm?: unknown;
        initData?: unknown;
        accessToken?: unknown;
      }
    | null;

  const action =
    body?.action === 'link' || body?.action === 'unlink'
      ? body.action
      : null;
  const confirm = body?.confirm === true;
  const initData = typeof body?.initData === 'string' ? body.initData : '';
  const authorization = request.headers.get('authorization') || '';
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || '';
  const accessToken =
    bearer ||
    (typeof body?.accessToken === 'string' ? body.accessToken.trim() : '');

  if (!action || !confirm || !initData || !accessToken) {
    return json({ ok: false, error: 'Invalid linking request.' }, 400);
  }

  const telegram = verifyTelegramInitData(initData, botToken, {
    maxAgeSeconds: LINK_INIT_DATA_MAX_AGE_SECONDS,
  });

  if (!telegram.ok) {
    return json({ ok: false, error: 'Telegram proof is not valid.' }, 401);
  }

  let supabaseUserId = '';

  try {
    const {
      data: { user },
      error,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (!error && user?.id) supabaseUserId = user.id;
  } catch {
    supabaseUserId = '';
  }

  if (!supabaseUserId) {
    return json({ ok: false, error: 'Supabase proof is not valid.' }, 401);
  }

  const result =
    action === 'link'
      ? await linkTempleIdentities(supabaseAdmin, {
          telegramUserId: telegram.user.id,
          supabaseUserId,
        })
      : await unlinkTempleIdentities(supabaseAdmin, {
          telegramUserId: telegram.user.id,
          supabaseUserId,
        });

  if (!result.ok) {
    if (result.reason === 'conflict') {
      return json(
        { ok: false, error: 'One of these identities is already linked.' },
        409
      );
    }

    if (result.reason === 'not_linked') {
      return json({ ok: false, error: 'No active link to remove.' }, 404);
    }

    return json({ ok: false, error: 'Linking is unavailable.' }, 503);
  }

  return json({
    ok: true,
    linked: action === 'link',
    canonical: action === 'link',
  });
}
