'use client';

import { useEffect, useRef, useState } from 'react';

import { createClient } from '@/lib/supabase/client';
import {
  BAR_REALTIME_CHANNEL,
  BAR_REALTIME_EVENT,
  parseBarRealtimeMessage,
  type BarRealtimeMessage,
} from '@/lib/bar/realtime';

export type BarRealtimeStatus = 'disabled' | 'connecting' | 'connected' | 'reconnecting';

/**
 * Subscribe to the private bar:room Broadcast channel. Realtime is only a
 * notification layer: HTTP state sync still reconciles missed messages after
 * subscribe/reconnect, and polling remains the fallback when Realtime is not
 * configured or authorization is unavailable.
 */
export function useBarRealtime(
  enabled: boolean,
  onMessage: (message: BarRealtimeMessage) => void,
  onResync: () => void
): BarRealtimeStatus {
  const [status, setStatus] = useState<BarRealtimeStatus>('disabled');
  const onMessageRef = useRef(onMessage);
  const onResyncRef = useRef(onResync);

  useEffect(() => {
    onMessageRef.current = onMessage;
    onResyncRef.current = onResync;
  }, [onMessage, onResync]);

  useEffect(() => {
    if (!enabled) {
      setStatus('disabled');
      return;
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      setStatus('disabled');
      return;
    }

    let disposed = false;
    let attempt = 0;
    let connecting = false;
    let subscribed = false;
    let retryTimer: number | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;

    let client: ReturnType<typeof createClient>;
    try {
      client = createClient();
    } catch {
      setStatus('disabled');
      return;
    }

    const removeChannel = () => {
      const old = channel;
      channel = null;
      if (!old) return;
      try {
        void client.removeChannel(old);
      } catch {
        /* the client is being torn down */
      }
    };

    const scheduleReconnect = () => {
      if (disposed || retryTimer !== null) return;
      attempt += 1;
      const base = Math.min(1000 * 2 ** Math.min(attempt - 1, 5), 30_000);
      const delay = Math.min(30_000, Math.round(base + base * 0.25 * Math.random()));
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (disposed || document.visibilityState === 'hidden') return;
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (disposed || connecting) return;
      connecting = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      removeChannel();
      subscribed = false;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        const { data } = await client.auth.getSession();
        await client.realtime.setAuth(data.session?.access_token ?? null);
      } catch {
        /* private auth failure falls through to CHANNEL_ERROR + polling */
      }
      if (disposed) {
        connecting = false;
        return;
      }

      const nextChannel = client.channel(BAR_REALTIME_CHANNEL, {
        config: { private: true },
      });
      channel = nextChannel;
      nextChannel
        .on('broadcast', { event: BAR_REALTIME_EVENT }, (event) => {
          if (disposed || channel !== nextChannel) return;
          const message = parseBarRealtimeMessage(
            (event as { payload?: unknown } | null)?.payload
          );
          if (message) onMessageRef.current(message);
        })
        .subscribe((nextStatus) => {
          if (disposed || channel !== nextChannel) return;
          if (nextStatus === 'SUBSCRIBED') {
            connecting = false;
            subscribed = true;
            attempt = 0;
            setStatus('connected');
            onResyncRef.current();
          } else if (
            nextStatus === 'CHANNEL_ERROR' ||
            nextStatus === 'TIMED_OUT' ||
            nextStatus === 'CLOSED'
          ) {
            connecting = false;
            subscribed = false;
            setStatus('reconnecting');
            scheduleReconnect();
          }
        });
    };

    const onOnline = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      onResyncRef.current();
      if (!subscribed && !connecting) {
        attempt = 0;
        void connect();
      }
    };

    const onVisibilityChange = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      onResyncRef.current();
      if (!subscribed && !connecting) void connect();
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    void connect();

    return () => {
      disposed = true;
      connecting = false;
      subscribed = false;
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = null;
      removeChannel();
    };
  }, [enabled]);

  return status;
}
