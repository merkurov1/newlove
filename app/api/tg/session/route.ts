import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { signSession } from '@/lib/session';
import {
  buildTempleBrowserEntryHintCookie,
  buildTempleSessionCookie,
} from '@/lib/sessionCookie';
import {
  consumeTelegramBrowserEntry,
  readTelegramBrowserProfile,
  telegramDisplayName,
  type ConsumeBrowserEntryFailure,
} from '@/lib/tg/browserEntry.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TOKEN_LENGTH = 512;

function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

function isFormRequest(request: Request): boolean {
  const contentType = request.headers.get('content-type') || '';

  return contentType.includes('application/x-www-form-urlencoded');
}

async function readToken(request: Request, form: boolean): Promise<string> {
  if (form) {
    const text = await request.text().catch(() => '');
    const token = new URLSearchParams(text).get('token') || '';

    return token.trim();
  }

  const body = await request.json().catch(() => ({}));
  const token =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as { token?: unknown }).token
      : null;

  return typeof token === 'string' ? token.trim() : '';
}

function failureStatus(reason: ConsumeBrowserEntryFailure): number {
  return reason === 'store_error' || reason === 'missing_secret' ? 503 : 401;
}

function failureResponse(
  request: Request,
  form: boolean,
  reason: ConsumeBrowserEntryFailure
): NextResponse {
  const status = failureStatus(reason);

  if (form) {
    const location = new URL('/tg/enter', request.url);
    location.searchParams.set(
      'error',
      status === 503 ? 'unavailable' : 'invalid'
    );

    return new NextResponse(null, {
      status: 303,
      headers: {
        Location: `${location.pathname}${location.search}`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.json(
    {
      ok: false,
      error:
        status === 503
          ? 'Entrance is temporarily unavailable.'
          : 'This entrance link is invalid or has expired.',
    },
    {
      status,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}

/**
 * Exchanges a one-time bot-issued Telegram browser token for the existing,
 * compatible `temple_session` HttpOnly cookie.
 *
 * The route never accepts a Telegram id, username or display name from the
 * body. A signed token is required and its nonce must be unconsumed and not
 * expired before the cookie is minted.
 */
export async function POST(request: Request) {
  const limited = checkRateLimit(getClientIp(request), {
    interval: 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'tg-session',
  });

  if (limited) return limited;

  const form = isFormRequest(request);
  const token = await readToken(request, form);

  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return failureResponse(request, form, 'malformed');
  }

  const supabaseAdmin = serverClient();

  if (!supabaseAdmin) {
    console.error('[tg/session] Missing server configuration');
    return failureResponse(request, form, 'store_error');
  }

  const consumed = await consumeTelegramBrowserEntry(supabaseAdmin, token);

  if (!consumed.ok) {
    console.warn('[tg/session] Entrance rejected:', consumed.reason);
    return failureResponse(request, form, consumed.reason);
  }

  const profile = await readTelegramBrowserProfile(
    supabaseAdmin,
    consumed.telegramId
  );
  const displayName =
    profile?.displayName ||
    telegramDisplayName(consumed.telegramId, null, null);

  let sessionToken: string;

  try {
    sessionToken = signSession({
      userId: consumed.telegramId,
      displayName,
    });
  } catch (error) {
    console.error(
      '[tg/session] Session signing is unavailable:',
      error instanceof Error ? error.message : 'unknown error'
    );
    return failureResponse(request, form, 'store_error');
  }

  const redirect = `/you/tg-${consumed.telegramId}`;
  const response = form
    ? new NextResponse(null, {
        status: 303,
        headers: {
          Location: redirect,
          'Cache-Control': 'no-store',
        },
      })
    : NextResponse.json(
        {
          ok: true,
          userId: consumed.telegramId,
          displayName,
          redirect,
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        }
      );

  response.headers.append('Set-Cookie', buildTempleSessionCookie(sessionToken));
  response.headers.append(
    'Set-Cookie',
    buildTempleBrowserEntryHintCookie()
  );

  return response;
}
