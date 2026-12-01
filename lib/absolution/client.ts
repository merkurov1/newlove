import {
  ABSOLUTION_MAX_HISTORY_ITEMS,
  absolutionRecordFromWire,
  type AbsolutionRecord,
} from './records';

export type AbsolutionPersistInput = {
  completionKey: string;
  burdenKey: string;
  displayName: string;
  language: string;
};

export type AbsolutionPersistResult =
  | { ok: true; record: AbsolutionRecord; replay: boolean }
  | { ok: false; status: number; error: string };

export type AbsolutionHistoryResult =
  | { ok: true; records: AbsolutionRecord[] }
  | { ok: false; status: number; error: string };

type WaiterIdentity = {
  status: string;
  source: 'supabase' | 'telegram' | null;
  getAuthToken?: () => string | null;
};

function authHeaders(bearerToken: string | null): Record<string, string> {
  return bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {};
}

function errorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const value = payload as Record<string, unknown>;
    if (typeof value.error === 'string' && value.error) return value.error;
  }

  return fallback;
}

/**
 * Waits briefly for a Telegram Mini App exchange to finish before treating the
 * visitor as a guest. Only the hook's server-verified `status` is trusted;
 * `initDataUnsafe` never reaches this function.
 */
export async function waitForVerifiedTempleIdentity<T extends WaiterIdentity>(
  getIdentity: () => T,
  timeoutMs = 4000,
  intervalMs = 150
): Promise<T> {
  const terminal = new Set(['verified', 'anonymous', 'telegram-unverified']);
  const startedAt = Date.now();
  let current = getIdentity();

  while (!terminal.has(current.status) && Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    current = getIdentity();
  }

  return current;
}

export async function persistAbsolutionRecord(
  input: AbsolutionPersistInput,
  bearerToken: string | null
): Promise<AbsolutionPersistResult> {
  try {
    const response = await fetch('/api/absolution/records', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(bearerToken),
      },
      body: JSON.stringify(input),
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: errorMessage(payload, 'Absolution record could not be saved'),
      };
    }

    const data =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).data
        : null;
    const record = absolutionRecordFromWire(
      data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    );

    if (!record) {
      return {
        ok: false,
        status: 502,
        error: 'Absolution record response was invalid',
      };
    }

    const replay =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).replay === true
        : false;

    return { ok: true, record, replay };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Absolution record could not be reached',
    };
  }
}

export async function loadAbsolutionHistory(
  bearerToken: string | null
): Promise<AbsolutionHistoryResult> {
  try {
    const response = await fetch('/api/absolution/records', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: authHeaders(bearerToken),
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: errorMessage(payload, 'Private history is unavailable'),
      };
    }

    const rows =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).data
        : null;
    const records = Array.isArray(rows)
      ? rows
          .map((row) => absolutionRecordFromWire(row as Record<string, unknown>))
          .filter((record): record is AbsolutionRecord => record !== null)
          .slice(0, ABSOLUTION_MAX_HISTORY_ITEMS)
      : [];

    return { ok: true, records };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Private history could not be reached',
    };
  }
}

export async function loadAbsolutionRecordById(
  id: string,
  bearerToken: string | null
): Promise<AbsolutionRecord | null> {
  try {
    const response = await fetch(
      `/api/absolution/records?id=${encodeURIComponent(id)}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: authHeaders(bearerToken),
      }
    );

    if (!response.ok) return null;

    const payload = await response.json().catch(() => null);
    const data =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).data
        : null;

    return absolutionRecordFromWire(
      data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    );
  } catch {
    return null;
  }
}

export async function loadAbsolutionRecordByCompletionKey(
  completionKey: string,
  bearerToken: string | null
): Promise<AbsolutionRecord | null> {
  try {
    const response = await fetch(
      `/api/absolution/records?completionKey=${encodeURIComponent(completionKey)}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: authHeaders(bearerToken),
      }
    );

    if (!response.ok) return null;

    const payload = await response.json().catch(() => null);
    const data =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>).data
        : null;

    return absolutionRecordFromWire(
      data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    );
  } catch {
    return null;
  }
}
