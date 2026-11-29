import { assertServerOnly } from '@/lib/serverOnly';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  fetchChannelResource,
  fetchVideoResources,
  listMyChannels,
  runAnalyticsReport,
  type ParsedAnalyticsReport,
  type YouTubeAnalyticsMetric,
  type YouTubeAnalyticsQuery,
  type YouTubeAnalyticsRow,
  type YouTubeAuth,
  type YouTubeChannelResource,
  type YouTubeOwnedChannel,
} from './api';
import { createReportCache } from './cache';
import {
  YOUTUBE_ANALYTICS_READONLY_SCOPE,
  YOUTUBE_REPORTING_DELAY_DAYS,
  getYouTubeCacheTtlSeconds,
  getYouTubeTimezone,
  missingYouTubeScopes,
} from './config';
import {
  loadChannelAccessToken,
  resolveProjectChannel,
  type ResolvedProjectChannel,
  type SafeOAuthConnection,
  type YouTubeChannelRecord,
} from './channels';
import { YouTubeError, type YouTubeErrorDetails } from './types';

assertServerOnly('lib/youtube/channelAnalytics');

/**
 * Project-scoped channel analytics.
 *
 * Every report is keyed by channel + period, uses at most four Analytics
 * queries and one Data API lookup, and is cached in-process for a bounded TTL.
 * Missing metrics stay `null` with an explicit reason: they are never replaced
 * with zero.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const CHANNEL_METRICS: YouTubeAnalyticsMetric[] = [
  'views',
  'estimatedMinutesWatched',
  'averageViewDuration',
  'averageViewPercentage',
  'subscribersGained',
  'subscribersLost',
  'likes',
  'comments',
  'shares',
];

const TOP_VIDEO_METRICS: YouTubeAnalyticsMetric[] = [
  'views',
  'estimatedMinutesWatched',
  'averageViewDuration',
  'likes',
  'comments',
];

const cache = createReportCache<ChannelAnalyticsReport>(getYouTubeCacheTtlSeconds());

export type ChannelAnalyticsMetric = {
  key: string;
  label: string;
  value: number | null;
  unit: 'count' | 'seconds' | 'percent';
  available: boolean;
  unavailableReason?: string;
};

export type ChannelAnalyticsTopVideo = {
  videoId: string;
  title: string | null;
  url: string;
  views: number | null;
  watchMinutes: number | null;
  averageViewDuration: number | null;
  likes: number | null;
  comments: number | null;
};

export type ChannelAnalyticsSeriesPoint = {
  date: string;
  views: number | null;
  watchMinutes: number | null;
};

export type ChannelAnalyticsGroupStatus = 'ok' | 'empty' | 'partial' | 'error';

export type ChannelAnalyticsGroupDiagnostic = {
  group: 'channel_totals' | 'impressions' | 'top_videos' | 'daily_series';
  label: string;
  status: ChannelAnalyticsGroupStatus;
  metrics: string[];
  httpStatus: number | null;
  googleReason: string | null;
  googleMessage: string | null;
  stage: string | null;
  rowCount: number | null;
  columnHeaders: string[];
  responseHeaders: Record<string, string>;
  message: string | null;
};

export type ChannelAnalyticsReport = {
  bound: true;
  projectSlug: string;
  channel: {
    id: string;
    title: string | null;
    handle: string | null;
    thumbnailUrl: string | null;
    uploadsPlaylistId: string | null;
    publicSubscribers: number | null;
    publicViews: number | null;
    publicVideoCount: number | null;
    hiddenSubscriberCount: boolean;
  };
  connection: {
    googleAccountEmail: string;
    status: string;
    connectedAt: string | null;
    scopes: string[];
    analyticsScopeGranted: boolean | null;
  };
  period: {
    start: string;
    end: string;
    timezone: string;
    label: string;
  };
  metrics: ChannelAnalyticsMetric[];
  impressions: ChannelAnalyticsMetric[];
  topVideos: ChannelAnalyticsTopVideo[];
  series: ChannelAnalyticsSeriesPoint[];
  fetchedAt: string;
  cached: boolean;
  cacheAgeSeconds: number | null;
  cacheTtlSeconds: number;
  reportingDelayDays: number;
  provenance: {
    dataApi: string[];
    analyticsApi: string[];
    quotaStrategy: string;
  };
  diagnostics: ChannelAnalyticsGroupDiagnostic[];
  limitations: string[];
};

export type UnboundChannelAnalytics = {
  bound: false;
  projectSlug: string;
  reason: string;
};

export type ChannelAnalyticsResult = ChannelAnalyticsReport | UnboundChannelAnalytics;

function assertDate(value: string, label: string): string {
  if (!DATE_PATTERN.test(value)) {
    throw new YouTubeError({
      code: 'invalid_request',
      message: `${label} must be YYYY-MM-DD.`,
      stage: 'analytics_validation',
    });
  }

  return value;
}

function daysBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000
  );
}

function metric(
  key: string,
  label: string,
  value: number | null,
  unit: ChannelAnalyticsMetric['unit'],
  unavailableReason: string
): ChannelAnalyticsMetric {
  return {
    key,
    label,
    value,
    unit,
    available: value !== null,
    ...(value === null ? { unavailableReason } : {}),
  };
}

export function analyticsMetricValue(
  totals: Record<string, number | null> | null,
  key: string
): number | null {
  const value = totals?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function mapTopVideos(
  rows: YouTubeAnalyticsRow[],
  titles: Map<string, string | null> = new Map()
): ChannelAnalyticsTopVideo[] {
  return rows
    .map((row) => {
      const videoId = row.dimensions.video;
      if (!videoId) return null;
      return {
        videoId,
        title: titles.get(videoId) ?? null,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        views: analyticsMetricValue(row.metrics, 'views'),
        watchMinutes: analyticsMetricValue(row.metrics, 'estimatedMinutesWatched'),
        averageViewDuration: analyticsMetricValue(row.metrics, 'averageViewDuration'),
        likes: analyticsMetricValue(row.metrics, 'likes'),
        comments: analyticsMetricValue(row.metrics, 'comments'),
      };
    })
    .filter((item): item is ChannelAnalyticsTopVideo => Boolean(item));
}

function resourceFromOwnedChannel(channel: YouTubeOwnedChannel): YouTubeChannelResource {
  return {
    id: channel.channelId,
    title: channel.title,
    handle: channel.handle,
    uploadsPlaylistId: channel.uploadsPlaylistId,
    subscribers: channel.subscriberCount,
    views: channel.viewCount,
    videoCount: channel.videoCount,
    hiddenSubscriberCount: channel.hiddenSubscriberCount,
  };
}

/**
 * Verifies that the active OAuth grant actually owns the bound channel before
 * any Analytics request. `channels.list(id=...)` returns public metadata even
 * for a channel the token cannot analyse, so it is not proof of ownership.
 * `mine=true` is the same discovery call used when the binding was created.
 *
 * A truncated list cannot prove a negative: ownership stays `unverified` and
 * the report continues. A complete list that does not contain the bound channel
 * fails closed instead of querying another account's channel analytics.
 */
async function loadChannelResource(input: {
  auth: YouTubeAuth;
  channel: YouTubeChannelRecord;
  limitations: string[];
  dataApi: string[];
}): Promise<YouTubeChannelResource | null> {
  try {
    const owned = await listMyChannels(input.auth, { maxPages: 10 });
    input.dataApi.push('youtube.v3 channels.list (mine=true, ownership check)');

    const match = owned.channels.find((item) => item.channelId === input.channel.channelId);
    if (match) return resourceFromOwnedChannel(match);

    if (!owned.truncated) {
      throw new YouTubeError({
        code: 'resource_not_found',
        message:
          'Google-аккаунт активного подключения не возвращает привязанный канал в channels.list(mine=true). ' +
          'Вероятно, привязка указывает на канал другого Google-аккаунта. Перепривяжите канал; ' +
          'запрос аналитики к чужому каналу не выполняется.',
        stage: 'binding',
        details: {
          stage: 'binding',
          googleReason: 'account_channel_mismatch',
          googleMessage: `bound channel absent from ${owned.channels.length} owned channels`,
          httpStatus: null,
          responseHeaders: {},
        },
      });
    }

    input.limitations.push(
      'Список каналов Google-аккаунта усечён; принадлежность канала проверена не полностью.'
    );
  } catch (error) {
    if (
      error instanceof YouTubeError &&
      error.details.googleReason === 'account_channel_mismatch'
    ) {
      throw error;
    }

    input.limitations.push(
      `Проверка владельца канала недоступна (${describeError(error)}); публичные счётчики запрошены отдельно.`
    );
  }

  try {
    const resource = await fetchChannelResource(input.auth, input.channel.channelId);
    input.dataApi.push('youtube.v3 channels.list');
    return resource;
  } catch (error) {
    input.limitations.push(
      `Публичные счётчики канала недоступны (${describeError(error)}); приватная аналитика запрошена отдельно.`
    );
    return null;
  }
}

function buildChannelBlock(
  channel: YouTubeChannelRecord,
  resource: YouTubeChannelResource | null
): ChannelAnalyticsReport['channel'] {
  return {
    id: channel.channelId,
    title: resource?.title ?? channel.title,
    handle: resource?.handle ?? channel.handle,
    thumbnailUrl: channel.thumbnailUrl,
    uploadsPlaylistId: resource?.uploadsPlaylistId ?? channel.uploadsPlaylistId,
    publicSubscribers: resource?.subscribers ?? channel.subscriberCount,
    publicViews: resource?.views ?? channel.viewCount,
    publicVideoCount: resource?.videoCount ?? channel.videoCount,
    hiddenSubscriberCount: resource?.hiddenSubscriberCount ?? channel.hiddenSubscriberCount,
  };
}

function connectionBlock(connection: SafeOAuthConnection): ChannelAnalyticsReport['connection'] {
  const hasKnownScopes = connection.scopes.some((scope) => scope.includes('googleapis.com/auth/'));

  return {
    googleAccountEmail: connection.googleAccountEmail,
    status: connection.status,
    connectedAt: connection.connectedAt,
    scopes: connection.scopes,
    // An empty/legacy scope list is unknown, not proof of denial.
    analyticsScopeGranted: hasKnownScopes
      ? missingYouTubeScopes(connection.scopes, [YOUTUBE_ANALYTICS_READONLY_SCOPE]).length === 0
      : null,
  };
}

function safeDetails(error: unknown): {
  httpStatus: number | null;
  googleReason: string | null;
  googleMessage: string | null;
  stage: string | null;
  responseHeaders: Record<string, string>;
} {
  if (error instanceof YouTubeError) {
    const details: YouTubeErrorDetails = error.details ?? {};

    return {
      httpStatus:
        typeof details.httpStatus === 'number' ? details.httpStatus : (error.status ?? null),
      googleReason: details.googleReason ?? null,
      googleMessage: details.googleMessage ?? null,
      stage: details.stage ?? error.stage ?? null,
      responseHeaders: details.responseHeaders ?? {},
    };
  }

  return {
    httpStatus: null,
    googleReason: null,
    googleMessage: error instanceof Error ? error.message : null,
    stage: null,
    responseHeaders: {},
  };
}

function describeError(error: unknown): string {
  if (error instanceof YouTubeError) {
    const details = safeDetails(error);
    const parts = [error.message];

    if (details.httpStatus !== null) parts.push(`HTTP ${details.httpStatus}`);
    if (details.googleReason) parts.push(`Google reason: ${details.googleReason}`);
    if (details.googleMessage && details.googleMessage !== error.message) {
      parts.push(`Google: ${details.googleMessage}`);
    }
    if (details.stage) parts.push(`stage: ${details.stage}`);

    return parts.join(' · ');
  }

  return error instanceof Error && error.message
    ? error.message
    : 'YouTube Analytics не вернул данные; это не ноль.';
}

function diagnosticFromReport(
  report: ParsedAnalyticsReport,
  group: ChannelAnalyticsGroupDiagnostic['group'],
  label: string,
  metrics: string[]
): ChannelAnalyticsGroupDiagnostic {
  const empty = metrics.every((key) => analyticsMetricValue(report.totals, key) === null);

  return {
    group,
    label,
    status: empty ? 'empty' : 'ok',
    metrics,
    httpStatus: report.diagnostics?.httpStatus ?? 200,
    googleReason: null,
    googleMessage: null,
    stage: report.diagnostics?.stage ?? null,
    rowCount: report.diagnostics?.rowCount ?? report.rows.length,
    columnHeaders: report.diagnostics?.columnHeaders ?? report.headers,
    responseHeaders: report.diagnostics?.responseHeaders ?? {},
    message: empty ? 'API вернул 0 строк или пустые значения; это не ноль.' : null,
  };
}

function diagnosticFromError(
  error: unknown,
  group: ChannelAnalyticsGroupDiagnostic['group'],
  label: string,
  metrics: string[],
  status: ChannelAnalyticsGroupDiagnostic['status'] = 'error'
): ChannelAnalyticsGroupDiagnostic {
  const details = safeDetails(error);

  return {
    group,
    label,
    status,
    metrics,
    httpStatus: details.httpStatus,
    googleReason: details.googleReason,
    googleMessage: details.googleMessage,
    stage: details.stage,
    rowCount: null,
    columnHeaders: [],
    responseHeaders: details.responseHeaders,
    message: describeError(error),
  };
}

/**
 * A 400 from Analytics can mean "one metric is not part of this report type".
 * Splitting the request keeps the compatible metrics instead of turning the
 * whole group into `null`. Permission/quota errors are never split: they apply
 * to every metric and would waste quota.
 */
function shouldSplitMetricGroup(error: unknown): boolean {
  if (!(error instanceof YouTubeError)) return false;
  if (error.status !== 400 && error.code !== 'invalid_request') return false;

  const details = safeDetails(error);
  const probe = `${details.googleReason ?? ''} ${details.googleMessage ?? ''}`.toLowerCase();

  return !/forbidden|permission|unauthori[sz]ed|channel[^.]*not\s*found|quota|ratelimit/.test(
    probe
  );
}

type MetricGroupResult = {
  totals: Record<string, number | null>;
  errors: Map<string, unknown>;
  diagnostics: ChannelAnalyticsGroupDiagnostic[];
};

/**
 * Runs one metric group and recursively narrows it only when Analytics rejects
 * the metric combination (400/invalidMetric). The same fallback is used for
 * channel totals and for the independent impressions/CTR group, so one
 * unsupported thumbnail metric cannot hide the other one.
 */
async function runMetricGroupWithFallback(input: {
  auth: YouTubeAuth;
  base: Pick<YouTubeAnalyticsQuery, 'channelId' | 'startDate' | 'endDate'>;
  metrics: YouTubeAnalyticsMetric[];
  analyticsApi: string[];
  group: ChannelAnalyticsGroupDiagnostic['group'];
  label: string;
  queryLabel: string;
}): Promise<MetricGroupResult> {
  const totals: Record<string, number | null> = {};
  const errors = new Map<string, unknown>();
  const diagnostics: ChannelAnalyticsGroupDiagnostic[] = [];

  async function attempt(subset: YouTubeAnalyticsMetric[]): Promise<void> {
    try {
      const report = await runAnalyticsReport(input.auth, {
        ...input.base,
        metrics: subset,
      });

      input.analyticsApi.push(
        subset.length === input.metrics.length
          ? `youtubeanalytics.v2 reports.query (${input.queryLabel})`
          : `youtubeanalytics.v2 reports.query (${input.queryLabel} fallback: ${subset.join(',')})`
      );

      for (const key of subset) totals[key] = analyticsMetricValue(report.totals, key);
      diagnostics.push(diagnosticFromReport(report, input.group, input.label, subset));
    } catch (error) {
      if (subset.length > 1 && shouldSplitMetricGroup(error)) {
        const middle = Math.ceil(subset.length / 2);
        await attempt(subset.slice(0, middle));
        await attempt(subset.slice(middle));
        return;
      }

      for (const key of subset) errors.set(key, error);
      diagnostics.push(diagnosticFromError(error, input.group, input.label, subset));
    }
  }

  await attempt(input.metrics);

  return { totals, errors, diagnostics };
}

function knownMissingAnalyticsScopes(connection: SafeOAuthConnection): string[] {
  // An empty/legacy scope list is unknown, not proof of denial. Only an
  // explicit Google scope list can prove that analytics consent is missing.
  if (!connection.scopes.some((scope) => scope.includes('googleapis.com/auth/'))) return [];

  return missingYouTubeScopes(connection.scopes, [YOUTUBE_ANALYTICS_READONLY_SCOPE]);
}

function assertBindingIntegrity(
  resolved: ResolvedProjectChannel,
  expectedProjectSlug: string
): void {
  const { binding, channel, connection } = resolved;
  const mismatches: string[] = [];

  if (!binding.isActive) mismatches.push('привязка проекта не активна');
  if (binding.projectSlug !== expectedProjectSlug) {
    mismatches.push('project_slug привязки не совпадает с запрошенным проектом');
  }
  if (!binding.channelRecordId) mismatches.push('channel_record_id привязки отсутствует');
  if (!channel.id) mismatches.push('id записи канала отсутствует');
  if (!channel.channelId) mismatches.push('channel_id отсутствует');
  if (!binding.channelId) {
    mismatches.push('channel_id привязки отсутствует');
  } else if (binding.channelId !== channel.channelId) {
    mismatches.push('channel_id привязки не совпадает с channel_id канала');
  }
  if (binding.channelRecordId !== channel.id) {
    mismatches.push('channel_record_id не совпадает с выбранным каналом');
  }
  if (!channel.connectionId) mismatches.push('connection_id канала отсутствует');
  if (channel.connectionId !== connection.id) {
    mismatches.push('connection_id канала не совпадает с активным подключением');
  }

  if (mismatches.length > 0) {
    throw new YouTubeError({
      code: 'resource_not_found',
      message:
        'Привязка проекта к YouTube-каналу повреждена или устарела: ' +
        `${mismatches.join('; ')}. Перепривяжите канал в workspace YouTube.`,
      stage: 'binding',
      details: {
        stage: 'binding',
        googleReason: 'binding_mismatch',
        googleMessage: mismatches.join('; '),
        httpStatus: null,
        responseHeaders: {},
      },
    });
  }

  if (channel.status !== 'active') {
    throw new YouTubeError({
      code: 'not_connected',
      message:
        'Привязанный YouTube-канал больше не активен для текущего Google grant. ' +
        'Обновите список каналов и привяжите доступный канал заново.',
      stage: 'binding',
      details: {
        stage: 'binding',
        googleReason: 'channel_inactive',
        googleMessage: `channel status: ${channel.status}`,
        httpStatus: null,
        responseHeaders: {},
      },
    });
  }
}

async function buildReport(input: {
  store: SupabaseClient;
  ownerId: string;
  projectSlug: string;
  resolved: ResolvedProjectChannel;
  start: string;
  end: string;
  now: Date;
}): Promise<ChannelAnalyticsReport> {
  const { resolved } = input;

  // A stale or cross-account binding must fail with an explicit reason before
  // any Analytics request is made. Never silently query another channel.
  assertBindingIntegrity(resolved, input.projectSlug);

  const scopeMissing = knownMissingAnalyticsScopes(resolved.connection);
  const scopeHint =
    scopeMissing.length > 0
      ? `Активному Google-подключению не хватает scope: ${scopeMissing.join(', ')}.`
      : null;

  const { accessToken, channel } = await loadChannelAccessToken(input.store, {
    ownerId: input.ownerId,
    channelRecordId: resolved.channel.id,
  });

  if (channel.id !== resolved.channel.id || channel.channelId !== resolved.channel.channelId) {
    throw new YouTubeError({
      code: 'resource_not_found',
      message:
        'Загруженный access token относится к другому каналу, чем активная привязка проекта. ' +
        'Перепривяжите канал и повторите запрос.',
      stage: 'binding',
      details: {
        stage: 'binding',
        googleReason: 'channel_record_mismatch',
        httpStatus: null,
        responseHeaders: {},
      },
    });
  }

  const auth = { accessToken };
  const limitations: string[] = [];
  const dataApi: string[] = [];
  const analyticsApi: string[] = [];
  const diagnostics: ChannelAnalyticsGroupDiagnostic[] = [];
  const emptyMetricReason =
    'YouTube Analytics вернул 0 строк или пустое значение за этот период; это не ноль.';

  let resource = await loadChannelResource({
    auth,
    channel,
    limitations,
    dataApi,
  });

  if (resource && resource.id !== channel.channelId) {
    limitations.push(
      'Data API вернул другой channel id, чем активная привязка; публичные счётчики не использованы.'
    );
    resource = null;
  }

  const totalsResult = await runMetricGroupWithFallback({
    auth,
    base: {
      channelId: channel.channelId,
      startDate: input.start,
      endDate: input.end,
    },
    metrics: CHANNEL_METRICS,
    analyticsApi,
    group: 'channel_totals',
    label: 'Канальные итоги',
    queryLabel: 'channel totals',
  });
  diagnostics.push(...totalsResult.diagnostics);

  if (totalsResult.diagnostics.some((item) => item.status === 'empty')) {
    limitations.push('YouTube Analytics вернул пустой отчёт за этот период/фильтр; это не ноль.');
  }

  for (const item of totalsResult.diagnostics) {
    if (item.status === 'error' && item.message) {
      limitations.push(`Канальные итоги: ${item.message}`);
      if (scopeHint) limitations.push(scopeHint);
    }
  }

  const reasonFor = (key: YouTubeAnalyticsMetric): string => {
    const failed = totalsResult.errors.get(key);
    if (failed) {
      return scopeHint ? `${describeError(failed)} ${scopeHint}` : describeError(failed);
    }

    return emptyMetricReason;
  };

  const metrics: ChannelAnalyticsMetric[] = [
    metric(
      'views',
      'Просмотры за период',
      analyticsMetricValue(totalsResult.totals, 'views'),
      'count',
      reasonFor('views')
    ),
    metric(
      'estimatedMinutesWatched',
      'Минуты просмотра',
      analyticsMetricValue(totalsResult.totals, 'estimatedMinutesWatched'),
      'count',
      reasonFor('estimatedMinutesWatched')
    ),
    metric(
      'averageViewDuration',
      'Средняя длительность просмотра',
      analyticsMetricValue(totalsResult.totals, 'averageViewDuration'),
      'seconds',
      reasonFor('averageViewDuration')
    ),
    metric(
      'averageViewPercentage',
      'Средний процент просмотра',
      analyticsMetricValue(totalsResult.totals, 'averageViewPercentage'),
      'percent',
      reasonFor('averageViewPercentage')
    ),
    metric(
      'subscribersGained',
      'Подписчики пришли',
      analyticsMetricValue(totalsResult.totals, 'subscribersGained'),
      'count',
      reasonFor('subscribersGained')
    ),
    metric(
      'subscribersLost',
      'Подписчики ушли',
      analyticsMetricValue(totalsResult.totals, 'subscribersLost'),
      'count',
      reasonFor('subscribersLost')
    ),
    metric(
      'likes',
      'Лайки',
      analyticsMetricValue(totalsResult.totals, 'likes'),
      'count',
      reasonFor('likes')
    ),
    metric(
      'comments',
      'Комментарии',
      analyticsMetricValue(totalsResult.totals, 'comments'),
      'count',
      reasonFor('comments')
    ),
    metric(
      'shares',
      'Репосты',
      analyticsMetricValue(totalsResult.totals, 'shares'),
      'count',
      reasonFor('shares')
    ),
  ];

  const impressionMetrics: YouTubeAnalyticsMetric[] = [
    'videoThumbnailImpressions',
    'videoThumbnailImpressionsClickRate',
  ];
  const impressionResult = await runMetricGroupWithFallback({
    auth,
    base: {
      channelId: channel.channelId,
      startDate: input.start,
      endDate: input.end,
    },
    metrics: impressionMetrics,
    analyticsApi,
    group: 'impressions',
    label: 'Показы и CTR',
    queryLabel: 'impressions/CTR',
  });
  diagnostics.push(...impressionResult.diagnostics);

  const impressionReasonFor = (key: YouTubeAnalyticsMetric): string => {
    const failed = impressionResult.errors.get(key);
    if (failed) {
      return scopeHint ? `${describeError(failed)} ${scopeHint}` : describeError(failed);
    }

    return emptyMetricReason;
  };

  const impressions: ChannelAnalyticsMetric[] = [
    metric(
      'videoThumbnailImpressions',
      'Показы превью',
      analyticsMetricValue(impressionResult.totals, 'videoThumbnailImpressions'),
      'count',
      impressionReasonFor('videoThumbnailImpressions')
    ),
    metric(
      'videoThumbnailImpressionsClickRate',
      'CTR превью',
      analyticsMetricValue(impressionResult.totals, 'videoThumbnailImpressionsClickRate'),
      'percent',
      impressionReasonFor('videoThumbnailImpressionsClickRate')
    ),
  ];

  if (impressions.every((item) => !item.available)) {
    limitations.push(
      'Показы/CTR недоступны для этого канала или периода. Значения не подменены нулями.'
    );
  }

  for (const item of impressionResult.diagnostics) {
    if (item.status === 'error' && item.message) {
      limitations.push(`Показы/CTR: ${item.message}`);
      if (scopeHint) limitations.push(scopeHint);
    }
  }

  let topVideos: ChannelAnalyticsTopVideo[] = [];
  try {
    const report = await runAnalyticsReport(auth, {
      channelId: channel.channelId,
      startDate: input.start,
      endDate: input.end,
      metrics: TOP_VIDEO_METRICS,
      dimensions: ['video'],
      sort: '-views',
      maxResults: 25,
    });
    analyticsApi.push('youtubeanalytics.v2 reports.query (top videos)');
    diagnostics.push(
      diagnosticFromReport(report, 'top_videos', 'Топ видео', [...TOP_VIDEO_METRICS])
    );

    if (report.rows.length === 0) {
      limitations.push('YouTube Analytics вернул 0 видео за выбранный период; это не ноль.');
    }

    const ids = report.rows
      .map((row) => row.dimensions.video)
      .filter(Boolean)
      .slice(0, 50);
    const titles = new Map<string, string | null>();

    if (ids.length > 0) {
      try {
        const videos = await fetchVideoResources(auth, ids);
        dataApi.push('youtube.v3 videos.list (titles)');
        for (const video of videos) titles.set(video.id, video.title);
      } catch {
        limitations.push('Названия топ-видео временно недоступны; показаны video id.');
      }
    }

    topVideos = mapTopVideos(report.rows, titles);
  } catch (error) {
    const reason = scopeHint ? `${describeError(error)} ${scopeHint}` : describeError(error);
    diagnostics.push(diagnosticFromError(error, 'top_videos', 'Топ видео', [...TOP_VIDEO_METRICS]));
    limitations.push(`Топ видео недоступны: ${reason}`);
  }

  let series: ChannelAnalyticsSeriesPoint[] = [];
  try {
    const report = await runAnalyticsReport(auth, {
      channelId: channel.channelId,
      startDate: input.start,
      endDate: input.end,
      metrics: ['views', 'estimatedMinutesWatched'],
      dimensions: ['day'],
      sort: 'day',
      maxResults: 400,
    });
    analyticsApi.push('youtubeanalytics.v2 reports.query (daily series)');
    diagnostics.push(
      diagnosticFromReport(report, 'daily_series', 'Дневная динамика', [
        'views',
        'estimatedMinutesWatched',
      ])
    );
    series = report.rows
      .filter((row) => Boolean(row.date))
      .map((row) => ({
        date: row.date as string,
        views: analyticsMetricValue(row.metrics, 'views'),
        watchMinutes: analyticsMetricValue(row.metrics, 'estimatedMinutesWatched'),
      }));

    if (series.length === 0) {
      limitations.push('Дневная динамика: API вернул 0 строк; это не ноль.');
    }
  } catch (error) {
    const reason = scopeHint ? `${describeError(error)} ${scopeHint}` : describeError(error);
    diagnostics.push(
      diagnosticFromError(error, 'daily_series', 'Дневная динамика', [
        'views',
        'estimatedMinutesWatched',
      ])
    );
    limitations.push(`Дневная динамика недоступна: ${reason}`);
  }

  limitations.push(
    `YouTube Analytics задерживает финальные данные примерно на ${YOUTUBE_REPORTING_DELAY_DAYS} дн. Часовой пояс отчёта: ${getYouTubeTimezone()}.`
  );

  return {
    bound: true,
    projectSlug: input.projectSlug,
    channel: buildChannelBlock(channel, resource),
    connection: connectionBlock(resolved.connection),
    period: {
      start: input.start,
      end: input.end,
      timezone: getYouTubeTimezone(),
      label: `${input.start} — ${input.end}`,
    },
    metrics,
    impressions,
    topVideos,
    series,
    fetchedAt: input.now.toISOString(),
    cached: false,
    cacheAgeSeconds: null,
    cacheTtlSeconds: getYouTubeCacheTtlSeconds(),
    reportingDelayDays: YOUTUBE_REPORTING_DELAY_DAYS,
    provenance: {
      dataApi: Array.from(new Set(dataApi)),
      analyticsApi: Array.from(new Set(analyticsApi)),
      quotaStrategy:
        'Project binding and channel id checked first; one channel per report; totals, impressions/CTR, top-video and daily-series groups are independent; a 400 invalid-metric group is split only to keep compatible metrics; in-process TTL cache; fresh=1 bypasses cache.',
    },
    diagnostics,
    limitations: Array.from(new Set(limitations)).slice(0, 12),
  };
}

export async function getProjectChannelAnalytics(input: {
  store: SupabaseClient;
  ownerId: string;
  projectSlug: string;
  start: string;
  end: string;
  fresh?: boolean;
  now?: Date;
}): Promise<ChannelAnalyticsResult> {
  const start = assertDate(input.start, 'start');
  const end = assertDate(input.end, 'end');

  if (start > end) {
    throw new YouTubeError({
      code: 'invalid_request',
      message: 'start must be on or before end.',
      stage: 'analytics_validation',
    });
  }

  if (daysBetween(start, end) > 366) {
    throw new YouTubeError({
      code: 'invalid_request',
      message: 'The reporting period cannot exceed 366 days.',
      stage: 'analytics_validation',
    });
  }

  // Resolve the binding before looking in the cache so a rebound project can
  // never receive another channel's cached report.
  const resolved = await resolveProjectChannel(input.store, input.ownerId, input.projectSlug);

  if (!resolved) {
    return {
      bound: false,
      projectSlug: input.projectSlug,
      reason:
        'Проект ещё не привязан к YouTube-каналу. Подключите Google-аккаунт и выберите канал.',
    };
  }

  const key = JSON.stringify({
    owner: input.ownerId,
    project: input.projectSlug,
    binding: resolved.binding.id,
    channelRecord: resolved.channel.id,
    channel: resolved.channel.channelId,
    connection: resolved.channel.connectionId,
    start,
    end,
  });
  const now = input.now ?? new Date();

  if (!input.fresh) {
    const hit = cache.get(key);
    if (hit) {
      return {
        ...hit.value,
        cached: true,
        cacheAgeSeconds: hit.ageSeconds,
        fetchedAt: hit.value.fetchedAt,
      };
    }
  }

  const report = await buildReport({
    store: input.store,
    ownerId: input.ownerId,
    projectSlug: input.projectSlug,
    resolved,
    start,
    end,
    now,
  });

  cache.set(key, report);
  return report;
}

export function clearChannelAnalyticsCache(): void {
  cache.clear();
}
