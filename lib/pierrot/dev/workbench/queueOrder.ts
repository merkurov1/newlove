/**
 * One deterministic queue order shared by the server-side dispatcher, the
 * owner-facing queue list and the SQL queue-head guard.
 *
 * FIFO is the contract: queue_position first, then queued_at, then a stable
 * tie-breaker. Priority is deliberately not part of this order, so a high
 * priority task can never jump ahead of an older queue_position. If priority
 * ever becomes part of the business policy again, both this comparator and
 * `pierrot_dev_queue_is_head(uuid)` must change in the same commit.
 */

export type QueueOrderFields = {
  id: string;
  queuePosition: number | null;
  queuedAt: string | null;
  createdAt: string | null;
};

export type QueueFifoOrderColumn = {
  column: 'queue_position' | 'queued_at' | 'created_at' | 'id';
  ascending: boolean;
  nullsFirst: boolean;
};

/**
 * Mirrored by `ORDER BY` in migrations/2026-12-18_pierrot_dev_queue_fifo_alignment.sql.
 * The migration test asserts the two definitions stay in sync.
 */
export const QUEUE_FIFO_ORDER: readonly QueueFifoOrderColumn[] = [
  { column: 'queue_position', ascending: true, nullsFirst: false },
  { column: 'queued_at', ascending: true, nullsFirst: true },
  { column: 'created_at', ascending: true, nullsFirst: false },
  { column: 'id', ascending: true, nullsFirst: false },
] as const;

function parseTimestamp(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareNullableNumber(
  left: number | null,
  right: number | null,
  nullsFirst: boolean
): number {
  if (left === right) return 0;
  if (left === null) return nullsFirst ? -1 : 1;
  if (right === null) return nullsFirst ? 1 : -1;
  return left < right ? -1 : 1;
}

function compareNullableString(
  left: string | null,
  right: string | null,
  nullsFirst: boolean
): number {
  if (left === right) return 0;
  if (left === null) return nullsFirst ? -1 : 1;
  if (right === null) return nullsFirst ? 1 : -1;
  return left < right ? -1 : 1;
}

/**
 * Stable FIFO comparison. Null queue_position sorts last; null queued_at sorts
 * first. Equal timestamps fall back to created_at and then id, so the order is
 * deterministic even for rows created in the same millisecond.
 */
export function compareQueueFifo(left: QueueOrderFields, right: QueueOrderFields): number {
  const byPosition = compareNullableNumber(left.queuePosition, right.queuePosition, false);
  if (byPosition !== 0) return byPosition;

  const byQueuedAt = compareNullableNumber(
    parseTimestamp(left.queuedAt),
    parseTimestamp(right.queuedAt),
    true
  );
  if (byQueuedAt !== 0) return byQueuedAt;

  const byCreatedAt = compareNullableNumber(
    parseTimestamp(left.createdAt),
    parseTimestamp(right.createdAt),
    false
  );
  if (byCreatedAt !== 0) return byCreatedAt;

  return compareNullableString(left.id || null, right.id || null, false);
}

export function sortQueueFifo<T extends QueueOrderFields>(tasks: readonly T[]): T[] {
  return [...tasks].sort(compareQueueFifo);
}
