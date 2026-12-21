import { act, renderHook, waitFor } from '@testing-library/react';

const mockCreateClient = jest.fn();

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => mockCreateClient(),
}));

import { useBarRealtime } from '../useBarRealtime';

type SubscribeCallback = (status: string, error?: unknown) => void;
type AuthCallback = (event: string, session: { access_token?: string } | null) => void;

function createFakeClient(options: { token?: string | null } = {}) {
  const token = options.token === undefined ? 'token-1' : options.token;
  const channels: Array<{
    on: jest.Mock;
    subscribe: jest.Mock;
    teardown: jest.Mock;
    emitSubscribe: (status: string, error?: unknown) => void;
    emitBroadcast: (payload: unknown) => void;
  }> = [];
  let authCallback: AuthCallback | null = null;
  const unsubscribe = jest.fn();

  const client = {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: token ? { access_token: token } : null },
        error: null,
      })),
      onAuthStateChange: jest.fn((callback: AuthCallback) => {
        authCallback = callback;
        return { data: { subscription: { unsubscribe } } };
      }),
    },
    realtime: {
      setAuth: jest.fn(async () => undefined),
      isConnected: jest.fn(() => true),
    },
    channel: jest.fn((topic: string, opts: unknown) => {
      let subscribeCallback: SubscribeCallback | null = null;
      let broadcastCallback: ((event: { payload?: unknown }) => void) | null = null;
      const channel = {
        topic,
        opts,
        on: jest.fn((type: string, filter: unknown, callback: (event: { payload?: unknown }) => void) => {
          broadcastCallback = callback;
          return channel;
        }),
        subscribe: jest.fn((callback: SubscribeCallback) => {
          subscribeCallback = callback;
          return channel;
        }),
        teardown: jest.fn(),
        emitSubscribe: (status: string, error?: unknown) => subscribeCallback?.(status, error),
        emitBroadcast: (payload: unknown) => broadcastCallback?.({ payload }),
      };
      channels.push(channel);
      return channel;
    }),
    removeChannel: jest.fn(async () => 'ok'),
  };

  return {
    client,
    channels,
    unsubscribe,
    emitAuth: (event: string, session: { access_token?: string } | null) =>
      authCallback?.(event, session),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCreateClient.mockReset();
});

describe('useBarRealtime lifecycle', () => {
  it('subscribes once, reports live only after SUBSCRIBED, updates auth and releases on unmount', async () => {
    const fake = createFakeClient();
    mockCreateClient.mockReturnValue(fake.client);
    const onMessage = jest.fn();
    const onResync = jest.fn();

    const { result, unmount } = renderHook(() =>
      useBarRealtime(true, onMessage, onResync)
    );
    expect(result.current).toBe('connecting');

    await waitFor(() => expect(fake.channels).toHaveLength(1));
    expect(fake.client.channel).toHaveBeenCalledTimes(1);
    expect(fake.client.channel).toHaveBeenCalledWith('bar:room', {
      config: { private: true },
    });
    expect(fake.client.realtime.setAuth).toHaveBeenCalledWith('token-1');
    expect(result.current).toBe('connecting');

    act(() => fake.channels[0].emitSubscribe('SUBSCRIBED'));
    expect(result.current).toBe('live');
    expect(onResync).toHaveBeenCalledTimes(1);

    act(() =>
      fake.channels[0].emitBroadcast({
        id: 'm1',
        seatId: 2,
        kind: 'guest',
        body: 'hello',
        name: 'Ольга',
        createdAt: new Date().toISOString(),
      })
    );
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1', body: 'hello' }));

    act(() => fake.emitAuth('TOKEN_REFRESHED', { access_token: 'token-2' }));
    expect(fake.client.realtime.setAuth).toHaveBeenCalledWith('token-2');

    unmount();
    expect(fake.client.removeChannel).toHaveBeenCalledWith(fake.channels[0]);
    expect(fake.unsubscribe).toHaveBeenCalled();
  });

  it('logs an authorization channel failure, goes reconnecting and keeps a single attempt in flight', async () => {
    const fake = createFakeClient();
    mockCreateClient.mockReturnValue(fake.client);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { result, unmount } = renderHook(() =>
        useBarRealtime(true, jest.fn(), jest.fn())
      );
      await waitFor(() => expect(fake.channels).toHaveLength(1));

      act(() =>
        fake.channels[0].emitSubscribe(
          'CHANNEL_ERROR',
          new Error('permission denied for realtime.messages')
        )
      );
      expect(result.current).toBe('reconnecting');
      expect(fake.client.removeChannel).toHaveBeenCalledWith(fake.channels[0]);
      expect(
        warn.mock.calls.some(
          (call) =>
            String(call[0]).includes('realtime-channel') &&
            JSON.stringify(call[1]).includes('realtime_authorization_failed')
        )
      ).toBe(true);
      unmount();
    } finally {
      warn.mockRestore();
    }
  });

  it('times out a hung subscribe attempt and retries with backoff', async () => {
    jest.useFakeTimers();
    const fake = createFakeClient();
    mockCreateClient.mockReturnValue(fake.client);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { result, unmount } = renderHook(() =>
        useBarRealtime(true, jest.fn(), jest.fn())
      );
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(fake.channels).toHaveLength(1);
      expect(result.current).toBe('connecting');

      await act(async () => {
        await jest.advanceTimersByTimeAsync(16_000);
      });
      expect(result.current).toBe('reconnecting');
      expect(fake.client.removeChannel).toHaveBeenCalledWith(fake.channels[0]);
      expect(
        warn.mock.calls.some((call) => JSON.stringify(call[1]).includes('subscribe_timeout'))
      ).toBe(true);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_300);
      });
      expect(fake.channels.length).toBeGreaterThanOrEqual(2);
      unmount();
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('reports unavailable when the session is missing instead of looping a private subscribe', async () => {
    const fake = createFakeClient({ token: null });
    mockCreateClient.mockReturnValue(fake.client);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { result, unmount } = renderHook(() =>
        useBarRealtime(true, jest.fn(), jest.fn())
      );
      await waitFor(() => expect(result.current).toBe('unavailable'));
      expect(fake.client.channel).not.toHaveBeenCalled();
      expect(
        warn.mock.calls.some((call) => JSON.stringify(call[1]).includes('missing_session_token'))
      ).toBe(true);
      unmount();
    } finally {
      warn.mockRestore();
    }
  });
});
