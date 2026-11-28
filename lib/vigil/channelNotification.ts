import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  deliverVigilChannelEvent,
  enqueueVigilChannelEvent,
  type VigilChannelDeliveryDeps,
  type VigilChannelNotificationResult,
} from '@/lib/vigil/channelOutbox';
import { publishVigilChannelPost } from '@/lib/vigil/channelPost';
import { getVigilLiveHeartTotal } from '@/lib/vigil/liveTotal';

assertServerOnly('lib/vigil/channelNotification');

/**
 * Announces one accepted spark.
 *
 * With the additive outbox migration applied, the event is durable and a
 * Telegram failure leaves a retryable row instead of losing the message. Until
 * that migration exists the route keeps the previous best-effort behaviour, so
 * a deploy cannot remove the announcement entirely.
 */
export async function notifyVigilChannelSpark(
  supabaseAdmin: SupabaseClient,
  input: { identityKey: string; sparkAt: string },
  deps: VigilChannelDeliveryDeps = {}
): Promise<VigilChannelNotificationResult & { durable: boolean }> {
  const enqueued = await enqueueVigilChannelEvent(supabaseAdmin, input);

  if (!enqueued.ok) {
    const total = await getVigilLiveHeartTotal(supabaseAdmin);

    if (total === null) {
      return {
        ok: false,
        eventKey: enqueued.eventKey,
        delivered: false,
        reason: 'total_unavailable',
        durable: false,
      };
    }

    try {
      const result = await publishVigilChannelPost({ ...deps, total });

      return {
        ok: result.ok,
        eventKey: enqueued.eventKey,
        delivered: result.ok,
        durable: false,
        ...(result.ok ? {} : { reason: result.reason }),
      };
    } catch {
      return {
        ok: false,
        eventKey: enqueued.eventKey,
        delivered: false,
        reason: 'request_failed',
        durable: false,
      };
    }
  }

  const result = await deliverVigilChannelEvent(
    supabaseAdmin,
    enqueued.eventKey,
    deps
  );

  return { ...result, durable: true };
}
