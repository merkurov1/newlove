/**
 * Pure Flow / UNFRAMED metric readers.
 *
 * Definitions follow docs/telegram/ecosystem/02-metrics-inventory.md:
 * - a publication is an `items` row with status='published' and
 *   visibility='public';
 * - Telegram delivery is read from `items.metadata.crosspost.channels`;
 * - `uncertain=true` is neither success nor failure;
 * - the UNFRAMED label is used only when the registry independently pins the
 *   delivered chat id. A mismatch leaves the metric unavailable.
 */

import { readDistributionState } from '@/lib/flow/distribution';
import {
  buildMetricDelta,
  isInWindow,
  metricValue,
  parseTimestamp,
  previousEqualWindow,
  unavailableMetric,
  utcDayKey,
  utcDayKeys,
  type Metric,
  type MetricDelta,
  type UtcWindow,
} from './windows';

export const FLOW_ITEMS_SOURCE = 'items';
export const FLOW_CROSSPOST_SOURCE = 'items.metadata.crosspost.channels';
export const FLOW_UNFRAMED_SOURCE = 'items.metadata.crosspost.channels.telegram';

export type FlowMetricRow = {
  id: string;
  type?: string | null;
  lang?: string | null;
  status?: string | null;
  visibility?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  source_url?: string | null;
  metadata?: unknown;
};

export type CrosspostChannelKey = 'telegram' | 'bluesky' | 'facebook' | 'threads';

export type CrosspostStatusSummary = {
  published: number | null;
  failed: number | null;
  uncertain: number | null;
  pending: number | null;
  skipped: number | null;
  missing: number | null;
};

export type FlowUnframedBinding = {
  chatId: number | null;
  status: 'resolved' | 'unresolved' | 'mismatch';
  reason: string | null;
};

export type FlowMetrics = {
  available: boolean;
  window: UtcWindow;
  previousWindow: UtcWindow;
  reliableSince: string | null;
  published: Metric<number>;
  previousPublished: Metric<number>;
  publishedDelta: MetricDelta;
  byType: Metric<Record<string, number>>;
  byLang: Metric<Record<string, number>>;
  ownExternal: Metric<{ own: number; external: number }>;
  perDay: Metric<Array<{ date: string; count: number }>>;
  medianDelaySeconds: Metric<number | null>;
  crosspost: {
    available: boolean;
    source: string;
    window: UtcWindow;
    statuses: Record<CrosspostChannelKey, CrosspostStatusSummary>;
  };
  unframedDelivered: Metric<number>;
  deliveryHealth: {
    success: Metric<number>;
    failed: Metric<number>;
    uncertain: Metric<number>;
  };
};

const CROSSPOST_CHANNELS: CrosspostChannelKey[] = ['telegram', 'bluesky', 'facebook', 'threads'];

function isPublishedPublic(row: FlowMetricRow): boolean {
  return row.status === 'published' && row.visibility === 'public';
}

function publishedAtMs(row: FlowMetricRow): number | null {
  return parseTimestamp(row.published_at);
}

function countBy(values: string[]): Record<string, number> {
  return values.reduce<Record<string, number>>((counts, value) => {
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function sortedRecord(values: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Mirrors the existing isOwn() classification in lib/flow-issue/build.ts. */
export function isOwnFlowItem(row: FlowMetricRow): boolean {
  if (row.type === 'note' || row.type === 'photo') return true;
  if (!row.source_url) return false;

  try {
    const host = new URL(row.source_url).hostname.toLowerCase();

    return host === 'merkurov.love' || host.endsWith('.merkurov.love');
  } catch {
    return false;
  }
}

function emptyCrosspostSummary(): Record<CrosspostChannelKey, CrosspostStatusSummary> {
  const empty = (): CrosspostStatusSummary => ({
    published: null,
    failed: null,
    uncertain: null,
    pending: null,
    skipped: null,
    missing: null,
  });

  return {
    telegram: empty(),
    bluesky: empty(),
    facebook: empty(),
    threads: empty(),
  };
}

type MutableCrosspostStatusSummary = {
  published: number;
  failed: number;
  uncertain: number;
  pending: number;
  skipped: number;
  missing: number;
};

function countCrosspostStates(
  rows: FlowMetricRow[]
): Record<CrosspostChannelKey, CrosspostStatusSummary> {
  const result: Record<CrosspostChannelKey, CrosspostStatusSummary> = emptyCrosspostSummary();

  for (const channel of CROSSPOST_CHANNELS) {
    const summary: MutableCrosspostStatusSummary = {
      published: 0,
      failed: 0,
      uncertain: 0,
      pending: 0,
      skipped: 0,
      missing: 0,
    };

    for (const row of rows) {
      const state = readDistributionState(row.metadata, channel);

      if (!state) {
        summary.missing += 1;
        continue;
      }

      // An uncertain delivery is excluded from both success and failure until
      // the owner resolves it.
      if (state.uncertain === true) {
        summary.uncertain += 1;
        continue;
      }

      switch (state.status) {
        case 'published':
          summary.published += 1;
          break;
        case 'failed':
          summary.failed += 1;
          break;
        case 'skipped':
          summary.skipped += 1;
          break;
        case 'pending':
        case 'publishing':
          summary.pending += 1;
          break;
        default:
          summary.missing += 1;
          break;
      }
    }

    result[channel] = summary;
  }

  return result;
}

function telegramState(row: FlowMetricRow) {
  return readDistributionState(row.metadata, 'telegram');
}

function unavailableFlowMetrics(
  window: UtcWindow,
  previousWindow: UtcWindow,
  reason: string,
  reliableSince: string | null
): FlowMetrics {
  const unavailable = <T>(source: string) =>
    unavailableMetric<T>({ source, window, reason, reliableSince });
  const statuses = emptyCrosspostSummary();

  return {
    available: false,
    window,
    previousWindow,
    reliableSince,
    published: unavailable<number>(FLOW_ITEMS_SOURCE),
    previousPublished: unavailable<number>(FLOW_ITEMS_SOURCE),
    publishedDelta: buildMetricDelta({
      current: null,
      previous: null,
      window,
      previousWindow,
      reliableSince,
    }),
    byType: unavailable<Record<string, number>>(FLOW_ITEMS_SOURCE),
    byLang: unavailable<Record<string, number>>(FLOW_ITEMS_SOURCE),
    ownExternal: unavailable<{ own: number; external: number }>(FLOW_ITEMS_SOURCE),
    perDay: unavailable<Array<{ date: string; count: number }>>(FLOW_ITEMS_SOURCE),
    medianDelaySeconds: unavailable<number | null>(FLOW_ITEMS_SOURCE),
    crosspost: {
      available: false,
      source: FLOW_CROSSPOST_SOURCE,
      window,
      statuses,
    },
    unframedDelivered: unavailableMetric<number>({
      source: FLOW_UNFRAMED_SOURCE,
      window,
      reason,
      reliableSince,
      status: 'unresolved',
    }),
    deliveryHealth: {
      success: unavailable<number>(FLOW_CROSSPOST_SOURCE),
      failed: unavailable<number>(FLOW_CROSSPOST_SOURCE),
      uncertain: unavailable<number>(FLOW_CROSSPOST_SOURCE),
    },
  };
}

export function computeFlowMetrics(input: {
  /** `null` means the source/table did not answer. */
  rows: readonly FlowMetricRow[] | null;
  window: UtcWindow;
  previousWindow?: UtcWindow;
  reliableSince?: string | null;
  unframed?: FlowUnframedBinding;
}): FlowMetrics {
  const window = input.window;
  const previousWindow = input.previousWindow ?? previousEqualWindow(window);
  const reliableSince = input.reliableSince ?? null;
  const unframed = input.unframed ?? {
    chatId: null,
    status: 'unresolved' as const,
    reason: 'No independently pinned UNFRAMED chat id was supplied.',
  };

  if (input.rows === null) {
    return unavailableFlowMetrics(
      window,
      previousWindow,
      'Flow source is unavailable.',
      reliableSince
    );
  }

  const current = input.rows.filter(
    (row) => isPublishedPublic(row) && isInWindow(row.published_at, window)
  );
  const previous = input.rows.filter(
    (row) => isPublishedPublic(row) && isInWindow(row.published_at, previousWindow)
  );

  const currentCount = current.length;
  const previousCount = previous.length;

  const perDayCounts = new Map<string, number>();

  for (const row of current) {
    const key = utcDayKey(row.published_at);

    if (key) perDayCounts.set(key, (perDayCounts.get(key) ?? 0) + 1);
  }

  const perDay = utcDayKeys(window).map((date) => ({
    date,
    count: perDayCounts.get(date) ?? 0,
  }));

  const delays = current
    .map((row) => {
      const created = parseTimestamp(row.created_at);
      const published = publishedAtMs(row);

      if (created === null || published === null) return null;

      return Math.max(0, Math.round((published - created) / 1000));
    })
    .filter((value): value is number => value !== null);

  const crosspostStatuses = countCrosspostStates(current);
  const telegram = crosspostStatuses.telegram;

  const unframedDelivered = (() => {
    if (unframed.status !== 'resolved' || unframed.chatId === null) {
      return unavailableMetric<number>({
        source: FLOW_UNFRAMED_SOURCE,
        window,
        reason:
          unframed.reason ?? 'The delivered Telegram chat id cannot be attributed to UNFRAMED.',
        reliableSince,
        status: unframed.status === 'mismatch' ? 'unresolved' : 'unresolved',
      });
    }

    let delivered = 0;

    for (const row of current) {
      const state = telegramState(row);

      if (!state || state.status !== 'published' || state.uncertain === true) {
        continue;
      }

      const rawChatId = (state as { chatId?: unknown }).chatId;
      const deliveredChatId =
        typeof rawChatId === 'string' || typeof rawChatId === 'number' ? Number(rawChatId) : NaN;

      if (deliveredChatId === unframed.chatId) delivered += 1;
    }

    return metricValue({
      value: delivered,
      source: FLOW_UNFRAMED_SOURCE,
      window,
      reliableSince,
    });
  })();

  return {
    available: true,
    window,
    previousWindow,
    reliableSince,
    published: metricValue({
      value: currentCount,
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    previousPublished: metricValue({
      value: previousCount,
      source: FLOW_ITEMS_SOURCE,
      window: previousWindow,
      reliableSince,
    }),
    publishedDelta: buildMetricDelta({
      current: currentCount,
      previous: previousCount,
      window,
      previousWindow,
      reliableSince,
    }),
    byType: metricValue({
      value: sortedRecord(countBy(current.map((row) => row.type || 'unknown'))),
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    byLang: metricValue({
      value: sortedRecord(countBy(current.map((row) => row.lang || 'unknown'))),
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    ownExternal: metricValue({
      value: current.reduce(
        (counts, row) => {
          if (isOwnFlowItem(row)) counts.own += 1;
          else counts.external += 1;
          return counts;
        },
        { own: 0, external: 0 }
      ),
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    perDay: metricValue({
      value: perDay,
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    medianDelaySeconds: metricValue({
      value: median(delays),
      source: FLOW_ITEMS_SOURCE,
      window,
      reliableSince,
    }),
    crosspost: {
      available: true,
      source: FLOW_CROSSPOST_SOURCE,
      window,
      statuses: crosspostStatuses,
    },
    unframedDelivered,
    deliveryHealth: {
      success: metricValue({
        value: telegram.published ?? 0,
        source: FLOW_CROSSPOST_SOURCE,
        window,
        reliableSince,
      }),
      failed: metricValue({
        value: telegram.failed ?? 0,
        source: FLOW_CROSSPOST_SOURCE,
        window,
        reliableSince,
      }),
      uncertain: metricValue({
        value: telegram.uncertain ?? 0,
        source: FLOW_CROSSPOST_SOURCE,
        window,
        reliableSince,
      }),
    },
  };
}
