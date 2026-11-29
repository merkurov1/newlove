#!/usr/bin/env node
/**
 * Read-only production smoke test for project channel analytics.
 *
 * The script calls the owner-only endpoint with `fresh=1` and validates the
 * response shape without printing credentials. Supply the admin session via
 * environment variables that are never written to stdout:
 *
 *   YOUTUBE_ANALYTICS_SMOKE_BEARER   (Authorization: Bearer <session>)
 *   YOUTUBE_ANALYTICS_SMOKE_COOKIE   (Cookie: <admin session cookie>)
 *
 * Optional:
 *   YOUTUBE_ANALYTICS_SMOKE_BASE_URL (default https://www.merkurov.love)
 *   YOUTUBE_ANALYTICS_SMOKE_PROJECT  (default unframed)
 *   YOUTUBE_ANALYTICS_SMOKE_START    (default 2026-10-31)
 *   YOUTUBE_ANALYTICS_SMOKE_END      (default 2026-11-27)
 *
 * Usage:
 *   node --env-file=.env.production.local scripts/youtube/smoke-analytics-production.mjs
 *   node scripts/youtube/smoke-analytics-production.mjs --self-test
 *
 * Exit codes: 0 accepted, 1 failed check, 2 missing credentials/request failed.
 * The output contains metric names, values, HTTP statuses, Google reasons and
 * row/column counts only. It never prints cookies, bearer tokens, ciphertext or
 * the connected account email.
 */

const DEFAULT_BASE_URL = 'https://www.merkurov.love';
const DEFAULT_PROJECT = 'unframed';
const DEFAULT_START = '2026-10-31';
const DEFAULT_END = '2026-11-27';
const BASE_METRIC_KEYS = [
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
const FORBIDDEN_KEYS = /token|ciphertext|cookie|authorization|secret|password/i;

function check(name, ok, detail) {
  return { name, ok: Boolean(ok), detail: detail == null ? null : String(detail) };
}

export function assessAnalyticsReport(report) {
  const checks = [];
  const diagnostics = Array.isArray(report?.diagnostics) ? report.diagnostics : [];
  const metrics = Array.isArray(report?.metrics) ? report.metrics : [];
  const impressions = Array.isArray(report?.impressions) ? report.impressions : [];
  const totals = diagnostics.find((item) => item.group === 'channel_totals');
  const baseMetrics = metrics.filter((item) => BASE_METRIC_KEYS.includes(item.key));
  const availableBase = baseMetrics.filter((item) => item.available === true);
  const preciseTotalsError =
    totals?.status === 'error' &&
    (typeof totals?.httpStatus === 'number' || Boolean(totals?.googleReason));

  checks.push(check('report:bound', report?.bound === true, report?.reason || 'bound'));
  checks.push(check('report:period', Boolean(report?.period?.start && report?.period?.end)));
  checks.push(check('report:metrics', baseMetrics.length === BASE_METRIC_KEYS.length));
  checks.push(
    check(
      'channel_totals:real-values-or-precise-error',
      availableBase.length > 0 || preciseTotalsError,
      availableBase.length > 0
        ? `${availableBase.length} available`
        : totals?.message || 'no totals diagnostic'
    )
  );

  const missingAreNull = [...baseMetrics, ...impressions]
    .filter((item) => item.available !== true)
    .every((item) => item.value === null);
  checks.push(check('missing:null-never-zero', missingAreNull));

  const impressionsDiagnosed =
    impressions.length > 0 &&
    (impressions.some((item) => item.available === true) ||
      diagnostics.some((item) => item.group === 'impressions'));
  checks.push(check('impressions:independent-diagnostic', impressionsDiagnosed));

  let serialized = '';
  try {
    serialized = JSON.stringify(report ?? null);
  } catch {
    serialized = '';
  }
  const hasForbiddenKeys = Object.keys(flattenKeys(report)).some((key) => FORBIDDEN_KEYS.test(key));
  checks.push(check('security:no-token-fields', !hasForbiddenKeys && Boolean(serialized)));

  return {
    ok: checks.every((item) => item.ok),
    checks,
    failed: checks.filter((item) => !item.ok).map((item) => item.name),
  };
}

function flattenKeys(value, prefix = '', into = {}) {
  if (!value || typeof value !== 'object') return into;

  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    into[path] = true;
    flattenKeys(child, path, into);
  }

  return into;
}

function summarize(report) {
  const metrics = Array.isArray(report?.metrics) ? report.metrics : [];
  const impressions = Array.isArray(report?.impressions) ? report.impressions : [];
  const diagnostics = Array.isArray(report?.diagnostics) ? report.diagnostics : [];

  return {
    bound: report?.bound === true,
    project: report?.projectSlug ?? null,
    channelId: report?.channel?.id ?? null,
    period: report?.period ?? null,
    metrics: metrics.map((item) => ({
      key: item.key,
      value: item.value,
      available: item.available === true,
      reason: item.unavailableReason ?? null,
    })),
    impressions: impressions.map((item) => ({
      key: item.key,
      value: item.value,
      available: item.available === true,
      reason: item.unavailableReason ?? null,
    })),
    topVideoRows: Array.isArray(report?.topVideos) ? report.topVideos.length : null,
    seriesRows: Array.isArray(report?.series) ? report.series.length : null,
    diagnostics: diagnostics.map((item) => ({
      group: item.group,
      status: item.status,
      httpStatus: item.httpStatus ?? null,
      googleReason: item.googleReason ?? null,
      stage: item.stage ?? null,
      rowCount: item.rowCount ?? null,
      columnHeaders: item.columnHeaders ?? [],
      message: item.message ?? null,
    })),
    limitations: report?.limitations ?? [],
  };
}

function selfTest() {
  const report = {
    bound: true,
    projectSlug: 'unframed',
    channel: { id: 'UC_unframed' },
    period: { start: DEFAULT_START, end: DEFAULT_END, timezone: 'Europe/London' },
    metrics: BASE_METRIC_KEYS.map((key) => ({
      key,
      value: key === 'views' ? 10 : null,
      available: key === 'views',
      unavailableReason: key === 'views' ? undefined : 'API error; not zero',
    })),
    impressions: [
      {
        key: 'videoThumbnailImpressions',
        value: null,
        available: false,
        unavailableReason: 'HTTP 400 invalidMetric',
      },
    ],
    topVideos: [],
    series: [],
    diagnostics: [
      {
        group: 'channel_totals',
        status: 'partial',
        httpStatus: 200,
        googleReason: null,
        stage: 'analytics.reports',
        rowCount: 1,
        columnHeaders: ['views'],
        message: null,
      },
      {
        group: 'impressions',
        status: 'error',
        httpStatus: 400,
        googleReason: 'invalidMetric',
        stage: 'analytics.reports',
        rowCount: null,
        columnHeaders: [],
        message: 'HTTP 400 invalidMetric',
      },
    ],
    limitations: [],
  };

  const assessment = assessAnalyticsReport(report);
  if (!assessment.ok) throw new Error(`self-test failed: ${assessment.failed.join(', ')}`);

  const zeroInsteadOfNull = assessAnalyticsReport({
    ...report,
    metrics: report.metrics.map((item) => (item.available ? item : { ...item, value: 0 })),
  });
  if (zeroInsteadOfNull.ok)
    throw new Error('self-test did not detect a missing metric rendered as zero');

  const noPreciseError = assessAnalyticsReport({
    ...report,
    metrics: report.metrics.map((item) => ({ ...item, value: null, available: false })),
    diagnostics: [{ group: 'channel_totals', status: 'error', message: 'unknown' }],
  });
  if (noPreciseError.ok) throw new Error('self-test did not detect an undiagnosed totals failure');

  console.log('self-test ok');
}

async function main() {
  const args = new Set(process.argv.slice(2));

  if (args.has('--self-test')) {
    selfTest();
    return;
  }

  const baseUrl = (process.env.YOUTUBE_ANALYTICS_SMOKE_BASE_URL || DEFAULT_BASE_URL).replace(
    /\/+$/,
    ''
  );
  const project = process.env.YOUTUBE_ANALYTICS_SMOKE_PROJECT || DEFAULT_PROJECT;
  const start = process.env.YOUTUBE_ANALYTICS_SMOKE_START || DEFAULT_START;
  const end = process.env.YOUTUBE_ANALYTICS_SMOKE_END || DEFAULT_END;
  const bearer = process.env.YOUTUBE_ANALYTICS_SMOKE_BEARER || '';
  const cookie = process.env.YOUTUBE_ANALYTICS_SMOKE_COOKIE || '';

  if (!bearer && !cookie) {
    console.error(
      'YOUTUBE_ANALYTICS_SMOKE_BEARER or YOUTUBE_ANALYTICS_SMOKE_COOKIE is required. Never pass it on the command line.'
    );
    process.exit(2);
  }

  const url = new URL('/api/admin/youtube/channels/analytics', baseUrl);
  url.searchParams.set('project', project);
  url.searchParams.set('start', start);
  url.searchParams.set('end', end);
  url.searchParams.set('fresh', '1');

  const headers = { Accept: 'application/json', 'Cache-Control': 'no-cache' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (cookie) headers.Cookie = cookie;

  let response;
  try {
    response = await fetch(url, { headers, cache: 'no-store' });
  } catch (error) {
    console.error(`request failed: ${error?.name || 'network_error'}`);
    process.exit(2);
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.report) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          httpStatus: response.status,
          error: payload?.error ?? null,
          message: payload?.message ?? null,
          diagnostics: payload?.diagnostics ?? null,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const assessment = assessAnalyticsReport(payload.report);
  const result = {
    ok: assessment.ok,
    httpStatus: response.status,
    checks: assessment.checks,
    failed: assessment.failed,
    report: summarize(payload.report),
  };

  console.log(JSON.stringify(result, null, 2));
  process.exitCode = assessment.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
