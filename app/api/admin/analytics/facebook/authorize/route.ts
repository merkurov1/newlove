import { NextRequest, NextResponse } from 'next/server';

import { requireAdminFromRequest } from '@/lib/serverAuth';
import {
  buildFacebookAuthorizationUrl,
  createFacebookOAuthState,
  FACEBOOK_OAUTH_PENDING_COOKIE,
  FACEBOOK_OAUTH_STATE_COOKIE,
  FACEBOOK_OAUTH_STATE_MAX_AGE_MS,
  getFacebookOAuthConfig,
} from '@/lib/meta/facebookOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RETURN_PATH = '/admin/pierrot/analytics';

function redirectToAdmin(
  request: NextRequest,
  params: Record<string, string | undefined>
): NextResponse {
  const url = new URL(RETURN_PATH, request.url);

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  const response = NextResponse.redirect(url);
  response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  response.headers.set('Referrer-Policy', 'no-referrer');

  return response;
}

/**
 * Owner-only start of the Facebook Page OAuth flow.
 *
 * The app secret never leaves the server. The state is signed with that secret
 * and bound to a one-time HttpOnly cookie, so a callback from another browser
 * or a forged state cannot complete the connection.
 */
export async function GET(request: NextRequest) {
  let user;

  try {
    user = await requireAdminFromRequest(request);
  } catch {
    return NextResponse.redirect(new URL('/403', request.url));
  }

  const config = getFacebookOAuthConfig();

  if (!config.configured || !config.appId || !config.appSecret) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'not_configured',
      missing: config.missing.join(','),
    });
  }

  let state: string;

  try {
    state = createFacebookOAuthState({
      secret: config.appSecret,
      uid: user.id,
      redirectUri: config.redirectUri,
    });
  } catch {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'oauth_start_failed',
    });
  }

  const response = NextResponse.redirect(
    buildFacebookAuthorizationUrl({
      appId: config.appId,
      redirectUri: config.redirectUri,
      state,
      version: config.version,
      scopes: config.scopes,
    })
  );

  response.cookies.set({
    name: FACEBOOK_OAUTH_STATE_COOKIE,
    value: state,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/admin/analytics/facebook',
    maxAge: Math.floor(FACEBOOK_OAUTH_STATE_MAX_AGE_MS / 1000),
  });
  // A new OAuth attempt supersedes any older pending Page selection.
  response.cookies.set({
    name: FACEBOOK_OAUTH_PENDING_COOKIE,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  response.headers.set('Referrer-Policy', 'no-referrer');

  return response;
}
