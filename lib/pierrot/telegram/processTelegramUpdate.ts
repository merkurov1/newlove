import type { SupabaseClient } from '@supabase/supabase-js';
import { recoverExpiredTelegramLeases } from './lifecycle';
import {
  runWithTelegramRequestContext,
  type TelegramRequestContext,
} from './requestContext';
import {
  beginTelegramUpdate,
  completeClaimOnDelivery,
  finishTelegramUpdate,
  type TelegramUpdateClaimState,
} from './updateClaim';

/**
 * Exactly-once webhook processing boundary.
 *
 * The claim is taken before any handler runs. The handler is always executed
 * inside a request context so a confirmed Telegram delivery is recorded even
 * when the process is killed a moment later. A failure after delivery is
 * acknowledged (no Telegram retry); a failure before delivery stays retryable.
 */

export type TelegramUpdateProcessResult =
  | { status: 'processed'; delivered: boolean }
  | { status: 'duplicate' }
  | { status: 'in_progress' }
  | { status: 'failed_permanent' }
  | { status: 'unavailable' }
  | { status: 'failed'; delivered: boolean; retryable: boolean; errorCode: string };

export type TelegramUpdateProcessorInput = {
  store: SupabaseClient;
  updateId: number | string;
  leaseOwner: string;
  ownerVerified: boolean;
  process: () => Promise<void>;
  /** Opportunistic expired-lease maintenance, at most once per call. */
  recoverExpired?: boolean;
};

function safeFailureCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;

    for (const candidate of [record.code, record.name]) {
      if (
        typeof candidate === 'string' &&
        /^[A-Za-z0-9_.:-]{1,80}$/.test(candidate) &&
        !/^[a-z0-9+/=]{40,}$/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  return 'handler_failed';
}

export async function processTelegramUpdate(
  input: TelegramUpdateProcessorInput
): Promise<TelegramUpdateProcessResult> {
  const claim: TelegramUpdateClaimState = await beginTelegramUpdate({
    store: input.store,
    updateId: input.updateId,
    leaseOwner: input.leaseOwner,
  });

  if (claim.kind === 'duplicate') return { status: 'duplicate' };
  if (claim.kind === 'in_progress') return { status: 'in_progress' };
  if (claim.kind === 'failed_permanent') return { status: 'failed_permanent' };
  if (claim.kind === 'unavailable') return { status: 'unavailable' };

  if (input.recoverExpired && claim.via === 'lifecycle') {
    await recoverExpiredTelegramLeases(input.store).catch(() => 0);
  }

  const context: TelegramRequestContext = {
    ownerVerified: input.ownerVerified,
    delivered: false,
    onFirstDelivery: completeClaimOnDelivery(input.store, claim),
  };

  try {
    await runWithTelegramRequestContext(context, input.process);

    await finishTelegramUpdate({
      store: input.store,
      claim,
      failed: false,
      delivered: context.delivered,
    });

    return { status: 'processed', delivered: context.delivered };
  } catch (error) {
    const errorCode = safeFailureCode(error);

    await finishTelegramUpdate({
      store: input.store,
      claim,
      failed: true,
      delivered: context.delivered,
      errorCode,
    });

    return {
      status: 'failed',
      delivered: context.delivered,
      retryable: !context.delivered,
      errorCode,
    };
  }
}
