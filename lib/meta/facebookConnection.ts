/**
 * Persistence and health helpers for the Facebook Page connection.
 *
 * The only credential written to the database is the Page Access Token, sealed
 * with the existing analytics AES-256-GCM helper. The user token used during
 * Page discovery lives only in the short-lived OAuth state and pending-selection
 * cookies, never in analytics_connections.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  disableConnection,
  getStoredConnection,
  markConnectionError,
  upsertConnection,
} from '@/lib/analytics/website/store';
import { openSecret, sealSecret } from '@/lib/analytics/website/tokenCrypto';

import {
  normalizeFacebookGraphVersion,
  verifyFacebookPage,
  type FacebookPermission,
} from './facebookOAuth';

assertServerOnly('lib/meta/facebookConnection');

export type FacebookConnectionStatus =
  | 'not_connected'
  | 'connected'
  | 'needs_reauthorization'
  | 'error'
  | 'disabled';

export type FacebookConnectionState = {
  status: FacebookConnectionStatus;
  connected: boolean;
  pageId: string | null;
  pageName: string | null;
  pageLink: string | null;
  scopes: string[];
  tokenStored: boolean;
  /** False when the sealed token exists but cannot be opened with any key. */
  tokenReadable?: boolean;
  connectedAt: string | null;
  lastCheckedAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastErrorAt: string | null;
};

export type FacebookPageCredentials = {
  pageId: string;
  accessToken: string;
};

export function emptyFacebookConnectionState(): FacebookConnectionState {
  return {
    status: 'not_connected',
    connected: false,
    pageId: null,
    pageName: null,
    pageLink: null,
    scopes: [],
    tokenStored: false,
    tokenReadable: false,
    connectedAt: null,
    lastCheckedAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
  };
}

function readMetaString(meta: Record<string, unknown> | null, key: string): string | null {
  const value = meta?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Defense in depth for a diagnostic that may have been written by an older
 * adapter. New writes are already sanitized before persistence, but a token
 * must never be re-rendered from historical data either.
 */
export function redactFacebookDiagnostic(message: string | null): string | null {
  if (!message) return null;

  return message
    .replace(/(access_token|fb_exchange_token|client_secret|code)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/\bEAA[A-Za-z0-9_-]{20,}\b/g, '[redacted]')
    .slice(0, 300);
}

function normalizeStatus(value: string | null | undefined): FacebookConnectionStatus {
  if (
    value === 'connected' ||
    value === 'needs_reauthorization' ||
    value === 'error' ||
    value === 'disabled'
  ) {
    return value;
  }

  return 'not_connected';
}

export async function loadFacebookConnectionState(
  store: SupabaseClient
): Promise<FacebookConnectionState> {
  const row = await getStoredConnection(store, 'facebook');
  if (!row) return emptyFacebookConnectionState();

  const meta = (row.external_meta ?? {}) as Record<string, unknown>;
  const pageId = row.external_id ?? readMetaString(meta, 'page_id');
  const tokenStored = Boolean(row.token_ciphertext && row.token_iv && row.token_tag);
  const tokenReadable =
    tokenStored &&
    Boolean(
      openSecret({
        ciphertext: row.token_ciphertext,
        iv: row.token_iv,
        tag: row.token_tag,
        keyVersion: row.token_key_version,
      })
    );
  let status = normalizeStatus(row.status);

  // A row may claim connected while its sealed credential is unreadable or was
  // removed by an interrupted operation. Never render that as a success.
  if (status === 'connected' && (!tokenReadable || !pageId)) {
    status = 'needs_reauthorization';
  }

  return {
    status,
    connected: status === 'connected',
    pageId,
    pageName: readMetaString(meta, 'page_name') ?? row.account_label,
    pageLink: readMetaString(meta, 'page_link'),
    scopes: Array.isArray(row.scopes) ? row.scopes : [],
    tokenStored,
    tokenReadable,
    connectedAt: row.connected_at,
    lastCheckedAt: readMetaString(meta, 'last_checked_at'),
    lastErrorCode: row.last_error_code,
    lastErrorMessage: redactFacebookDiagnostic(row.last_error_message),
    lastErrorAt: row.last_error_at ?? null,
  };
}

export async function loadFacebookPageCredentials(
  store: SupabaseClient
): Promise<FacebookPageCredentials | null> {
  const row = await getStoredConnection(store, 'facebook');

  if (
    !row ||
    normalizeStatus(row.status) !== 'connected' ||
    !row.external_id ||
    !row.token_ciphertext
  ) {
    return null;
  }

  const accessToken = openSecret({
    ciphertext: row.token_ciphertext,
    iv: row.token_iv,
    tag: row.token_tag,
    keyVersion: row.token_key_version,
  });

  if (!accessToken) return null;

  return {
    pageId: row.external_id,
    accessToken,
  };
}

export async function saveFacebookPageConnection(
  store: SupabaseClient,
  input: {
    pageId: string;
    pageName: string;
    pageLink?: string | null;
    pageTasks?: string[];
    accessToken: string;
    scopes: string[];
    permissions?: FacebookPermission[];
    connectedBy?: string | null;
    connectedVia?: string;
  }
): Promise<void> {
  const sealed = sealSecret(input.accessToken);
  const now = new Date().toISOString();

  await upsertConnection(store, {
    provider: 'facebook',
    status: 'connected',
    accountLabel: input.pageName,
    externalId: input.pageId,
    externalMeta: {
      page_id: input.pageId,
      page_name: input.pageName,
      page_link: input.pageLink ?? null,
      page_tasks: input.pageTasks ?? [],
      permissions: input.permissions ?? [],
      requested_scopes: input.scopes,
      connected_via: input.connectedVia ?? 'meta_oauth',
      last_checked_at: now,
    },
    scopes: input.scopes,
    sealed,
    connectedBy: input.connectedBy ?? null,
  });
}

export async function disableFacebookConnection(store: SupabaseClient): Promise<void> {
  await disableConnection(store, 'facebook');
}

/**
 * Map a safe adapter/OAuth reason code to the existing analytics_connections
 * status model. Unknown and transient codes are intentionally not written: a
 * timeout must not look like a permanently revoked token.
 */
export function facebookConnectionErrorCode(code: string | null | undefined): string | null {
  switch (code) {
    case 'token_invalid':
    case 'token_expired':
    case 'invalid_grant':
      return 'needs_reauthorization';
    case 'insufficient_permissions':
    case 'page_permission_missing':
      return 'insufficient_permissions';
    case 'page_not_found':
      return 'page_not_found';
    default:
      return null;
  }
}

export async function markFacebookConnectionFailure(
  store: SupabaseClient,
  code: string | null | undefined,
  message?: string | null
): Promise<boolean> {
  const mapped = facebookConnectionErrorCode(code);
  if (!mapped) return false;

  const safeMessage =
    message ??
    (mapped === 'needs_reauthorization'
      ? 'Facebook Page access was revoked or expired. Reconnect Facebook to continue.'
      : mapped === 'insufficient_permissions'
        ? 'Facebook did not grant the Page permission required for publishing.'
        : 'The Facebook Page is no longer available to this connection.');

  // The legacy env-token path has no analytics_connections row until OAuth is
  // completed, so a plain UPDATE recorded nothing and a dead token failed
  // silently on every Flow item (142 failures since 2026-11-03). Create the
  // row so the admin card shows needs_reauthorization and the crosspost
  // cooldown below can engage. No credential is stored here.
  const existing = await getStoredConnection(store, 'facebook');

  if (!existing) {
    await upsertConnection(store, {
      provider: 'facebook',
      status: mapped === 'needs_reauthorization' ? 'needs_reauthorization' : 'error',
      externalMeta: { connected_via: 'legacy_env_token' },
      scopes: [],
    });
  }

  await markConnectionError(store, 'facebook', mapped, safeMessage);
  return true;
}

/**
 * Circuit breaker for a revoked/expired Page token: after a recorded
 * needs_reauthorization failure, automatic crossposts skip Facebook for 24h
 * instead of failing every new Flow item. An explicit admin retry bypasses
 * the cooldown, so a freshly written token can be tested immediately.
 */
export const FACEBOOK_REAUTH_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function facebookReauthCooldownActive(
  state: Pick<FacebookConnectionState, 'status' | 'lastErrorAt'>,
  now: Date = new Date()
): boolean {
  if (state.status !== 'needs_reauthorization' || !state.lastErrorAt) {
    return false;
  }

  const failedAt = Date.parse(state.lastErrorAt);
  return Number.isFinite(failedAt) && now.getTime() - failedAt < FACEBOOK_REAUTH_COOLDOWN_MS;
}

export type FacebookConnectionCheck = {
  checked: boolean;
  tokenValid: boolean | null;
  reason: string | null;
  state: FacebookConnectionState;
};

/**
 * Verify the stored Page token against Graph API. Used by the owner-only status
 * endpoint so a revoked token is shown as `needs_reauthorization` rather than a
 * stale green state.
 */
export async function verifyFacebookConnection(
  store: SupabaseClient,
  options: {
    fetch?: typeof fetch;
    version?: string;
  } = {}
): Promise<FacebookConnectionCheck> {
  const state = await loadFacebookConnectionState(store);

  if (!state.connected || !state.pageId) {
    return { checked: false, tokenValid: null, reason: null, state };
  }

  const row = await getStoredConnection(store, 'facebook');
  const accessToken = row
    ? openSecret({
        ciphertext: row.token_ciphertext,
        iv: row.token_iv,
        tag: row.token_tag,
        keyVersion: row.token_key_version,
      })
    : null;

  if (!accessToken) {
    return {
      checked: true,
      tokenValid: false,
      reason: 'needs_reauthorization',
      state: { ...state, status: 'needs_reauthorization', connected: false },
    };
  }

  const verification = await verifyFacebookPage({
    pageId: state.pageId,
    pageAccessToken: accessToken,
    version: normalizeFacebookGraphVersion(options.version),
    fetch: options.fetch,
  });

  if (verification.ok) {
    return { checked: true, tokenValid: true, reason: null, state };
  }

  const marked = await markFacebookConnectionFailure(
    store,
    verification.errorCode,
    verification.error
  );

  if (!marked) {
    // A transient network/rate-limit error leaves the saved state untouched.
    return {
      checked: true,
      tokenValid: null,
      reason: verification.errorCode,
      state,
    };
  }

  return {
    checked: true,
    tokenValid: false,
    reason: verification.errorCode,
    state: await loadFacebookConnectionState(store),
  };
}
