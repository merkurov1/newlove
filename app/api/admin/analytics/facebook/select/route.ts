import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient, requireAdminFromRequest } from '@/lib/serverAuth';
import {
  facebookPageAllowsPublishing,
  FACEBOOK_OAUTH_PENDING_COOKIE,
  getFacebookOAuthConfig,
  listFacebookPages,
  openFacebookPendingSelection,
  verifyFacebookPage,
} from '@/lib/meta/facebookOAuth';
import { saveFacebookPageConnection } from '@/lib/meta/facebookConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RETURN_PATH = '/admin/pierrot/analytics';

function redirectToAdmin(
  request: NextRequest,
  params: Record<string, string | undefined>,
  options: { clearPending?: boolean } = {}
): NextResponse {
  const url = new URL(RETURN_PATH, request.url);

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  const response = NextResponse.redirect(url);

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
    case 'insufficient_permissions':
      return 'missing_permissions';
    case 'page_not_found':
      return 'page_not_found';
    default:
      return 'page_discovery_failed';
  }
}

/**
 * Owner-only completion of the multi-Page OAuth flow.
 *
 * The browser sends only the selected numeric Page ID. The user token remains
 * inside the sealed HttpOnly pending cookie; the Page Access Token is fetched
 * again from Graph API, verified, sealed and saved before success is reported.
 */
export async function POST(request: NextRequest) {
  let user;

  try {
    user = await requireAdminFromRequest(request);
  } catch {
    return NextResponse.redirect(new URL('/403', request.url));
  }

  const config = getFacebookOAuthConfig();
  if (!config.configured) {
    return redirectToAdmin(
      request,
      {
        facebook: 'error',
        reason: 'not_configured',
        missing: config.missing.join(','),
      },
      { clearPending: true }
    );
  }

  const form = await request.formData().catch(() => null);
  const url = new URL(request.url);
  const action = String(form?.get('action') ?? url.searchParams.get('action') ?? '').trim();

  if (action === 'cancel') {
    return redirectToAdmin(request, { facebook: 'cancelled' }, { clearPending: true });
  }

  const pageId = String(
    form?.get('page_id') ?? form?.get('page_id_manual') ?? url.searchParams.get('page_id') ?? ''
  ).trim();

  if (!/^\d+$/.test(pageId)) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'invalid_page',
    });
  }

  const pending = openFacebookPendingSelection(
    request.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value
  );

  if (!pending || pending.uid !== user.id) {
    return redirectToAdmin(
      request,
      {
        facebook: 'error',
        reason: 'pending_expired',
      },
      { clearPending: true }
    );
  }

  if (
    pending.pages.length > 0 &&
    !pending.truncated &&
    !pending.pages.some((page) => page.id === pageId)
  ) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'invalid_page',
    });
  }

  const pagesResult = await listFacebookPages({
    userAccessToken: pending.userAccessToken,
    version: config.version,
  });

  if (!pagesResult.ok) {
    return redirectToAdmin(
      request,
      {
        facebook: 'error',
        reason: failureReason(pagesResult.errorCode),
      },
      {
        clearPending:
          pagesResult.errorCode === 'token_invalid' || pagesResult.errorCode === 'token_expired',
      }
    );
  }

  const selected = pagesResult.pages.find((page) => page.id === pageId);

  if (!selected) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'page_not_found',
    });
  }

  if (!facebookPageAllowsPublishing(selected)) {
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'page_permission_missing',
    });
  }

  const verification = await verifyFacebookPage({
    pageId: selected.id,
    pageAccessToken: selected.accessToken,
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
      pageId: selected.id,
      pageName: verification.name ?? selected.name,
      pageLink: verification.link ?? selected.link,
      pageTasks: selected.tasks,
      accessToken: selected.accessToken,
      scopes: pending.scopes.length > 0 ? pending.scopes : config.scopes,
      permissions: pending.permissions,
      connectedBy: user.id,
    });
  } catch {
    console.error('[facebook-oauth] Could not persist the selected Page connection.');
    return redirectToAdmin(request, {
      facebook: 'error',
      reason: 'storage_failed',
    });
  }

  return redirectToAdmin(
    request,
    {
      facebook: 'connected',
      page: selected.name,
    },
    { clearPending: true }
  );
}
