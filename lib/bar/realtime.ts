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

/**
 * Bounded exponential backoff with jitter for Realtime reconnect attempts.
 * Never returns more than 30 seconds.
 */
export function realtimeReconnectDelay(attempt: number, random: () => number = Math.random): number {
  const step = Math.min(Math.max(1, Math.trunc(attempt) || 1), 6);
  const base = Math.min(1000 * 2 ** (step - 1), 30_000);
  const jitter = Math.round(base * 0.25 * Math.min(1, Math.max(0, random())));
  return Math.min(30_000, base + jitter);
}

export type BarClientDiagnosticContext = {
  status?: string | number | null;
  code?: string | number | null;
  streak?: number;
  attempt?: number;
  delayMs?: number;
  detail?: string;
};

/** Strip token-like values and bound the detail before logging diagnostics. */
export function summarizeDiagnosticError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : '';
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer <redacted>')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '<redacted-jwt>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/**
 * Minimal client-side diagnostics. Never pass message bodies, names, tokens or
 * cookies in the context; only reason/status/attempt metadata is expected.
 */
export function logBarClientDiagnostic(
  operation: string,
  reason: string,
  context: BarClientDiagnosticContext = {}
): void {
  const payload = { reason, ...context };
  if (reason === 'polling_fallback_active' || reason === 'state_recovered') {
    console.info(`[bar] ${operation}`, payload);
    return;
  }
  console.warn(`[bar] ${operation}`, payload);
}
