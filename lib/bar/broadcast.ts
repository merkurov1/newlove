import type { SupabaseClient } from '@supabase/supabase-js';

import {
  BAR_REALTIME_CHANNEL,
  BAR_REALTIME_EVENT,
  type BarRealtimeMessage,
} from './realtime';
import { logBarError } from './server';

function classifyBroadcastFailure(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');
  const lower = message.toLowerCase();
  if (/timeout|aborted|abort/.test(lower)) return 'realtime-broadcast-timeout';
  if (/permission|unauthor|forbidden|401|403|\bjwt\b|claim|policy|\brls\b/.test(lower)) {
    return 'realtime-broadcast-auth-failed';
  }
  if (/404|not found|v2\.97/.test(lower)) return 'realtime-broadcast-endpoint-unavailable';
  return 'realtime-broadcast-publish-failed';
}

/**
 * Notify private Realtime subscribers that a message was persisted.
 * The database remains authoritative; a failed broadcast is recoverable by
 * the client's HTTP state sync, so this never fails the message request.
 */
export async function broadcastBarMessage(
  supabase: SupabaseClient,
  message: BarRealtimeMessage
): Promise<void> {
  const client = supabase as SupabaseClient & {
    channel?: unknown;
    removeChannel?: unknown;
  };
  if (typeof client.channel !== 'function') {
    logBarError('realtime-broadcast-unavailable', 'channel_api_unavailable');
    return;
  }

  let channel: ReturnType<SupabaseClient['channel']> | null = null;
  try {
    // The service-role server client is fresh per request and has not connected
    // its websocket, so httpSend() needs an explicit Authorization token.
    if (typeof supabase.realtime?.setAuth === 'function') {
      await supabase.realtime.setAuth();
    }
    channel = supabase.channel(BAR_REALTIME_CHANNEL, {
      config: { private: true },
    });
    const realtimeChannel = channel as ReturnType<SupabaseClient['channel']> & {
      httpSend?: unknown;
    };
    if (typeof realtimeChannel.httpSend !== 'function') {
      logBarError('realtime-broadcast-unavailable', 'http_send_unavailable');
      return;
    }
    const result = await realtimeChannel.httpSend(BAR_REALTIME_EVENT, message, { timeout: 4000 });
    if (!result.success) {
      const failure = result as { status?: number; error?: string };
      logBarError(
        'realtime-broadcast-publish-failed',
        `topic=${BAR_REALTIME_CHANNEL} event=${BAR_REALTIME_EVENT} status=${failure.status ?? 'error'} ${failure.error ?? ''}`
      );
    }
  } catch (error) {
    const reason = classifyBroadcastFailure(error);
    const detail = error instanceof Error ? error.message : String(error ?? '');
    logBarError(reason, `topic=${BAR_REALTIME_CHANNEL} event=${BAR_REALTIME_EVENT} ${detail}`.trim());
  } finally {
    if (channel && typeof client.removeChannel === 'function') {
      try {
        await supabase.removeChannel(channel);
      } catch (error) {
        logBarError('realtime-broadcast-cleanup', error);
      }
    }
  }
}
