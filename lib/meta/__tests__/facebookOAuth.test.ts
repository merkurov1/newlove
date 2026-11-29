/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  buildFacebookAuthorizationUrl,
  createFacebookOAuthState,
  exchangeFacebookCode,
  exchangeFacebookLongLivedToken,
  FACEBOOK_OAUTH_SCOPES,
  FACEBOOK_OAUTH_STATE_MAX_AGE_MS,
  fetchFacebookPermissions,
  facebookPageAllowsPublishing,
  getFacebookOAuthConfig,
  listFacebookPages,
  missingFacebookScopes,
  openFacebookPendingSelection,
  sealFacebookPendingSelection,
  verifyFacebookOAuthState,
  verifyFacebookPage,
} from '../facebookOAuth';

const originalEnv = { ...process.env };
const originalFetch = global.fetch;

const CONFIG = {
  appId: 'facebook-app-id',
  appSecret: 'facebook-app-secret',
  redirectUri: 'https://www.merkurov.love/api/admin/analytics/facebook/callback',
  version: 'v26.0',
  scopes: [...FACEBOOK_OAUTH_SCOPES],
  configured: true,
  missing: [],
};

function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function callOf(mock: jest.Mock, index = 0): [string, RequestInit] {
  return mock.mock.calls[index] as unknown as [string, RequestInit];
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.ANALYTICS_TOKEN_ENCRYPTION_KEY = 'unit-test-encryption-key';
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env = { ...originalEnv };
  jest.clearAllMocks();
});

describe('Facebook OAuth helpers', () => {
  it('reports missing app credentials instead of pretending OAuth is configured', () => {
    expect(getFacebookOAuthConfig({})).toMatchObject({
      appId: null,
      appSecret: null,
      configured: false,
      missing: ['META_FACEBOOK_APP_ID', 'META_FACEBOOK_APP_SECRET'],
      redirectUri: 'https://www.merkurov.love/api/admin/analytics/facebook/callback',
    });

    expect(
      getFacebookOAuthConfig({
        META_FACEBOOK_APP_ID: 'id',
        META_FACEBOOK_APP_SECRET: 'secret',
        META_GRAPH_API_VERSION: 'v25.0',
      })
    ).toMatchObject({
      appId: 'id',
      appSecret: 'secret',
      configured: true,
      missing: [],
      version: 'v25.0',
    });
  });

  it('builds the official login dialog with least-privilege Page scopes', () => {
    const url = new URL(
      buildFacebookAuthorizationUrl({
        appId: 'facebook-app-id',
        redirectUri: CONFIG.redirectUri,
        state: 'signed-state',
        version: 'v26.0',
      })
    );

    expect(`${url.origin}${url.pathname}`).toBe('https://www.facebook.com/v26.0/dialog/oauth');
    expect(url.searchParams.get('client_id')).toBe('facebook-app-id');
    expect(url.searchParams.get('redirect_uri')).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get('state')).toBe('signed-state');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts'
    );
    expect(url.searchParams.get('scope')).not.toContain('business_management');
    expect(url.searchParams.get('auth_type')).toBe('rerequest');
    expect(url.toString()).not.toContain('facebook-app-secret');
  });

  it('creates a signed expiring state and rejects tampering', () => {
    const now = Date.UTC(2026, 10, 29, 12, 0, 0);
    const state = createFacebookOAuthState({
      secret: 'state-secret',
      uid: 'owner-1',
      redirectUri: CONFIG.redirectUri,
      now,
    });

    expect(verifyFacebookOAuthState(state, { secret: 'state-secret', now })).toMatchObject({
      ok: true,
      uid: 'owner-1',
      redirectUri: CONFIG.redirectUri,
    });

    expect(
      verifyFacebookOAuthState(state, {
        secret: 'state-secret',
        now: now + FACEBOOK_OAUTH_STATE_MAX_AGE_MS + 1,
      })
    ).toEqual({ ok: false, reason: 'expired' });

    expect(verifyFacebookOAuthState(state, { secret: 'wrong-secret', now })).toEqual({
      ok: false,
      reason: 'invalid',
    });

    const tampered = `${state.slice(0, -1)}${state.endsWith('a') ? 'b' : 'a'}`;
    expect(verifyFacebookOAuthState(tampered, { secret: 'state-secret', now })).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('exchanges the authorization code with secrets only in the POST body', async () => {
    const fetchMock = jest.fn(async () =>
      response({
        access_token: 'short-lived-user-token',
        token_type: 'bearer',
        expires_in: 5400,
      })
    );

    const result = await exchangeFacebookCode({
      config: CONFIG,
      code: 'authorization-code',
      redirectUri: CONFIG.redirectUri,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toMatchObject({
      ok: true,
      accessToken: 'short-lived-user-token',
      expiresIn: 5400,
    });

    const call = callOf(fetchMock);
    expect(call[0]).toBe('https://graph.facebook.com/v26.0/oauth/access_token');
    expect(call[0]).not.toContain('facebook-app-secret');
    expect(call[0]).not.toContain('authorization-code');
    expect(call[1].method).toBe('POST');

    const body = new URLSearchParams(String(call[1].body));
    expect(body.get('client_id')).toBe('facebook-app-id');
    expect(body.get('client_secret')).toBe('facebook-app-secret');
    expect(body.get('redirect_uri')).toBe(CONFIG.redirectUri);
    expect(body.get('code')).toBe('authorization-code');
  });

  it('exchanges the short-lived token for a long-lived token without URL secrets', async () => {
    const fetchMock = jest.fn(async () =>
      response({
        access_token: 'long-lived-user-token',
        token_type: 'bearer',
        expires_in: 5183944,
      })
    );

    const result = await exchangeFacebookLongLivedToken({
      config: CONFIG,
      shortLivedToken: 'short-lived-user-token',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toMatchObject({
      ok: true,
      accessToken: 'long-lived-user-token',
      expiresIn: 5183944,
    });

    const call = callOf(fetchMock);
    expect(call[0]).not.toContain('short-lived-user-token');
    expect(call[0]).not.toContain('facebook-app-secret');

    const body = new URLSearchParams(String(call[1].body));
    expect(body.get('grant_type')).toBe('fb_exchange_token');
    expect(body.get('client_id')).toBe('facebook-app-id');
    expect(body.get('client_secret')).toBe('facebook-app-secret');
    expect(body.get('fb_exchange_token')).toBe('short-lived-user-token');
  });

  it('redacts the code and app secret from exchange failures', async () => {
    const fetchMock = jest.fn(async () =>
      response(
        {
          error: {
            message: 'Bad code=authorization-code client_secret=facebook-app-secret',
            code: 100,
          },
        },
        400
      )
    );

    const result = await exchangeFacebookCode({
      config: CONFIG,
      code: 'authorization-code',
      redirectUri: CONFIG.redirectUri,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected failure');

    expect(result.error).not.toContain('authorization-code');
    expect(result.error).not.toContain('facebook-app-secret');
    expect(result.errorCode).toBe('token_exchange_failed');
  });

  it('reads granted permissions and identifies missing Page scopes', async () => {
    const fetchMock = jest.fn(async () =>
      response({
        data: [
          { permission: 'pages_show_list', status: 'granted' },
          { permission: 'pages_read_engagement', status: 'granted' },
          { permission: 'pages_manage_posts', status: 'declined' },
        ],
      })
    );

    const result = await fetchFacebookPermissions({
      userAccessToken: 'user-token',
      version: 'v26.0',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected permissions');

    expect(missingFacebookScopes(result.permissions)).toEqual(['pages_manage_posts']);

    const call = callOf(fetchMock);
    expect(call[0]).toBe('https://graph.facebook.com/v26.0/me/permissions');
    expect(call[0]).not.toContain('user-token');
    expect((call[1].headers as Record<string, string>).Authorization).toBe('Bearer user-token');
  });

  it('lists Pages with the user token in the header, never in the URL', async () => {
    const fetchMock = jest.fn(async () =>
      response({
        data: [
          {
            id: '111',
            name: 'Page One',
            access_token: 'page-token-1',
            tasks: ['CREATE_CONTENT'],
            link: 'https://www.facebook.com/page-one',
          },
          {
            id: '222',
            name: 'Page Two',
            access_token: 'page-token-2',
            tasks: ['MANAGE'],
          },
          {
            id: '333',
            name: 'Read only',
            access_token: 'page-token-3',
            tasks: ['ANALYZE'],
          },
        ],
      })
    );

    const result = await listFacebookPages({
      userAccessToken: 'user-token',
      version: 'v26.0',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected Pages');

    expect(result.pages).toHaveLength(3);
    expect(result.pages[0]).toMatchObject({
      id: '111',
      name: 'Page One',
      accessToken: 'page-token-1',
    });

    const call = callOf(fetchMock);
    expect(call[0]).toContain('https://graph.facebook.com/v26.0/me/accounts?');
    expect(call[0]).toContain('fields=id%2Cname%2Caccess_token%2Ctasks%2Clink');
    expect(call[0]).not.toContain('user-token');
    expect((call[1].headers as Record<string, string>).Authorization).toBe('Bearer user-token');

    expect(facebookPageAllowsPublishing({ tasks: ['CREATE_CONTENT'] })).toBe(true);
    expect(facebookPageAllowsPublishing({ tasks: ['MANAGE'] })).toBe(true);
    expect(facebookPageAllowsPublishing({ tasks: ['ANALYZE'] })).toBe(false);
    expect(facebookPageAllowsPublishing({ tasks: [] })).toBe(true);
  });

  it('verifies the selected Page identity without putting its token in the URL', async () => {
    const fetchMock = jest.fn(async () =>
      response({
        id: '111',
        name: 'Page One',
        link: 'https://www.facebook.com/page-one',
      })
    );

    const result = await verifyFacebookPage({
      pageId: '111',
      pageAccessToken: 'page-token-1',
      version: 'v26.0',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result).toEqual({
      ok: true,
      id: '111',
      name: 'Page One',
      link: 'https://www.facebook.com/page-one',
    });

    const call = callOf(fetchMock);
    expect(call[0]).toBe('https://graph.facebook.com/v26.0/111?fields=id,name,link');
    expect(call[0]).not.toContain('page-token-1');
    expect((call[1].headers as Record<string, string>).Authorization).toBe('Bearer page-token-1');
  });

  it('maps a revoked Page token to a safe needs-reauthorization reason', async () => {
    const fetchMock = jest.fn(async () =>
      response(
        {
          error: {
            message: 'Invalid OAuth access token page-token-1',
            code: 190,
            error_subcode: 463,
          },
        },
        400
      )
    );

    const result = await verifyFacebookPage({
      pageId: '111',
      pageAccessToken: 'page-token-1',
      version: 'v26.0',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected failure');
    expect(result.errorCode).toBe('token_expired');
    expect(result.error).not.toContain('page-token-1');
  });

  it('seals the pending multi-Page selection and rejects tampering or expiry', () => {
    const value = sealFacebookPendingSelection({
      v: 1,
      uid: 'owner-1',
      exp: Date.now() + 60_000,
      userAccessToken: 'long-lived-user-token',
      pages: [
        { id: '111', name: 'Page One', link: null },
        { id: '222', name: 'Page Two', link: null },
      ],
      scopes: [...FACEBOOK_OAUTH_SCOPES],
      permissions: [
        { permission: 'pages_show_list', status: 'granted' },
        { permission: 'pages_read_engagement', status: 'granted' },
        { permission: 'pages_manage_posts', status: 'granted' },
      ],
      truncated: false,
    });

    expect(value).not.toContain('long-lived-user-token');
    expect(openFacebookPendingSelection(value)?.pages).toHaveLength(2);

    const tampered = `${value.slice(0, -1)}${value.endsWith('a') ? 'b' : 'a'}`;
    expect(openFacebookPendingSelection(tampered)).toBeNull();
    expect(openFacebookPendingSelection(value, Date.now() + 120_000)).toBeNull();
  });

  it('compacts a very large Page list but marks it truncated', () => {
    const pages = Array.from({ length: 100 }, (_, index) => ({
      id: String(100000 + index),
      name: `Page with a deliberately long name ${index}`,
      link: null,
    }));

    const value = sealFacebookPendingSelection({
      v: 1,
      uid: 'owner-1',
      exp: Date.now() + 60_000,
      userAccessToken: 'long-lived-user-token',
      pages,
      scopes: [...FACEBOOK_OAUTH_SCOPES],
      permissions: [],
      truncated: false,
    });

    const opened = openFacebookPendingSelection(value);
    expect(opened).not.toBeNull();
    expect(opened?.truncated).toBe(true);
    expect(value.length).toBeLessThanOrEqual(3_800);
  });
});
