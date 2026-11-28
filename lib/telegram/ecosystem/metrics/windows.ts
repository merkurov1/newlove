/**
 * Pure UTC window and metric primitives for the Telegram ecosystem.
 *
 * The rules mirror docs/telegram/ecosystem/02-metrics-inventory.md:
 * - every window is stored in UTC;
 * - a missing source is `null`, never `0`;
 * - a delta is only produced when the comparison window is fully covered by
 *   the source's `reliableSince`;
 * - comparison windows are equal length and immediately preceding.
 */

export type UtcWindow = {
  start: string;
  end: string;
};

export type MetricStatus = 'ok' | 'unavailable' | 'unresolved';

export type Metric<T> = {
  /** `null` means the source did not answer. It never means zero. */
  value: T | null;
  status: MetricStatus;
  source: string;
  window: UtcWindow;
  reliableSince: string | null;
  /** Human-readable reason for an unavailable/unresolved metric. */
  reason: string | null;
};

export type MetricDelta = {
  /** current - previous, or null when the comparison is not valid. */
  value: number | null;
  current: number | null;
  previous: number | null;
  comparable: boolean;
  reason: string | null;
  window: UtcWindow;
  previousWindow: UtcWindow;
  reliableSince: string | null;
};

export const DAY_MS = 86_400_000;

export function parseTimestamp(value: unknown): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== 'string' || !value.trim()) return null;

  const ms = Date.parse(value);

  return Number.isFinite(ms) ? ms : null;
}

export function isoOrNull(value: unknown): string | null {
  const ms = parseTimestamp(value);

  return ms === null ? null : new Date(ms).toISOString();
}

export function createUtcWindow(
  start: Date | string | number,
  end: Date | string | number
): UtcWindow {
  const startMs = parseTimestamp(start);
  const endMs = parseTimestamp(end);

  if (startMs === null || endMs === null) {
    throw new Error('A UTC window requires two valid timestamps.');
  }

  if (endMs <= startMs) {
    throw new Error('A UTC window must end after it starts.');
  }

  return {
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
  };
}

export function windowDurationMs(window: UtcWindow): number {
  const start = parseTimestamp(window.start);
  const end = parseTimestamp(window.end);

  if (start === null || end === null || end <= start) return 0;

  return end - start;
}

export function utcDayWindow(day: Date | string | number): UtcWindow {
  const ms = parseTimestamp(day);

  if (ms === null) throw new Error('A UTC day requires a valid timestamp.');

  const start = new Date(ms);
  start.setUTCHours(0, 0, 0, 0);

  return createUtcWindow(start, start.getTime() + DAY_MS);
}

/** Equal-length window immediately before `window`. */
export function previousEqualWindow(window: UtcWindow): UtcWindow {
  const duration = windowDurationMs(window);

  if (duration <= 0) {
    throw new Error('Cannot build a previous window for an invalid window.');
  }

  const start = parseTimestamp(window.start);

  if (start === null) {
    throw new Error('Cannot build a previous window for an invalid window.');
  }

  return createUtcWindow(start - duration, start);
}

/** Inclusive at the start, exclusive at the end, so adjacent windows never overlap. */
export function isInWindow(value: unknown, window: UtcWindow): boolean {
  const ms = parseTimestamp(value);

  if (ms === null) return false;

  const start = parseTimestamp(window.start);
  const end = parseTimestamp(window.end);

  if (start === null || end === null) return false;

  return ms >= start && ms < end;
}

export function utcDayKey(value: unknown): string | null {
  const ms = parseTimestamp(value);

  return ms === null ? null : new Date(ms).toISOString().slice(0, 10);
}

/** Every UTC day touched by the window, including the first and last day. */
export function utcDayKeys(window: UtcWindow): string[] {
  const start = parseTimestamp(window.start);
  const end = parseTimestamp(window.end);

  if (start === null || end === null || end <= start) return [];

  const first = new Date(start);
  first.setUTCHours(0, 0, 0, 0);

  const keys: string[] = [];

  for (let cursor = first.getTime(); cursor < end; cursor += DAY_MS) {
    keys.push(new Date(cursor).toISOString().slice(0, 10));
  }

  return keys;
}

export function compareReliableSince(
  reliableSince: string | null | undefined,
  previousWindow: UtcWindow
): { comparable: boolean; reason: string | null } {
  const reliableMs = parseTimestamp(reliableSince);
  const previousStart = parseTimestamp(previousWindow.start);

  if (reliableMs === null || previousStart === null) {
    return {
      comparable: false,
      reason: 'reliableSince is unknown, so no delta is reported.',
    };
  }

  if (reliableMs > previousStart) {
    return {
      comparable: false,
      reason: 'reliableSince falls inside the comparison window, so no delta is reported.',
    };
  }

  return { comparable: true, reason: null };
}

export function buildMetricDelta(input: {
  current: number | null;
  previous: number | null;
  window: UtcWindow;
  previousWindow: UtcWindow;
  reliableSince: string | null;
}): MetricDelta {
  const coverage = compareReliableSince(input.reliableSince, input.previousWindow);

  if (!coverage.comparable) {
    return {
      value: null,
      current: input.current,
      previous: input.previous,
      comparable: false,
      reason: coverage.reason,
      window: input.window,
      previousWindow: input.previousWindow,
      reliableSince: input.reliableSince,
    };
  }

  if (input.current === null || input.previous === null) {
    return {
      value: null,
      current: input.current,
      previous: input.previous,
      comparable: false,
      reason: 'One of the comparison sources is unavailable.',
      window: input.window,
      previousWindow: input.previousWindow,
      reliableSince: input.reliableSince,
    };
  }

  return {
    value: input.current - input.previous,
    current: input.current,
    previous: input.previous,
    comparable: true,
    reason: null,
    window: input.window,
    previousWindow: input.previousWindow,
    reliableSince: input.reliableSince,
  };
}

export function metricValue<T>(input: {
  value: T;
  source: string;
  window: UtcWindow;
  reliableSince?: string | null;
}): Metric<T> {
  return {
    value: input.value,
    status: 'ok',
    source: input.source,
    window: input.window,
    reliableSince: input.reliableSince ?? null,
    reason: null,
  };
}

export function unavailableMetric<T>(input: {
  source: string;
  window: UtcWindow;
  reason: string;
  reliableSince?: string | null;
  status?: 'unavailable' | 'unresolved';
}): Metric<T> {
  return {
    value: null,
    status: input.status ?? 'unavailable',
    source: input.source,
    window: input.window,
    reliableSince: input.reliableSince ?? null,
    reason: input.reason,
  };
}

export function formatUtcWindow(window: UtcWindow): string {
  return `${window.start} → ${window.end} UTC`;
}
