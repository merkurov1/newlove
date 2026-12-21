import { isMessageVisible } from './logic';

export const BAR_REALTIME_CHANNEL = 'bar:room';
export const BAR_REALTIME_EVENT = 'message';

export type BarRealtimeMessage = {
  id: string;
  seatId: number | null;
  kind: 'guest' | 'piero' | 'system';
  body: string;
  name: string | null;
  createdAt: string;
};

const MESSAGE_KINDS = new Set(['guest', 'piero', 'system']);

/** Validate a broadcast payload before trusting it as a persisted message. */
export function parseBarRealtimeMessage(value: unknown): BarRealtimeMessage | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id.trim()) return null;
  if (typeof record.kind !== 'string' || !MESSAGE_KINDS.has(record.kind)) return null;
  if (typeof record.body !== 'string' || !record.body.trim() || record.body.length > 280) {
    return null;
  }
  if (typeof record.createdAt !== 'string' || !Number.isFinite(Date.parse(record.createdAt))) {
    return null;
  }
  if (
    record.seatId !== null &&
    record.seatId !== undefined &&
    (typeof record.seatId !== 'number' || !Number.isFinite(record.seatId))
  ) {
    return null;
  }
  if (record.name !== null && record.name !== undefined && typeof record.name !== 'string') {
    return null;
  }
  return {
    id: record.id,
    seatId: typeof record.seatId === 'number' ? record.seatId : null,
    kind: record.kind as BarRealtimeMessage['kind'],
    body: record.body,
    name: typeof record.name === 'string' ? record.name : null,
    createdAt: record.createdAt,
  };
}

function messageTime(value: { createdAt: string }): number {
  const time = Date.parse(value.createdAt);
  return Number.isFinite(time) ? time : 0;
}

function compareMessages<T extends { id: string; createdAt: string }>(left: T, right: T): number {
  const delta = messageTime(left) - messageTime(right);
  if (delta !== 0) return delta;
  return left.id.localeCompare(right.id);
}

/**
 * Reconcile server and Realtime messages by persistent id. Keeps chronological
 * order, drops duplicates and expired rows, and bounds the in-memory window.
 */
export function mergeBarMessages<T extends { id: string; createdAt: string }>(
  current: T[],
  incoming: T[],
  nowMs: number,
  max = 60
): T[] {
  const byId = new Map<string, T>();
  for (const message of current) {
    if (isMessageVisible(message.createdAt, nowMs)) byId.set(message.id, message);
  }
  for (const message of incoming) {
    if (isMessageVisible(message.createdAt, nowMs)) byId.set(message.id, message);
  }
  const merged = Array.from(byId.values()).sort(compareMessages);
  return max > 0 && merged.length > max ? merged.slice(-max) : merged;
}
