/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { openSecret, sealSecret } from '@/lib/analytics/website/tokenCrypto';

import {
  disableFacebookConnection,
  emptyFacebookConnectionState,
  facebookReauthCooldownActive,
  loadFacebookConnectionState,
  loadFacebookPageCredentials,
  markFacebookConnectionFailure,
  saveFacebookPageConnection,
  verifyFacebookConnection,
} from '../facebookConnection';

const originalEnv = { ...process.env };

type FakeRow = Record<string, unknown> | null;

function fakeStore(row: FakeRow) {
  const upserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];

  const client = {
    from(table: string) {
      if (table !== 'analytics_connections') {
        throw new Error(`Unexpected table ${table}`);
      }

      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
        upsert: async (payload: Record<string, unknown>) => {
          upserts.push(payload);
          return { error: null };
        },
        update: (payload: Record<string, unknown>) => ({
          eq: async () => {
            updates.push(payload);
            return { error: null };
          },
        }),
      };
    },
  };

  return { client: client as never, upserts, updates };
}

function sealedConnectionRow(
  options: {
    status?: string;
    token?: string | null;
    pageId?: string | null;
  } = {}
) {
  const sealed = options.token === null ? null : sealSecret(options.token ?? 'page-token');

  return {
    id: 'connection-1',
    provider: 'facebook',
    status: options.status ?? 'connected',
    account_label: 'Page One',
    external_id: options.pageId === undefined ? '111' : options.pageId,
    external_meta: {
      page_id: '111',
      page_name: 'Page One',
      page_link: 'https://www.facebook.com/page-one',
      last_checked_at: '2026-11-29T10:00:00.000Z',
    },
    scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
    token_ciphertext: sealed?.ciphertext ?? null,
    token_iv: sealed?.iv ?? null,
    token_tag: sealed?.tag ?? null,
    token_key_version: sealed?.keyVersion ?? null,
    connected_by: 'owner-1',
    connected_at: '2026-11-29T09:00:00.000Z',
    disabled_at: null,
    last_sync_at: null,
    last_sync_status: null,
    last_error_code: null,
    last_error_message: null,
    last_error_at: null,
    updated_at: '2026-11-29T09:00:00.000Z',
  };
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.ANALYTICS_TOKEN_ENCRYPTION_KEY = 'unit-test-encryption-key';
});

afterEach(() => {
  process.env = { ...originalEnv };
  jest.clearAllMocks();
});

describe('Facebook connection persistence', () => {
  it('seals the Page token before persisting it and keeps it out of metadata', async () => {
    const { client, upserts } = fakeStore(null);

    await saveFacebookPageConnection(client, {
      pageId: '111',
      pageName: 'Page One',
      pageLink: 'https://www.facebook.com/page-one',
      pageTasks: ['CREATE_CONTENT'],
      accessToken: 'page-token',
      scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
      permissions: [{ permission: 'pages_show_list', status: 'granted' }],
      connectedBy: 'owner-1',
    });

    expect(upserts).toHaveLength(1);
    const payload = upserts[0];

    expect(payload).toMatchObject({
      provider: 'facebook',
      status: 'connected',
      account_label: 'Page One',
      external_id: '111',
    });
    expect(payload.token_ciphertext).toBeTruthy();
    expect(payload.token_ciphertext).not.toBe('page-token');
    expect(JSON.stringify(payload)).not.toContain('page-token');

    expect(
      openSecret({
        ciphertext: payload.token_ciphertext as string,
        iv: payload.token_iv as string,
        tag: payload.token_tag as string,
        keyVersion: payload.token_key_version as string,
      })
    ).toBe('page-token');

    const meta = payload.external_meta as Record<string, unknown>;
    expect(meta).toMatchObject({
      page_id: '111',
      page_name: 'Page One',
      page_link: 'https://www.facebook.com/page-one',
      connected_via: 'meta_oauth',
    });
    expect(JSON.stringify(meta)).not.toContain('page-token');
  });

  it('reports a connected Page without exposing the token', async () => {
    const { client } = fakeStore(sealedConnectionRow());
    const state = await loadFacebookConnectionState(client);

    expect(state).toMatchObject({
      status: 'connected',
      connected: true,
      pageId: '111',
      pageName: 'Page One',
      pageLink: 'https://www.facebook.com/page-one',
      tokenStored: true,
      tokenReadable: true,
    });
    expect(JSON.stringify(state)).not.toContain('page-token');
  });

  it('redacts token-shaped diagnostics read from historical rows', async () => {
    const row = sealedConnectionRow();
    row.last_error_message =
      'Request failed access_token=EAAsecretTokenValue12345678901234567890&code=abc';

    const { client } = fakeStore(row);
    const state = await loadFacebookConnectionState(client);

    expect(state.lastErrorMessage).not.toContain('EAAsecretTokenValue');
    expect(state.lastErrorMessage).not.toContain('code=abc');
    expect(state.lastErrorMessage).toContain('[redacted]');
  });

  it('never reports connected when the sealed token is missing', async () => {
    const { client } = fakeStore(sealedConnectionRow({ token: null }));
    const state = await loadFacebookConnectionState(client);

    expect(state.connected).toBe(false);
    expect(state.status).toBe('needs_reauthorization');
  });

  it('never reports connected when the sealed token cannot be opened', async () => {
    const row = sealedConnectionRow();
    row.token_ciphertext = 'dGFtcGVyZWQ=';

    const { client } = fakeStore(row);
    const state = await loadFacebookConnectionState(client);

    expect(state.connected).toBe(false);
    expect(state.status).toBe('needs_reauthorization');
    expect(state.tokenReadable).toBe(false);
  });

  it('resolves the persisted Page credential for the Flow adapter', async () => {
    const { client } = fakeStore(sealedConnectionRow());

    await expect(loadFacebookPageCredentials(client)).resolves.toEqual({
      pageId: '111',
      accessToken: 'page-token',
    });
  });

  it('does not resolve credentials from a non-connected row', async () => {
    const { client } = fakeStore(sealedConnectionRow({ status: 'needs_reauthorization' }));

    await expect(loadFacebookPageCredentials(client)).resolves.toBeNull();
    await expect(loadFacebookConnectionState(client)).resolves.toMatchObject({
      status: 'needs_reauthorization',
      connected: false,
    });
  });

  it('maps a revoked token to needs_reauthorization and a missing permission to error', async () => {
    const { client, updates } = fakeStore(sealedConnectionRow());

    await expect(
      markFacebookConnectionFailure(client, 'token_invalid', 'Token revoked')
    ).resolves.toBe(true);
    expect(updates[0]).toMatchObject({
      status: 'needs_reauthorization',
      last_error_code: 'needs_reauthorization',
    });

    await expect(
      markFacebookConnectionFailure(client, 'insufficient_permissions', 'No publish permission')
    ).resolves.toBe(true);
    expect(updates[1]).toMatchObject({
      status: 'error',
      last_error_code: 'insufficient_permissions',
    });

    await expect(markFacebookConnectionFailure(client, 'timeout', 'Timed out')).resolves.toBe(
      false
    );
  });

  it('verifies a saved Page token and leaves a transient failure untouched', async () => {
    const { client } = fakeStore(sealedConnectionRow());

    const okFetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: '111', name: 'Page One' }),
    })) as unknown as typeof fetch;

    await expect(verifyFacebookConnection(client, { fetch: okFetch })).resolves.toMatchObject({
      checked: true,
      tokenValid: true,
      state: { connected: true },
    });

    const networkFetch = jest.fn(async () => {
      throw Object.assign(new Error('network down'), { name: 'TypeError' });
    }) as unknown as typeof fetch;

    await expect(verifyFacebookConnection(client, { fetch: networkFetch })).resolves.toMatchObject({
      checked: true,
      tokenValid: null,
      reason: 'network_error',
    });
  });

  it('disables the connection and clears the sealed credential', async () => {
    const { client, updates } = fakeStore(sealedConnectionRow());

    await disableFacebookConnection(client);

    expect(updates[0]).toMatchObject({
      status: 'disabled',
      token_ciphertext: null,
      token_iv: null,
      token_tag: null,
      external_meta: {},
    });
  });

  it('creates a needs_reauthorization row when a legacy env token dies with no OAuth row', async () => {
    const { client, upserts, updates } = fakeStore(null);

    await expect(
      markFacebookConnectionFailure(client, 'token_invalid', 'Token revoked')
    ).resolves.toBe(true);

    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({
      provider: 'facebook',
      status: 'needs_reauthorization',
    });
    expect(updates[0]).toMatchObject({
      status: 'needs_reauthorization',
      last_error_code: 'needs_reauthorization',
    });
  });

  it('cooldown is active only within 24h of a needs_reauthorization failure', () => {
    const now = new Date('2026-12-26T05:00:00.000Z');

    expect(
      facebookReauthCooldownActive(
        { status: 'needs_reauthorization', lastErrorAt: '2026-12-26T04:00:00.000Z' },
        now
      )
    ).toBe(true);
    expect(
      facebookReauthCooldownActive(
        { status: 'needs_reauthorization', lastErrorAt: '2026-12-24T04:00:00.000Z' },
        now
      )
    ).toBe(false);
    expect(
      facebookReauthCooldownActive({ status: 'connected', lastErrorAt: null }, now)
    ).toBe(false);
  });

  it('returns an explicit empty state when no row exists', async () => {
    const { client } = fakeStore(null);

    await expect(loadFacebookConnectionState(client)).resolves.toEqual(
      emptyFacebookConnectionState()
    );
  });
});
