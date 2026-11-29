import { NextRequest, NextResponse } from 'next/server';

import { getServerSupabaseClient, requireAdminFromRequest } from '@/lib/serverAuth';
import { FACEBOOK_OAUTH_SCOPES, getFacebookOAuthConfig } from '@/lib/meta/facebookOAuth';
import {
  emptyFacebookConnectionState,
  loadFacebookConnectionState,
  verifyFacebookConnection,
} from '@/lib/meta/facebookConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0, must-revalidate',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

/**
 * Owner-only, secret-free diagnostics for the Facebook Page connection.
 *
 * `verified` performs one Graph API read with the saved Page token. A revoked
 * token is persisted as needs_reauthorization; network errors leave the saved
 * state untouched and are reported separately.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdminFromRequest(request);
  } catch {
    return json({ error: 'Unauthorized' }, 401);
  }

  const config = getFacebookOAuthConfig();
  const url = new URL(request.url);
  const verify = url.searchParams.get('verify') !== 'false';

  let state = emptyFacebookConnectionState();
  let verification: {
    checked: boolean;
    tokenValid: boolean | null;
    reason: string | null;
  } = { checked: false, tokenValid: null, reason: null };

  try {
    const store = getServerSupabaseClient({ useServiceRole: true });
    state = await loadFacebookConnectionState(store);

    if (verify && state.connected) {
      const result = await verifyFacebookConnection(store, {
        version: config.version,
      });
      state = result.state;
      verification = {
        checked: result.checked,
        tokenValid: result.tokenValid,
        reason: result.reason,
      };
    }
  } catch {
    return json(
      {
        ok: false,
        error: 'Facebook connection diagnostics are unavailable.',
        configured: config.configured,
        missing: config.missing,
      },
      503
    );
  }

  return json({
    ok: true,
    generatedAt: new Date().toISOString(),
    configured: config.configured,
    missing: config.missing,
    redirectUri: config.redirectUri,
    requiredScopes: [...FACEBOOK_OAUTH_SCOPES],
    graphVersion: config.version,
    // These are the manual Meta Developer Console prerequisites. The app never
    // creates or changes a Meta App, its mode, or its review status.
    prerequisites: [
      'Meta Developer Console → App → Facebook Login → Settings: add the exact Valid OAuth Redirect URI shown above.',
      'App mode: Live for real Facebook accounts, or keep the owner in Testers/Developers while the app is in Development mode.',
      'Permissions pages_show_list, pages_read_engagement and pages_manage_posts must be granted. Accounts outside Testers/Developers may require Advanced Access / App Review.',
    ],
    connection: {
      status: state.status,
      connected: state.connected,
      pageId: state.pageId,
      pageName: state.pageName,
      pageLink: state.pageLink,
      scopes: state.scopes,
      tokenStored: state.tokenStored,
      tokenReadable: state.tokenReadable ?? false,
      connectedAt: state.connectedAt,
      lastCheckedAt: state.lastCheckedAt,
      lastErrorCode: state.lastErrorCode,
      lastErrorMessage: state.lastErrorMessage,
    },
    verification,
  });
}
