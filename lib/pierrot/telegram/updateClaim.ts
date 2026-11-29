import type { SupabaseClient } from '@supabase/supabase-js';
import { claimTelegramUpdate, releaseTelegramUpdateClaim } from '@/lib/telegram/updateIdempotency';
import {
  claimTelegramUpdateLease,
  completeTelegramUpdateLease,
  failTelegramUpdateLease,
} from './lifecycle';

/**
 * One place that decides how an incoming Telegram update is claimed and how the
 * claim is finalised.
 *
 * Two durable mechanisms exist in production:
 *
 * 1. `telegram_update_leases` — lease based; a live lease blocks parallel
 *    workers, an expired lease is reclaimed, `completed` is permanent.
 * 2. `ingest_log` — the older unique-key claim. It is used only when the lease
 *    table is unavailable (for example before the additive migration is
 *    applied). A successful row is permanent; it is released only when the
 *    handler failed before any user-visible delivery.
 *
 * The ordering is fail-closed: if both mechanisms are unavailable the webhook
 * answers 503 and Telegram retries instead of processing the update unguarded.
 */

export type TelegramUpdateClaimState =
  | {
      kind: 'process';
      via: 'lifecycle' | 'legacy';
      updateId: number | string;
      leaseOwner: string;
    }
  | { kind: 'duplicate' }
  | { kind: 'in_progress' }
  | { kind: 'failed_permanent' }
  | { kind: 'unavailable' };

export async function beginTelegramUpdate(input: {
  store: SupabaseClient;
  updateId: number | string;
  leaseOwner: string;
}): Promise<TelegramUpdateClaimState> {
  let lease: Awaited<ReturnType<typeof claimTelegramUpdateLease>> = 'unavailable';

  try {
    lease = await claimTelegramUpdateLease(input.store, input.updateId, {
      leaseOwner: input.leaseOwner,
    });
  } catch {
    lease = 'unavailable';
  }

  if (lease === 'duplicate') return { kind: 'duplicate' };
  if (lease === 'in_progress') return { kind: 'in_progress' };
  if (lease === 'failed_permanent') return { kind: 'failed_permanent' };

  if (lease === 'claimed' || lease === 'reclaim') {
    return {
      kind: 'process',
      via: 'lifecycle',
      updateId: input.updateId,
      leaseOwner: input.leaseOwner,
    };
  }

  // The additive lease migration may not be applied yet. Fall back to the
  // existing ingest_log claim so production keeps working.
  try {
    const legacy = await claimTelegramUpdate(input.store, input.updateId);

    if (legacy === 'duplicate') return { kind: 'duplicate' };
    if (legacy === 'unavailable') return { kind: 'unavailable' };

    return {
      kind: 'process',
      via: 'legacy',
      updateId: input.updateId,
      leaseOwner: input.leaseOwner,
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

/**
 * Called after the handler returns or throws.
 *
 * `delivered` is the decisive bit:
 * - delivered=true  -> permanent dedupe. A retry must never send a second answer.
 * - delivered=false -> a pre-delivery failure is safe to retry. Release the
 *   legacy row or mark the lease failed so the next delivery can reclaim it.
 */
export async function finishTelegramUpdate(input: {
  store: SupabaseClient;
  claim: TelegramUpdateClaimState;
  failed: boolean;
  delivered: boolean;
  errorCode?: string | null;
}): Promise<void> {
  if (input.claim.kind !== 'process') return;

  const retryable = input.failed && !input.delivered;

  if (input.claim.via === 'legacy') {
    if (retryable) {
      await releaseTelegramUpdateClaim(input.store, input.claim.updateId).catch(() => undefined);
    }
    return;
  }

  if (retryable) {
    await failTelegramUpdateLease(
      input.store,
      input.claim.updateId,
      input.claim.leaseOwner,
      input.errorCode || 'handler_failed'
    ).catch(() => undefined);
    return;
  }

  await completeTelegramUpdateLease(
    input.store,
    input.claim.updateId,
    input.claim.leaseOwner
  ).catch(() => undefined);
}

/**
 * Delivery marker used by the webhook: once Telegram accepted one message, the
 * update is completed immediately. If the process dies right after sending,
 * the redelivered update is acknowledged as a duplicate instead of answering
 * twice.
 */
export function completeClaimOnDelivery(
  store: SupabaseClient,
  claim: TelegramUpdateClaimState
): (() => Promise<void>) | undefined {
  if (claim.kind !== 'process' || claim.via !== 'lifecycle') return undefined;

  return async () => {
    // The message is already delivered. A slow database marker must not hold
    // the reply path long enough for the platform to kill the function.
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        completeTelegramUpdateLease(store, claim.updateId, claim.leaseOwner).catch(() => undefined),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 5_000);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
