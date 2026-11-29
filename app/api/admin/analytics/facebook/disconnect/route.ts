import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient, requireAdminFromRequest } from '@/lib/serverAuth';
import {
  FACEBOOK_OAUTH_PENDING_COOKIE,
  FACEBOOK_OAUTH_STATE_COOKIE,
} from '@/lib/meta/facebookOAuth';
import { disableFacebookConnection } from '@/lib/meta/facebookConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RETURN_PATH = '/admin/pierrot/analytics';

function clearCookie(response: NextResponse, name: string, path = '/'): void {
  response.cookies.set({
    name,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path,
    maxAge: 0,
  });
}

/**
 * Owner-only disconnect. The sealed Page token and Page identity are removed
 * from analytics_connections; existing published Flow items are untouched.
 */
export async function POST(request: NextRequest) {
  try {
    await requireAdminFromRequest(request);
  } catch {
    return NextResponse.redirect(new URL('/403', request.url));
  }

  try {
    const store = getServerSupabaseClient({ useServiceRole: true });
    await disableFacebookConnection(store);
  } catch {
    console.error('[facebook-oauth] Could not disable the Facebook connection.');
    return NextResponse.json(
      { ok: false, error: 'Could not disconnect Facebook.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const response = NextResponse.redirect(
    new URL(`${RETURN_PATH}?facebook=disconnected`, request.url)
  );
  clearCookie(response, FACEBOOK_OAUTH_STATE_COOKIE, '/api/admin/analytics/facebook');
  clearCookie(response, FACEBOOK_OAUTH_PENDING_COOKIE);
  response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  response.headers.set('Referrer-Policy', 'no-referrer');

  return response;
}
