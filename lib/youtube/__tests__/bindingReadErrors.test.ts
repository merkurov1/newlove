/** @jest-environment node */

jest.mock('@/lib/analytics/website/providers/oauth', () => ({
  refreshGoogleAccessToken: jest.fn(),
  revokeGoogleToken: jest.fn(),
}));

jest.mock('@/lib/analytics/website/tokenCrypto', () => ({
  openSecret: jest.fn(),
  sealSecret: jest.fn(),
}));

import { resolveProjectChannel } from '../channels';

type Result = { data: unknown; error: { message: string; code?: string } | null };

function storeWith(handlers: {
  binding: () => Result;
  channel?: () => Result;
  connection?: () => Result;
}) {
  return {
    from(table: string) {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          if (table === 'youtube_project_bindings') return handlers.binding();
          if (table === 'youtube_channels') {
            return handlers.channel?.() ?? { data: null, error: null };
          }
          if (table === 'youtube_oauth_connections') {
            return handlers.connection?.() ?? { data: null, error: null };
          }
          return { data: null, error: null };
        },
      };
      return builder;
    },
  } as never;
}

const activeBinding = {
  id: 'binding-1',
  project_slug: 'unframed',
  channel_record_id: 'channel-record-1',
  channel_id: 'UC_unframed',
  is_active: true,
  updated_at: null,
};

describe('resolveProjectChannel read failures', () => {
  it('returns null only when no active binding exists', async () => {
    const store = storeWith({ binding: () => ({ data: null, error: null }) });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).resolves.toBeNull();
  });

  it('surfaces a binding table read error instead of pretending the project is unbound', async () => {
    const store = storeWith({
      binding: () => ({ data: null, error: { message: 'connection reset', code: '57P01' } }),
    });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).rejects.toMatchObject({
      code: 'request_failed',
      stage: 'binding',
      details: {
        stage: 'binding',
        googleReason: 'database_error',
        googleMessage: '57P01',
      },
    });
  });

  it('treats a stale schema as a configuration error', async () => {
    const store = storeWith({
      binding: () => ({
        data: null,
        error: {
          message: 'relation "public.youtube_project_bindings" does not exist',
          code: '42P01',
        },
      }),
    });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).rejects.toMatchObject({
      code: 'not_configured',
      stage: 'binding',
      details: { googleReason: 'schema_missing' },
    });
  });

  it('surfaces a binding that points to a missing channel record', async () => {
    const store = storeWith({
      binding: () => ({ data: activeBinding, error: null }),
      channel: () => ({ data: null, error: null }),
    });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).rejects.toMatchObject({
      code: 'resource_not_found',
      stage: 'binding',
      details: { googleReason: 'channel_record_missing' },
    });
  });

  it('surfaces a channel table read error instead of a false unbound state', async () => {
    const store = storeWith({
      binding: () => ({ data: activeBinding, error: null }),
      channel: () => ({ data: null, error: { message: 'read failed', code: '08006' } }),
    });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).rejects.toMatchObject({
      code: 'request_failed',
      stage: 'binding_channel',
      details: { googleReason: 'database_error', googleMessage: '08006' },
    });
  });

  it('surfaces a binding whose Google connection no longer exists', async () => {
    const store = storeWith({
      binding: () => ({ data: activeBinding, error: null }),
      channel: () => ({
        data: {
          id: 'channel-record-1',
          connection_id: 'connection-1',
          channel_id: 'UC_unframed',
          title: 'UNFRAMED TV',
          handle: '@unframed-tv',
          uploads_playlist_id: 'UU_unframed',
          thumbnail_url: null,
          status: 'active',
          hidden_subscriber_count: false,
          subscriber_count: null,
          view_count: null,
          video_count: null,
          last_synced_at: null,
        },
        error: null,
      }),
      connection: () => ({ data: null, error: null }),
    });

    await expect(resolveProjectChannel(store, 'owner-1', 'unframed')).rejects.toMatchObject({
      code: 'not_connected',
      stage: 'binding',
      details: { googleReason: 'connection_record_missing' },
    });
  });
});
