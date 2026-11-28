import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  deliverVigilChannelEvent,
  enqueueVigilChannelEvent,
  type VigilChannelNotificationResult,
} from '@/lib/vigil/channelOutbox';
import { publishVigilChannelPost } from '@/lib/vigil/channelPost';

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
  input: { identityKey: string; sparkAt: string }
): Promise<VigilChannelNotificationResult & { durable: boolean }> {
  const enqueued = await enqueueVigilChannelEvent(supabaseAdmin, input);

  if (!enqueued.ok) {
    try {
      const result = await publishVigilChannelPost();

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
    enqueued.eventKey
  );

  return { ...result, durable: true };
}
