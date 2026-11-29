import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Durable Telegram update lifecycle:
 *   received -> processing -> completed | failed
 *
 * `processing` holds a short lease. A redelivery while the lease is live is
 * answered with a retryable 503, so Telegram does not lose the update and two
 * workers never answer the same message. If a worker dies, the lease expires
 * and the next delivery is reclaimed. `completed` is permanent deduplication.
 *
 * The decision function is pure so it can be tested without a database.
 */

export const TELEGRAM_UPDATE_LEASE_MS = 120_000;
export const TELEGRAM_UPDATE_MAX_ATTEMPTS = 5;

export type TelegramUpdateState = 'processing' | 'completed' | 'failed';

export type TelegramUpdateLease = {
  updateId: string;
  state: TelegramUpdateState;
  attempts: number;
  leaseOwner: string | null;
  leaseExpiresAt: number | null;
  errorCode: string | null;
};

export type TelegramUpdateClaim =
  | 'claimed'
  | 'reclaim'
  | 'in_progress'
  | 'duplicate'
  | 'failed_permanent'
  | 'unavailable';

export type TelegramUpdateDecision = Exclude<TelegramUpdateClaim, 'unavailable'>;

export function decideTelegramUpdateClaim(input: {
  existing: TelegramUpdateLease | null;
  now: number;
  maxAttempts?: number;
}): TelegramUpdateDecision {
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? TELEGRAM_UPDATE_MAX_ATTEMPTS));
  const existing = input.existing;

  if (!existing) return 'claimed';
  if (existing.state === 'completed') return 'duplicate';

  if (existing.state === 'processing') {
    if (existing.leaseExpiresAt !== null && existing.leaseExpiresAt > input.now) {
      return 'in_progress';
    }
    return existing.attempts >= maxAttempts ? 'failed_permanent' : 'reclaim';
  }

  if (existing.attempts >= maxAttempts) return 'failed_permanent';
  return 'reclaim';
}

function normalizeUpdateId(updateId: number | string): string | null {
  if (typeof updateId === 'number' && Number.isFinite(updateId)) {
    return String(Math.trunc(updateId));
  }
  if (typeof updateId === 'string' && /^\d{1,32}$/.test(updateId.trim())) {
    return updateId.trim();
  }
  return null;
}

function rowFrom(value: unknown): TelegramUpdateLease | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const state =
    record.state === 'completed' || record.state === 'failed' || record.state === 'processing'
      ? record.state
      : 'processing';
  const expires = typeof record.lease_expires_at === 'string' ? Date.parse(record.lease_expires_at) : NaN;

  return {
    updateId: String(record.update_id ?? ''),
    state,
    attempts: Number.isFinite(Number(record.attempts)) ? Number(record.attempts) : 1,
    leaseOwner: typeof record.lease_owner === 'string' ? record.lease_owner : null,
    leaseExpiresAt: Number.isFinite(expires) ? expires : null,
    errorCode: typeof record.error_code === 'string' ? record.error_code : null,
  };
}

function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message && /does not exist|schema cache/i.test(error.message))
  );
}

/**
 * The lifecycle lease is optional. Until the focused additive migration is
 * applied, every update used to take one failing INSERT and log PGRST205. Cache
 * the missing state briefly so production keeps using the legacy idempotency
 * path without noisy, repeated writes. A later migration is picked up within a
 * minute, and an explicit reset keeps tests deterministic.
 */
const MISSING_TABLE_RETRY_MS = 60_000;
let leaseTableMissingUntil = 0;

export function resetTelegramLeaseTableCache(): void {
  leaseTableMissingUntil = 0;
}

function isLeaseTableKnownMissing(now = Date.now()): boolean {
  return leaseTableMissingUntil > now;
}

function markLeaseTableMissing(now = Date.now()): void {
  leaseTableMissingUntil = now + MISSING_TABLE_RETRY_MS;
}

type LeaseRead = {
  missingTable: boolean;
  lease: TelegramUpdateLease | null;
};

async function readTelegramUpdateLeaseState(
  client: SupabaseClient,
  updateId: number | string
): Promise<LeaseRead> {
  const id = normalizeUpdateId(updateId);
  if (!id) return { missingTable: false, lease: null };

  const { data, error } = await client
    .from('telegram_update_leases')
    .select('update_id, state, attempts, lease_owner, lease_expires_at, error_code')
    .eq('update_id', id)
    .maybeSingle();

  if (error) {
    if (isMissingTable(error)) {
      markLeaseTableMissing();
      return { missingTable: true, lease: null };
    }
    throw error;
  }

  return { missingTable: false, lease: rowFrom(data) };
}

export async function readTelegramUpdateLease(
  client: SupabaseClient,
  updateId: number | string
): Promise<TelegramUpdateLease | null> {
  return (await readTelegramUpdateLeaseState(client, updateId)).lease;
}

export async function claimTelegramUpdateLease(
  client: SupabaseClient,
  updateId: number | string,
  options: { leaseOwner: string; now?: number; leaseMs?: number; maxAttempts?: number } = {
    leaseOwner: 'unknown',
  }
): Promise<TelegramUpdateClaim> {
  const id = normalizeUpdateId(updateId);
  if (!id) return 'unavailable';

  const now = options.now ?? Date.now();
  const leaseMs = Math.max(5_000, Math.trunc(options.leaseMs ?? TELEGRAM_UPDATE_LEASE_MS));
  const leaseOwner = String(options.leaseOwner || 'unknown').slice(0, 80);
  const leaseExpiresAt = new Date(now + leaseMs).toISOString();

  let existing: TelegramUpdateLease | null;

  if (isLeaseTableKnownMissing()) return 'unavailable';

  try {
    const state = await readTelegramUpdateLeaseState(client, id);
    if (state.missingTable) return 'unavailable';
    existing = state.lease;
  } catch (error) {
    console.error(
      '[telegram-lifecycle] Could not read lease:',
      error instanceof Error ? error.message : 'unknown'
    );
    return 'unavailable';
  }

  if (!existing) {
    const { error } = await client.from('telegram_update_leases').insert({
      update_id: id,
      state: 'processing',
      attempts: 1,
      lease_owner: leaseOwner,
      lease_expires_at: leaseExpiresAt,
      updated_at: new Date(now).toISOString(),
    });

    if (!error) return 'claimed';
    if (error.code === '23505') {
      // A concurrent delivery won the insert. Re-read and let the normal
      // decision answer `in_progress` or `duplicate`.
      try {
        const raced = await readTelegramUpdateLease(client, id);
        const decision = decideTelegramUpdateClaim({
          existing: raced,
          now,
          maxAttempts: options.maxAttempts,
        });
        return decision === 'claimed' ? 'in_progress' : decision;
      } catch {
        return 'in_progress';
      }
    }

    if (isMissingTable(error)) {
      // Optional table: fall back to the legacy idempotency path silently.
      markLeaseTableMissing(now);
      return 'unavailable';
    }

    console.error('[telegram-lifecycle] Could not create lease:', error.code || 'unknown');
    return 'unavailable';
  }

  const decision = decideTelegramUpdateClaim({
    existing,
    now,
    maxAttempts: options.maxAttempts,
  });

  if (decision === 'claimed') return 'in_progress';
  if (decision !== 'reclaim') return decision;

  const { data, error } = await client
    .from('telegram_update_leases')
    .update({
      state: 'processing',
      attempts: existing.attempts + 1,
      lease_owner: leaseOwner,
      lease_expires_at: leaseExpiresAt,
      error_code: null,
      updated_at: new Date(now).toISOString(),
    })
    .eq('update_id', id)
    .select('update_id')
    .maybeSingle();

  if (error) {
    if (isMissingTable(error)) {
      markLeaseTableMissing(now);
      return 'unavailable';
    }
    console.error('[telegram-lifecycle] Could not reclaim lease:', error.code || 'unknown');
    return 'unavailable';
  }

  return data ? 'reclaim' : 'in_progress';
}

export async function completeTelegramUpdateLease(
  client: SupabaseClient,
  updateId: number | string,
  leaseOwner: string
): Promise<void> {
  const id = normalizeUpdateId(updateId);
  if (!id) return;

  const { error } = await client
    .from('telegram_update_leases')
    .update({
      state: 'completed',
      lease_owner: String(leaseOwner || '').slice(0, 80) || null,
      lease_expires_at: null,
      error_code: null,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('update_id', id)
    .eq('lease_owner', String(leaseOwner || '').slice(0, 80));

  if (error && !isMissingTable(error)) {
    console.error('[telegram-lifecycle] Could not complete lease:', error.code || 'unknown');
  }
}

export async function failTelegramUpdateLease(
  client: SupabaseClient,
  updateId: number | string,
  leaseOwner: string,
  errorCode: string
): Promise<void> {
  const id = normalizeUpdateId(updateId);
  if (!id) return;

  const safeCode = /^[A-Za-z0-9_.:-]{1,80}$/.test(errorCode) ? errorCode : 'processing_failed';
  const { error } = await client
    .from('telegram_update_leases')
    .update({
      state: 'failed',
      lease_owner: String(leaseOwner || '').slice(0, 80) || null,
      lease_expires_at: null,
      error_code: safeCode,
      updated_at: new Date().toISOString(),
    })
    .eq('update_id', id)
    .eq('lease_owner', String(leaseOwner || '').slice(0, 80));

  if (error && !isMissingTable(error)) {
    console.error('[telegram-lifecycle] Could not fail lease:', error.code || 'unknown');
  }
}

/**
 * Opportunistic maintenance: expired processing rows are marked failed so a
 * later delivery can reclaim them immediately. It never marks a live lease or
 * a completed row.
 */
export async function recoverExpiredTelegramLeases(
  client: SupabaseClient,
  now = Date.now()
): Promise<number> {
  if (isLeaseTableKnownMissing(now)) return 0;

  const { data, error } = await client
    .from('telegram_update_leases')
    .update({
      state: 'failed',
      lease_owner: null,
      error_code: 'lease_expired',
      updated_at: new Date(now).toISOString(),
    })
    .eq('state', 'processing')
    .lt('lease_expires_at', new Date(now).toISOString())
    .select('update_id');

  if (error) {
    if (isMissingTable(error)) {
      markLeaseTableMissing(now);
    } else {
      console.error('[telegram-lifecycle] Could not recover leases:', error.code || 'unknown');
    }
    return 0;
  }

  return Array.isArray(data) ? data.length : 0;
}
