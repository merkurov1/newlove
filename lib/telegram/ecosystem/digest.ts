/**
 * Private owner dry-run Daily Summary.
 *
 * This module is pure and only formats numbers that a metric reader actually
 * returned. A missing source is omitted, never rendered as zero. The digest is
 * addressed to the owner DM only and carries no public-send path.
 */

import {
  ECOSYSTEM_CHANNEL_KEYS,
  type ChannelIdentityDiagnostic,
  type ChannelRegistry,
  type ChannelRegistryEntry,
} from './channels';
import type { FlowMetrics } from './metrics/flow';
import type { TempleMetrics } from './metrics/temple';
import { formatUtcWindow, type Metric, type UtcWindow } from './metrics/windows';

export type DigestMetricLine = {
  label: string;
  value: string;
  source: string;
  window: UtcWindow;
  reliableSince: string | null;
};

export type DigestOmission = {
  label: string;
  reason: string;
  source: string;
};

export type DailySummaryDigest = {
  title: string;
  generatedAt: string;
  window: UtcWindow;
  dryRun: true;
  audience: 'owner_private';
  publicSend: false;
  lines: DigestMetricLine[];
  channelLines: string[];
  warnings: string[];
  omitted: DigestOmission[];
  text: string;
};

function formatValue(value: unknown): string {
  if (value === null) return 'unavailable';
  if (Array.isArray(value)) return value.length === 0 ? 'none' : String(value.length);
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);

    return entries.length === 0
      ? 'none'
      : entries.map(([key, entry]) => `${key}=${String(entry)}`).join(', ');
  }

  return String(value);
}

function formatDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : String(delta);
}

function channelEntryLabel(entry: ChannelRegistryEntry): string {
  const identity =
    entry.chatId !== null
      ? `chat_id=${entry.chatId}`
      : entry.username
        ? `@${entry.username}`
        : 'unresolved';

  return `${entry.label} (${entry.key}): ${identity}; resolution=${entry.resolution}; evidence=${entry.evidence}; token_env=${entry.tokenEnvName ?? 'unset'}`;
}

export function buildDailySummaryDigest(input: {
  generatedAt: string;
  window: UtcWindow;
  flow: FlowMetrics | null;
  temple: TempleMetrics | null;
  registry: ChannelRegistry;
  channelDiagnostic: ChannelIdentityDiagnostic;
}): DailySummaryDigest {
  const lines: DigestMetricLine[] = [];
  const omitted: DigestOmission[] = [];
  const warnings: string[] = [];

  const pushMetric = <T>(
    label: string,
    metric: Metric<T> | null | undefined,
    formatter: (value: T) => string = formatValue,
    nullValueLabel?: string
  ) => {
    if (!metric) {
      omitted.push({ label, reason: 'metric was not computed', source: 'unknown' });
      return;
    }

    if (metric.value === null) {
      if (metric.status === 'ok' && nullValueLabel) {
        lines.push({
          label,
          value: nullValueLabel,
          source: metric.source,
          window: metric.window,
          reliableSince: metric.reliableSince,
        });
        return;
      }

      omitted.push({
        label,
        reason: metric.reason ?? 'source unavailable',
        source: metric.source,
      });
      return;
    }

    lines.push({
      label,
      value: formatter(metric.value),
      source: metric.source,
      window: metric.window,
      reliableSince: metric.reliableSince,
    });
  };

  const pushDelta = (
    label: string,
    delta: {
      value: number | null;
      comparable: boolean;
      reason: string | null;
      window: UtcWindow;
      previousWindow: UtcWindow;
      reliableSince: string | null;
    }
  ) => {
    if (delta.value === null || !delta.comparable) {
      omitted.push({
        label,
        reason: delta.reason ?? 'comparison is not valid',
        source: 'previous equal-length UTC window',
      });
      return;
    }

    lines.push({
      label,
      value: formatDelta(delta.value),
      source: 'same source as the current window',
      window: delta.window,
      reliableSince: delta.reliableSince,
    });
  };

  if (input.flow) {
    pushMetric('Flow published items', input.flow.published);
    pushMetric('Flow previous-window published items', input.flow.previousPublished);
    pushDelta('Flow published delta', input.flow.publishedDelta);
    pushMetric('Flow by type', input.flow.byType);
    pushMetric('Flow by language', input.flow.byLang);
    pushMetric(
      'Flow own vs external',
      input.flow.ownExternal,
      (value) => `own=${value.own}, external=${value.external}`
    );
    pushMetric(
      'Flow median publication delay (seconds)',
      input.flow.medianDelaySeconds,
      (value) => (value === null ? 'no samples' : String(value)),
      'no samples'
    );
    pushMetric('Telegram delivery success', input.flow.deliveryHealth.success);
    pushMetric('Telegram delivery failed', input.flow.deliveryHealth.failed);
    pushMetric(
      'Telegram delivery uncertain (excluded from success)',
      input.flow.deliveryHealth.uncertain
    );
    pushMetric('UNFRAMED delivered items', input.flow.unframedDelivered);
  } else {
    omitted.push({
      label: 'Flow metrics',
      reason: 'Flow metric source was not loaded',
      source: 'items',
    });
  }

  if (input.temple) {
    pushMetric('Vigil accepted sparks', input.temple.sparks);
    pushMetric('Vigil previous-window accepted sparks', input.temple.previousSparks);
    pushDelta('Vigil spark delta', input.temple.sparksDelta);
    pushMetric('Vigil announcements sent (delivery, not sparks)', input.temple.announcements);
    pushMetric('Ritual starts', input.temple.ritualStarts);
    pushMetric('Ritual completions', input.temple.ritualCompletions);
    pushMetric('Ritual completions by type', input.temple.byRitual, (value) =>
      Object.keys(value).length === 0
        ? 'none'
        : Object.entries(value)
            .map(([ritual, entry]) => `${ritual}=${entry.completions}`)
            .join(', ')
    );
    pushMetric('Temple sessions', input.temple.sessions);
    pushMetric('Temple stable identities', input.temple.stableIdentities);
    pushMetric('Temple visitor identities', input.temple.visitors);
    pushMetric('Temple page views', input.temple.pageViews);
    pushMetric('New Journal issues', input.temple.materials);
  } else {
    omitted.push({
      label: 'Temple metrics',
      reason: 'Temple metric source was not loaded',
      source: 'temple_analytics_events',
    });
  }

  if (input.channelDiagnostic.loud) {
    warnings.push(input.channelDiagnostic.message);
  }

  for (const key of ECOSYSTEM_CHANNEL_KEYS) {
    const entry = input.registry.entries[key];

    if (entry.note) warnings.push(`${entry.label}: ${entry.note}`);
  }

  const channelLines = ECOSYSTEM_CHANNEL_KEYS.map((key) =>
    channelEntryLabel(input.registry.entries[key])
  );

  const text = [
    'Pierrot · dry-run daily summary',
    '',
    `Window (UTC): ${formatUtcWindow(input.window)}`,
    `Generated: ${input.generatedAt}`,
    'Audience: owner DM only. No public Telegram message is sent.',
    '',
    lines.length > 0 ? 'Metrics' : 'Metrics: none available',
    ...lines.map((line) => {
      const reliable = line.reliableSince ? `; reliableSince=${line.reliableSince}` : '';
      return `- ${line.label}: ${line.value} [source: ${line.source}; window: ${formatUtcWindow(line.window)}${reliable}]`;
    }),
    '',
    'Channel registry (identity only; token values are never stored)',
    ...channelLines.map((line) => `- ${line}`),
    '',
    ...(warnings.length > 0 ? ['Warnings', ...warnings.map((warning) => `- ${warning}`), ''] : []),
    ...(omitted.length > 0
      ? [
          'Omitted (no verified value)',
          ...omitted.map((entry) => `- ${entry.label}: ${entry.reason} [source: ${entry.source}]`),
          '',
        ]
      : []),
    'Dry run complete. No channel post was made.',
  ].join('\n');

  return {
    title: 'Pierrot · dry-run daily summary',
    generatedAt: input.generatedAt,
    window: input.window,
    dryRun: true,
    audience: 'owner_private',
    publicSend: false,
    lines,
    channelLines,
    warnings,
    omitted,
    text,
  };
}
