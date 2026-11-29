import { NextResponse } from 'next/server';

import { getSiteUrl } from '@/lib/analytics/website/config';
import { loadFacebookConnectionState } from '@/lib/meta/facebookConnection';
import { FACEBOOK_REQUIRED_SCOPES, readFacebookOAuthConfig } from '@/lib/meta/facebookOAuth';
import { requireAdminFromRequest } from '@/lib/serverAuth';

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
 * Owner-facing Facebook diagnostics.
 *
 * Returns configuration and connection state only. The Page token, app
 * secret, authorization code and ciphertext never leave the server.
 */
export async function GET(request: Request) {
  try {
    await requireAdminFromRequest(request);
  } catch {
    return json({ error: 'Unauthorized' }, 401);
  }

  const oauth = readFacebookOAuthConfig();
  const connection = await loadFacebookConnectionState();

  return json({
    ok: true,
    generatedAt: new Date().toISOString(),
    ownerOnly: true,
    requiredScopes: [...FACEBOOK_REQUIRED_SCOPES],
    oauth: {
      configured: oauth.configured,
      appIdConfigured: Boolean(oauth.appId),
      appSecretConfigured: Boolean(oauth.appSecret),
      missing: oauth.missing,
      graphVersion: oauth.version,
      // Safe to display: the callback URL contains no secret.
      callbackUrl: `${getSiteUrl()}/api/meta/facebook/callback`,
      connectUrl: '/api/meta/facebook/authorize',
    },
    connection: {
      connected: connection.connected,
      source: connection.source,
      status: connection.status,
      pageId: connection.pageId,
      pageName: connection.pageName,
      scopes: connection.scopes,
      connectedAt: connection.connectedAt,
      tokenExpiresAt: connection.tokenExpiresAt,
      tokenExpiryKnown: connection.tokenExpiryKnown,
      tokenExpirySource: connection.tokenExpirySource,
      metaUserId: connection.metaUserId,
      metaUserName: connection.metaUserName,
      storageAvailable: connection.storageAvailable,
      storageError: connection.storageError,
      lastErrorCode: connection.lastErrorCode,
      lastErrorMessage: connection.lastErrorMessage,
      // Explicit proof that the response carries no credential material.
      tokenPresentServerSide: connection.connected,
      tokenIncluded: false,
    },
  });
}
