/**
 * Facebook Page OAuth helpers.
 *
 * Official Meta Login + Graph API only:
 * - Login dialog: https://www.facebook.com/{version}/dialog/oauth
 * - Code exchange: POST https://graph.facebook.com/{version}/oauth/access_token
 * - Long-lived user token: POST https://graph.facebook.com/{version}/oauth/access_token
 * - Page discovery: GET https://graph.facebook.com/{version}/me/accounts
 *
 * Security rules:
 * - The app secret, authorization code, user token and Page token are never
 *   placed in a URL, redirect, client prop, audit event or log.
 * - OAuth state is signed, expiring and bound to a one-time HttpOnly cookie.
 * - The pending multi-Page selection is sealed with the existing server-side
 *   AES-256-GCM analytics token key and stored only in an HttpOnly cookie.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { openSecret, sealSecret } from '@/lib/analytics/website/tokenCrypto';

import { isTimeoutError, metaErrorCode, readRecord, readString, sanitizeMetaError } from './http';

export const FACEBOOK_OAUTH_DEFAULT_VERSION = 'v26.0';
export const FACEBOOK_OAUTH_STATE_COOKIE = 'pierrot_facebook_oauth_state';
export const FACEBOOK_OAUTH_PENDING_COOKIE = 'pierrot_facebook_oauth_pending';
export const FACEBOOK_OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;
export const FACEBOOK_OAUTH_PENDING_MAX_AGE_SECONDS = 10 * 60;
export const FACEBOOK_OAUTH_CALLBACK_PATH = '/api/admin/analytics/facebook/callback';

/**
 * Least-privilege Page scopes:
 * - pages_show_list: discover Pages the owner can manage.
 * - pages_read_engagement: read the selected Page identity.
 * - pages_manage_posts: publish posts/photos to the selected Page.
 *
 * `business_management` is deliberately not requested. Pages reachable through
 * a Business Manager still appear in /me/accounts when the owner has a Page
 * role, and asking for broader Business permissions would exceed the task.
 */
export const FACEBOOK_OAUTH_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
] as const;

const OAUTH_TIMEOUT_MS = 15_000;
const STATE_FUTURE_TOLERANCE_MS = 60_000;
const MAX_URL_SAFE_COOKIE_BYTES = 3_800;
const DEFAULT_SITE_URL = 'https://www.merkurov.love';

type Environment = Record<string, string | undefined>;

function envValue(env: Environment, name: string): string {
  return (env[name] || '').trim();
}

export function normalizeFacebookGraphVersion(value: string | undefined): string {
  const version = (value || '').trim();
  return /^v\d+\.\d+$/.test(version) ? version : FACEBOOK_OAUTH_DEFAULT_VERSION;
}

function siteBaseUrl(env: Environment): string {
  const base =
    envValue(env, 'NEXT_PUBLIC_SITE_URL') ||
    envValue(env, 'NEXT_PUBLIC_BASE_URL') ||
    envValue(env, 'NEXT_PUBLIC_APP_URL') ||
    DEFAULT_SITE_URL;

  return base.replace(/\/+$/, '');
}

export type FacebookOAuthConfig = {
  appId: string | null;
  appSecret: string | null;
  redirectUri: string;
  version: string;
  scopes: string[];
  configured: boolean;
  missing: string[];
};

export function getFacebookOAuthConfig(env: Environment = process.env): FacebookOAuthConfig {
  const appId = readString(env.META_FACEBOOK_APP_ID);
  const appSecret = readString(env.META_FACEBOOK_APP_SECRET);
  const version = normalizeFacebookGraphVersion(env.META_GRAPH_API_VERSION);
  const redirectUri =
    readString(env.META_FACEBOOK_REDIRECT_URI) ||
    `${siteBaseUrl(env)}${FACEBOOK_OAUTH_CALLBACK_PATH}`;

  const missing: string[] = [];
  if (!appId) missing.push('META_FACEBOOK_APP_ID');
  if (!appSecret) missing.push('META_FACEBOOK_APP_SECRET');

  return {
    appId,
    appSecret,
    redirectUri,
    version,
    scopes: [...FACEBOOK_OAUTH_SCOPES],
    configured: missing.length === 0,
    missing,
  };
}

function hmacState(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (!leftBuffer.length || leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export type FacebookOAuthStateResult =
  | { ok: true; uid: string; redirectUri: string; issuedAt: number }
  | { ok: false; reason: 'invalid' | 'expired' };

export function createFacebookOAuthState(input: {
  secret: string;
  uid: string;
  redirectUri: string;
  now?: number;
}): string {
  const payload = {
    v: 1,
    n: randomBytes(32).toString('base64url'),
    iat: input.now ?? Date.now(),
    uid: input.uid,
    redirectUri: input.redirectUri,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');

  return `${encoded}.${hmacState(input.secret, encoded)}`;
}

export function verifyFacebookOAuthState(
  state: string,
  input: {
    secret: string;
    now?: number;
    maxAgeMs?: number;
  }
): FacebookOAuthStateResult {
  const parts = state.split('.');

  if (parts.length !== 2) return { ok: false, reason: 'invalid' };

  const [encoded, signature] = parts;
  const expected = hmacState(input.secret, encoded);

  if (!constantTimeEqual(signature, expected)) {
    return { ok: false, reason: 'invalid' };
  }

  let payload: Record<string, unknown>;

  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  const issuedAt = payload.iat;
  const uid = readString(payload.uid);
  const redirectUri = readString(payload.redirectUri);

  if (
    payload.v !== 1 ||
    typeof issuedAt !== 'number' ||
    !Number.isFinite(issuedAt) ||
    !uid ||
    !redirectUri
  ) {
    return { ok: false, reason: 'invalid' };
  }

  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, reason: 'invalid' };
    }
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  const now = input.now ?? Date.now();
  const maxAge = input.maxAgeMs ?? FACEBOOK_OAUTH_STATE_MAX_AGE_MS;

  if (issuedAt > now + STATE_FUTURE_TOLERANCE_MS) {
    return { ok: false, reason: 'invalid' };
  }

  if (now - issuedAt > maxAge) {
    return { ok: false, reason: 'expired' };
  }

  return { ok: true, uid, redirectUri, issuedAt };
}

export function buildFacebookAuthorizationUrl(input: {
  appId: string;
  redirectUri: string;
  state: string;
  version?: string;
  scopes?: readonly string[];
}): string {
  const version = normalizeFacebookGraphVersion(input.version);
  const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);

  url.searchParams.set('client_id', input.appId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('state', input.state);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', (input.scopes ?? FACEBOOK_OAUTH_SCOPES).join(','));
  // The owner explicitly clicks Connect/Reconnect, so asking again for a
  // previously declined Page permission is the intended behaviour.
  url.searchParams.set('auth_type', 'rerequest');

  return url.toString();
}

export type FacebookFailure = {
  ok: false;
  error: string;
  errorCode: string;
};

export type FacebookPermission = {
  permission: string;
  status: string;
};

export type FacebookPageAccount = {
  id: string;
  name: string;
  accessToken: string;
  link: string | null;
  tasks: string[];
};

function graphUrl(version: string, path: string): string {
  return `https://graph.facebook.com/${normalizeFacebookGraphVersion(version)}/${path.replace(
    /^\/+/,
    ''
  )}`;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function readErrorDescription(payload: unknown): string | null {
  const root = readRecord(payload);
  if (!root) return null;

  const rawError = root.error;
  const errorRecord = readRecord(rawError);

  return (
    readString(errorRecord?.message) ??
    readString(root.error_description) ??
    readString(root.message) ??
    (typeof rawError === 'string' ? rawError : null)
  );
}

function redactOAuthError(
  payload: unknown,
  fallback: string,
  secrets: Array<string | null | undefined>
): string {
  let message = readErrorDescription(payload) ?? fallback;

  message = sanitizeMetaError(message, secrets[0]);

  for (const secret of secrets) {
    if (secret) message = message.split(secret).join('[redacted]');
  }

  return message.slice(0, 300);
}

function oauthErrorCode(payload: unknown, status: number): string {
  const root = readRecord(payload);
  const rawError = root?.error;
  const errorRecord = readRecord(rawError);
  const rawCode =
    (typeof rawError === 'string' ? rawError : null) ??
    readString(errorRecord?.type) ??
    (typeof errorRecord?.code === 'string' ? errorRecord.code : null);

  const normalized = (rawCode || '').toLowerCase();

  if (normalized.includes('redirect_uri')) return 'redirect_uri_mismatch';
  if (normalized.includes('invalid_client')) return 'invalid_client';
  if (normalized.includes('invalid_grant') || normalized.includes('code')) {
    return 'invalid_grant';
  }
  if (errorRecord?.code === 190) return 'token_invalid';
  if (status === 401) return 'invalid_client';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'upstream_error';

  return 'token_exchange_failed';
}

function readExpiresIn(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

export async function exchangeFacebookCode(input: {
  config: FacebookOAuthConfig;
  code: string;
  redirectUri: string;
  fetch?: typeof fetch;
}): Promise<
  { ok: true; accessToken: string; tokenType: string; expiresIn: number | null } | FacebookFailure
> {
  if (!input.config.configured || !input.config.appId || !input.config.appSecret) {
    return { ok: false, error: 'Facebook OAuth is not configured.', errorCode: 'not_configured' };
  }

  if (!input.code.trim()) {
    return { ok: false, error: 'Authorization code is missing.', errorCode: 'missing_code' };
  }

  const fetcher = input.fetch ?? fetch;
  const body = new URLSearchParams({
    client_id: input.config.appId,
    client_secret: input.config.appSecret,
    redirect_uri: input.redirectUri,
    code: input.code,
  });

  try {
    const response = await fetcher(graphUrl(input.config.version, 'oauth/access_token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    const payload = await readJson(response);

    if (!response.ok) {
      return {
        ok: false,
        error: redactOAuthError(
          payload,
          `Facebook authorization exchange returned HTTP ${response.status}.`,
          [input.config.appSecret, input.code]
        ),
        errorCode: oauthErrorCode(payload, response.status),
      };
    }

    const root = readRecord(payload);
    const accessToken = readString(root?.access_token);

    if (!accessToken) {
      return {
        ok: false,
        error: 'Facebook did not return an access token.',
        errorCode: 'token_exchange_failed',
      };
    }

    return {
      ok: true,
      accessToken,
      tokenType: readString(root?.token_type) ?? 'bearer',
      expiresIn: readExpiresIn(root?.expires_in),
    };
  } catch (error) {
    return {
      ok: false,
      error: isTimeoutError(error)
        ? 'Facebook authorization exchange timed out.'
        : redactOAuthError(error, 'Facebook authorization exchange failed.', [
            input.config.appSecret,
            input.code,
          ]),
      errorCode: isTimeoutError(error) ? 'timeout' : 'network_error',
    };
  }
}

export async function exchangeFacebookLongLivedToken(input: {
  config: FacebookOAuthConfig;
  shortLivedToken: string;
  fetch?: typeof fetch;
}): Promise<
  { ok: true; accessToken: string; tokenType: string; expiresIn: number | null } | FacebookFailure
> {
  if (!input.config.configured || !input.config.appId || !input.config.appSecret) {
    return { ok: false, error: 'Facebook OAuth is not configured.', errorCode: 'not_configured' };
  }

  if (!input.shortLivedToken.trim()) {
    return {
      ok: false,
      error: 'Short-lived Facebook token is missing.',
      errorCode: 'missing_token',
    };
  }

  const fetcher = input.fetch ?? fetch;
  const body = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: input.config.appId,
    client_secret: input.config.appSecret,
    fb_exchange_token: input.shortLivedToken,
  });

  try {
    const response = await fetcher(graphUrl(input.config.version, 'oauth/access_token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    const payload = await readJson(response);

    if (!response.ok) {
      return {
        ok: false,
        error: redactOAuthError(
          payload,
          `Facebook long-lived token exchange returned HTTP ${response.status}.`,
          [input.config.appSecret, input.shortLivedToken]
        ),
        errorCode: oauthErrorCode(payload, response.status),
      };
    }

    const root = readRecord(payload);
    const accessToken = readString(root?.access_token);

    if (!accessToken) {
      return {
        ok: false,
        error: 'Facebook did not return a long-lived access token.',
        errorCode: 'token_exchange_failed',
      };
    }

    return {
      ok: true,
      accessToken,
      tokenType: readString(root?.token_type) ?? 'bearer',
      expiresIn: readExpiresIn(root?.expires_in),
    };
  } catch (error) {
    return {
      ok: false,
      error: isTimeoutError(error)
        ? 'Facebook long-lived token exchange timed out.'
        : redactOAuthError(error, 'Facebook long-lived token exchange failed.', [
            input.config.appSecret,
            input.shortLivedToken,
          ]),
      errorCode: isTimeoutError(error) ? 'timeout' : 'network_error',
    };
  }
}

export async function fetchFacebookPermissions(input: {
  userAccessToken: string;
  version?: string;
  fetch?: typeof fetch;
}): Promise<{ ok: true; permissions: FacebookPermission[] } | FacebookFailure> {
  const fetcher = input.fetch ?? fetch;

  try {
    const response = await fetcher(graphUrl(input.version ?? 'v26.0', 'me/permissions'), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${input.userAccessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    const payload = await readJson(response);

    if (!response.ok) {
      const code = metaErrorCode(payload, response.status);

      return {
        ok: false,
        error: redactOAuthError(payload, 'Could not read Facebook permissions.', [
          input.userAccessToken,
        ]),
        errorCode:
          code === 'token_invalid' || code === 'token_expired' ? code : 'permissions_unavailable',
      };
    }

    const root = readRecord(payload);
    const data = Array.isArray(root?.data) ? root.data : [];
    const permissions: FacebookPermission[] = [];

    for (const entry of data) {
      const record = readRecord(entry);
      const permission = readString(record?.permission);
      const status = readString(record?.status);

      if (permission && status) permissions.push({ permission, status });
    }

    return { ok: true, permissions };
  } catch (error) {
    return {
      ok: false,
      error: isTimeoutError(error)
        ? 'Facebook permissions request timed out.'
        : redactOAuthError(error, 'Could not read Facebook permissions.', [input.userAccessToken]),
      errorCode: isTimeoutError(error) ? 'timeout' : 'network_error',
    };
  }
}

export function missingFacebookScopes(
  permissions: FacebookPermission[],
  required: readonly string[] = FACEBOOK_OAUTH_SCOPES
): string[] {
  const granted = new Set(
    permissions
      .filter((entry) => entry.status.toLowerCase() === 'granted')
      .map((entry) => entry.permission)
  );

  return required.filter((scope) => !granted.has(scope));
}

export async function listFacebookPages(input: {
  userAccessToken: string;
  version?: string;
  fetch?: typeof fetch;
  limit?: number;
}): Promise<{ ok: true; pages: FacebookPageAccount[]; truncated: boolean } | FacebookFailure> {
  const fetcher = input.fetch ?? fetch;
  const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
  const url = new URL(graphUrl(input.version ?? 'v26.0', 'me/accounts'));

  url.searchParams.set('fields', 'id,name,access_token,tasks,link');
  url.searchParams.set('limit', String(limit));

  try {
    const response = await fetcher(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${input.userAccessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    const payload = await readJson(response);

    if (!response.ok) {
      const code = metaErrorCode(payload, response.status);

      return {
        ok: false,
        error: redactOAuthError(payload, 'Could not read Facebook Pages.', [input.userAccessToken]),
        errorCode: code === 'api_error' ? 'page_discovery_failed' : code,
      };
    }

    const root = readRecord(payload);
    const data = Array.isArray(root?.data) ? root.data : [];
    const pages: FacebookPageAccount[] = [];

    for (const entry of data) {
      const record = readRecord(entry);
      const id = readString(record?.id);
      const name = readString(record?.name);
      const accessToken = readString(record?.access_token);

      // A Page without a Page Access Token cannot be used for publishing.
      if (!id || !name || !accessToken) continue;

      pages.push({
        id,
        name,
        accessToken,
        link: readString(record?.link),
        tasks: Array.isArray(record?.tasks)
          ? record.tasks.filter((task): task is string => typeof task === 'string')
          : [],
      });
    }

    return {
      ok: true,
      pages,
      truncated: Boolean(readRecord(root?.paging)?.next) || data.length >= limit,
    };
  } catch (error) {
    return {
      ok: false,
      error: isTimeoutError(error)
        ? 'Facebook Page discovery timed out.'
        : redactOAuthError(error, 'Could not read Facebook Pages.', [input.userAccessToken]),
      errorCode: isTimeoutError(error) ? 'timeout' : 'network_error',
    };
  }
}

export async function verifyFacebookPage(input: {
  pageId: string;
  pageAccessToken: string;
  version?: string;
  fetch?: typeof fetch;
}): Promise<{ ok: true; id: string; name: string | null; link: string | null } | FacebookFailure> {
  if (!/^\d+$/.test(input.pageId)) {
    return { ok: false, error: 'Facebook Page ID is invalid.', errorCode: 'invalid_page' };
  }

  const fetcher = input.fetch ?? fetch;

  try {
    const response = await fetcher(
      graphUrl(input.version ?? 'v26.0', `${encodeURIComponent(input.pageId)}?fields=id,name,link`),
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${input.pageAccessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      }
    );
    const payload = await readJson(response);

    if (!response.ok) {
      return {
        ok: false,
        error: redactOAuthError(payload, 'Could not verify the Facebook Page.', [
          input.pageAccessToken,
        ]),
        errorCode: metaErrorCode(payload, response.status),
      };
    }

    const root = readRecord(payload);
    const id = readString(root?.id);

    if (!id) {
      return {
        ok: false,
        error: 'Facebook did not return the Page identity.',
        errorCode: 'page_verification_failed',
      };
    }

    return {
      ok: true,
      id,
      name: readString(root?.name),
      link: readString(root?.link),
    };
  } catch (error) {
    return {
      ok: false,
      error: isTimeoutError(error)
        ? 'Facebook Page verification timed out.'
        : redactOAuthError(error, 'Could not verify the Facebook Page.', [input.pageAccessToken]),
      errorCode: isTimeoutError(error) ? 'timeout' : 'network_error',
    };
  }
}

export function facebookPageAllowsPublishing(page: Pick<FacebookPageAccount, 'tasks'>): boolean {
  if (page.tasks.length === 0) return true;

  const publishTasks = new Set(['CREATE_CONTENT', 'MANAGE', 'PROFILE_PLUS_CREATE_CONTENT']);

  return page.tasks.some((task) => publishTasks.has(task));
}

export type FacebookPendingPage = {
  id: string;
  name: string;
  link: string | null;
};

export type FacebookPendingSelection = {
  v: 1;
  uid: string;
  exp: number;
  userAccessToken: string;
  pages: FacebookPendingPage[];
  scopes: string[];
  permissions: FacebookPermission[];
  truncated: boolean;
};

function encodePendingValue(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decodePendingValue(value: string): string | null {
  try {
    return Buffer.from(value, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Seal the short-lived pending selection with the same server key used for
 * persisted analytics tokens. Only an HttpOnly cookie receives this value; it
 * is never returned to a client component or written to the database.
 *
 * The Page list is compacted until the encoded cookie fits comfortably under
 * the common 4 KB browser limit. If it is truncated, the selection page still
 * accepts a manually entered numeric Page ID and re-discovers the Page from
 * Meta before saving it.
 */
export function sealFacebookPendingSelection(payload: FacebookPendingSelection): string {
  let pages = payload.pages.slice(0, 100);
  let truncated = payload.truncated || pages.length < payload.pages.length;

  for (;;) {
    const candidate: FacebookPendingSelection = {
      ...payload,
      pages,
      truncated,
    };
    const sealed = sealSecret(JSON.stringify(candidate));
    const encoded = encodePendingValue(JSON.stringify(sealed));

    if (encoded.length <= MAX_URL_SAFE_COOKIE_BYTES || pages.length <= 1) {
      return encoded;
    }

    pages = pages.slice(0, Math.max(1, Math.floor(pages.length / 2)));
    truncated = true;
  }
}

export function openFacebookPendingSelection(
  value: string | null | undefined,
  now: number = Date.now()
): FacebookPendingSelection | null {
  if (!value) return null;

  try {
    const sealedJson = decodePendingValue(value);
    if (!sealedJson) return null;

    const sealed = JSON.parse(sealedJson) as {
      ciphertext?: string;
      iv?: string;
      tag?: string;
      keyVersion?: string;
    };
    const plaintext = openSecret(sealed);
    if (!plaintext) return null;

    const payload = JSON.parse(plaintext) as Record<string, unknown>;
    const uid = readString(payload.uid);
    const userAccessToken = readString(payload.userAccessToken);
    const exp = typeof payload.exp === 'number' ? payload.exp : null;

    if (payload.v !== 1 || !uid || !userAccessToken || !exp || exp <= now) return null;

    const pages = Array.isArray(payload.pages)
      ? payload.pages
          .map((entry) => {
            const record = readRecord(entry);
            const id = readString(record?.id);
            const name = readString(record?.name);
            return id && name ? { id, name, link: readString(record?.link) } : null;
          })
          .filter((entry): entry is FacebookPendingPage => Boolean(entry))
      : [];

    const scopes = Array.isArray(payload.scopes)
      ? payload.scopes.filter((entry): entry is string => typeof entry === 'string')
      : [];

    const permissions = Array.isArray(payload.permissions)
      ? payload.permissions
          .map((entry) => {
            const record = readRecord(entry);
            const permission = readString(record?.permission);
            const status = readString(record?.status);
            return permission && status ? { permission, status } : null;
          })
          .filter((entry): entry is FacebookPermission => Boolean(entry))
      : [];

    return {
      v: 1,
      uid,
      exp,
      userAccessToken,
      pages,
      scopes,
      permissions,
      truncated: payload.truncated === true,
    };
  } catch {
    return null;
  }
}
