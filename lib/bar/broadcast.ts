import type { SupabaseClient } from '@supabase/supabase-js';

import {
  BAR_REALTIME_CHANNEL,
  BAR_REALTIME_EVENT,
  type BarRealtimeMessage,
} from './realtime';
import { logBarError } from './server';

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
  if (typeof client.channel !== 'function') return;

  let channel: ReturnType<SupabaseClient['channel']> | null = null;
  try {
    channel = supabase.channel(BAR_REALTIME_CHANNEL, {
      config: { private: true },
    });
    const realtimeChannel = channel as ReturnType<SupabaseClient['channel']> & {
      httpSend?: unknown;
    };
    if (typeof realtimeChannel.httpSend !== 'function') return;
    const result = await channel.httpSend(BAR_REALTIME_EVENT, message, { timeout: 4000 });
    if (!result.success) {
      const failure = result as { status?: number; error?: string };
      logBarError('realtime-broadcast', `${failure.status ?? 'error'} ${failure.error ?? ''}`);
    }
  } catch (error) {
    logBarError('realtime-broadcast', error);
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
