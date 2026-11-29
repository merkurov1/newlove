/**
 * Pure Temple / Heart & Angel metric readers.
 *
 * The counting source for accepted Vigil sparks is
 * `temple_analytics_events` with event_name='ritual_complete' and
 * ritual='VIGIL_SPARK', de-duplicated by event_key. Outbox rows, temple_log
 * rows and analytics rows are never summed together.
 */

import { normalizeTempleAnalyticsRitual } from '@/lib/temple/analytics';
import { buildVigilMetrics, type VigilMetrics } from '@/lib/vigil/analytics';
import {
  buildMetricDelta,
  isInWindow,
  metricValue,
  previousEqualWindow,
  unavailableMetric,
  type Metric,
  type MetricDelta,
  type UtcWindow,
} from './windows';

export const TEMPLE_ANALYTICS_SOURCE = 'temple_analytics_events';
export const TEMPLE_SESSIONS_SOURCE = 'temple_analytics_sessions';
export const VIGIL_OUTBOX_SOURCE = 'vigil_channel_outbox';
export const VIGIL_METRICS_SOURCE = 'vigil_spark_metrics';
/**
 * Stabilized identity ledger (`vigil_spark_claims`). One row per stable
 * `tg:` / `sb:` / `lnk:` identity with the latest successful spark time. It is
 * the only source for "устойчивые идентичности"; pseudonymous analytics
 * `visitor_key` values are visits, not stable identities.
 */
export const VIGIL_IDENTITIES_SOURCE = 'vigil_spark_claims';
export const JOURNAL_SOURCE = 'letters (kind=issue)';

export type TempleAnalyticsMetricRow = {
  event_key?: string | null;
  event_name?: string | null;
  occurred_at?: string | null;
  ritual?: string | null;
  visitor_key?: string | null;
  session_key?: string | null;
  channel?: string | null;
};

export type TempleSessionMetricRow = {
  session_key?: string | null;
  visitor_key?: string | null;
  started_at?: string | null;
  last_seen_at?: string | null;
  channel?: string | null;
};

export type VigilOutboxMetricRow = {
  event_key?: string | null;
  status?: string | null;
  spark_at?: string | null;
  sent_at?: string | null;
};

export type LetterMetricRow = {
  id?: string | null;
  kind?: string | null;
  published?: boolean | null;
  publishedAt?: string | null;
  published_at?: string | null;
};

export type TempleMetrics = {
  available: boolean;
  window: UtcWindow;
  previousWindow: UtcWindow;
  /** When the primary spark source became reliable. */
  reliableSince: string | null;
  sparks: Metric<number>;
  previousSparks: Metric<number>;
  sparksDelta: MetricDelta;
  ritualStarts: Metric<number>;
  ritualCompletions: Metric<number>;
  byRitual: Metric<Record<string, { starts: number; completions: number }>>;
  announcements: Metric<number>;
  sessions: Metric<number>;
  visitors: Metric<number>;
  /**
   * Distinct stable identity keys with a successful spark in the window.
   * `null` means the claim ledger did not answer; it never means zero.
   */
  stableIdentities: Metric<number>;
  pageViews: Metric<number>;
  materials: Metric<number>;
  lifetime: {
    available: boolean;
    source: string;
    reliableSince: string | null;
    total: Metric<number>;
    participants: Metric<number>;
    returningParticipants: Metric<number>;
    repeatRate: Metric<number | null>;
  };
};

function acceptedRows(
  rows: readonly TempleAnalyticsMetricRow[],
  window: UtcWindow
): TempleAnalyticsMetricRow[] {
  const seen = new Set<string>();
  const accepted: TempleAnalyticsMetricRow[] = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (typeof row.event_key !== 'string' || !row.event_key) continue;
    if (!isInWindow(row.occurred_at, window)) continue;
    if (seen.has(row.event_key)) continue;

    seen.add(row.event_key);
    accepted.push(row);
  }

  return accepted;
}

function ritualName(value: unknown): string {
  return normalizeTempleAnalyticsRitual(value) ?? 'UNKNOWN';
}

export function countVigilSparks(
  rows: readonly TempleAnalyticsMetricRow[] | null,
  window: UtcWindow
): number | null {
  if (rows === null) return null;

  return acceptedRows(rows, window).filter(
    (row) => row.event_name === 'ritual_complete' && ritualName(row.ritual) === 'VIGIL_SPARK'
  ).length;
}

export function countRitualEvents(
  rows: readonly TempleAnalyticsMetricRow[] | null,
  window: UtcWindow,
  eventName: 'ritual_open' | 'ritual_complete'
): number | null {
  if (rows === null) return null;

  return acceptedRows(rows, window).filter((row) => row.event_name === eventName).length;
}

export function buildRitualBreakdown(
  rows: readonly TempleAnalyticsMetricRow[] | null,
  window: UtcWindow
): Record<string, { starts: number; completions: number }> | null {
  if (rows === null) return null;

  const result: Record<string, { starts: number; completions: number }> = {};

  for (const row of acceptedRows(rows, window)) {
    const ritual = ritualName(row.ritual);

    if (row.event_name === 'ritual_open') {
      result[ritual] = result[ritual] ?? { starts: 0, completions: 0 };
      result[ritual].starts += 1;
    } else if (row.event_name === 'ritual_complete') {
      result[ritual] = result[ritual] ?? { starts: 0, completions: 0 };
      result[ritual].completions += 1;
    }
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

export function countSentAnnouncements(
  rows: readonly VigilOutboxMetricRow[] | null,
  window: UtcWindow
): number | null {
  if (rows === null) return null;

  const seen = new Set<string>();
  let count = 0;

  for (const row of rows) {
    if (!row || row.status !== 'sent') continue;
    if (!isInWindow(row.sent_at, window)) continue;
    if (typeof row.event_key === 'string' && row.event_key) {
      if (seen.has(row.event_key)) continue;
      seen.add(row.event_key);
    }
    count += 1;
  }

  return count;
}

function uniqueInWindow(
  values: Array<string | null | undefined>,
  times: Array<string | null | undefined>,
  window: UtcWindow
): number {
  const unique = new Set<string>();

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];

    if (!value) continue;
    if (!isInWindow(times[index], window)) continue;

    unique.add(value);
  }

  return unique.size;
}

function countSessions(
  rows: readonly TempleSessionMetricRow[] | null,
  window: UtcWindow
): number | null {
  if (rows === null) return null;

  return uniqueInWindow(
    rows.map((row) => row.session_key),
    rows.map((row) => row.started_at),
    window
  );
}

function countVisitors(
  rows: readonly TempleAnalyticsMetricRow[] | null,
  window: UtcWindow
): number | null {
  if (rows === null) return null;

  return uniqueInWindow(
    rows.map((row) => row.visitor_key),
    rows.map((row) => row.occurred_at),
    window
  );
}

function countPageViews(
  rows: readonly TempleAnalyticsMetricRow[] | null,
  window: UtcWindow
): number | null {
  if (rows === null) return null;

  return acceptedRows(rows, window).filter((row) => row.event_name === 'page_view').length;
}

function countMaterials(rows: readonly LetterMetricRow[] | null, window: UtcWindow): number | null {
  if (rows === null) return null;

  const seen = new Set<string>();
  let count = 0;

  for (const row of rows) {
    if (!row || row.kind !== 'issue' || row.published !== true) continue;

    const date = row.publishedAt || row.published_at;
    if (!isInWindow(date, window)) continue;

    const key = row.id || `${date}:${count}`;
    if (seen.has(key)) continue;

    seen.add(key);
    count += 1;
  }

  return count;
}

function emptyLifetimeMetrics(): VigilMetrics {
  return {
    lifetimeTotal: null,
    uniqueParticipants: 0,
    returningParticipants: 0,
    repeatRate: null,
    telegramParticipants: 0,
    supabaseParticipants: 0,
    analyticsSince: null,
    analyticsAvailable: false,
  };
}

export function computeTempleMetrics(input: {
  /** `null` means the analytics table/source did not answer. */
  analyticsRows: readonly TempleAnalyticsMetricRow[] | null;
  sessionRows: readonly TempleSessionMetricRow[] | null;
  outboxRows: readonly VigilOutboxMetricRow[] | null;
  lifetimeRow: Record<string, unknown> | null;
  /**
   * Count of stable identity rows whose latest successful spark falls inside
   * `window`. `null`/omitted means the claim ledger did not answer; it is never
   * treated as zero. The loader derives it with an exact head count, so
   * identity keys never leave the database.
   */
  stableIdentityCount?: number | null;
  letterRows: readonly LetterMetricRow[] | null;
  window: UtcWindow;
  previousWindow?: UtcWindow;
  reliableSince?: string | null;
}): TempleMetrics {
  const window = input.window;
  const previousWindow = input.previousWindow ?? previousEqualWindow(window);
  const reliableSince = input.reliableSince ?? null;
  const analyticsAvailable = input.analyticsRows !== null;

  const currentSparks = countVigilSparks(input.analyticsRows, window);
  const previousSparks = countVigilSparks(input.analyticsRows, previousWindow);
  const lifetime = input.lifetimeRow
    ? buildVigilMetrics(input.lifetimeRow)
    : emptyLifetimeMetrics();
  const lifetimeAvailable = Boolean(input.lifetimeRow);

  const asMetric = <T>(source: string, value: T | null) =>
    value === null
      ? unavailableMetric<T>({
          source,
          window,
          reason: 'Source is unavailable.',
          reliableSince,
        })
      : metricValue({ value, source, window, reliableSince });

  return {
    available: analyticsAvailable,
    window,
    previousWindow,
    reliableSince,
    sparks: asMetric(TEMPLE_ANALYTICS_SOURCE, currentSparks),
    previousSparks: asMetric(TEMPLE_ANALYTICS_SOURCE, previousSparks),
    sparksDelta: buildMetricDelta({
      current: currentSparks,
      previous: previousSparks,
      window,
      previousWindow,
      // Spark deltas are bounded by when the analytics source became reliable.
      reliableSince,
    }),
    ritualStarts: asMetric(
      TEMPLE_ANALYTICS_SOURCE,
      countRitualEvents(input.analyticsRows, window, 'ritual_open')
    ),
    ritualCompletions: asMetric(
      TEMPLE_ANALYTICS_SOURCE,
      countRitualEvents(input.analyticsRows, window, 'ritual_complete')
    ),
    byRitual: asMetric(TEMPLE_ANALYTICS_SOURCE, buildRitualBreakdown(input.analyticsRows, window)),
    announcements: asMetric(VIGIL_OUTBOX_SOURCE, countSentAnnouncements(input.outboxRows, window)),
    sessions: asMetric(TEMPLE_SESSIONS_SOURCE, countSessions(input.sessionRows, window)),
    visitors: asMetric(TEMPLE_ANALYTICS_SOURCE, countVisitors(input.analyticsRows, window)),
    stableIdentities: asMetric(
      VIGIL_IDENTITIES_SOURCE,
      typeof input.stableIdentityCount === 'number' && Number.isFinite(input.stableIdentityCount)
        ? input.stableIdentityCount
        : null
    ),
    pageViews: asMetric(TEMPLE_ANALYTICS_SOURCE, countPageViews(input.analyticsRows, window)),
    materials: asMetric(JOURNAL_SOURCE, countMaterials(input.letterRows, window)),
    lifetime: {
      available: lifetimeAvailable,
      source: VIGIL_METRICS_SOURCE,
      reliableSince: lifetime.analyticsSince,
      total: lifetimeAvailable
        ? asMetric(VIGIL_METRICS_SOURCE, lifetime.lifetimeTotal)
        : unavailableMetric<number>({
            source: VIGIL_METRICS_SOURCE,
            window,
            reason: 'Lifetime metrics view is unavailable.',
            reliableSince: null,
          }),
      participants: lifetimeAvailable
        ? metricValue({
            value: lifetime.uniqueParticipants,
            source: VIGIL_METRICS_SOURCE,
            window,
            reliableSince: lifetime.analyticsSince,
          })
        : unavailableMetric<number>({
            source: VIGIL_METRICS_SOURCE,
            window,
            reason: 'Lifetime metrics view is unavailable.',
            reliableSince: null,
          }),
      returningParticipants: lifetimeAvailable
        ? metricValue({
            value: lifetime.returningParticipants,
            source: VIGIL_METRICS_SOURCE,
            window,
            reliableSince: lifetime.analyticsSince,
          })
        : unavailableMetric<number>({
            source: VIGIL_METRICS_SOURCE,
            window,
            reason: 'Lifetime metrics view is unavailable.',
            reliableSince: null,
          }),
      repeatRate: lifetimeAvailable
        ? metricValue({
            value: lifetime.repeatRate,
            source: VIGIL_METRICS_SOURCE,
            window,
            reliableSince: lifetime.analyticsSince,
          })
        : unavailableMetric<number | null>({
            source: VIGIL_METRICS_SOURCE,
            window,
            reason: 'Lifetime metrics view is unavailable.',
            reliableSince: null,
          }),
    },
  };
}
