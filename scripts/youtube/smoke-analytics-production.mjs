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
 *   YOUTUBE_ANALYTICS_SMOKE_BASE_URL      (default https://www.merkurov.love)
 *   YOUTUBE_ANALYTICS_SMOKE_PROJECT       (default unframed)
 *   YOUTUBE_ANALYTICS_SMOKE_EXPECT_HANDLE (default @unframed-tv)
 *   YOUTUBE_ANALYTICS_SMOKE_START         (default 2026-10-31)
 *   YOUTUBE_ANALYTICS_SMOKE_END           (default 2026-11-27)
 *
 * It first verifies the active project binding and that the connected Google
 * account owns the expected channel, then requests a fresh Analytics report.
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
const DEFAULT_EXPECTED_HANDLE = '@unframed-tv';
const DIAGNOSTIC_GROUPS = ['channel_totals', 'impressions', 'top_videos', 'daily_series'];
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

export function assessBinding(status, project, expectedHandle) {
  const checks = [];
  const active = status?.active ?? null;
  const binding = active?.binding ?? null;
  const channel = active?.channel ?? null;
  const connection = active?.connection ?? null;
  const expected = (expectedHandle || '').trim().toLowerCase();

  checks.push(check('status:ok', status?.ok === true, status?.error || 'ok'));
  checks.push(check('status:schema-ready', status?.schemaReady === true, status?.schema?.reason));
  checks.push(check('binding:active', Boolean(binding && channel), 'active project binding'));
  checks.push(
    check(
      'binding:project-slug',
      binding?.projectSlug === project,
      binding?.projectSlug || 'missing'
    )
  );
  checks.push(
    check(
      'binding:channel-record-id',
      Boolean(channel?.id) && binding?.channelRecordId === channel?.id,
      'channel_record_id matches youtube_channels.id'
    )
  );
  checks.push(
    check(
      'binding:channel-id',
      Boolean(channel?.channelId) && binding?.channelId === channel?.channelId,
      binding?.channelId || 'missing'
    )
  );
  checks.push(
    check(
      'binding:connection-id',
      Boolean(channel?.connectionId) && channel?.connectionId === connection?.id,
      channel?.connectionId || 'missing'
    )
  );
  checks.push(
    check('binding:channel-active', channel?.status === 'active', channel?.status || 'missing')
  );
  checks.push(
    check(
      'connection:connected',
      connection?.status === 'connected',
      connection?.status || 'missing'
    )
  );

  const handle = typeof channel?.handle === 'string' ? channel.handle.toLowerCase() : '';
  checks.push(
    check(
      'binding:expected-handle',
      !expected || handle === expected,
      expected ? `${handle || 'missing'} vs ${expected}` : 'not required'
    )
  );

  return {
    ok: checks.every((item) => item.ok),
    checks,
    failed: checks.filter((item) => !item.ok).map((item) => item.name),
    channelId: channel?.channelId ?? null,
    handle: channel?.handle ?? null,
  };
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

  const diagnosticGroups = new Set(diagnostics.map((item) => item.group));
  const missingGroups = DIAGNOSTIC_GROUPS.filter((group) => !diagnosticGroups.has(group));
  checks.push(
    check(
      'diagnostics:every-group',
      missingGroups.length === 0,
      missingGroups.length ? `missing: ${missingGroups.join(', ')}` : 'all groups diagnosed'
    )
  );

  // The server verifies token ownership with channels.list(mine=true). A
  // fallback without that call cannot prove which Google account owns the
  // channel, so the smoke result must not claim success.
  const dataApi = Array.isArray(report?.provenance?.dataApi) ? report.provenance.dataApi : [];
  const ownershipVerified = dataApi.some(
    (item) => typeof item === 'string' && item.includes('mine=true')
  );
  checks.push(
    check(
      'ownership:mine-true',
      ownershipVerified,
      ownershipVerified ? 'verified' : 'channels.list(mine=true) provenance is missing'
    )
  );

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
    provenance: report?.provenance ?? null,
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
      {
        group: 'top_videos',
        status: 'empty',
        httpStatus: 200,
        googleReason: null,
        stage: 'analytics.reports',
        rowCount: 0,
        columnHeaders: ['video', 'views'],
        message: '0 rows; not zero',
      },
      {
        group: 'daily_series',
        status: 'empty',
        httpStatus: 200,
        googleReason: null,
        stage: 'analytics.reports',
        rowCount: 0,
        columnHeaders: ['day', 'views', 'estimatedMinutesWatched'],
        message: '0 rows; not zero',
      },
    ],
    limitations: [],
    provenance: {
      dataApi: ['youtube.v3 channels.list (mine=true, ownership check)'],
      analyticsApi: ['youtubeanalytics.v2 reports.query (channel totals)'],
    },
  };

  const assessment = assessAnalyticsReport(report);
  if (!assessment.ok) throw new Error(`self-test failed: ${assessment.failed.join(', ')}`);

  const bindingStatus = {
    ok: true,
    schemaReady: true,
    active: {
      binding: {
        projectSlug: DEFAULT_PROJECT,
        channelRecordId: 'channel-record-1',
        channelId: 'UC_unframed',
      },
      channel: {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_unframed',
        handle: DEFAULT_EXPECTED_HANDLE,
        status: 'active',
      },
      connection: { id: 'connection-1', status: 'connected' },
    },
  };

  const bindingAssessment = assessBinding(bindingStatus, DEFAULT_PROJECT, DEFAULT_EXPECTED_HANDLE);
  if (!bindingAssessment.ok)
    throw new Error(`binding self-test failed: ${bindingAssessment.failed.join(', ')}`);

  const mismatchedBinding = assessBinding(
    {
      ...bindingStatus,
      active: {
        ...bindingStatus.active,
        binding: { ...bindingStatus.active.binding, channelId: 'UC_other' },
      },
    },
    DEFAULT_PROJECT,
    DEFAULT_EXPECTED_HANDLE
  );
  if (mismatchedBinding.ok)
    throw new Error('binding self-test did not detect a channel_id mismatch');

  const missingGroup = assessAnalyticsReport({
    ...report,
    diagnostics: report.diagnostics.filter((item) => item.group !== 'daily_series'),
  });
  if (missingGroup.ok) throw new Error('self-test did not detect a missing group diagnostic');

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

  const unverifiedOwnership = assessAnalyticsReport({
    ...report,
    provenance: {
      dataApi: ['youtube.v3 channels.list'],
      analyticsApi: report.provenance.analyticsApi,
    },
  });
  if (unverifiedOwnership.ok)
    throw new Error('self-test did not detect a missing channels.list(mine=true) ownership check');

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
  const expectedHandle =
    process.env.YOUTUBE_ANALYTICS_SMOKE_EXPECT_HANDLE ?? DEFAULT_EXPECTED_HANDLE;
  const bearer = process.env.YOUTUBE_ANALYTICS_SMOKE_BEARER || '';
  const cookie = process.env.YOUTUBE_ANALYTICS_SMOKE_COOKIE || '';

  if (!bearer && !cookie) {
    console.error(
      'YOUTUBE_ANALYTICS_SMOKE_BEARER or YOUTUBE_ANALYTICS_SMOKE_COOKIE is required. Never pass it on the command line.'
    );
    process.exit(2);
  }

  const headers = { Accept: 'application/json', 'Cache-Control': 'no-cache' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (cookie) headers.Cookie = cookie;

  // First verify the production project binding and Google account/channel
  // ownership. Never select a different channel implicitly.
  const statusUrl = new URL('/api/admin/youtube/channels', baseUrl);
  statusUrl.searchParams.set('project', project);

  let statusResponse;
  try {
    statusResponse = await fetch(statusUrl, { headers, cache: 'no-store' });
  } catch (error) {
    console.error(`binding request failed: ${error?.name || 'network_error'}`);
    process.exit(2);
  }

  const statusPayload = await statusResponse.json().catch(() => null);
  const bindingAssessment = assessBinding(statusPayload, project, expectedHandle);

  if (!statusResponse.ok || !bindingAssessment.ok) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          stage: 'binding',
          httpStatus: statusResponse.status,
          checks: bindingAssessment.checks,
          failed: bindingAssessment.failed,
          error: statusPayload?.error ?? null,
          message: statusPayload?.message ?? null,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const url = new URL('/api/admin/youtube/channels/analytics', baseUrl);
  url.searchParams.set('project', project);
  url.searchParams.set('start', start);
  url.searchParams.set('end', end);
  url.searchParams.set('fresh', '1');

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
    binding: {
      ok: bindingAssessment.ok,
      channelId: bindingAssessment.channelId,
      handle: bindingAssessment.handle,
      checks: bindingAssessment.checks,
    },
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
