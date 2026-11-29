/** @jest-environment node */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { sealSecret } from '@/lib/analytics/website/tokenCrypto';

import { crosspostFlowItem, type CrosspostPayload } from '../crosspost';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const originalEnv = { ...process.env };

function payload(): CrosspostPayload {
  return {
    id: 'item-facebook-1',
    slug: 'facebook-persisted',
    title: 'Persisted Facebook token',
    body_md: 'A Flow post that should use the saved Page token.',
    type: 'note',
    lang: 'ru',
    source_url: null,
    metadata: {},
    published_at: '2026-11-29T10:00:00.000Z',
    updated_at: '2026-11-29T11:00:00.000Z',
  } as CrosspostPayload;
}

function connectedRow() {
  const sealed = sealSecret('page-token');

  return {
    id: 'connection-1',
    provider: 'facebook',
    status: 'connected',
    account_label: 'Page One',
    external_id: '111',
    external_meta: {
      page_id: '111',
      page_name: 'Page One',
      page_link: 'https://www.facebook.com/page-one',
    },
    scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
    token_ciphertext: sealed.ciphertext,
    token_iv: sealed.iv,
    token_tag: sealed.tag,
    token_key_version: sealed.keyVersion,
    connected_by: 'owner-1',
    connected_at: NOW.toISOString(),
    disabled_at: null,
    last_sync_at: null,
    last_sync_status: null,
    last_error_code: null,
    last_error_message: null,
    last_error_at: null,
    updated_at: NOW.toISOString(),
  };
}

function fakeSupabase(row: Record<string, unknown> | null) {
  const updates: Record<string, any>[] = [];
  const distributions: Record<string, any>[] = [];

  const client = {
    from(table: string) {
      if (table === 'analytics_connections') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          }),
          update: (value: Record<string, any>) => ({
            eq: async () => {
              updates.push(value);
              return { error: null };
            },
          }),
        };
      }

      if (table === 'items') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          update: (value: Record<string, any>) => ({
            eq: async () => {
              updates.push(value);
              return { error: null };
            },
          }),
        };
      }

      if (table === 'distributions') {
        return {
          upsert: async (value: Record<string, any>) => {
            distributions.push(value);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return { client: client as any, updates, distributions };
}

function publishedFacebook() {
  return {
    ok: true,
    externalId: '111_1',
    externalUri: 'https://www.facebook.com/111/posts/1',
    phase: 'published' as const,
  };
}

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.ANALYTICS_TOKEN_ENCRYPTION_KEY = 'unit-test-encryption-key';
  delete process.env.META_FACEBOOK_CROSSPOST_ENABLED;
  delete process.env.META_FACEBOOK_PAGE_ID;
  delete process.env.META_FACEBOOK_PAGE_ACCESS_TOKEN;
});

afterEach(() => {
  process.env = { ...originalEnv };
  jest.clearAllMocks();
});

describe('Facebook crosspost with a persisted Page token', () => {
  it('passes the decrypted Page credential to the adapter', async () => {
    const fake = fakeSupabase(connectedRow());
    const publishFacebook = jest.fn(async () => publishedFacebook());

    const result = await crosspostFlowItem(payload(), {
      channels: ['facebook'],
      deps: {
        supabase: fake.client,
        now: () => NOW,
        publishFacebook,
      },
    });

    expect(result.channels?.facebook?.status).toBe('published');
    expect(publishFacebook).toHaveBeenCalledTimes(1);
    expect(publishFacebook).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Persisted Facebook token' }),
      expect.objectContaining({
        credentials: {
          pageId: '111',
          accessToken: 'page-token',
        },
      })
    );

    const firstArgument = JSON.stringify(
      (publishFacebook.mock.calls as unknown as Array<[unknown, unknown]>)[0][0]
    );
    expect(firstArgument).not.toContain('page-token');
  });

  it('includes Facebook in the default channels when only the DB connection exists', async () => {
    const fake = fakeSupabase(connectedRow());
    const publishFacebook = jest.fn(async () => publishedFacebook());
    const publishTelegram = jest.fn(async () => ({
      ok: true,
      messageIds: [1],
      chatId: 'chat-1',
      textPartsSent: 1,
      sentImageUrls: [],
      failedImages: 0,
    }));
    const publishBluesky = jest.fn(async () => ({
      uri: 'at://did:plc:test/app.bsky.feed.post/1',
      cid: 'cid-1',
    }));

    const result = await crosspostFlowItem(payload(), {
      deps: {
        supabase: fake.client,
        now: () => NOW,
        publishTelegram,
        publishBluesky,
        publishFacebook,
      },
    });

    expect(result.attemptedChannels).toEqual(['telegram', 'bluesky', 'facebook']);
    expect(publishFacebook).toHaveBeenCalledTimes(1);
  });

  it('marks the saved connection as needing reauthorization after a revoked token', async () => {
    const fake = fakeSupabase(connectedRow());
    const publishFacebook = jest.fn(async () => ({
      ok: false,
      uncertain: false,
      externalId: null,
      externalUri: null,
      error: 'Facebook Page token is invalid.',
      errorCode: 'token_invalid',
      phase: null,
    }));

    await crosspostFlowItem(payload(), {
      channels: ['facebook'],
      deps: {
        supabase: fake.client,
        now: () => NOW,
        publishFacebook,
      },
    });

    expect(fake.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: 'needs_reauthorization',
          last_error_code: 'needs_reauthorization',
        }),
      ])
    );
  });
});
