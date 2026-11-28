import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  publishVigilChannelPost,
  type VigilChannelPostDeps,
  type VigilChannelPostResult,
} from '@/lib/vigil/channelPost';
import { getVigilLiveHeartTotal } from '@/lib/vigil/liveTotal';

assertServerOnly('lib/vigil/channelOutbox');

export type VigilChannelDeliveryDeps = Omit<VigilChannelPostDeps, 'total'>;

export const VIGIL_CHANNEL_OUTBOX_TABLE = 'vigil_channel_outbox';
export const VIGIL_CHANNEL_OUTBOX_MAX_ATTEMPTS_BEFORE_HOUR = 8;

type OutboxRow = {
  event_key: string;
  identity_key?: string;
  spark_at?: string;
  status?: string;
  attempts?: number | null;
  next_attempt_at?: string | null;
};

export type VigilChannelNotificationResult = {
  ok: boolean;
  eventKey: string;
  delivered: boolean;
  reason?:
    | 'enqueue_failed'
    | 'store_error'
    | 'not_pending'
    | 'not_configured'
    | 'request_failed'
    | 'total_unavailable';
};

/**
 * A deterministic key makes the notification idempotent for one accepted
 * spark. Hashing keeps the private identity namespace out of the event key
 * that may appear in operational logs.
 */
export function vigilChannelEventKey(
  identityKey: string,
  sparkAt: string
): string {
  return createHash('sha256')
    .update(`${identityKey}\n${sparkAt}`)
    .digest('hex');
}

function backoffIso(attempts: number, nowMs: number): string {
  const exponent = Math.min(
    VIGIL_CHANNEL_OUTBOX_MAX_ATTEMPTS_BEFORE_HOUR,
    Math.max(0, attempts - 1)
  );
  const delayMs = Math.min(60 * 60 * 1000, 60 * 1000 * 2 ** exponent);

  return new Date(nowMs + delayMs).toISOString();
}

export async function enqueueVigilChannelEvent(
  supabaseAdmin: SupabaseClient,
  input: { identityKey: string; sparkAt: string }
): Promise<{ ok: boolean; eventKey: string }> {
  const eventKey = vigilChannelEventKey(input.identityKey, input.sparkAt);
  const nowISO = new Date().toISOString();

  try {
    const { error } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .upsert(
        {
          event_key: eventKey,
          identity_key: input.identityKey,
          spark_at: input.sparkAt,
          status: 'pending',
          attempts: 0,
          created_at: nowISO,
          updated_at: nowISO,
        },
        { onConflict: 'event_key', ignoreDuplicates: true }
      );

    if (error) {
      console.warn(
        'Vigil channel outbox enqueue failed:',
        error.message || 'unknown error'
      );
      return { ok: false, eventKey };
    }

    return { ok: true, eventKey };
  } catch (error) {
    console.warn(
      'Vigil channel outbox enqueue failed:',
      error instanceof Error ? error.message : 'unknown error'
    );
    return { ok: false, eventKey };
  }
}

/**
 * Claims and delivers one pending event.
 *
 * The conditional `status = 'pending'` update is the delivery lock. A second
 * worker or a retry sees no row and therefore cannot send a duplicate. A
 * Telegram failure puts the row back to `pending` with backoff; it never
 * changes the already-committed spark.
 */
export async function deliverVigilChannelEvent(
  supabaseAdmin: SupabaseClient,
  eventKey: string,
  deps: VigilChannelDeliveryDeps = {},
  nowMs: number = Date.now()
): Promise<VigilChannelNotificationResult> {
  let row: OutboxRow | null = null;

  try {
    const { data, error } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .select('event_key,attempts,status')
      .eq('event_key', eventKey)
      .maybeSingle();

    if (error) {
      return { ok: false, eventKey, delivered: false, reason: 'store_error' };
    }

    row = data as OutboxRow | null;
  } catch {
    return { ok: false, eventKey, delivered: false, reason: 'store_error' };
  }

  if (!row || row.status !== 'pending') {
    return { ok: false, eventKey, delivered: false, reason: 'not_pending' };
  }

  const attempts = Math.max(0, Number(row.attempts ?? 0)) + 1;
  const claimedAt = new Date(nowMs).toISOString();

  try {
    const { data: claimed, error: claimError } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .update({
        status: 'sending',
        attempts,
        claimed_at: claimedAt,
        updated_at: claimedAt,
      })
      .eq('event_key', eventKey)
      .eq('status', 'pending')
      .select('event_key')
      .maybeSingle();

    if (claimError) {
      return { ok: false, eventKey, delivered: false, reason: 'store_error' };
    }

    if (!claimed) {
      return { ok: false, eventKey, delivered: false, reason: 'not_pending' };
    }
  } catch {
    return { ok: false, eventKey, delivered: false, reason: 'store_error' };
  }

  // Read the authoritative total immediately before sending. The metrics
  // counter is advanced in the same transaction as the committed claim, so a
  // concurrent spark can only make this number newer, never lose a heart.
  const total = await getVigilLiveHeartTotal(supabaseAdmin);

  if (total === null) {
    const { error } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .update({
        status: 'pending',
        attempts,
        last_error: 'total_unavailable',
        next_attempt_at: backoffIso(attempts, nowMs),
        updated_at: new Date(nowMs).toISOString(),
      })
      .eq('event_key', eventKey)
      .eq('status', 'sending');

    if (error) {
      return { ok: false, eventKey, delivered: false, reason: 'store_error' };
    }

    return {
      ok: false,
      eventKey,
      delivered: false,
      reason: 'total_unavailable',
    };
  }

  let result: VigilChannelPostResult;

  try {
    result = await publishVigilChannelPost({ ...deps, total });
  } catch {
    result = { ok: false, reason: 'request_failed' };
  }

  try {
    if (result.ok) {
      const { error } = await supabaseAdmin
        .from(VIGIL_CHANNEL_OUTBOX_TABLE)
        .update({
          status: 'sent',
          message_id: result.messageId,
          chat_id: result.chatId,
          sent_at: new Date(nowMs).toISOString(),
          last_error: null,
          next_attempt_at: null,
          updated_at: new Date(nowMs).toISOString(),
        })
        .eq('event_key', eventKey)
        .eq('status', 'sending');

      if (error) {
        return { ok: false, eventKey, delivered: true, reason: 'store_error' };
      }

      return { ok: true, eventKey, delivered: true };
    }

    const { error } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .update({
        status: 'pending',
        attempts,
        last_error: result.reason,
        next_attempt_at: backoffIso(attempts, nowMs),
        updated_at: new Date(nowMs).toISOString(),
      })
      .eq('event_key', eventKey)
      .eq('status', 'sending');

    if (error) {
      return { ok: false, eventKey, delivered: false, reason: 'store_error' };
    }

    return {
      ok: false,
      eventKey,
      delivered: false,
      reason: result.reason,
    };
  } catch {
    return { ok: false, eventKey, delivered: false, reason: 'store_error' };
  }
}

/**
 * Retries due pending events. Safe to call from a scheduler or after a claim:
 * delivery is idempotent per `event_key`.
 */
export async function flushVigilChannelOutbox(
  supabaseAdmin: SupabaseClient,
  options: { limit?: number; nowMs?: number; deps?: VigilChannelDeliveryDeps } = {}
): Promise<{
  ok: boolean;
  processed: number;
  delivered: number;
  reason?: string;
}> {
  const limit = Math.max(1, Math.min(50, options.limit ?? 10));
  const nowMs = options.nowMs ?? Date.now();
  const nowISO = new Date(nowMs).toISOString();

  try {
    const { data, error } = await supabaseAdmin
      .from(VIGIL_CHANNEL_OUTBOX_TABLE)
      .select('event_key')
      .eq('status', 'pending')
      .or(`next_attempt_at.is.null,next_attempt_at.lte."${nowISO}"`)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) {
      return {
        ok: false,
        processed: 0,
        delivered: 0,
        reason: error.message || 'store_error',
      };
    }

    const rows = (data as Array<{ event_key?: unknown }> | null) ?? [];
    let processed = 0;
    let delivered = 0;

    for (const row of rows) {
      if (typeof row.event_key !== 'string' || !row.event_key) continue;

      const result = await deliverVigilChannelEvent(
        supabaseAdmin,
        row.event_key,
        options.deps,
        nowMs
      );

      if (result.reason === 'not_pending') continue;

      processed += 1;

      if (result.delivered) delivered += 1;
    }

    return { ok: true, processed, delivered };
  } catch (error) {
    return {
      ok: false,
      processed: 0,
      delivered: 0,
      reason: error instanceof Error ? error.message : 'store_error',
    };
  }
}
