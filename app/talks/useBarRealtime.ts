'use client';

import { useEffect, useRef, useState } from 'react';

import { createClient } from '@/lib/supabase/client';
import {
  BAR_REALTIME_CHANNEL,
  BAR_REALTIME_EVENT,
  logBarClientDiagnostic,
  parseBarRealtimeMessage,
  realtimeReconnectDelay,
  summarizeDiagnosticError,
  type BarRealtimeMessage,
} from '@/lib/bar/realtime';

export type BarRealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'unavailable';

type BrowserClient = ReturnType<typeof createClient>;
type BarChannel = ReturnType<BrowserClient['channel']>;

const CONNECT_TIMEOUT_MS = 15_000;
const SUBSCRIBE_TIMEOUT_MS = 12_000;
const CHANNEL_REMOVE_TIMEOUT_MS = 2_000;

function classifyChannelFailure(status: string, error: unknown): string {
  if (status === 'TIMED_OUT') return 'subscribe_timeout';
  if (status === 'CLOSED') return 'channel_closed';
  const detail = summarizeDiagnosticError(error).toLowerCase();
  if (
    /permission|unauthor|forbidden|401|403|\bjwt\b|claim|policy|\brls\b|not allowed/.test(detail)
  ) {
    return 'realtime_authorization_failed';
  }
  return 'channel_error';
}

function forceDetachChannel(client: BrowserClient, channel: BarChannel): void {
  try {
    channel.teardown();
  } catch {
    /* channel may already be torn down */
  }
  const realtime = client.realtime as unknown as { _remove?: (target: BarChannel) => void };
  if (typeof realtime._remove === 'function') {
    try {
      realtime._remove(channel);
    } catch {
      /* internal cleanup is best-effort */
    }
  }
}

/**
 * Subscribe to the private bar:room Broadcast channel. Realtime is only a
 * notification layer: HTTP state sync still reconciles missed messages after
 * subscribe/reconnect, and polling remains authoritative when Realtime is not
 * available or authorization fails.
 */
export function useBarRealtime(
  enabled: boolean,
  onMessage: (message: BarRealtimeMessage) => void,
  onResync: () => void
): BarRealtimeStatus {
  const [status, setStatus] = useState<BarRealtimeStatus>('unavailable');
  const onMessageRef = useRef(onMessage);
  const onResyncRef = useRef(onResync);

  useEffect(() => {
    onMessageRef.current = onMessage;
    onResyncRef.current = onResync;
  }, [onMessage, onResync]);

  useEffect(() => {
    if (!enabled) {
      setStatus('unavailable');
      return;
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      logBarClientDiagnostic('realtime-config', 'missing_supabase_env');
      setStatus('unavailable');
      return;
    }

    let client: BrowserClient;
    try {
      client = createClient();
    } catch (error) {
      logBarClientDiagnostic('realtime-config', 'client_create_failed', {
        detail: summarizeDiagnosticError(error),
      });
      setStatus('unavailable');
      return;
    }

    let disposed = false;
    let attempt = 0;
    let connecting = false;
    let subscribed = false;
    let operationId = 0;
    let retryTimer: number | null = null;
    let connectTimer: number | null = null;
    let subscribeTimer: number | null = null;
    let channel: BarChannel | null = null;
    let removalPromise: Promise<void> = Promise.resolve();
    let latestToken: string | null = null;
    let authSignedOut = false;
    let currentStatus: BarRealtimeStatus = 'connecting';

    const updateStatus = (next: BarRealtimeStatus) => {
      if (disposed || next === currentStatus) return;
      currentStatus = next;
      setStatus(next);
    };

    const clearRetryTimer = () => {
      if (retryTimer === null) return;
      window.clearTimeout(retryTimer);
      retryTimer = null;
    };
    const clearConnectTimer = () => {
      if (connectTimer === null) return;
      window.clearTimeout(connectTimer);
      connectTimer = null;
    };
    const clearSubscribeTimer = () => {
      if (subscribeTimer === null) return;
      window.clearTimeout(subscribeTimer);
      subscribeTimer = null;
    };

    const removeChannelSafely = (target: BarChannel): Promise<void> => {
      let settled = false;
      return new Promise<void>((resolve) => {
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          resolve();
        };
        const timeout = window.setTimeout(() => {
          forceDetachChannel(client, target);
          finish();
        }, CHANNEL_REMOVE_TIMEOUT_MS);
        try {
          Promise.resolve(client.removeChannel(target)).then(
            () => finish(),
            (error) => {
              logBarClientDiagnostic('realtime-cleanup', 'remove_channel_failed', {
                detail: summarizeDiagnosticError(error),
              });
              finish();
            }
          );
        } catch (error) {
          logBarClientDiagnostic('realtime-cleanup', 'remove_channel_failed', {
            detail: summarizeDiagnosticError(error),
          });
          finish();
        }
      });
    };

    const disownChannel = (): Promise<void> => {
      clearSubscribeTimer();
      const old = channel;
      channel = null;
      if (!old) return Promise.resolve();
      const removal = removeChannelSafely(old);
      removalPromise = Promise.allSettled([removalPromise, removal]).then(() => undefined);
      return removal;
    };

    const scheduleReconnect = (reason: string) => {
      if (disposed || subscribed || authSignedOut || retryTimer !== null) return;
      if (document.visibilityState === 'hidden' || navigator.onLine === false) {
        updateStatus(navigator.onLine === false ? 'unavailable' : 'reconnecting');
        return;
      }
      attempt = Math.min(attempt + 1, 10);
      const delayMs = realtimeReconnectDelay(attempt);
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (disposed || subscribed || authSignedOut) return;
        if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
        void connect();
      }, delayMs);
      logBarClientDiagnostic('realtime-reconnect', 'scheduled', {
        attempt,
        delayMs,
        detail: reason,
      });
    };

    const failAttempt = (
      opId: number,
      target: BarChannel | null,
      reason: string,
      error?: unknown
    ) => {
      if (disposed || opId !== operationId) return;
      if (target && channel !== target) return;
      operationId += 1;
      clearConnectTimer();
      clearSubscribeTimer();
      connecting = false;
      subscribed = false;
      logBarClientDiagnostic('realtime-channel', reason, {
        attempt: attempt + 1,
        detail: summarizeDiagnosticError(error),
      });
      if (target || channel) void disownChannel();
      updateStatus(navigator.onLine === false ? 'unavailable' : 'reconnecting');
      scheduleReconnect(reason);
    };

    async function connect(): Promise<void> {
      if (disposed || connecting || subscribed || authSignedOut) return;
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      connecting = true;
      const opId = ++operationId;
      clearRetryTimer();
      updateStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      connectTimer = window.setTimeout(() => {
        connectTimer = null;
        failAttempt(
          opId,
          channel,
          channel ? 'subscribe_timeout' : 'connect_timeout'
        );
      }, CONNECT_TIMEOUT_MS);

      await Promise.allSettled([removalPromise]);
      if (disposed || opId !== operationId) return;
      if (channel) {
        const removal = disownChannel();
        await Promise.allSettled([removal]);
        if (disposed || opId !== operationId) return;
      }

      // Always resolve the current session first: getSession refreshes an
      // expired access token and the auth listener below keeps it fresh.
      let token = latestToken;
      try {
        const { data, error } = await client.auth.getSession();
        if (error) {
          logBarClientDiagnostic('realtime-auth', 'session_failed', {
            detail: summarizeDiagnosticError(error),
          });
        }
        const sessionToken = data.session?.access_token ?? null;
        if (sessionToken && !latestToken) {
          latestToken = sessionToken;
        }
      } catch (error) {
        logBarClientDiagnostic('realtime-auth', 'session_failed', {
          detail: summarizeDiagnosticError(error),
        });
      }
      if (disposed || opId !== operationId) return;
      token = latestToken ?? token;

      if (!token) {
        logBarClientDiagnostic('realtime-auth', 'missing_session_token');
        clearConnectTimer();
        connecting = false;
        updateStatus('unavailable');
        scheduleReconnect('auth_missing_session');
        return;
      }

      try {
        await client.realtime.setAuth(token);
        if (latestToken && latestToken !== token) {
          await client.realtime.setAuth(latestToken);
        }
      } catch (error) {
        if (disposed || opId !== operationId) return;
        logBarClientDiagnostic('realtime-auth', 'set_auth_failed', {
          detail: summarizeDiagnosticError(error),
        });
        clearConnectTimer();
        connecting = false;
        updateStatus('unavailable');
        scheduleReconnect('auth_set_failed');
        return;
      }
      if (disposed || opId !== operationId) return;

      let nextChannel: BarChannel;
      try {
        nextChannel = client.channel(BAR_REALTIME_CHANNEL, {
          config: { private: true },
        });
      } catch (error) {
        clearConnectTimer();
        connecting = false;
        updateStatus('unavailable');
        logBarClientDiagnostic('realtime-channel', 'channel_create_failed', {
          detail: summarizeDiagnosticError(error),
        });
        scheduleReconnect('channel_create_failed');
        return;
      }

      channel = nextChannel;
      clearSubscribeTimer();
      subscribeTimer = window.setTimeout(() => {
        subscribeTimer = null;
        failAttempt(opId, nextChannel, 'subscribe_timeout');
      }, SUBSCRIBE_TIMEOUT_MS);

      try {
        nextChannel
          .on('broadcast', { event: BAR_REALTIME_EVENT }, (event) => {
            if (disposed || channel !== nextChannel) return;
            const message = parseBarRealtimeMessage(
              (event as { payload?: unknown } | null)?.payload
            );
            if (message) onMessageRef.current(message);
          })
          .subscribe((nextStatus, error) => {
            if (disposed || channel !== nextChannel) return;
            if (nextStatus === 'SUBSCRIBED') {
              clearConnectTimer();
              clearSubscribeTimer();
              connecting = false;
              subscribed = true;
              attempt = 0;
              updateStatus('live');
              onResyncRef.current();
              return;
            }
            if (
              nextStatus === 'CHANNEL_ERROR' ||
              nextStatus === 'TIMED_OUT' ||
              nextStatus === 'CLOSED'
            ) {
              failAttempt(
                opId,
                nextChannel,
                classifyChannelFailure(nextStatus, error),
                error
              );
            }
          });
      } catch (error) {
        failAttempt(opId, nextChannel, 'subscribe_failed', error);
      }
    }

    const cancelForOffline = () => {
      operationId += 1;
      clearRetryTimer();
      clearConnectTimer();
      clearSubscribeTimer();
      connecting = false;
      subscribed = false;
      if (channel) void disownChannel();
      updateStatus('unavailable');
    };

    const onOnline = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') return;
      onResyncRef.current();
      if (authSignedOut) return;
      if (!subscribed && !connecting) {
        attempt = 0;
        void connect();
      }
    };

    const onOffline = () => {
      if (disposed) return;
      cancelForOffline();
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        // Do not run background reconnect loops; we will reconnect and resync
        // immediately when the tab becomes visible again.
        clearRetryTimer();
        return;
      }
      onResyncRef.current();
      if (authSignedOut) return;
      const socketAlive =
        typeof client.realtime.isConnected !== 'function' || client.realtime.isConnected();
      if (subscribed && !socketAlive) {
        operationId += 1;
        connecting = false;
        subscribed = false;
        clearConnectTimer();
        clearSubscribeTimer();
        if (channel) void disownChannel();
      }
      if (!subscribed && !connecting) {
        attempt = 0;
        void connect();
      }
    };

    let authSubscription: {
      unsubscribe?: () => void;
    } | null = null;
    try {
      const authListener = client.auth.onAuthStateChange?.((event, session) => {
        if (disposed) return;
        if (event === 'SIGNED_OUT') {
          latestToken = null;
          authSignedOut = true;
          operationId += 1;
          clearRetryTimer();
          clearConnectTimer();
          clearSubscribeTimer();
          connecting = false;
          subscribed = false;
          if (channel) void disownChannel();
          updateStatus('unavailable');
          return;
        }
        const nextToken = session?.access_token ?? null;
        if (nextToken) {
          latestToken = nextToken;
          authSignedOut = false;
          void Promise.resolve(client.realtime.setAuth(nextToken)).catch((error) => {
            logBarClientDiagnostic('realtime-auth', 'set_auth_failed', {
              detail: summarizeDiagnosticError(error),
            });
          });
          if (!subscribed && !connecting && document.visibilityState !== 'hidden') {
            attempt = 0;
            void connect();
          }
        }
      });
      authSubscription = authListener?.data?.subscription ?? null;
    } catch (error) {
      logBarClientDiagnostic('realtime-auth', 'auth_listener_failed', {
        detail: summarizeDiagnosticError(error),
      });
    }

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    setStatus('connecting');
    currentStatus = 'connecting';
    void connect();

    return () => {
      disposed = true;
      operationId += 1;
      connecting = false;
      subscribed = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearRetryTimer();
      clearConnectTimer();
      clearSubscribeTimer();
      try {
        authSubscription?.unsubscribe?.();
      } catch {
        /* auth client may already be torn down */
      }
      const old = channel;
      channel = null;
      if (old) {
        try {
          void Promise.resolve(client.removeChannel(old)).catch(() => undefined);
        } catch {
          /* client is being torn down */
        }
      }
    };
  }, [enabled]);

  return status;
}
