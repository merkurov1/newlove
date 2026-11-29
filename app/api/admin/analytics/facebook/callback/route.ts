import { timingSafeEqual } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient, requireAdminFromRequest } from '@/lib/serverAuth';
import {
  facebookPageAllowsPublishing,
  fetchFacebookPermissions,
  exchangeFacebookCode,
  exchangeFacebookLongLivedToken,
  FACEBOOK_OAUTH_PENDING_COOKIE,
  FACEBOOK_OAUTH_PENDING_MAX_AGE_SECONDS,
  FACEBOOK_OAUTH_STATE_COOKIE,
  FACEBOOK_OAUTH_STATE_MAX_AGE_MS,
  getFacebookOAuthConfig,
  listFacebookPages,
  missingFacebookScopes,
  sealFacebookPendingSelection,
  verifyFacebookOAuthState,
  verifyFacebookPage,
} from '@/lib/meta/facebookOAuth';
import { saveFacebookPageConnection } from '@/lib/meta/facebookConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RETURN_PATH = '/admin/pierrot/analytics';

function stateMatches(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (!leftBuffer.length || leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function redirectToAdmin(
  request: NextRequest,
  params: Record<string, string | undefined>,
  options: { clearPending?: boolean } = { clearPending: true }
): NextResponse {
  const url = new URL(RETURN_PATH, request.url);

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  const response = NextResponse.redirect(url);

  response.cookies.set({
    name: FACEBOOK_OAUTH_STATE_COOKIE,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/admin/analytics/facebook',
    maxAge: 0,
  });

  if (options.clearPending) {
    response.cookies.set({
      name: FACEBOOK_OAUTH_PENDING_COOKIE,
      value: '',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }

  response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  response.headers.set('Referrer-Policy', 'no-referrer');

  return response;
}

function failureReason(code: string): string {
  switch (code) {
    case 'token_invalid':
    case 'token_expired':
    case 'invalid_grant':
      return 'needs_reauthorization';
    case 'redirect_uri_mismatch':
    case 'invalid_client':
    case 'rate_limited':
    case 'timeout':
    case 'network_error':
    case 'upstream_error':
      return code;
    case 'missing_permissions':
    case 'insufficient_permissions':
      return 'missing_permissions';
    case 'permissions_unavailable':
      return 'permissions_unavailable';
    case 'page_discovery_failed':
      return 'page_discovery_failed';
    case 'page_not_found':
      return 'page_not_found';
    case 'page_permission_missing':
      return 'page_permission_missing';
    default:
      return 'exchange_failed';
  }
}

/**
 * Facebook OAuth callback.
 *
 * The request is a normal top-level browser navigation, so the existing admin
 * cookie session is required. Every error path redirects to the protected
 * analytics workspace and never exposes the code, app secret or tokens.
 */
export async function GET(request: NextRequest) {
  let user;

  try {
    user = await requireAdminFromRequest(request);
  } catch {
    return NextResponse.redirect(new URL('/403', request.url));
  }

  const config = getFacebookOAuthConfig();
  const url = new URL(request.url);

  if (!config.configured || !config.appId || !config.appSecret) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'not_configured',
      missing: config.missing.join(','),
    });
  }

  const state = url.searchParams.get('state');
  const cookieState = request.cookies.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value;

  if (!state || !cookieState || !stateMatches(state, cookieState)) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'invalid_state',
    });
  }

  const verified = verifyFacebookOAuthState(state, {
    secret: config.appSecret,
    maxAgeMs: FACEBOOK_OAUTH_STATE_MAX_AGE_MS,
  });

  if (!verified.ok || verified.uid !== user.id || verified.redirectUri !== config.redirectUri) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: verified.ok
        ? 'invalid_state'
        : verified.reason === 'expired'
          ? 'expired_state'
          : 'invalid_state',
    });
  }

  const denied =
    url.searchParams.get('error') || url.searchParams.get('error_reason') === 'user_denied';

  if (denied) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'user_denied',
    });
  }

  const code = url.searchParams.get('code')?.replace(/#_$/u, '').trim();

  if (!code) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'missing_code',
    });
  }

  const shortToken = await exchangeFacebookCode({
    config,
    code,
    redirectUri: verified.redirectUri,
  });

  if (!shortToken.ok) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: failureReason(shortToken.errorCode),
    });
  }

  const longToken = await exchangeFacebookLongLivedToken({
    config,
    shortLivedToken: shortToken.accessToken,
  });

  if (!longToken.ok) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: failureReason(longToken.errorCode),
    });
  }

  const permissionsResult = await fetchFacebookPermissions({
    userAccessToken: longToken.accessToken,
    version: config.version,
  });

  if (!permissionsResult.ok) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: failureReason(permissionsResult.errorCode),
    });
  }

  const missingScopes = missingFacebookScopes(permissionsResult.permissions);
  if (missingScopes.length > 0) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'missing_permissions',
      missing: missingScopes.join(','),
    });
  }

  const pagesResult = await listFacebookPages({
    userAccessToken: longToken.accessToken,
    version: config.version,
  });

  if (!pagesResult.ok) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: failureReason(pagesResult.errorCode),
    });
  }

  if (pagesResult.pages.length === 0) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'no_pages',
    });
  }

  if (pagesResult.pages.length === 1) {
    const page = pagesResult.pages[0];

    if (!facebookPageAllowsPublishing(page)) {
      return redirectToAdmin(request, {
        facebook: 'error',
        reason: 'page_permission_missing',
      });
    }

    const verification = await verifyFacebookPage({
      pageId: page.id,
      pageAccessToken: page.accessToken,
      version: config.version,
    });

    if (!verification.ok) {
      return redirectToAdmin(request, {
        facebook: 'error',
        reason: failureReason(verification.errorCode),
      });
    }

    try {
      const store = getServerSupabaseClient({ useServiceRole: true });
      await saveFacebookPageConnection(store, {
        pageId: page.id,
        pageName: verification.name ?? page.name,
        pageLink: verification.link ?? page.link,
        pageTasks: page.tasks,
        accessToken: page.accessToken,
        scopes: config.scopes,
        permissions: permissionsResult.permissions,
        connectedBy: user.id,
      });
    } catch {
      // Never log the token or database payload.
      console.error('[facebook-oauth] Could not persist the Page connection.');
      return redirectToAdmin(request, {
        facebook: 'error',
        reason: 'storage_failed',
      });
    }

    return redirectToAdmin(
      request,
      {
        facebook: 'connected',
        page: page.name,
      },
      { clearPending: true }
    );
  }

  let pendingValue: string;

  try {
    pendingValue = sealFacebookPendingSelection({
      v: 1,
      uid: user.id,
      exp: Date.now() + FACEBOOK_OAUTH_PENDING_MAX_AGE_SECONDS * 1000,
      userAccessToken: longToken.accessToken,
      pages: pagesResult.pages.map((page) => ({
        id: page.id,
        name: page.name,
        link: page.link,
      })),
      scopes: config.scopes,
      permissions: permissionsResult.permissions,
      truncated: pagesResult.truncated,
    });
  } catch {
    console.error('[facebook-oauth] Could not protect the pending Page selection.');
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'storage_failed',
    });
  }

  const response = redirectToAdmin(
    request,
    {
      facebook: 'select',
      pages: String(pagesResult.pages.length),
    },
    { clearPending: false }
  );

  response.cookies.set({
    name: FACEBOOK_OAUTH_PENDING_COOKIE,
    value: pendingValue,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: FACEBOOK_OAUTH_PENDING_MAX_AGE_SECONDS,
  });

  return response;
}
