import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient, requireAdminFromRequest } from '@/lib/serverAuth';
import {
  FACEBOOK_OAUTH_SCOPES,
  normalizeFacebookGraphVersion,
  verifyFacebookPage,
} from '@/lib/meta/facebookOAuth';
import { saveFacebookPageConnection } from '@/lib/meta/facebookConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RETURN_PATH = '/admin/pierrot/analytics';

function redirect(request: NextRequest, query: string): NextResponse {
  const response = NextResponse.redirect(new URL(`${RETURN_PATH}?${query}`, request.url));
  response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

/**
 * Owner-only manual Page token entry.
 *
 * The OAuth flow needs META_FACEBOOK_APP_ID/SECRET in the deployment env.
 * When those are unavailable, the owner can paste a long-lived Page Access
 * Token (Graph API Explorer) here instead: it is verified against Graph,
 * sealed with the same AES-256-GCM helper as the OAuth grant and stored in
 * analytics_connections, which the Flow crosspost already prefers over the
 * legacy env pair. The token is never logged, echoed or put in a URL.
 */
export async function POST(request: NextRequest) {
  let admin: { id: string };
  try {
    admin = await requireAdminFromRequest(request);
  } catch {
    return NextResponse.redirect(new URL('/403', request.url));
  }

  let pageId = '';
  let accessToken = '';
  try {
    const form = await request.formData();
    pageId = String(form.get('page_id') ?? '').trim();
    accessToken = String(form.get('access_token') ?? '').trim();
  } catch {
    return redirect(request, 'facebook=error&reason=manual_token_invalid');
  }

  if (!/^\d+$/.test(pageId) || accessToken.length < 20 || accessToken.length > 2000) {
    return redirect(request, 'facebook=error&reason=manual_token_invalid');
  }

  const version = normalizeFacebookGraphVersion(process.env.META_GRAPH_API_VERSION);

  // The token must belong to the Page itself, not to a user: /me with a Page
  // token returns the Page. A user token would silently break publishing
  // once it expires, so reject it here.
  try {
    const meResponse = await fetch(
      `https://graph.facebook.com/${version}/me?fields=id,name`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      }
    );
    const me = (await meResponse.json().catch(() => null)) as { id?: unknown } | null;

    if (!meResponse.ok || String(me?.id ?? '') !== pageId) {
      return redirect(request, 'facebook=error&reason=manual_token_not_page');
    }
  } catch {
    return redirect(request, 'facebook=error&reason=manual_token_unverified');
  }

  const verification = await verifyFacebookPage({
    pageId,
    pageAccessToken: accessToken,
    version,
  });

  if (!verification.ok) {
    return redirect(request, 'facebook=error&reason=manual_token_unverified');
  }

  try {
    const store = getServerSupabaseClient({ useServiceRole: true });
    await saveFacebookPageConnection(store, {
      pageId,
      pageName: verification.name ?? 'Facebook Page',
      pageLink: verification.link,
      accessToken,
      scopes: [...FACEBOOK_OAUTH_SCOPES],
      connectedBy: admin.id,
      connectedVia: 'manual_page_token',
    });
  } catch {
    console.error('[facebook-manual-token] Could not store the Page connection.');
    return redirect(request, 'facebook=error&reason=storage_failed');
  }

  return redirect(request, 'facebook=connected');
}
