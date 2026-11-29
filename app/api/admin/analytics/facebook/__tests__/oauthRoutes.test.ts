/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NextRequest } from 'next/server';

jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: jest.fn(async () => ({
    id: 'owner-1',
    role: 'ADMIN',
  })),
  getServerSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/meta/facebookConnection', () => ({
  saveFacebookPageConnection: jest.fn(async () => undefined),
  loadFacebookConnectionState: jest.fn(),
  verifyFacebookConnection: jest.fn(),
  emptyFacebookConnectionState: jest.fn(() => ({
    status: 'not_connected',
    connected: false,
    pageId: null,
    pageName: null,
    pageLink: null,
    scopes: [],
    tokenStored: false,
    connectedAt: null,
    lastCheckedAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
  })),
  disableFacebookConnection: jest.fn(async () => undefined),
}));

import {
  createFacebookOAuthState,
  FACEBOOK_OAUTH_PENDING_COOKIE,
  FACEBOOK_OAUTH_STATE_COOKIE,
  FACEBOOK_OAUTH_STATE_MAX_AGE_MS,
  getFacebookOAuthConfig,
  openFacebookPendingSelection,
  sealFacebookPendingSelection,
  verifyFacebookOAuthState,
} from '@/lib/meta/facebookOAuth';

const { GET: authorize } = require('../authorize/route') as {
  GET: (request: NextRequest) => Promise<Response>;
};
const { GET: callback } = require('../callback/route') as {
  GET: (request: NextRequest) => Promise<Response>;
};
const { POST: select } = require('../select/route') as {
  POST: (request: NextRequest) => Promise<Response>;
};
const { POST: disconnect } = require('../disconnect/route') as {
  POST: (request: NextRequest) => Promise<Response>;
};
const { GET: status } = require('../status/route') as {
  GET: (request: NextRequest) => Promise<Response>;
};

const serverAuth = require('@/lib/serverAuth') as {
  requireAdminFromRequest: jest.Mock;
};
const connection = require('@/lib/meta/facebookConnection') as {
  saveFacebookPageConnection: jest.Mock;
  loadFacebookConnectionState: jest.Mock;
  verifyFacebookConnection: jest.Mock;
  emptyFacebookConnectionState: jest.Mock;
  disableFacebookConnection: jest.Mock;
};

const APP_ID = 'facebook-app-id';
const APP_SECRET = 'facebook-app-secret';
const ORIGIN = 'https://www.merkurov.love';
const CALLBACK_URL = `${ORIGIN}/api/admin/analytics/facebook/callback`;
const AUTHORIZE_URL = `${ORIGIN}/api/admin/analytics/facebook/authorize`;
const SELECT_URL = `${ORIGIN}/api/admin/analytics/facebook/select`;

const originalEnv = { ...process.env };
const originalFetch = global.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function locationOf(response: Response): URL {
  return new URL(String(response.headers.get('location')));
}

function callbackState(overrides: { uid?: string; now?: number } = {}): string {
  return createFacebookOAuthState({
    secret: APP_SECRET,
    uid: overrides.uid ?? 'owner-1',
    redirectUri: CALLBACK_URL,
    now: overrides.now,
  });
}

function request(
  url: string,
  options: { method?: string; cookie?: string; body?: BodyInit | null } = {}
): NextRequest {
  return new NextRequest(url, {
    method: options.method,
    body: options.body,
    headers: options.cookie ? { cookie: options.cookie } : undefined,
  });
}

function sensitiveValues(): string[] {
  return [
    APP_SECRET,
    'authorization-code',
    'short-lived-user-token',
    'long-lived-user-token',
    'page-token-1',
    'page-token-2',
  ];
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.META_FACEBOOK_APP_ID = APP_ID;
  process.env.META_FACEBOOK_APP_SECRET = APP_SECRET;
  process.env.META_FACEBOOK_REDIRECT_URI = CALLBACK_URL;
  process.env.ANALYTICS_TOKEN_ENCRYPTION_KEY = 'unit-test-encryption-key';

  serverAuth.requireAdminFromRequest.mockResolvedValue({
    id: 'owner-1',
    role: 'ADMIN',
  });
  connection.saveFacebookPageConnection.mockResolvedValue(undefined);
  connection.disableFacebookConnection.mockResolvedValue(undefined);
  connection.loadFacebookConnectionState.mockResolvedValue({
    status: 'not_connected',
    connected: false,
    pageId: null,
    pageName: null,
    pageLink: null,
    scopes: [],
    tokenStored: false,
    connectedAt: null,
    lastCheckedAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
  });
  connection.verifyFacebookConnection.mockResolvedValue({
    checked: true,
    tokenValid: true,
    reason: null,
    state: {
      status: 'connected',
      connected: true,
      pageId: '111',
      pageName: 'Page One',
      pageLink: null,
      scopes: [],
      tokenStored: true,
      connectedAt: null,
      lastCheckedAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
    },
  });
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env = { ...originalEnv };
  jest.clearAllMocks();
});

describe('Facebook OAuth routes', () => {
  it('starts owner-only consent with a signed expiring state cookie', async () => {
    const response = await authorize(request(AUTHORIZE_URL));

    expect(response.status).toBe(307);
    const location = locationOf(response);
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://www.facebook.com/v26.0/dialog/oauth'
    );
    expect(location.searchParams.get('client_id')).toBe(APP_ID);
    expect(location.searchParams.get('redirect_uri')).toBe(CALLBACK_URL);
    expect(location.searchParams.get('scope')).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts'
    );
    expect(location.toString()).not.toContain(APP_SECRET);

    const state = response.cookies.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value;
    expect(state).toBeTruthy();
    expect(location.searchParams.get('state')).toBe(state);
    expect(verifyFacebookOAuthState(String(state), { secret: APP_SECRET })).toMatchObject({
      ok: true,
      uid: 'owner-1',
      redirectUri: CALLBACK_URL,
    });

    const setCookie = String(response.headers.get('set-cookie'));
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    expect(serverAuth.requireAdminFromRequest).toHaveBeenCalled();
  });

  it('redirects unauthenticated authorization and callback requests to /403', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));
    const authorizeResponse = await authorize(request(AUTHORIZE_URL));
    expect(locationOf(authorizeResponse).pathname).toBe('/403');

    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));
    const callbackResponse = await callback(request(`${CALLBACK_URL}?code=code`));
    expect(locationOf(callbackResponse).pathname).toBe('/403');
  });

  it('reports missing Meta App configuration without inventing a success state', async () => {
    delete process.env.META_FACEBOOK_APP_ID;
    delete process.env.META_FACEBOOK_APP_SECRET;

    const response = await authorize(request(AUTHORIZE_URL));
    const location = locationOf(response);

    expect(location.pathname).toBe('/admin/pierrot/analytics');
    expect(location.searchParams.get('facebook')).toBe('error');
    expect(location.searchParams.get('reason')).toBe('not_configured');
    expect(location.searchParams.get('missing')).toContain('META_FACEBOOK_APP_ID');
  });

  it('rejects a mismatched or expired state without calling Meta', async () => {
    const state = callbackState();
    const otherState = callbackState();
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const mismatch = await callback(
      request(`${CALLBACK_URL}?code=authorization-code&state=${otherState}`, {
        cookie: `${FACEBOOK_OAUTH_STATE_COOKIE}=${state}`,
      })
    );
    expect(locationOf(mismatch).searchParams.get('reason')).toBe('invalid_state');

    const expired = callbackState({
      now: Date.now() - FACEBOOK_OAUTH_STATE_MAX_AGE_MS - 1000,
    });
    const expiredResponse = await callback(
      request(`${CALLBACK_URL}?code=authorization-code&state=${expired}`, {
        cookie: `${FACEBOOK_OAUTH_STATE_COOKIE}=${expired}`,
      })
    );
    expect(locationOf(expiredResponse).searchParams.get('reason')).toBe('expired_state');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();
  });

  it('completes a single-Page consent and saves the Page token only after verification', async () => {
    const state = callbackState();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'short-lived-user-token',
          token_type: 'bearer',
          expires_in: 5400,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'long-lived-user-token',
          token_type: 'bearer',
          expires_in: 5183944,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            { permission: 'pages_show_list', status: 'granted' },
            { permission: 'pages_read_engagement', status: 'granted' },
            { permission: 'pages_manage_posts', status: 'granted' },
          ],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: '111',
              name: 'Page One',
              access_token: 'page-token-1',
              tasks: ['CREATE_CONTENT'],
              link: 'https://www.facebook.com/page-one',
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: '111',
          name: 'Page One',
          link: 'https://www.facebook.com/page-one',
        })
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await callback(
      request(`${CALLBACK_URL}?code=authorization-code&state=${state}`, {
        cookie: `${FACEBOOK_OAUTH_STATE_COOKIE}=${state}`,
      })
    );

    const location = locationOf(response);
    expect(location.pathname).toBe('/admin/pierrot/analytics');
    expect(location.searchParams.get('facebook')).toBe('connected');
    expect(location.searchParams.get('page')).toBe('Page One');

    for (const sensitive of sensitiveValues()) {
      expect(location.toString()).not.toContain(sensitive);
    }

    expect(connection.saveFacebookPageConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pageId: '111',
        pageName: 'Page One',
        accessToken: 'page-token-1',
        connectedBy: 'owner-1',
        scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
      })
    );
    expect(response.cookies.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value).toBe('');
    expect(response.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value).toBe('');

    const urls = (fetchMock.mock.calls as unknown as Array<[string]>).map((call) => call[0]);
    for (const url of urls) {
      for (const sensitive of sensitiveValues()) {
        expect(url).not.toContain(sensitive);
      }
    }
  });

  it('returns a sealed Page selection when more than one Page is available', async () => {
    const state = callbackState();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ access_token: 'short-lived-user-token', token_type: 'bearer' })
      )
      .mockResolvedValueOnce(
        jsonResponse({ access_token: 'long-lived-user-token', token_type: 'bearer' })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            { permission: 'pages_show_list', status: 'granted' },
            { permission: 'pages_read_engagement', status: 'granted' },
            { permission: 'pages_manage_posts', status: 'granted' },
          ],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: '111',
              name: 'Page One',
              access_token: 'page-token-1',
              tasks: ['CREATE_CONTENT'],
            },
            {
              id: '222',
              name: 'Page Two',
              access_token: 'page-token-2',
              tasks: ['MANAGE'],
            },
          ],
        })
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await callback(
      request(`${CALLBACK_URL}?code=authorization-code&state=${state}`, {
        cookie: `${FACEBOOK_OAUTH_STATE_COOKIE}=${state}`,
      })
    );

    const location = locationOf(response);
    expect(location.searchParams.get('facebook')).toBe('select');
    expect(location.searchParams.get('pages')).toBe('2');
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();

    const pendingValue = response.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value;
    expect(pendingValue).toBeTruthy();
    expect(String(pendingValue)).not.toContain('long-lived-user-token');

    const pending = openFacebookPendingSelection(String(pendingValue));
    expect(pending?.pages.map((page) => page.id)).toEqual(['111', '222']);
    expect(pending?.userAccessToken).toBe('long-lived-user-token');

    const setCookie = String(response.headers.get('set-cookie'));
    expect(setCookie.toLowerCase()).toContain('httponly');
  });

  it('does not save a connection when a required permission is missing', async () => {
    const state = callbackState();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ access_token: 'short-lived-user-token', token_type: 'bearer' })
      )
      .mockResolvedValueOnce(
        jsonResponse({ access_token: 'long-lived-user-token', token_type: 'bearer' })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            { permission: 'pages_show_list', status: 'granted' },
            { permission: 'pages_read_engagement', status: 'granted' },
            { permission: 'pages_manage_posts', status: 'declined' },
          ],
        })
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await callback(
      request(`${CALLBACK_URL}?code=authorization-code&state=${state}`, {
        cookie: `${FACEBOOK_OAUTH_STATE_COOKIE}=${state}`,
      })
    );

    const location = locationOf(response);
    expect(location.searchParams.get('reason')).toBe('missing_permissions');
    expect(location.searchParams.get('missing')).toBe('pages_manage_posts');
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();
  });

  it('saves the selected Page after re-discovering its token', async () => {
    const pendingValue = sealFacebookPendingSelection({
      v: 1,
      uid: 'owner-1',
      exp: Date.now() + 60_000,
      userAccessToken: 'long-lived-user-token',
      pages: [
        { id: '111', name: 'Page One', link: null },
        { id: '222', name: 'Page Two', link: null },
      ],
      scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
      permissions: [
        { permission: 'pages_show_list', status: 'granted' },
        { permission: 'pages_read_engagement', status: 'granted' },
        { permission: 'pages_manage_posts', status: 'granted' },
      ],
      truncated: false,
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: '111',
              name: 'Page One',
              access_token: 'page-token-1',
              tasks: ['CREATE_CONTENT'],
            },
            { id: '222', name: 'Page Two', access_token: 'page-token-2', tasks: ['MANAGE'] },
          ],
        })
      )
      .mockResolvedValueOnce(jsonResponse({ id: '222', name: 'Page Two' }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await select(
      request(`${SELECT_URL}?page_id=222`, {
        method: 'POST',
        cookie: `${FACEBOOK_OAUTH_PENDING_COOKIE}=${pendingValue}`,
      })
    );

    const location = locationOf(response);
    expect(location.searchParams.get('facebook')).toBe('connected');
    expect(location.searchParams.get('page')).toBe('Page Two');
    expect(location.toString()).not.toContain('page-token-2');

    expect(connection.saveFacebookPageConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pageId: '222',
        pageName: 'Page Two',
        accessToken: 'page-token-2',
      })
    );
    expect(response.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value).toBe('');
  });

  it('rejects a Page that was not in the pending selection', async () => {
    const pendingValue = sealFacebookPendingSelection({
      v: 1,
      uid: 'owner-1',
      exp: Date.now() + 60_000,
      userAccessToken: 'long-lived-user-token',
      pages: [{ id: '111', name: 'Page One', link: null }],
      scopes: [],
      permissions: [],
      truncated: false,
    });
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await select(
      request(`${SELECT_URL}?page_id=999`, {
        method: 'POST',
        cookie: `${FACEBOOK_OAUTH_PENDING_COOKIE}=${pendingValue}`,
      })
    );

    expect(locationOf(response).searchParams.get('reason')).toBe('invalid_page');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(connection.saveFacebookPageConnection).not.toHaveBeenCalled();
  });

  it('supports cancelling a pending Page selection', async () => {
    const pendingValue = sealFacebookPendingSelection({
      v: 1,
      uid: 'owner-1',
      exp: Date.now() + 60_000,
      userAccessToken: 'long-lived-user-token',
      pages: [{ id: '111', name: 'Page One', link: null }],
      scopes: [],
      permissions: [],
      truncated: false,
    });

    const response = await select(
      request(`${SELECT_URL}?action=cancel`, {
        method: 'POST',
        cookie: `${FACEBOOK_OAUTH_PENDING_COOKIE}=${pendingValue}`,
      })
    );

    expect(locationOf(response).searchParams.get('facebook')).toBe('cancelled');
    expect(response.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value).toBe('');
  });

  it('disconnects owner-only and clears the pending cookies', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));
    const unauthorizedSelect = await select(
      request(`${SELECT_URL}?page_id=111`, { method: 'POST' })
    );
    expect(locationOf(unauthorizedSelect).pathname).toBe('/403');

    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));
    const unauthorizedDisconnect = await disconnect(
      request(`${ORIGIN}/api/admin/analytics/facebook/disconnect`, { method: 'POST' })
    );
    expect(locationOf(unauthorizedDisconnect).pathname).toBe('/403');

    const response = await disconnect(
      request(`${ORIGIN}/api/admin/analytics/facebook/disconnect`, { method: 'POST' })
    );

    expect(locationOf(response).searchParams.get('facebook')).toBe('disconnected');
    expect(connection.disableFacebookConnection).toHaveBeenCalledTimes(1);
    expect(response.cookies.get(FACEBOOK_OAUTH_PENDING_COOKIE)?.value).toBe('');
  });

  it('exposes secret-free status and returns 401 to non-owners', async () => {
    serverAuth.requireAdminFromRequest.mockRejectedValueOnce(new Error('Unauthorized'));
    const unauthorized = await status(request(`${ORIGIN}/api/admin/analytics/facebook/status`));
    expect(unauthorized.status).toBe(401);

    connection.loadFacebookConnectionState.mockResolvedValue({
      status: 'connected',
      connected: true,
      pageId: '111',
      pageName: 'Page One',
      pageLink: null,
      scopes: ['pages_show_list'],
      tokenStored: true,
      connectedAt: '2026-11-29T10:00:00.000Z',
      lastCheckedAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
    });

    const response = await status(
      request(`${ORIGIN}/api/admin/analytics/facebook/status?verify=true`)
    );
    const body = (await response.json()) as Record<string, any>;

    expect(body).toMatchObject({
      ok: true,
      configured: true,
      redirectUri: CALLBACK_URL,
      connection: {
        status: 'connected',
        pageId: '111',
        pageName: 'Page One',
      },
    });
    expect(body.requiredScopes).toEqual([
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
    ]);
    expect(JSON.stringify(body)).not.toContain(APP_SECRET);

    const config = getFacebookOAuthConfig();
    expect(config.appSecret).toBe(APP_SECRET);
  });
});
